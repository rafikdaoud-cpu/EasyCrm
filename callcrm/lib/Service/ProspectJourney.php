<?php
namespace OCA\CallCrm\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\IUserManager;

class ProspectJourney {
	public function __construct(private IDBConnection $db, private IUserManager $users, private YeastarRecordings $yeastar) {}

	public function sheets(Access $access, array $range, \DateTimeZone $zone, int $now, bool $archives): array {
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

		$q = $this->db->getQueryBuilder();
		$q->select('x.id', 'w.prospect_id', 'x.created_at', 'x.user_id', 'x.direction', 'x.status')
			->from('callcrm_wa_msg', 'x')
			->innerJoin('x', 'callcrm_wa_conv', 'w', $q->expr()->eq('w.id', 'x.conv_id'))
			->innerJoin('w', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'w.prospect_id'));
		$scope($q);
		$this->between($q, 'x.created_at', $range['start'], $range['end']);
		$messages = $this->bufferActivity($q, $idsSeen);

		$q = $this->db->getQueryBuilder();
		$q->select('r.id', 'r.prospect_id', 'r.user_id', 'r.direction', 'r.call_status', 'r.started_at',
			'r.created_at', 'r.talk_duration', ...($coordinates ? ['r.phone'] : []))->from('callcrm_pbx_recordings', 'r')
			->leftJoin('r', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'r.prospect_id'));
		$scope($q, 'r.prospect_id');
		$this->between($q, 'r.started_at', $range['from'] . ' 00:00:00',
			(new \DateTimeImmutable('@' . $range['end']))->setTimezone($zone)->format('Y-m-d H:i:s'));
		$q->orderBy('r.started_at', 'ASC')->addOrderBy('r.id', 'ASC');
		$calls = $this->yeastar->enrichHistory($q->executeQuery()->fetchAll(), false, false);
		foreach ($calls as $row) {
			if (!empty($row['prospect_id'])) { $idsSeen[(int)$row['prospect_id']] = true; }
		}
		$prospects = $this->prospects(array_keys($idsSeen), $scope, $range, $coordinates);

		return $this->format($prospects, $calls, $results, $events, $quotes, $messages, $range, $zone, $now, $coordinates, $own === null ? $owners : [$own]);
	}

	private function between(IQueryBuilder $q, string $column, int|string $from, int|string $until): void {
		$type = is_int($from) ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_STR;
		$q->andWhere($q->expr()->gte($column, $q->createNamedParameter($from, $type)))
			->andWhere($q->expr()->lt($column, $q->createNamedParameter($until, $type)));
	}

	/** Keep raw event payloads off the PHP heap while the snapshot and other sources are read. */
	private function bufferActivity(IQueryBuilder $query, array &$idsSeen): \Generator {
		$file = new \SplTempFileObject(262144);
		$last = 0;
		$query->andWhere($query->expr()->gt('x.id', ':journeyCursor'))->orderBy('x.id', 'ASC')->setMaxResults(500);
		do {
			$query->setParameter('journeyCursor', $last, IQueryBuilder::PARAM_INT);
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
		$q = $this->db->getQueryBuilder();
		$q->select('x.id', 'x.prospect_id', 'x.user_id', 'x.created_at', ...$columns)->from($table, 'x')
			->innerJoin('x', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'x.prospect_id'));
		$scope($q);
		$this->between($q, 'x.created_at', $range['start'], $range['end']);
		if ($action !== null) { $q->andWhere($q->expr()->eq('x.action', $q->createNamedParameter($action))); }
		return $this->bufferActivity($q, $idsSeen);
	}

	private function prospects(array $ids, callable $scope, array $range, bool $coordinates): array {
		$query = function () use ($scope, $coordinates): IQueryBuilder {
			$q = $this->db->getQueryBuilder();
			$q->select('p.id', 'p.firstname', 'p.lastname', 'p.assigned_to', 'p.status', 'p.source', 'p.c2', 'p.c5',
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
		$q->andWhere($e->orX($inPeriod('p.created_at'), $inPeriod('p.callback_at')));
		foreach ($q->executeQuery()->fetchAll() as $row) { $rows[(int)$row['id']] = $row; }
		ksort($rows, SORT_NUMERIC);
		return $rows;
	}

	private function format(array $prospects, array $calls, iterable $results, iterable $events, iterable $quotes, iterable $messages,
		array $range, \DateTimeZone $zone, int $now, bool $coordinates, ?array $actors): array {
		$labels = Statuses::labels();
		$status = static fn($key) => $labels[$key ?? ''] ?? ($key ?? '');
		$date = static fn($ts) => $ts ? (new \DateTimeImmutable('@' . (int)$ts))->setTimezone($zone)->format('d/m/Y H:i:s') : '';
		$names = [];
		$name = function ($uid) use (&$names): string {
			return match ($uid) {
				null, '' => '', 'auto', 'chatbot' => 'Robot WhatsApp', 'app' => 'Application WhatsApp',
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

		$files = [array_merge(['Réf. CRM', 'Client', 'Commercial affecté', 'Qualification actuelle', 'Source', 'Produit', 'Wilaya',
			'Créé le', 'Dernier résultat saisi le', 'Rappel prévu', 'État du rappel', 'Archivé le'], $coordinates ? ['Téléphone', 'E-mail'] : [])];
		$callbackStatuses = Statuses::callbackKeys();
		foreach ($prospects as $id => $p) {
			$due = (int)$p['callback_at'];
			$active = !$p['archived_at'] && $due > 0 && in_array($p['status'], $callbackStatuses, true);
			$late = $active && $due < $now;
			if ($late) { $collect($p['assigned_to'], 'late'); }
			$files[] = array_merge([$id, trim($p['firstname'] . ' ' . $p['lastname']), $name($p['assigned_to']), $status($p['status']),
				$p['source'], $p['c2'], $p['c5'], $date($p['created_at']), $date($p['last_call_at']), $date($due),
				$active ? ($late ? 'En retard' : 'Prévu') : '', $date($p['archived_at'])], $coordinates ? [$p['phone'], $p['email']] : []);
		}

		$phone = [array_merge(['Réf. appel Yeastar', 'Réf. CRM', 'Rattachement', 'Début (heure Yeastar)', 'Agent', 'Sens',
			'Issue Yeastar', 'Conversation (s)', 'Résultat CRM rapproché', 'Motif'], $coordinates ? ['Numéro'] : [])];
		foreach ($calls as $call) {
			$id = (int)$call['prospect_id'];
			// Une fiche devenue inaccessible entre deux requêtes ne figure sur aucune feuille.
			if ($id && !isset($prospects[$id])) { continue; }
			$agent = $call['user_id'];
			$collect($agent, 'calls');
			$answered = $call['call_status'] === 'ANSWERED' && (int)$call['talk_duration'] > 0 && (string)$agent !== '';
			if ($answered) { $collect($agent, 'answered'); }
			$phone[] = array_merge([(int)$call['id'], $id ?: '', $id ? 'Fiche liée' : 'Sans fiche liée', $call['started_at'],
				$name($agent) ?: 'Sans agent', $flow($call['direction']), $call['call_status'], (int)$call['talk_duration'],
				$status($call['result']), $call['reason']], $coordinates ? [$call['phone']] : []);
		}

		$timeline = [];
		$record = static function (array $row, string $origin, string $author, string $action, array $detail = []) use (&$timeline, $prospects): void {
			$id = (int)$row['prospect_id'];
			if (!isset($prospects[$id])) { return; }
			$timestamp = (int)$row['created_at'];
			$key = $origin . '-' . $row['id'];
			$timeline[] = [$id, $key, $timestamp, $author, $action, ...array_pad($detail, 5, '')];
		};
		foreach ($results as $row) {
			$id = (int)$row['prospect_id'];
			if (!isset($prospects[$id])) { continue; }
			$collect($row['user_id'], 'results');
			$collect($row['user_id'], 'fiches', $id);
			$record($row, 'CRM', $name($row['user_id']), 'Résultat saisi', [
				'', $status($row['result']), (string)$row['reason'], $date($row['callback_at']), $row['note'] ?? '',
			]);
		}
		foreach ($events as $row) {
			$author = $name($row['user_id']);
			$body = (array)json_decode((string)$row['body'], true);
			switch ($row['kind']) {
				case 'edit':
					$changes = $body['changes'] ?? [];
					if (isset($changes['status'])) {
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
		usort($timeline, static fn($a, $b) => ($a[2] <=> $b[2]) ?: strcmp($a[1], $b[1]));
		foreach ($timeline as &$entry) { $entry[2] = $date($entry[2]); }
		unset($entry);
		array_unshift($timeline, ['Réf. CRM', 'Réf. événement', 'Date et heure CRM', 'Auteur', 'Action', 'Avant', 'Après / résultat', 'Motif', 'Échéance', 'Note']);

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
		return ['Synthèse' => $totals, 'Fiches clients' => $files, 'Tentatives d’appel' => $phone, 'Chronologie et rappels' => $timeline];
	}
}
