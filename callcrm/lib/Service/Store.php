<?php
namespace OCA\CallCrm\Service;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
class Store {
	public const RESULTS = ['interesse', 'injoignable', 'rappel', 'pas_interesse', 'non_eligible', 'faux_numero'];
	public function __construct(private IDBConnection $db) {}

	public function hasSharedAccess(int $id, string $uid): bool {
		$q = $this->db->getQueryBuilder();
		$q->select('prospect_id')->from('callcrm_shared_clients')
			->where($q->expr()->eq('prospect_id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->eq('grantee', $q->createNamedParameter($uid)));
		return (bool)$q->executeQuery()->fetchOne();
	}

	public function grantSharedAccess(int $id, string $uid, string $call): void {
		if ($uid === '' || $this->hasSharedAccess($id, $uid)) return;
		$this->db->beginTransaction();
		try {
			$q = $this->db->getQueryBuilder();
			$q->insert('callcrm_shared_clients')
				->setValue('prospect_id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT))
				->setValue('grantee', $q->createNamedParameter($uid))->executeStatement();
			$this->clientEvent($id, $uid, 'share', ['call_id' => $call]);
			$this->db->commit();
		} catch (\Throwable $error) {
			$this->db->rollBack();
			// A concurrent webhook may have recorded the same grant and its audit entry.
			if (!$this->hasSharedAccess($id, $uid)) throw $error;
		}
	}

	/** Date du premier appel décroché qui a ouvert l'accès à ces dossiers de collègues (prospect_id => horodatage). */
	public function sharedSince(string $uid, array $ids): array {
		if (!$ids) return [];
		$out = [];
		foreach (array_chunk($ids, 1000) as $part) {
			$q = $this->db->getQueryBuilder();
			$q->select('prospect_id')->selectAlias($q->func()->min('created_at'), 'at')->from('callcrm_client_events')
				->where($q->expr()->in('prospect_id', $q->createNamedParameter($part, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($q->expr()->eq('kind', $q->createNamedParameter('share')))->andWhere($q->expr()->eq('user_id', $q->createNamedParameter($uid)))->groupBy('prospect_id');
			foreach ($q->executeQuery()->fetchAll() as $r) { $out[(int)$r['prospect_id']] = (int)$r['at']; }
		}
		return $out;
	}

	public static function includeSharedClients(IQueryBuilder $q, string $uid): void {
		$user = $q->createNamedParameter($uid);
		$q->leftJoin('p', 'callcrm_shared_clients', 'shared',
			$q->expr()->andX($q->expr()->eq('shared.prospect_id', 'p.id'), $q->expr()->eq('shared.grantee', $user)));
		$q->andWhere($q->expr()->orX($q->expr()->eq('p.assigned_to', $q->createNamedParameter($uid)),
			$q->expr()->isNotNull('shared.grantee')));
	}

	private function where(IQueryBuilder $qb, ?string $uid, array $f): void {
		if ($uid !== null && !empty($f['shared'])) {
			self::includeSharedClients($qb, $uid);
			// Dossiers de collègues seulement (appel entrant décroché), sans les siens.
			if ($f['shared'] === 'only') { $qb->andWhere($qb->expr()->orX($qb->expr()->isNull('p.assigned_to'), $qb->expr()->neq('p.assigned_to', $qb->createNamedParameter($uid)))); }
		}
		elseif ($uid !== null) { $qb->andWhere($qb->expr()->eq('assigned_to', $qb->createNamedParameter($uid))); }
		$qb->andWhere(!empty($f['archived'])?$qb->expr()->isNotNull('p.archived_at'):$qb->expr()->isNull('p.archived_at'));
		TeamScope::prospects($qb);
		if (!empty($f['status'])) { $qb->andWhere($qb->expr()->eq('status', $qb->createNamedParameter($f['status']))); }
		if (!empty($f['assigned'])) { $qb->andWhere($qb->expr()->eq('assigned_to', $qb->createNamedParameter($f['assigned']))); }
		if (($f['attrib'] ?? '') === 'no') { $qb->andWhere($qb->expr()->orX($qb->expr()->isNull('assigned_to'), $qb->expr()->eq('assigned_to', $qb->createNamedParameter('')))); }
		if (($f['attrib'] ?? '') === 'released') {
			// Non assigné aujourd'hui, et l'historique de la fiche (tenu depuis le 03/11/2026) montre un retrait d'un commercial.
			$qb->andWhere($qb->expr()->orX($qb->expr()->isNull('assigned_to'), $qb->expr()->eq('assigned_to', $qb->createNamedParameter(''))));
			$qb->andWhere('id IN (SELECT prospect_id FROM *PREFIX*callcrm_client_events WHERE kind = ' . $qb->createNamedParameter('assign')
				. ' AND body LIKE ' . $qb->createNamedParameter('%"to":null%') . ' AND body NOT LIKE ' . $qb->createNamedParameter('{"from":null%') . ')');
		}
		elseif (($f['attrib'] ?? '') === 'yes') { $qb->andWhere($qb->expr()->isNotNull('assigned_to'), $qb->expr()->neq('assigned_to', $qb->createNamedParameter(''))); }
		foreach (['wilaya'=>'c5','emploi'=>'c3'] as $key=>$column) {
			if (!empty($f[$key])) $qb->andWhere($qb->expr()->in($column, $qb->createNamedParameter($f[$key], IQueryBuilder::PARAM_STR_ARRAY)));
		}
		if (!empty($f['cat'])) { $qb->andWhere($qb->expr()->in('c2', $qb->createNamedParameter((array)$f['cat'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (!empty($f['src'])) { $qb->andWhere($qb->expr()->in('source', $qb->createNamedParameter((array)$f['src'], IQueryBuilder::PARAM_STR_ARRAY))); }
		// Contenu : fiches avec pièces jointes (hors pièces refusées) et/ou messages WhatsApp reçus ; les deux cochés = l'un ou l'autre.
		$has = [];
		if (in_array('pj', (array)($f['has'] ?? []), true)) $has[] = "EXISTS (SELECT 1 FROM *PREFIX*callcrm_documents d WHERE d.prospect_id = p.id AND d.state <> 'failed')";
		if (in_array('wa', (array)($f['has'] ?? []), true)) $has[] = 'EXISTS (SELECT 1 FROM *PREFIX*callcrm_wa_conv wc WHERE wc.prospect_id = p.id AND wc.last_in_at IS NOT NULL)';
		if ($has) { $qb->andWhere('(' . implode(' OR ', $has) . ')'); }
		if (isset($f['users']) && is_array($f['users'])) { $qb->andWhere($qb->expr()->in('assigned_to', $qb->createNamedParameter($f['users'] ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (!empty($f['rappels']) || ($f['recall'] ?? '') === 'scheduled') {
			$qb->andWhere($qb->expr()->gt('callback_at',$qb->createNamedParameter(0,IQueryBuilder::PARAM_INT)));
			$qb->andWhere($qb->expr()->in('status', $qb->createNamedParameter(\OCA\CallCrm\Service\Statuses::callbackKeys() ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY)));
		}
		$recall = $f['recall'] ?? '';
		if ($recall === 'none') $qb->andWhere($qb->expr()->orX($qb->expr()->isNull('callback_at'),$qb->expr()->eq('callback_at',$qb->createNamedParameter(0))));
		if ($recall === 'late') {
			$qb->andWhere($qb->expr()->gt('callback_at',$qb->createNamedParameter(0)));
			$qb->andWhere($qb->expr()->lt('callback_at',$qb->createNamedParameter(time())));
		}
		if ($recall === 'future') $qb->andWhere($qb->expr()->gte('callback_at',$qb->createNamedParameter(time())));
		foreach (['follow'=>['last_call_at','done','pending',0],'product_state'=>['c2','yes','no','']] as $key=>[$column,$present,$missing,$empty]) {
			$mode = $f[$key] ?? '';
			if ($mode === $present) $qb->andWhere($qb->expr()->neq($column,$qb->createNamedParameter($empty)));
			if ($mode === $missing) $qb->andWhere($qb->expr()->orX($qb->expr()->isNull($column),$qb->expr()->eq($column,$qb->createNamedParameter($empty))));
		}
		$reason = $f['response_reason'] ?? '';
		if ($reason !== '') {
			$column = $qb->createFunction(self::RESPONSE_REASON_SQL);
			$qb->andWhere(match ($reason) {
				'any' => $qb->expr()->isNotNull($column),
				'none' => $qb->expr()->isNull($column),
				default => $qb->expr()->eq($column, $qb->createNamedParameter(substr($reason, 2))),
			});
		}
		foreach (['reg' => 'created_at', 'proc' => 'last_call_at', 'cb' => 'callback_at'] as $k => $col) {
			if (!empty($f[$k . '_from'])) { $qb->andWhere($qb->expr()->gte($col, $qb->createNamedParameter((int)$f[$k . '_from'], IQueryBuilder::PARAM_INT))); }
			if (!empty($f[$k . '_to'])) { $qb->andWhere($qb->expr()->lt($col, $qb->createNamedParameter((int)$f[$k . '_to'], IQueryBuilder::PARAM_INT))); }
		}
		if (!empty($f['q'])) {
			$l = '%' . $this->db->escapeLikeParameter($f['q']) . '%';
			$or = $qb->expr()->orX();
			foreach (empty($f['nophone']) ? ['lastname', 'firstname', 'email', 'phone', 'remarque', 'last_note'] : ['lastname', 'firstname', 'email'] as $c) { $or->add($qb->expr()->iLike($c, $qb->createNamedParameter($l))); }
			$qb->andWhere($or);
		}
		if (!empty($f['assistant_client'])) {
			foreach (preg_split('/\s+/u', $f['assistant_client'], -1, PREG_SPLIT_NO_EMPTY) as $term) {
				$or = $qb->expr()->orX();
				foreach (empty($f['nophone']) ? ['firstname', 'lastname', 'phone'] : ['firstname', 'lastname'] as $column) {
					$or->add($qb->expr()->iLike($column, $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($term) . '%')));
				}
				$qb->andWhere($or);
			}
		}
	}
	/** Dernière modification : inscription, dernier appel consigné ou dernier événement de la fiche (note, modification, attribution…). */
	private const MODIFIED_SQL = 'GREATEST(p.created_at, COALESCE(p.last_call_at, 0), COALESCE((SELECT MAX(e.created_at) FROM *PREFIX*callcrm_client_events e WHERE e.prospect_id = p.id), 0))';
	/** Ajoute modified_at et handled_by (auteur du dernier appel consigné) aux lignes d'une page de la liste. */
	public function withActivity(array $rows): array {
		$ids = array_map(fn($r) => (int)$r['id'], $rows);
		if (!$ids) return $rows;
		if (count($ids) > 1000) return array_merge(...array_map(fn($part) => $this->withActivity($part), array_chunk($rows, 1000))); // limite de Nextcloud : 1 000 valeurs par requête
		$q = $this->db->getQueryBuilder();
		$q->select('prospect_id')->selectAlias($q->func()->max('created_at'), 'at')->from('callcrm_client_events')
			->where($q->expr()->in('prospect_id', $q->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)))->groupBy('prospect_id');
		$events = array_column($q->executeQuery()->fetchAll(), 'at', 'prospect_id');
		$q = $this->db->getQueryBuilder();
		$q->select('prospect_id', 'user_id', 'result', 'reason', 'created_at', 'id')->from('callcrm_calls')
			->where($q->expr()->in('prospect_id', $q->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)))->orderBy('created_at', 'ASC')->addOrderBy('id', 'ASC');
		$latest = array_column($q->executeQuery()->fetchAll(), null, 'prospect_id'); // le dernier appel l'emporte
		$q = $this->db->getQueryBuilder();
		$q->select('prospect_id', 'user_id', 'created_at')->from('callcrm_client_events')
			->where($q->expr()->in('prospect_id', $q->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($q->expr()->eq('kind', $q->createNamedParameter('edit')))->andWhere($q->expr()->like('body', $q->createNamedParameter('%"status":%')))
			->orderBy('created_at', 'ASC')->addOrderBy('id', 'ASC');
		$classed = array_column($q->executeQuery()->fetchAll(), null, 'prospect_id'); // dernier changement de statut (robot, validation…)
		foreach ($rows as &$r) {
			$id = (int)$r['id'];
			$r['modified_at'] = max((int)$r['created_at'], (int)($r['last_call_at'] ?? 0), (int)($events[$id] ?? 0));
			$byStatus = isset($classed[$id]) && (int)$classed[$id]['created_at'] > (int)($latest[$id]['created_at'] ?? 0);
			$r['handled_by'] = $byStatus ? $classed[$id]['user_id'] : ($latest[$id]['user_id'] ?? null);
			$r['response_reason'] = ($latest[$id]['result'] ?? null) === $r['status'] ? $latest[$id]['reason'] : null;
			$r['status_at'] = ($byStatus ? (int)$classed[$id]['created_at'] : (int)($latest[$id]['created_at'] ?? 0)) ?: (int)$r['created_at']; // date où le statut actuel a été posé
		}
		return $rows;
	}
	// Motif du dernier classement ; vide si le statut a été changé depuis (qualité, changement en masse).
	private const RESPONSE_REASON_SQL = "(SELECT CASE WHEN c.result = p.status THEN NULLIF(c.reason, '') END FROM *PREFIX*callcrm_calls c WHERE c.prospect_id = p.id ORDER BY c.created_at DESC, c.id DESC LIMIT 1)";
	// « Traité par » : l'auteur du dernier classement, appel ou changement de statut (robot WhatsApp compris).
	private const STATUS_EVENT_SQL = "FROM *PREFIX*callcrm_client_events e WHERE e.prospect_id = p.id AND e.kind = 'edit' AND e.body LIKE '%\"status\":%'";
	private const HANDLED_BY_SQL = "(CASE WHEN COALESCE((SELECT MAX(e.created_at) " . self::STATUS_EVENT_SQL . "), 0) > COALESCE((SELECT MAX(c.created_at) FROM *PREFIX*callcrm_calls c WHERE c.prospect_id = p.id), 0)"
		. " THEN (SELECT e.user_id " . self::STATUS_EVENT_SQL . " ORDER BY e.created_at DESC, e.id DESC LIMIT 1)"
		. " ELSE (SELECT c.user_id FROM *PREFIX*callcrm_calls c WHERE c.prospect_id = p.id ORDER BY c.created_at DESC, c.id DESC LIMIT 1) END)";
	private const ASSIGNED_AT_SQL = "(SELECT MAX(e.created_at) FROM *PREFIX*callcrm_client_events e WHERE e.prospect_id = p.id AND e.kind = 'assign')";
	public function prospectSortUserIds(?string $uid, array $filters): array {
		$qb = $this->db->getQueryBuilder();
		$column = ($filters['sort'] ?? '') === 'traitepar' ? self::HANDLED_BY_SQL : 'p.assigned_to';
		$qb->selectAlias($qb->createFunction($column), 'sort_user')->distinct()->from('callcrm_prospects', 'p');
		$this->where($qb, $uid, $filters);
		$qb->andWhere($qb->expr()->neq($qb->createFunction($column), $qb->createNamedParameter('')))
			->orderBy('sort_user', 'ASC');
		return array_column($qb->executeQuery()->fetchAll(), 'sort_user');
	}

	public function search(?string $uid, array $f, int $limit, int $off): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('p.*')->from('callcrm_prospects', 'p');
		// Dernière affectation (chronologie) : qui l'a faite et quand.
		$qb->selectAlias($qb->createFunction("(SELECT e.user_id FROM *PREFIX*callcrm_client_events e WHERE e.prospect_id = p.id AND e.kind = 'assign' ORDER BY e.created_at DESC, e.id DESC LIMIT 1)"), 'assigned_by');
		$qb->selectAlias($qb->createFunction(self::ASSIGNED_AT_SQL), 'assigned_at');
		$this->where($qb, $uid, $f);
		$cols = ['nom' => 'lastname', 'date' => 'created_at', 'statut' => 'status', 'wilaya' => 'c5', 'categorie' => 'c2', 'source' => 'source', 'appel' => 'last_call_at', 'rappel' => 'callback_at'];
		if (in_array($f['sort'] ?? '', ['titulaire','traitepar'], true)) {
			$owners = $f['owner_order'] ?? [];
			if ($owners) {
				$rank = 'CASE ' . ($f['sort'] === 'traitepar' ? self::HANDLED_BY_SQL : 'p.assigned_to');
				foreach ($owners as $index => $owner) {
					$rank .= ' WHEN ' . $qb->createNamedParameter((string)$owner) . ' THEN ' . $index;
				}
				$qb->orderBy($qb->createFunction($rank . ' ELSE ' . count($owners) . ' END'), 'ASC')->addOrderBy('p.id', 'DESC');
			} else {
				$qb->orderBy('p.id', 'DESC');
			}
		} elseif (($f['sort'] ?? '') === 'assigne') {
			$qb->orderBy($qb->createFunction(self::ASSIGNED_AT_SQL), ($f['dir'] ?? '') === 'desc' ? 'DESC' : 'ASC')->addOrderBy('id', 'DESC');
		} elseif (($f['sort'] ?? '') === 'assignepar') {
			$qb->orderBy($qb->createFunction("(SELECT e.user_id FROM *PREFIX*callcrm_client_events e WHERE e.prospect_id = p.id AND e.kind = 'assign' ORDER BY e.created_at DESC, e.id DESC LIMIT 1)"), ($f['dir'] ?? '') === 'desc' ? 'DESC' : 'ASC')->addOrderBy('id', 'DESC');
		} elseif (($f['sort'] ?? '') === 'motif') {
			$qb->selectAlias($qb->createFunction(self::RESPONSE_REASON_SQL), 'sort_reason');
			$qb->orderBy($qb->createFunction('CASE WHEN ' . self::RESPONSE_REASON_SQL . ' IS NULL THEN 1 ELSE 0 END'), 'ASC')
				->addOrderBy('sort_reason', ($f['dir'] ?? '') === 'desc' ? 'DESC' : 'ASC')->addOrderBy('p.id', 'DESC');
		} elseif (($f['sort'] ?? '') === 'modif') {
			$qb->orderBy($qb->createFunction(self::MODIFIED_SQL), ($f['dir'] ?? '') === 'desc' ? 'DESC' : 'ASC')->addOrderBy('id', 'DESC');
		} elseif (!empty($f['sort']) && isset($cols[$f['sort']])) {
			$qb->orderBy($cols[$f['sort']], ($f['dir'] ?? '') === 'desc' ? 'DESC' : 'ASC')->addOrderBy('id', 'DESC');
		} elseif (!empty($f['rappels'])) { $qb->orderBy('callback_at', 'ASC'); } else { $qb->orderBy('id', !empty($f['asc']) ? 'ASC' : 'DESC'); }
		$qb->setMaxResults($limit)->setFirstResult($off);
		return $qb->executeQuery()->fetchAll();
	}
	public function count(?string $uid, array $f): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('callcrm_prospects', 'p');
		$this->where($qb, $uid, $f);
		return (int)$qb->executeQuery()->fetchOne();
	}
	public function get(int $id): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_prospects')->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	public function calls(int $id): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_calls')->where($qb->expr()->eq('prospect_id', $qb->createNamedParameter($id)))->orderBy('id', 'DESC');
		return $qb->executeQuery()->fetchAll();
	}
	public function insert(string $table, array $v): int {
		$qb = $this->db->getQueryBuilder();
		$qb->insert($table);
		foreach ($v as $k => $x) { $qb->setValue($k, $qb->createNamedParameter($x)); }
		$qb->executeStatement();
		return (int)$qb->getLastInsertId();
	}
	/** Affectation faite à la création de la fiche (import, saisie, appel, WhatsApp) : tracée comme une affectation, pour « Assigné par / le ». */
	public function assignedAtCreation(int $id, string $actor, ?string $to, string $how): void {
		if ($to !== null && $to !== '') $this->clientEvent($id, $actor, 'assign', ['from' => null, 'to' => $to, 'creation' => $how]);
	}
	private function clientEvent(int $id, string $actor, string $kind, array $body): void {
		$this->insert('callcrm_client_events',['prospect_id'=>$id,'user_id'=>$actor,'kind'=>$kind,'body'=>json_encode($body,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),'created_at'=>time()]);
	}
	/** Archive ou réactive une sélection, sous le périmètre courant et avec son historique. */
	public function setArchived(array $ids, bool $archived, string $actor, ?string $scope): int {
		$this->db->beginTransaction();
		try {
			$count = 0;
			$at = $archived ? time() : null;
			foreach ($ids as $id) {
				$q = $this->db->getQueryBuilder();
				$q->update('callcrm_prospects')->set('archived_at',$q->createNamedParameter($at))
					->where($q->expr()->eq('id',$q->createNamedParameter($id,IQueryBuilder::PARAM_INT)))
					->andWhere($archived?$q->expr()->isNull('archived_at'):$q->expr()->isNotNull('archived_at'));
				if ($scope !== null) $q->andWhere($q->expr()->eq('assigned_to',$q->createNamedParameter($scope)));
				TeamScope::prospects($q);
				if ($q->executeStatement()>0) {
					$count++;
					$this->clientEvent($id,$actor,'archive',['archived'=>$archived]);
				}
			}
			if ($count) $this->audit($actor,$archived?'archive':'restore',null,$count.' dossier(s)');
			$this->db->commit();
			return $count;
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	public function addClientNote(int $id, string $actor, string $note): void {
		$this->clientEvent($id, $actor, 'note', ['note'=>$note, 'added'=>true]);
	}

	private function changedClient(int $id, string $actor, array $old, array $values): void {
		if (array_key_exists('remarque',$values) && (string)($old['remarque']??'')!==(string)$values['remarque']) $this->clientEvent($id,$actor,'note',['note'=>(string)$values['remarque'], 'from'=>$old['remarque']??null]);
		if (array_key_exists('assigned_to',$values) && ($old['assigned_to']??null)!==$values['assigned_to']) $this->clientEvent($id,$actor,'assign',['from'=>$old['assigned_to']??null,'to'=>$values['assigned_to']]);
		$changes = [];
		foreach (array_diff_key($values, array_flip(['remarque', 'assigned_to'])) as $field => $value) {
			if ((string)($old[$field] ?? '') === (string)$value) continue;
			if ($field === 'extra') {
				$before = json_decode((string)($old['extra'] ?? ''), true) ?: [];
				$after = json_decode((string)$value, true) ?: [];
				foreach (array_keys($before + $after) as $key) {
					if (($before[$key] ?? null) !== ($after[$key] ?? null)) {
						$changes[$key] = ['from' => $before[$key] ?? null, 'to' => $after[$key] ?? null];
					}
				}
				continue;
			}
			$changes[$field] = ['from' => $old[$field] ?? null, 'to' => $value];
		}
		if ($changes) $this->clientEvent($id, $actor, 'edit', ['changes' => $changes]);
	}
	public function update(int $id, array $v, ?string $actor=null, ?array $expected=null): void {
		$track = $actor !== null;
		if ($track) $this->db->beginTransaction();
		try {
			$old=$track?$this->get($id):null;
			if ($track && !$old) throw new \OutOfBoundsException('Dossier introuvable.');
			$q=$this->db->getQueryBuilder();$q->update('callcrm_prospects');
			foreach ($v as $k=>$x) $q->set($k,$q->createNamedParameter($x));
			$q->where($q->expr()->eq('id',$q->createNamedParameter($id)));
			if ($expected!==null) {
				foreach (array_unique(array_merge(array_keys($v), ['remarque', 'assigned_to'])) as $field) {
					$previous = $expected[$field] ?? null;
					$q->andWhere($previous === null ? $q->expr()->isNull($field) : $q->expr()->eq($field, $q->createNamedParameter($previous)));
				}
			}
			$changed=$q->executeStatement();
			// MySQL returns zero on an unchanged row; check expectations before treating it as a conflict.
			if ($expected!==null && $changed===0) { $now=$this->get($id);foreach ($v as $column=>$value) { if (!$now || (string)($now[$column]??'')!==(string)$value) throw new \DomainException('La fiche a changé. Rechargez-la avant d’enregistrer.'); } if (!$now || (string)($now['remarque']??'')!==(string)($v['remarque']??$expected['remarque']??'') || ($now['assigned_to']??null)!==($expected['assigned_to']??null)) throw new \DomainException('La fiche a changé. Rechargez-la avant d’enregistrer.'); }
			if ($track) { if ($expected === null || $changed > 0) $this->changedClient($id,$actor,$expected ?? $old,$v);$this->db->commit(); }
		} catch (\Throwable $e) { if ($track) $this->db->rollBack();throw $e; }
	}
	public function delete(int $id): void {
		$this->db->beginTransaction();try {
		$q=$this->db->getQueryBuilder();$q->update('callcrm_documents')->set('prospect_id',$q->createNamedParameter(null))->where($q->expr()->eq('prospect_id',$q->createNamedParameter($id)))->executeStatement();
		$q=$this->db->getQueryBuilder();$q->update('callcrm_pbx_recordings')->set('prospect_id',$q->createNamedParameter(null))->where($q->expr()->eq('prospect_id',$q->createNamedParameter($id)))->executeStatement();
		foreach (['callcrm_shared_clients'=>'prospect_id', 'callcrm_client_events'=>'prospect_id', 'callcrm_appointments'=>'prospect_id', 'callcrm_recordings' => 'prospect_id', 'callcrm_calls' => 'prospect_id', 'callcrm_prospects' => 'id'] as $t => $c) {
			$qb = $this->db->getQueryBuilder();
			$qb->delete($t)->where($qb->expr()->eq($c, $qb->createNamedParameter($id)))->executeStatement();
		}
		$this->db->commit();}catch(\Throwable $e){$this->db->rollBack();throw $e;}
	}
	public function prospectByPhone(string $p): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_prospects')->where($qb->expr()->eq('phone', $qb->createNamedParameter($p)))->setMaxResults(1);
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	/** Dernier appel saisi par ce commercial pour ce prospect, entre 10 min avant et 6 h après le début de l'enregistrement */
	public function nearestCall(string $uid, int $prospectId, int $ts): ?int {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('callcrm_calls')
			->where($qb->expr()->eq('prospect_id', $qb->createNamedParameter($prospectId)))
			->andWhere($qb->expr()->eq('user_id', $qb->createNamedParameter($uid)))
			->andWhere($qb->expr()->gte('created_at', $qb->createNamedParameter($ts - 600, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->lte('created_at', $qb->createNamedParameter($ts + 21600, IQueryBuilder::PARAM_INT)))
			->orderBy('created_at', 'ASC')->setMaxResults(1);
		$r = $qb->executeQuery()->fetch();
		return $r ? (int)$r['id'] : null;
	}
	public function recordingExists(string $uid, string $title, int $size): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('callcrm_recordings')
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($uid)))
			->andWhere($qb->expr()->eq('title', $qb->createNamedParameter($title)))
			->andWhere($qb->expr()->eq('size', $qb->createNamedParameter($size, IQueryBuilder::PARAM_INT)))->setMaxResults(1);
		return (bool)$qb->executeQuery()->fetch();
	}
	public function getRecording(int $id): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_recordings')->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	public function setRecordingFile(int $id, string $file): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('callcrm_recordings')->set('file', $qb->createNamedParameter($file))->where($qb->expr()->eq('id', $qb->createNamedParameter($id)))->executeStatement();
	}
	public function recordingsFor(int $prospectId, ?string $uid): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_recordings')->where($qb->expr()->eq('prospect_id', $qb->createNamedParameter($prospectId)))->orderBy('recorded_at', 'DESC');
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('user_id', $qb->createNamedParameter($uid))); }
		TeamScope::actors($qb);
		return $qb->executeQuery()->fetchAll();
	}
	public function unmatchedRecordings(int $limit): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_recordings')->where($qb->expr()->isNull('prospect_id'))->orderBy('recorded_at', 'DESC')->setMaxResults($limit);
		return $qb->executeQuery()->fetchAll();
	}
	/** Complète une fiche importée si le numéro, l’affectation et le champ vide correspondent encore. */
	public function fillImportedProduct(array $prospect, string $category, string $actor): bool {
		if ($category === '' || trim((string)($prospect['c2'] ?? '')) !== '') return false;
		$id = (int)$prospect['id'];
		$this->db->beginTransaction();
		try {
			$q = $this->db->getQueryBuilder();
			$q->update('callcrm_prospects')->set('c2', $q->createNamedParameter($category))
				->where($q->expr()->eq('id', $q->createNamedParameter($id)))
				->andWhere($q->expr()->eq('phone', $q->createNamedParameter($prospect['phone'])));
			foreach (['c2', 'assigned_to'] as $field) {
				$value = $prospect[$field] ?? null;
				$q->andWhere($value === null ? $q->expr()->isNull($field) : $q->expr()->eq($field, $q->createNamedParameter($value)));
			}
			$updated = $q->executeStatement() > 0;
			if ($updated) $this->changedClient($id, $actor, $prospect, ['c2' => $category]);
			$this->db->commit();
			return $updated;
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	public function phoneExists(string $p): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('callcrm_prospects')->where($qb->expr()->eq('phone', $qb->createNamedParameter($p)))->setMaxResults(1);
		return (bool)$qb->executeQuery()->fetch();
	}
	private function logWhere(IQueryBuilder $qb, ?string $uid, array $f): void {
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($uid))); }
		TeamScope::actors($qb, 'c.user_id');
		if (!empty($f['user'])) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($f['user']))); }
		if (!empty($f['result'])) { $qb->andWhere($qb->expr()->eq('c.result', $qb->createNamedParameter($f['result']))); }
		if (!empty($f['cat'])) { $qb->andWhere($qb->expr()->in('p.c2', $qb->createNamedParameter((array)$f['cat'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (isset($f['users']) && is_array($f['users'])) { $qb->andWhere($qb->expr()->in('c.user_id', $qb->createNamedParameter($f['users'] ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (!empty($f['from'])) { $qb->andWhere($qb->expr()->gte('c.created_at', $qb->createNamedParameter((int)$f['from'], IQueryBuilder::PARAM_INT))); }
		if (!empty($f['to'])) { $qb->andWhere($qb->expr()->lt('c.created_at', $qb->createNamedParameter((int)$f['to'], IQueryBuilder::PARAM_INT))); }
		$q = trim((string)($f['q'] ?? ''));
		if ($q !== '') {
			$l = $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($q) . '%');
			$or = [];
			foreach (empty($f['nophone']) ? ['p.lastname', 'p.firstname', 'p.phone', 'c.note', 'c.user_id'] : ['p.lastname', 'p.firstname', 'c.note', 'c.user_id'] as $col) { $or[] = $qb->expr()->iLike($col, $l); }
			if (!empty($f['qusers'])) { $or[] = $qb->expr()->in('c.user_id', $qb->createNamedParameter($f['qusers'], IQueryBuilder::PARAM_STR_ARRAY)); }
			$qb->andWhere($qb->expr()->orX(...$or));
		}
	}
	private const OUTBOUND_EVIDENCE = ['REQUESTED','ALERT','RING','ANSWER','ANSWERED','BYE'];

	public function verifiedCallDirection(string $uid, int $prospect, string $phone, string $callId, int $at): ?string {
		if ($callId==='' || strlen($callId)>128) return null;
		$q = $this->db->getQueryBuilder();
		$events = $q->select('prospect_id','phone','direction','state')->from('callcrm_pbx_events')
			->where($q->expr()->eq('call_id',$q->createNamedParameter($callId)))
			->andWhere($q->expr()->eq('user_id',$q->createNamedParameter($uid)))
			->andWhere($q->expr()->gte('created_at',$q->createNamedParameter($at-7200,IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->lte('created_at',$q->createNamedParameter($at+30,IQueryBuilder::PARAM_INT)))
			->executeQuery()->fetchAll();
		$numbers = $phone==='' ? [] : YeastarEvents::phoneVariants($phone);
		$directions = [];
		foreach ($events as $event) {
			$sameClient = $event['prospect_id'] ? (int)$event['prospect_id']===$prospect : in_array($event['phone'],$numbers,true);
			if (!$sameClient) continue;
			if ($event['direction']==='inbound' && in_array($event['state'],['ANSWER','ANSWERED'],true)) $directions['inbound']=true;
			if ($event['direction']==='outbound' && in_array($event['state'],self::OUTBOUND_EVIDENCE,true)) $directions['outbound']=true;
		}
		return count($directions)===1 ? array_key_first($directions) : null;
	}

	public function callLog(?string $uid, array $f, int $limit, int $off): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.id', 'c.user_id', 'c.result', 'c.note', 'c.callback_at', 'c.created_at', 'c.prospect_id', 'c.reason', 'c.call_direction', 'p.lastname', 'p.firstname', 'p.phone', 'p.c2')
			->from('callcrm_calls', 'c')->innerJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'));
		$cols = ['date' => 'c.created_at', 'user' => 'c.user_id', 'client' => 'p.lastname', 'phone' => 'p.phone', 'cat' => 'p.c2', 'result' => 'c.result', 'note' => 'c.note', 'direction' => 'c.call_direction',
			'p_phone' => 'p.phone', 'p_email' => 'p.email', 'p_wilaya' => 'p.wilaya', 'p_source' => 'p.source', 'p_product' => 'p.product_category', 'p_status' => 'p.status', 'p_employment' => 'p.employment_type', 'p_salary' => 'p.salary', 'p_owner' => 'p.assigned_to', 'p_created_at' => 'p.created_at', 'p_last_call_at' => 'p.last_call_at', 'p_callback_at' => 'p.callback_at'];
		$dir = ($f['dir'] ?? '') === 'asc' ? 'ASC' : 'DESC';
		if (!empty($f['sort']) && isset($cols[$f['sort']])) { $qb->orderBy($cols[$f['sort']], $dir)->addOrderBy('c.id', 'DESC'); }
		else { $qb->orderBy('c.id', 'DESC'); }
		$qb->setMaxResults($limit)->setFirstResult($off);
		$this->logWhere($qb, $uid, $f);
		return $qb->executeQuery()->fetchAll();
	}
	public function callLogCount(?string $uid, array $f): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('callcrm_calls', 'c')->innerJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'));
		$this->logWhere($qb, $uid, $f);
		return (int)$qb->executeQuery()->fetchOne();
	}
	/** Prospects assignés à quelqu'un qui n'est plus commercial (id, c2, status). */
	public function orphans(array $valid, bool $onlyNew): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'c2', 'status')->from('callcrm_prospects')
			->where($qb->expr()->isNull('archived_at'))->andWhere($qb->expr()->isNotNull('assigned_to'))
			->andWhere($qb->expr()->notIn('assigned_to', $qb->createNamedParameter($valid, IQueryBuilder::PARAM_STR_ARRAY)));
		if ($onlyNew) { $qb->andWhere($qb->expr()->eq('status', $qb->createNamedParameter('nouveau'))); }
		return $qb->orderBy('id', 'ASC')->executeQuery()->fetchAll();
	}
	/** Identifiants des prospects d'un commercial (ou non assignés si $from === '') filtrés par statut, les plus anciens d'abord. */
	public function idsFor(string $from, string $status, int $limit = 0): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('callcrm_prospects');
		if ($from === '') { $qb->where($qb->expr()->isNull('assigned_to')); } else { $qb->where($qb->expr()->eq('assigned_to', $qb->createNamedParameter($from))); }
		$qb->andWhere($qb->expr()->isNull('archived_at'));
		if ($status !== '') { $qb->andWhere($qb->expr()->eq('status', $qb->createNamedParameter($status))); }
		$qb->orderBy('id', 'ASC');
		if ($limit > 0) { $qb->setMaxResults($limit); }
		return array_map('intval', array_column($qb->executeQuery()->fetchAll(), 'id'));
	}
	/** Réassigne une liste de prospects ; retourne le nombre de lignes modifiées. */
	public function reassign(array $ids, ?string $to, ?string $actor=null): int {
		if ($actor!==null) $this->db->beginTransaction();
		try {
			$n=0;
			foreach (array_chunk($ids,500) as $chunk) {
				$old=$actor!==null?$this->assignmentSnapshot($chunk):[];
				$q=$this->db->getQueryBuilder();$q->update('callcrm_prospects')->set('assigned_to',$q->createNamedParameter($to,$to===null?IQueryBuilder::PARAM_NULL:IQueryBuilder::PARAM_STR))
					->where($q->expr()->in('id',$q->createNamedParameter($chunk,IQueryBuilder::PARAM_INT_ARRAY)));
				$n+=$q->executeStatement();
				foreach ($old as $row) $this->changedClient((int)$row['id'],$actor,$row,['assigned_to'=>$to]);
			}
			if ($actor!==null) $this->db->commit();return $n;
		} catch (\Throwable $e) { if ($actor!==null) $this->db->rollBack();throw $e; }
	}
	private function assignmentSnapshot(array $ids): array {
		$q=$this->db->getQueryBuilder();$q->select('id','assigned_to')->from('callcrm_prospects')->where($q->expr()->in('id',$q->createNamedParameter($ids,IQueryBuilder::PARAM_INT_ARRAY)));
		return $q->executeQuery()->fetchAll();
	}
	/** Prospects par statut(s) (vide = tous) et par commercial ('__all' = tous, '' = non assignés, sinon identifiant). */
	public function idsByStatus(array $statuses, string $assigned, int $limit = 0): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('callcrm_prospects')->where($qb->expr()->neq('id', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
		$qb->andWhere($qb->expr()->isNull('archived_at'));
		if ($statuses) { $qb->andWhere($qb->expr()->in('status', $qb->createNamedParameter($statuses, IQueryBuilder::PARAM_STR_ARRAY))); }
		if ($assigned === '') { $qb->andWhere($qb->expr()->isNull('assigned_to')); }
		elseif ($assigned !== '__all') { $qb->andWhere($qb->expr()->eq('assigned_to', $qb->createNamedParameter($assigned))); }
		$qb->orderBy('id', 'ASC');
		if ($limit > 0) { $qb->setMaxResults($limit); }
		return array_map('intval', array_column($qb->executeQuery()->fetchAll(), 'id'));
	}
	/** Change le statut en masse (rappel effacé, compteur de tentatives remis à zéro) ; $assign : false = inchangé, null = non assigné, sinon identifiant. */
	public function setStatus(array $ids, string $status, $assign = false, ?string $actor=null): int {
		if ($actor!==null) $this->db->beginTransaction();
		try {
		$n = 0; $now = time();
		foreach (array_chunk($ids, 500) as $chunk) {
			$old=$actor!==null && $assign!==false?$this->assignmentSnapshot($chunk):[];
			$qb = $this->db->getQueryBuilder();
			$qb->update('callcrm_prospects')->set('status', $qb->createNamedParameter($status))
				->set('callback_at', $qb->createNamedParameter(null, IQueryBuilder::PARAM_NULL))
				->set('reset_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT));
			if ($assign !== false) { $qb->set('assigned_to', $qb->createNamedParameter($assign, $assign === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_STR)); }
			$qb->where($qb->expr()->in('id', $qb->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$n += $qb->executeStatement();
			foreach ($old as $row) $this->changedClient((int)$row['id'],$actor,$row,['assigned_to'=>$assign]);
		}
		if ($actor!==null) $this->db->commit();return $n;
		} catch (\Throwable $e) { if ($actor!==null) $this->db->rollBack();throw $e; }
	}
	/** Nombre d'appels de ce prospect dont le résultat demande un rappel (statuts « avec date de rappel »). */
	public function callbackCalls(int $prospectId): int {
		$keys = \OCA\CallCrm\Service\Statuses::callbackKeys();
		if (!$keys) { return 0; }
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('callcrm_calls')
			->where($qb->expr()->eq('prospect_id', $qb->createNamedParameter($prospectId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('result', $qb->createNamedParameter($keys, IQueryBuilder::PARAM_STR_ARRAY)));
		$ra = (int)($this->get($prospectId)['reset_at'] ?? 0);
		if ($ra > 0) { $qb->andWhere($qb->expr()->gte('created_at', $qb->createNamedParameter($ra, IQueryBuilder::PARAM_INT))); }
		return (int)$qb->executeQuery()->fetchOne();
	}
	/** Journal d'activité (transferts, clôtures automatiques, exports, imports…). */
	public function audit(?string $uid, string $action, ?int $pid = null, string $detail = ''): void {
		try { $this->insert('callcrm_audit', ['created_at' => time(), 'user_id' => $uid, 'action' => $action, 'prospect_id' => $pid, 'detail' => mb_substr($detail, 0, 4000)]); }
		catch (\Throwable $e) { /* le journal ne doit jamais bloquer l'action */ }
	}
	/** Save the estimate and append its text without overwriting a concurrent note edit. */
	public function saveSimulation(int $id, string $uid, array $in, array $result, string $note, ?string $assigned): string {
		$this->db->beginTransaction();
		try {
			$p = $this->get($id);
			if (!$p || $p['assigned_to'] !== $assigned) { throw new \DomainException('Le dossier a changé d’attribution. Rouvrez-le avant d’enregistrer.'); }
			$old = $p['remarque'] ?? null;
			$text = (string)$old . ((string)$old === '' ? '' : "\n\n") . $note;
			$q = $this->db->getQueryBuilder();
			$q->update('callcrm_prospects')->set('remarque', $q->createNamedParameter($text))
				->where($q->expr()->eq('id', $q->createNamedParameter($id)))
				->andWhere($old === null ? $q->expr()->isNull('remarque') : $q->expr()->eq('remarque', $q->createNamedParameter($old)))
				->andWhere($assigned === null ? $q->expr()->isNull('assigned_to') : $q->expr()->eq('assigned_to', $q->createNamedParameter($assigned)));
			if ($q->executeStatement() !== 1) { throw new \DomainException('La note a été modifiée entre-temps. Rouvrez le dossier avant d’enregistrer.'); }
			$this->insert('callcrm_audit', ['created_at'=>time(), 'user_id'=>$uid, 'action'=>'sim', 'prospect_id'=>$id,
				'detail'=>json_encode(['in'=>$in, 'total'=>$result['total'], 'with_wt'=>$result['with_wt'] ?? true, 'monthly'=>array_map(fn($l)=>['months'=>$l['months'], 'furniture'=>$l['furniture'] ?? null, 'worktop'=>$l['worktop'] ?? null, 'total'=>$l['monthly']], $result['loans'] ?? [])], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)]);
			$this->db->commit();
			return $text;
		} catch (\Throwable $e) { $this->db->rollBack(); throw $e; }
	}

	/** Simulations de cuisine enregistrées sur une fiche. */
	public function simsFor(int $pid): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_audit')->where($qb->expr()->eq('action', $qb->createNamedParameter('sim')))
			->andWhere($qb->expr()->eq('prospect_id', $qb->createNamedParameter($pid, IQueryBuilder::PARAM_INT)))->orderBy('id', 'DESC')->setMaxResults(10);
		return $qb->executeQuery()->fetchAll();
	}
	public function auditList(int $limit, int $off, string $action = '', string $sort = 'date', string $dir = 'desc'): array {
		$qb = $this->db->getQueryBuilder();
		$columns = ['date'=>'created_at','user'=>'user_id','action'=>'action','client'=>'prospect_id','detail'=>'detail'];
		$qb->select('*')->from('callcrm_audit')->orderBy($columns[$sort] ?? 'created_at', $dir === 'asc' ? 'ASC' : 'DESC')
			->addOrderBy('id', 'DESC')->setMaxResults($limit)->setFirstResult($off);
		if ($action !== '') { $qb->where($qb->expr()->eq('action', $qb->createNamedParameter($action))); }
		return $qb->executeQuery()->fetchAll();
	}
	public function auditCount(string $action = ''): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('callcrm_audit');
		if ($action !== '') { $qb->where($qb->expr()->eq('action', $qb->createNamedParameter($action))); }
		return (int)$qb->executeQuery()->fetchOne();
	}

	public function importAuditList(int $from, int $until, string $type, int $limit, int $offset): array {
		$qb = $this->db->getQueryBuilder();
		$expr = $qb->expr();
		$actions = ImportReport::ACTIONS[$type];
		if ($type === 'google') $actions[] = 'import'; // anciennes traces Google écrites par le cron
		$qb->select('id', 'created_at', 'user_id', 'action', 'detail')->from('callcrm_audit')
			->where($expr->in('action', $qb->createNamedParameter($actions, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($expr->gte('created_at', $qb->createNamedParameter($from, IQueryBuilder::PARAM_INT)))
			->andWhere($expr->lt('created_at', $qb->createNamedParameter($until, IQueryBuilder::PARAM_INT)));
		if ($type === 'google') {
			$qb->andWhere($expr->orX($expr->isNull('user_id'), $expr->eq('action', $qb->createNamedParameter('import_google_sheet'))));
		} elseif ($type === 'clients') {
			$qb->andWhere($expr->isNotNull('user_id'));
		}
		return $qb->orderBy('created_at', 'DESC')->addOrderBy('id', 'DESC')
			->setFirstResult($offset)->setMaxResults($limit)->executeQuery()->fetchAll();
	}
	/** Rappels dont l'heure est dépassée (statuts « avec date de rappel »). */
	public function overdueCount(?string $uid, int $now): int {
		$keys = \OCA\CallCrm\Service\Statuses::callbackKeys();
		if (!$keys) { return 0; }
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('callcrm_prospects')
			->where($qb->expr()->isNull('archived_at'))->andWhere($qb->expr()->isNotNull('callback_at'))->andWhere($qb->expr()->lt('callback_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('status', $qb->createNamedParameter($keys, IQueryBuilder::PARAM_STR_ARRAY)));
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('assigned_to', $qb->createNamedParameter($uid))); }
		TeamScope::prospects($qb);
		return (int)$qb->executeQuery()->fetchOne();
	}
	/**
	 * Écarte les répétitions : même fiche, même commercial et même résultat enregistrés à nouveau moins d'une minute après.
	 * Seul le dernier enregistrement est compté (le journal les montre tous). La table des appels porte l'alias « c ».
	 */
	public const NO_REPEAT = 'NOT EXISTS (SELECT 1 FROM `*PREFIX*callcrm_calls` r WHERE r.prospect_id = c.prospect_id AND r.user_id = c.user_id AND r.result = c.result AND r.id > c.id AND r.created_at >= c.created_at AND r.created_at < c.created_at + 60)';

	/** Nombre de résultats saisis depuis $since, par commercial (user_id => n). */
	public function callsSince(?string $uid, int $since): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.user_id')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_calls', 'c')->groupBy('c.user_id')
			->where($qb->expr()->gte('c.created_at', $qb->createNamedParameter($since, IQueryBuilder::PARAM_INT)))->andWhere(self::NO_REPEAT);
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($uid))); }
		TeamScope::actors($qb, 'c.user_id');
		$o = []; foreach ($qb->executeQuery()->fetchAll() as $r) { $o[$r['user_id']] = (int)$r['n']; }
		return $o;
	}
	/** Motifs de refus (motif => nombre d'appels) sur la même sélection que le journal. */
	public function reasonCounts(?string $uid, array $f): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.reason')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_calls', 'c')
			->innerJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))
			->groupBy('c.reason')->orderBy('n', 'DESC');
		$this->logWhere($qb, $uid, $f);
		$qb->andWhere(self::NO_REPEAT)->andWhere($qb->expr()->isNotNull('c.reason'))->andWhere($qb->expr()->neq('c.reason', $qb->createNamedParameter('')));
		return $qb->executeQuery()->fetchAll();
	}
	public function unassigned(): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'c2')->from('callcrm_prospects')->where($qb->expr()->isNull('archived_at'))->andWhere($qb->expr()->isNull('assigned_to'))->andWhere($qb->expr()->eq('status', $qb->createNamedParameter('nouveau')))->orderBy('id', 'ASC');
		return $qb->executeQuery()->fetchAll();
	}
	public function statusCounts(?string $uid, array $f = []): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('status')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_prospects', 'p')->groupBy('status');
		$this->where($qb, $uid, $f);
		if (!empty($f['from'])) { $qb->andWhere($qb->expr()->gte('last_call_at', $qb->createNamedParameter((int)$f['from'], IQueryBuilder::PARAM_INT))); }
		if (!empty($f['to'])) { $qb->andWhere($qb->expr()->lt('last_call_at', $qb->createNamedParameter((int)$f['to'], IQueryBuilder::PARAM_INT))); }
		return $qb->executeQuery()->fetchAll();
	}
	/** Dossiers par source, commercial et statut (mêmes filtres que « Dossiers par statut »). */
	public function sourceCounts(?string $uid, array $f = []): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('source', 'assigned_to', 'status')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_prospects', 'p')->groupBy('source', 'assigned_to', 'status');
		$this->where($qb, $uid, $f);
		if (!empty($f['from'])) { $qb->andWhere($qb->expr()->gte('last_call_at', $qb->createNamedParameter((int)$f['from'], IQueryBuilder::PARAM_INT))); }
		if (!empty($f['to'])) { $qb->andWhere($qb->expr()->lt('last_call_at', $qb->createNamedParameter((int)$f['to'], IQueryBuilder::PARAM_INT))); }
		return $qb->executeQuery()->fetchAll();
	}
	public function callCounts(?string $uid, array $f = []): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.user_id', 'c.result')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_calls', 'c')
			->innerJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))->where(self::NO_REPEAT)->groupBy('c.user_id', 'c.result');
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($uid))); }
		TeamScope::actors($qb, 'c.user_id');
		if (!empty($f['user'])) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($f['user']))); }
		if (!empty($f['result'])) { $qb->andWhere($qb->expr()->eq('c.result', $qb->createNamedParameter($f['result']))); }
		if (!empty($f['cat'])) { $qb->andWhere($qb->expr()->in('p.c2', $qb->createNamedParameter((array)$f['cat'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (isset($f['users']) && is_array($f['users'])) { $qb->andWhere($qb->expr()->in('c.user_id', $qb->createNamedParameter($f['users'] ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (!empty($f['from'])) { $qb->andWhere($qb->expr()->gte('c.created_at', $qb->createNamedParameter((int)$f['from'], IQueryBuilder::PARAM_INT))); }
		if (!empty($f['to'])) { $qb->andWhere($qb->expr()->lt('c.created_at', $qb->createNamedParameter((int)$f['to'], IQueryBuilder::PARAM_INT))); }
		return $qb->executeQuery()->fetchAll();
	}
	/** Fiches différentes traitées, par commercial (user_id => n). */
	public function caseCounts(?string $uid, array $f): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.user_id')->selectAlias($qb->createFunction('COUNT(DISTINCT c.prospect_id)'), 'n')->from('callcrm_calls', 'c')
			->innerJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))->groupBy('c.user_id');
		$this->logWhere($qb, $uid, $f);
		$o = []; foreach ($qb->executeQuery()->fetchAll() as $r) { $o[$r['user_id']] = (int)$r['n']; }
		return $o;
	}
	/** Horodatages des résultats saisis (pour le graphique par heure). */
	public function callTimes(?string $uid, array $f): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.created_at')->from('callcrm_calls', 'c')->innerJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))->where(self::NO_REPEAT)->setMaxResults(200000);
		$this->logWhere($qb, $uid, $f);
		return array_map('intval', $qb->executeQuery()->fetchAll(\PDO::FETCH_COLUMN));
	}
	public function callCountsOld(?string $uid): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('user_id', 'result')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_calls')->groupBy('user_id', 'result');
		if ($uid !== null) { $qb->where($qb->expr()->eq('user_id', $qb->createNamedParameter($uid))); }
		return $qb->executeQuery()->fetchAll();
	}
}
