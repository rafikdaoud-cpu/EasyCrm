<?php
namespace OCA\CallCrm\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\IUserManager;

class ProspectJourney {
	public function __construct(private IDBConnection $db, private IUserManager $users, private YeastarRecordings $yeastar) {}

	public function sheets(Access $access, array $range, \DateTimeZone $zone, int $now, bool $archives, bool $stream = false): array {
		$owners = TeamScope::journeyUsers($access);
		$own = $access->can('all') ? null : $access->uid();
		$coordinates = !$access->can('mask') && $access->can('export_phone');
		$archives = $archives && $access->can('archive');
		$scope = static function (IQueryBuilder $q, ?string $unlinked = null) use ($owners, $own, $archives): void {
			$e = $q->expr();
			$visible = $e->andX($e->isNotNull('p.id'));
			if (!$archives) { $visible->add($e->isNull('p.archived_at')); }
			if ($own !== null) {
				$visible->add($e->eq('p.assigned_to', $q->createNamedParameter($own)));
			} elseif ($owners !== null) {
				$visible->add($e->orX($e->isNull('p.assigned_to'),
					$e->in('p.assigned_to', $q->createNamedParameter($owners ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY))));
			}
			if ($unlinked === null) { $q->andWhere($visible); return; }
			$standalone = $e->andX($e->isNull($unlinked));
			$actors = $own === null ? $owners : [$own];
			if ($actors !== null) {
				$standalone->add($e->in('r.user_id', $q->createNamedParameter($actors ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY)));
			}
			$q->andWhere($e->orX($visible, $standalone));
		};

		$idsSeen = [];
		$results = $this->activity('callcrm_calls', ['x.result', 'x.reason', 'x.callback_at', ...($coordinates ? ['x.note'] : [])], $scope, $range, $idsSeen);
		$events = $this->activity('callcrm_client_events', ['x.kind', 'x.body'], $scope, $range, $idsSeen);
		$quotes = $this->activity('callcrm_audit', [], $scope, $range, $idsSeen, 'sim');

		$messages = $this->bufferActivity(function () use ($scope, $range): IQueryBuilder {
			$q = $this->db->getQueryBuilder();
			$q->select('x.id', 'w.prospect_id', 'x.created_at', 'x.user_id', 'x.direction', 'x.status')
				->from('callcrm_wa_msg', 'x')
				->innerJoin('x', 'callcrm_wa_conv', 'w', $q->expr()->eq('w.id', 'x.conv_id'))
				->innerJoin('w', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'w.prospect_id'));
			$scope($q);
			if ($range['period'] !== 'all') { $this->between($q, 'x.created_at', $range['start'], $range['end']); }
			return $q;
		}, $idsSeen);

		if ($range['period'] === 'all') {
			$prospects = $this->prospects([], $scope, $range, $coordinates);
			$calls = $this->lifetimeCalls(array_keys($prospects), $coordinates, $scope);
		} else {
			$q = $this->callQuery($coordinates, $scope);
			$this->between($q, 'r.started_at', $range['from'] . ' 00:00:00',
				(new \DateTimeImmutable('@' . $range['end']))->setTimezone($zone)->format('Y-m-d H:i:s'));
			$calls = $this->yeastar->enrichHistory($q->executeQuery()->fetchAll(), false, false);
			foreach ($calls as $row) {
				if (!empty($row['prospect_id'])) { $idsSeen[(int)$row['prospect_id']] = true; }
			}
			$prospects = $this->prospects(array_keys($idsSeen), $scope, $range, $coordinates);
		}

		$sheets = $this->format($prospects, $calls, $results, $events, $quotes, $messages, $range, $zone, $now, $coordinates, $own === null ? $owners : [$own]);
		return $stream ? $sheets : array_map(static fn($rows) => is_array($rows) ? $rows : iterator_to_array($rows, false), $sheets);
	}

	private function callQuery(bool $coordinates, callable $scope): IQueryBuilder {
		$q = $this->db->getQueryBuilder();
		$q->select('r.id', 'r.call_id', 'r.prospect_id', 'r.user_id', 'r.direction', 'r.call_status', 'r.started_at',
			'r.created_at', 'r.talk_duration', ...($coordinates ? ['r.phone'] : []))->from('callcrm_pbx_recordings', 'r')
			->leftJoin('r', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'r.prospect_id'))
			->orderBy('r.started_at', 'ASC')->addOrderBy('r.id', 'ASC');
		$scope($q, 'r.prospect_id');
		return $q;
	}

	private function lifetimeCalls(array $ids, bool $coordinates, callable $scope): \Generator {
		// Keep all calls for one client together when matching a result to a single call.
		foreach (array_chunk($ids, 200) as $chunk) {
			$q = $this->callQuery($coordinates, $scope);
			$q->andWhere($q->expr()->in('r.prospect_id', $q->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			yield from $this->yeastar->enrichHistory($q->executeQuery()->fetchAll(), false, false);
		}
		$q = $this->callQuery($coordinates, $scope);
		$q->andWhere($q->expr()->isNull('r.prospect_id'));
		$result = $q->executeQuery();
		try {
			while ($row = $result->fetch()) { yield $row + ['result'=>'', 'reason'=>'', 'note'=>'']; }
		} finally { $result->closeCursor(); }
	}

	private function between(IQueryBuilder $q, string $column, int|string $from, int|string $until): void {
		$type = is_int($from) ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_STR;
		$q->andWhere($q->expr()->gte($column, $q->createNamedParameter($from, $type)))
			->andWhere($q->expr()->lt($column, $q->createNamedParameter($until, $type)));
	}

	/** Keep raw event payloads off the PHP heap while the snapshot and other sources are read. */
	private function bufferActivity(callable $makeQuery, array &$idsSeen): \Generator {
		$file = new \SplTempFileObject(262144);
		$last = 0;
		do {
			$query = $makeQuery();
			$query->andWhere($query->expr()->gt('x.id', $query->createNamedParameter($last, IQueryBuilder::PARAM_INT)))
				->orderBy('x.id', 'ASC')->setMaxResults(500);
			$rows = $query->executeQuery()->fetchAll();
			foreach ($rows as $row) {
				$last = (int)$row['id'];
				$idsSeen[(int)$row['prospect_id']] = true;
				$line = json_encode($row, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE) . "\n";
				if ($file->fwrite($line) !== strlen($line)) { throw new \RuntimeException('Écriture temporaire incomplète.'); }
			}
		} while (count($rows) === 500);
		return (static function () use ($file): \Generator {
			$file->rewind();
			while (!$file->eof()) {
				$line = $file->fgets();
				if ($line !== '') { yield json_decode($line, true, 512, JSON_THROW_ON_ERROR); }
			}
		})();
	}

	private function activity(string $table, array $columns, callable $scope, array $range, array &$idsSeen, ?string $action = null): \Generator {
		return $this->bufferActivity(function () use ($table, $columns, $scope, $range, $action): IQueryBuilder {
			$q = $this->db->getQueryBuilder();
			$q->select('x.id', 'x.prospect_id', 'x.user_id', 'x.created_at', ...$columns)->from($table, 'x')
				->innerJoin('x', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'x.prospect_id'));
			$scope($q);
			if ($range['period'] !== 'all') { $this->between($q, 'x.created_at', $range['start'], $range['end']); }
			if ($action !== null) { $q->andWhere($q->expr()->eq('x.action', $q->createNamedParameter($action))); }
			return $q;
		}, $idsSeen);
	}

	private function prospects(array $ids, callable $scope, array $range, bool $coordinates): array {
		$query = function () use ($scope, $coordinates): IQueryBuilder {
			$q = $this->db->getQueryBuilder();
			$q->select('p.id', 'p.firstname', 'p.lastname', 'p.assigned_to', 'p.status', 'p.source', 'p.c1', 'p.c2', 'p.c5',
				'p.created_at', 'p.last_call_at', 'p.callback_at', 'p.archived_at', ...($coordinates ? ['p.phone', 'p.email'] : []))
				->from('callcrm_prospects', 'p');
			$scope($q);
			return $q;
		};
		$rows = [];
		foreach (array_chunk($ids, 500) as $chunk) {
			$q = $query();
			$q->andWhere($q->expr()->in('p.id', $q->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			foreach ($q->executeQuery()->fetchAll() as $row) { $rows[(int)$row['id']] = $row; }
		}
		$q = $query();
		$e = $q->expr();
		$inPeriod = static fn(string $column) => $e->andX(
			$e->gte($column, $q->createNamedParameter($range['start'], IQueryBuilder::PARAM_INT)),
			$e->lt($column, $q->createNamedParameter($range['end'], IQueryBuilder::PARAM_INT)));
		if ($range['period'] !== 'all') { $q->andWhere($e->orX($inPeriod('p.created_at'), $inPeriod('p.callback_at'))); }
		foreach ($q->executeQuery()->fetchAll() as $row) { $rows[(int)$row['id']] = $row; }
		ksort($rows, SORT_NUMERIC);
		return $rows;
	}

	private function format(array $prospects, iterable $calls, iterable $results, iterable $events, iterable $quotes, iterable $messages,
		array $range, \DateTimeZone $zone, int $now, bool $coordinates, ?array $actors): array {
		$labels = Statuses::labels();
		$status = static fn($key) => $labels[$key ?? ''] ?? ($key ?? '');
		$date = static fn($ts) => $ts ? (new \DateTimeImmutable('@' . (int)$ts))->setTimezone($zone)->format('d/m/Y H:i:s') : '';
		$names = [];
		$name = function ($uid) use (&$names): string {
			return match ($uid) {
				null, '' => '', 'system' => 'Automatique', 'auto', 'chatbot' => 'Robot WhatsApp', 'app' => 'Application WhatsApp',
				default => $names[$uid] ??= ($this->users->getDisplayName((string)$uid) ?: (string)$uid),
			};
		};
		$flow = static fn($direction) => match ($direction) {
			'inbound', 'in' => 'Entrant', 'outbound', 'out' => 'Sortant', default => '',
		};
		$summary = [];
		$collect = static function ($user, string $metric, ?int $pid = null) use (&$summary, $actors): void {
			$uid = (string)$user;
			if ($actors !== null && !in_array($uid, $actors, true)) { return; }
			if ($metric === 'fiches') { $summary[$uid][$metric][$pid] = true; return; }
			$summary[$uid][$metric] = ($summary[$uid][$metric] ?? 0) + 1;
		};

		$perClient = [];

		$timeline = new ProspectJourneyRows(static fn($a, $b) => ($a[0] <=> $b[0]) ?: ($a[2] <=> $b[2]) ?: strcmp($a[1], $b[1]));
		$record = static function (array $row, string $origin, string $author, string $action, array $detail = []) use ($timeline, $prospects): void {
			$id = (int)$row['prospect_id'];
			if (!isset($prospects[$id])) { return; }
			$timestamp = (int)$row['created_at'];
			$key = $origin . '-' . $row['id'];
			$timeline->add([$id, $key, $timestamp, $author, $action, ...array_pad($detail, 5, '')]);
		};
		if ($range['period'] === 'all') {
			foreach ($prospects as $id => $p) {
				if ($p['created_at']) {
					$record(['id' => $id, 'prospect_id' => $id, 'created_at' => $p['created_at']], 'FICHE', '', 'Création de la fiche',
						['', ClientActivity::sourceOf($p)]);
				}
			}
		}
		$phone = new ProspectJourneyRows();
		$phone->add(array_merge(['Réf. appel Yeastar', 'Réf. CRM', 'Rattachement', 'Début (heure Yeastar)', 'Agent', 'Sens',
			'Issue Yeastar', 'Conversation (s)', 'Résultat CRM rapproché', 'Motif'], $coordinates ? ['Numéro', 'Commentaire CRM rapproché'] : [], ['Client', 'État de l’appel']));
		foreach ($calls as $call) {
			$id = (int)$call['prospect_id'];
			// Une fiche devenue inaccessible entre deux requêtes ne figure sur aucune feuille.
			if ($id && !isset($prospects[$id])) { continue; }
			$agent = $call['user_id'];
			$collect($agent, 'calls');
			$answered = $call['call_status'] === 'ANSWERED' && (int)$call['talk_duration'] > 0 && (string)$agent !== '';
			if ($answered) { $collect($agent, 'answered'); }
			$direction = $call['direction'];
			$state = match ($call['call_status']) {
				'ANSWERED' => $direction === 'inbound' && !$agent ? 'Standard / agent non confirmé' : 'Répondu',
				'NO ANSWER', 'BUSY', 'FAILED', 'CANCEL' => 'Non répondu',
				default => 'Indéterminé',
			};
			if ($id && in_array($direction, ['inbound', 'outbound'], true)) {
				$callKey = ($call['call_id'] ?? '') !== '' && $call['call_id'] !== null ? 'pbx-' . $call['call_id'] : 'ligne-' . $call['id'];
				$perClient[$id][$direction][$callKey] = true;
				if ($direction === 'inbound' && $state === 'Répondu' && $agent) {
					$perClient[$id]['responders'][$agent] = $name($agent);
				}
			}
			if ($range['period'] === 'all' && $id) {
				$start = \DateTimeImmutable::createFromFormat('!Y-m-d H:i:s', (string)$call['started_at'], $zone);
				if ($start && $start->format('Y-m-d H:i:s') === $call['started_at']) { $call['created_at'] = $start->getTimestamp(); }
				$record($call, 'PBX', $name($agent), 'Appel ' . strtolower($flow($direction)), [
					'', $state, $call['reason'], '', $coordinates ? ($call['note'] ?? '') : '',
				]);
			}
			$phone->add(array_merge([(int)$call['id'], $id ?: '', $id ? 'Fiche liée' : 'Sans fiche liée', $call['started_at'],
				$name($agent) ?: 'Sans agent', $flow($call['direction']), $call['call_status'], (int)$call['talk_duration'],
				$status($call['result']), $call['reason']], $coordinates ? [$call['phone'], $call['note'] ?? ''] : [],
				[$id ? trim($prospects[$id]['firstname'] . ' ' . $prospects[$id]['lastname']) : '', $state]));
		}

		foreach ($results as $row) {
			$id = (int)$row['prospect_id'];
			if (!isset($prospects[$id])) { continue; }
			if (!empty($row['result'])) {
				$previous = $perClient[$id]['observed_status'] ?? null;
				if (($previous !== null && $previous !== $row['result']) ||
					($range['period'] === 'all' && !empty($prospects[$id]['status']) && $prospects[$id]['status'] !== $row['result'])) {
					$perClient[$id]['changed'] = true;
				}
				$perClient[$id]['observed_status'] = $row['result'];
			}
			$collect($row['user_id'], 'results');
			$collect($row['user_id'], 'fiches', $id);
			$record($row, 'CRM', $name($row['user_id']), 'Résultat saisi', [
				'', $status($row['result']), (string)$row['reason'], $date($row['callback_at']), $row['note'] ?? '',
			]);
		}
		foreach ($events as $row) {
			$id = (int)$row['prospect_id'];
			$author = $name($row['user_id']);
			$body = (array)json_decode((string)$row['body'], true);
			switch ($row['kind']) {
				case 'edit':
					$changes = $body['changes'] ?? [];
					if (isset($changes['status'])) {
						if (($changes['status']['from'] ?? '') !== ($changes['status']['to'] ?? '')) { $perClient[$id]['changed'] = true; }
						$record($row, 'STATUT', $author, 'Changement de qualification', [
							$status($changes['status']['from'] ?? ''), $status($changes['status']['to'] ?? ''),
						]);
					}
					if (isset($changes['callback_at'])) {
						$old = $changes['callback_at']['from'] ?? null;
						$next = $changes['callback_at']['to'] ?? null;
						$record($row, 'RAPPEL', $author, $next ? ($old ? 'Rappel reprogrammé' : 'Rappel planifié') : 'Rappel retiré',
							[$date($old), $date($next), '', $date($next)]);
					}
					if (array_diff_key($changes, ['status'=>true, 'callback_at'=>true])) {
						$record($row, 'EDIT', $author, 'Fiche modifiée');
					}
					break;
				case 'assign':
					$order = [(int)$row['created_at'], (int)$row['id']];
					if ($order > ($perClient[$id]['assignment']['order'] ?? [])) {
						$perClient[$id]['assignment'] = ['order' => $order, 'to' => $body['to'] ?? null, 'author' => $author];
					}
					$record($row, 'ASSIGN', $author, 'Affectation', [$name($body['from'] ?? null), $name($body['to'] ?? null)]);
					break;
				case 'appointment':
					$state = ['open'=>'Prévu', 'done'=>'Terminé', 'cancelled'=>'Annulé'];
					$record($row, 'RDV', $author, 'Rendez-vous', ['', $state[$body['state'] ?? ''] ?? '', '', $date($body['starts_at'] ?? null)]);
					break;
				case 'sms':
					$record($row, 'SMS', $author, 'SMS', ['', !empty($body['ok']) ? 'Envoyé' : 'Échec']);
					break;
				case 'note':
					$record($row, 'NOTE', $author, 'Note CRM', ['', '', '', '', $coordinates ? (string)($body['note'] ?? '') : '']);
					break;
				case 'archive':
					$record($row, 'ARCHIVE', $author, !empty($body['archived']) ? 'Fiche archivée' : 'Fiche réactivée');
					break;
				default:
					$action = ['share'=>'Fiche partagée', 'product'=>'Produit ajouté', 'product_archived'=>'Produit archivé'][$row['kind']] ?? 'Action CRM';
					$record($row, 'ACTION', $author, $action);
			}
		}
		foreach ($quotes as $row) { $record($row, 'DEVIS', $name($row['user_id']), 'Simulation de devis'); }
		foreach ($messages as $row) {
			$record($row, 'WA', $row['direction'] === 'in' ? 'Client' : $name($row['user_id']), 'WhatsApp ' . strtolower($flow($row['direction'])));
		}
		$history = (static function () use ($timeline, $date): \Generator {
			yield ['Réf. CRM', 'Réf. événement', 'Date et heure CRM', 'Auteur', 'Action', 'Avant', 'Après / résultat', 'Motif', 'Échéance', 'Note'];
			foreach ($timeline as $entry) {
				$entry[2] = $date($entry[2]);
				yield $entry;
			}
		})();

		$files = new ProspectJourneyRows();
		$files->add(array_merge(['Réf. CRM', 'Client', 'Commercial affecté', 'Qualification actuelle', 'Source', 'Produit', 'Wilaya',
			'Créé le', 'Dernier résultat saisi le', 'Rappel prévu', 'État du rappel', 'Archivé le'], $coordinates ? ['Téléphone', 'E-mail'] : [], ['Nombre d’appels entrants', 'Nombre d’appels sortants', 'Affecté par (dernière affectation documentée)', 'Agents ayant répondu aux appels entrants', 'Changement de statut observé']));
		$callbackStatuses = Statuses::callbackKeys();
		foreach ($prospects as $id => $p) {
			$due = (int)$p['callback_at'];
			$active = !$p['archived_at'] && $due > 0 && in_array($p['status'], $callbackStatuses, true);
			$late = $active && $due < $now;
			if ($late) { $collect($p['assigned_to'], 'late'); }
			$stats = $perClient[$id] ?? [];
			$assignment = $stats['assignment'] ?? [];
			$assignedBy = $p['assigned_to'] && ($assignment['to'] ?? null) === $p['assigned_to'] ? $assignment['author'] : '';
			$files->add(array_merge([$id, trim($p['firstname'] . ' ' . $p['lastname']), $name($p['assigned_to']), $status($p['status']),
				ClientActivity::sourceOf($p), $p['c2'], $p['c5'], $date($p['created_at']), $date($p['last_call_at']), $date($due),
				$active ? ($late ? 'En retard' : 'Prévu') : '', $date($p['archived_at'])], $coordinates ? [$p['phone'], $p['email']] : [],
				[count($stats['inbound'] ?? []), count($stats['outbound'] ?? []), $assignedBy, implode(', ', $stats['responders'] ?? []),
					!empty($stats['changed']) ? 'Oui' : 'Aucun changement documenté']));
		}

		$totals = [
			['Période (bornes incluses)', $range['from'], $range['to']],
			['Fuseau des événements CRM', $zone->getName()],
			['État des fiches et rappels au', $date($now)],
			['Rapprochement des résultats', 'Même fiche et même agent, selon la proximité des horodatages dans l’historique des appels.'],
			['Appels aboutis', 'Appels répondus par un agent avec un temps de conversation positif.'],
			['Fiches traitées', 'Fiches distinctes avec un résultat saisi dans la période, par auteur.'],
			['Rappels en retard', 'Rappels actuellement en retard parmi les fiches de cet export, par titulaire.'],
			[],
			['Commercial / agent', 'Appels Yeastar', 'Appels aboutis', 'Résultats saisis', 'Fiches traitées', 'Rappels en retard'],
		];
		uksort($summary, static fn($a, $b) => strnatcasecmp($name($a), $name($b)) ?: strcmp((string)$a, (string)$b));
		foreach ($summary as $uid => $s) {
			$totals[] = [$name($uid) ?: 'Sans agent ou titulaire', $s['calls'] ?? 0, $s['answered'] ?? 0,
				$s['results'] ?? 0, count($s['fiches'] ?? []), $s['late'] ?? 0];
		}
		return ['Synthèse' => $totals, 'Fiches clients' => $files, 'Tentatives d’appel' => $phone, 'Chronologie et rappels' => $history];
	}
}
