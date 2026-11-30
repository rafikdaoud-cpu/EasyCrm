<?php
namespace OCA\EasyCrm\Service;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
class Store {
	public const RESULTS = ['interesse', 'injoignable', 'rappel', 'pas_interesse', 'non_eligible', 'faux_numero'];
	public function __construct(private IDBConnection $db) {}

	private function where(IQueryBuilder $qb, ?string $uid, array $f): void {
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('assigned_to', $qb->createNamedParameter($uid))); }
		if (!empty($f['status'])) { $qb->andWhere($qb->expr()->eq('status', $qb->createNamedParameter($f['status']))); }
		if (!empty($f['assigned'])) { $qb->andWhere($qb->expr()->eq('assigned_to', $qb->createNamedParameter($f['assigned']))); }
		if (!empty($f['cat'])) { $qb->andWhere($qb->expr()->in('c2', $qb->createNamedParameter((array)$f['cat'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (isset($f['users']) && is_array($f['users'])) { $qb->andWhere($qb->expr()->in('assigned_to', $qb->createNamedParameter($f['users'] ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (!empty($f['rappels'])) {
			$qb->andWhere($qb->expr()->isNotNull('callback_at'));
			$qb->andWhere($qb->expr()->in('status', $qb->createNamedParameter(\OCA\EasyCrm\Service\Statuses::callbackKeys() ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY)));
		}
		foreach (['reg' => 'created_at', 'proc' => 'last_call_at'] as $k => $col) {
			if (!empty($f[$k . '_from'])) { $qb->andWhere($qb->expr()->gte($col, $qb->createNamedParameter((int)$f[$k . '_from'], IQueryBuilder::PARAM_INT))); }
			if (!empty($f[$k . '_to'])) { $qb->andWhere($qb->expr()->lt($col, $qb->createNamedParameter((int)$f[$k . '_to'], IQueryBuilder::PARAM_INT))); }
		}
		if (!empty($f['q'])) {
			$l = '%' . $this->db->escapeLikeParameter($f['q']) . '%';
			$or = $qb->expr()->orX();
			foreach (empty($f['nophone']) ? ['lastname', 'firstname', 'email', 'phone'] : ['lastname', 'firstname', 'email'] as $c) { $or->add($qb->expr()->like($c, $qb->createNamedParameter($l))); }
			$qb->andWhere($or);
		}
	}
	public function search(?string $uid, array $f, int $limit, int $off): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_prospects');
		$this->where($qb, $uid, $f);
		$cols = ['nom' => 'lastname', 'date' => 'created_at', 'statut' => 'status', 'wilaya' => 'c5', 'categorie' => 'c2', 'appel' => 'last_call_at', 'rappel' => 'callback_at'];
		if (!empty($f['sort']) && isset($cols[$f['sort']])) {
			$qb->orderBy($cols[$f['sort']], ($f['dir'] ?? '') === 'desc' ? 'DESC' : 'ASC')->addOrderBy('id', 'DESC');
		} elseif (!empty($f['rappels'])) { $qb->orderBy('callback_at', 'ASC'); } else { $qb->orderBy('id', !empty($f['asc']) ? 'ASC' : 'DESC'); }
		$qb->setMaxResults($limit)->setFirstResult($off);
		return $qb->executeQuery()->fetchAll();
	}
	public function count(?string $uid, array $f): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('easycrm_prospects');
		$this->where($qb, $uid, $f);
		return (int)$qb->executeQuery()->fetchOne();
	}
	public function get(int $id): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_prospects')->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	public function calls(int $id): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_calls')->where($qb->expr()->eq('prospect_id', $qb->createNamedParameter($id)))->orderBy('id', 'DESC');
		return $qb->executeQuery()->fetchAll();
	}
	public function insert(string $table, array $v): int {
		$qb = $this->db->getQueryBuilder();
		$qb->insert($table);
		foreach ($v as $k => $x) { $qb->setValue($k, $qb->createNamedParameter($x)); }
		$qb->executeStatement();
		return (int)$qb->getLastInsertId();
	}
	private function clientEvent(int $id, string $actor, string $kind, array $body): void {
		$this->insert('easycrm_client_events',['prospect_id'=>$id,'user_id'=>$actor,'kind'=>$kind,'body'=>json_encode($body,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR),'created_at'=>time()]);
	}
	private function changedClient(int $id, string $actor, array $old, array $values): void {
		if (array_key_exists('remarque',$values) && (string)($old['remarque']??'')!==(string)$values['remarque']) $this->clientEvent($id,$actor,'note',['note'=>(string)$values['remarque']]);
		if (array_key_exists('assigned_to',$values) && ($old['assigned_to']??null)!==$values['assigned_to']) $this->clientEvent($id,$actor,'assign',['from'=>$old['assigned_to']??null,'to'=>$values['assigned_to']]);
	}
	public function update(int $id, array $v, ?string $actor=null, ?array $expected=null): void {
		$track=$actor!==null && (array_key_exists('remarque',$v)||array_key_exists('assigned_to',$v));
		if ($track) $this->db->beginTransaction();
		try {
			$old=$track?$this->get($id):null;
			if ($track && !$old) throw new \OutOfBoundsException('Dossier introuvable.');
			$q=$this->db->getQueryBuilder();$q->update('easycrm_prospects');
			foreach ($v as $k=>$x) $q->set($k,$q->createNamedParameter($x));
			$q->where($q->expr()->eq('id',$q->createNamedParameter($id)));
			if ($expected!==null) {
				$note=$expected['remarque']??null;$assigned=$expected['assigned_to']??null;
				$q->andWhere($note===null?$q->expr()->isNull('remarque'):$q->expr()->eq('remarque',$q->createNamedParameter($note)));
				$q->andWhere($assigned===null?$q->expr()->isNull('assigned_to'):$q->expr()->eq('assigned_to',$q->createNamedParameter($assigned)));
			}
			$changed=$q->executeStatement();
			// MySQL returns zero on an unchanged row; check expectations before treating it as a conflict.
			if ($expected!==null && $changed===0) { $now=$this->get($id);foreach ($v as $column=>$value) { if (!$now || (string)($now[$column]??'')!==(string)$value) throw new \DomainException('La fiche a changé. Rechargez-la avant d’enregistrer.'); } if (!$now || (string)($now['remarque']??'')!==(string)($v['remarque']??$expected['remarque']??'') || ($now['assigned_to']??null)!==($expected['assigned_to']??null)) throw new \DomainException('La fiche a changé. Rechargez-la avant d’enregistrer.'); }
			if ($track) { $this->changedClient($id,$actor,$old,$v);$this->db->commit(); }
		} catch (\Throwable $e) { if ($track) $this->db->rollBack();throw $e; }
	}
	public function delete(int $id): void {
		$this->db->beginTransaction();try {
		$q=$this->db->getQueryBuilder();$q->update('easycrm_documents')->set('prospect_id',$q->createNamedParameter(null))->where($q->expr()->eq('prospect_id',$q->createNamedParameter($id)))->executeStatement();
		foreach (['easycrm_client_events'=>'prospect_id', 'easycrm_appointments'=>'prospect_id', 'easycrm_recordings' => 'prospect_id', 'easycrm_calls' => 'prospect_id', 'easycrm_prospects' => 'id'] as $t => $c) {
			$qb = $this->db->getQueryBuilder();
			$qb->delete($t)->where($qb->expr()->eq($c, $qb->createNamedParameter($id)))->executeStatement();
		}
		$this->db->commit();}catch(\Throwable $e){$this->db->rollBack();throw $e;}
	}
	/** Retrouve un prospect par les 8 derniers chiffres de son numéro */
	public function prospectByTail(string $digits): ?array {
		$t = substr(preg_replace('/\D+/', '', $digits), -8);
		if (strlen($t) < 6) { return null; }
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_prospects')->where($qb->expr()->like('phone', $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($t))))->setMaxResults(1);
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	public function prospectByPhone(string $p): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_prospects')->where($qb->expr()->eq('phone', $qb->createNamedParameter($p)))->setMaxResults(1);
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	/** Dernier appel saisi par ce commercial pour ce prospect, entre 10 min avant et 6 h après le début de l'enregistrement */
	public function nearestCall(string $uid, int $prospectId, int $ts): ?int {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('easycrm_calls')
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
		$qb->select('id')->from('easycrm_recordings')
			->where($qb->expr()->eq('user_id', $qb->createNamedParameter($uid)))
			->andWhere($qb->expr()->eq('title', $qb->createNamedParameter($title)))
			->andWhere($qb->expr()->eq('size', $qb->createNamedParameter($size, IQueryBuilder::PARAM_INT)))->setMaxResults(1);
		return (bool)$qb->executeQuery()->fetch();
	}
	public function getRecording(int $id): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_recordings')->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	public function setRecordingFile(int $id, string $file): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('easycrm_recordings')->set('file', $qb->createNamedParameter($file))->where($qb->expr()->eq('id', $qb->createNamedParameter($id)))->executeStatement();
	}
	public function recordingsFor(int $prospectId, ?string $uid): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_recordings')->where($qb->expr()->eq('prospect_id', $qb->createNamedParameter($prospectId)))->orderBy('recorded_at', 'DESC');
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('user_id', $qb->createNamedParameter($uid))); }
		return $qb->executeQuery()->fetchAll();
	}
	public function attachUnlinkedRecordings(array $prospect, ?string $uid): void {
		$phone = Phone::normalize((string)$prospect['phone']);
		if ($phone === null || empty($prospect['created_at'])) { return; }
		$international = Phone::whatsapp($phone);
		$variants = array_values(array_unique([$phone, $international, '+'.$international, '00'.$international]));
		$q = $this->db->getQueryBuilder();
		$ids = $q->select('id')->from('easycrm_prospects')
			->where($q->expr()->in('phone', $q->createNamedParameter($variants, IQueryBuilder::PARAM_STR_ARRAY)))
			->setMaxResults(2)->executeQuery()->fetchAll();
		$id = (int)$prospect['id'];
		if (count($ids) !== 1 || (int)$ids[0]['id'] !== $id) { return; }

		$q = $this->db->getQueryBuilder();
		$q->update('easycrm_recordings')->set('prospect_id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT))
			->where($q->expr()->isNull('prospect_id'))
			->andWhere($q->expr()->neq('file', $q->createNamedParameter('pending')))
			->andWhere($q->expr()->in('phone', $q->createNamedParameter($variants, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($q->expr()->gte('recorded_at', $q->createNamedParameter((int)$prospect['created_at']-86400, IQueryBuilder::PARAM_INT)));
		if ($uid !== null) { $q->andWhere($q->expr()->eq('user_id', $q->createNamedParameter($uid))); }
		$q->executeStatement();
	}
	public function unmatchedRecordings(int $limit): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_recordings')->where($qb->expr()->isNull('prospect_id'))->orderBy('recorded_at', 'DESC')->setMaxResults($limit);
		return $qb->executeQuery()->fetchAll();
	}
	/** Complète une fiche importée si le numéro, l’affectation et le champ vide correspondent encore. */
	public function fillImportedProduct(array $prospect, string $category, string $actor): bool {
		if ($category === '' || trim((string)($prospect['c2'] ?? '')) !== '') return false;
		$id = (int)$prospect['id'];
		$this->db->beginTransaction();
		try {
			$q = $this->db->getQueryBuilder();
			$q->update('easycrm_prospects')->set('c2', $q->createNamedParameter($category))
				->where($q->expr()->eq('id', $q->createNamedParameter($id)))
				->andWhere($q->expr()->eq('phone', $q->createNamedParameter($prospect['phone'])));
			foreach (['c2', 'assigned_to'] as $field) {
				$value = $prospect[$field] ?? null;
				$q->andWhere($value === null ? $q->expr()->isNull($field) : $q->expr()->eq($field, $q->createNamedParameter($value)));
			}
			$updated = $q->executeStatement() > 0;
			if ($updated) $this->audit($actor, 'import_product', $id, 'Produit demandé : ' . $category);
			$this->db->commit();
			return $updated;
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}

	public function phoneExists(string $p): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('easycrm_prospects')->where($qb->expr()->eq('phone', $qb->createNamedParameter($p)))->setMaxResults(1);
		return (bool)$qb->executeQuery()->fetch();
	}
	private function logWhere(IQueryBuilder $qb, ?string $uid, array $f): void {
		if (($f['direction'] ?? '') === 'unknown') { $qb->andWhere($qb->expr()->isNull('c.call_direction')); }
		elseif (!empty($f['direction'])) { $qb->andWhere($qb->expr()->eq('c.call_direction', $qb->createNamedParameter($f['direction']))); }
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($uid))); }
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
			$columns = ['p.lastname', 'p.firstname', 'c.user_id'];
			if (empty($f['nophone'])) { $columns[] = 'p.phone'; }
			if (empty($f['nonote'])) { $columns[] = 'c.note'; }
			foreach ($columns as $col) { $or[] = $qb->expr()->like($col, $l); }
			if (!empty($f['qusers'])) { $or[] = $qb->expr()->in('c.user_id', $qb->createNamedParameter($f['qusers'], IQueryBuilder::PARAM_STR_ARRAY)); }
			$qb->andWhere($qb->expr()->orX(...$or));
		}
	}
	public function callLog(?string $uid, array $f, int $limit, int $off): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.id', 'c.user_id', 'c.result', 'c.note', 'c.callback_at', 'c.created_at', 'c.prospect_id', 'c.reason', 'c.call_direction', 'p.lastname', 'p.firstname', 'p.phone', 'p.c2')
			->from('easycrm_calls', 'c')->innerJoin('c', 'easycrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'));
		$cols = ['date' => 'c.created_at', 'user' => 'c.user_id', 'client' => 'p.lastname', 'phone' => 'p.phone', 'cat' => 'p.c2', 'result' => 'c.result', 'note' => 'c.note', 'direction' => 'c.call_direction'];
		$dir = ($f['dir'] ?? '') === 'asc' ? 'ASC' : 'DESC';
		if (!empty($f['sort']) && isset($cols[$f['sort']])) { $qb->orderBy($cols[$f['sort']], $dir)->addOrderBy('c.id', 'DESC'); }
		else { $qb->orderBy('c.id', 'DESC'); }
		$qb->setMaxResults($limit)->setFirstResult($off);
		$this->logWhere($qb, $uid, $f);
		return $qb->executeQuery()->fetchAll();
	}
	public function callLogCount(?string $uid, array $f): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('easycrm_calls', 'c')->innerJoin('c', 'easycrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'));
		$this->logWhere($qb, $uid, $f);
		return (int)$qb->executeQuery()->fetchOne();
	}
	/** Prospects assignés à quelqu'un qui n'est plus commercial (id, c2, status). */
	public function orphans(array $valid, bool $onlyNew): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'c2', 'status')->from('easycrm_prospects')
			->where($qb->expr()->isNotNull('assigned_to'))
			->andWhere($qb->expr()->notIn('assigned_to', $qb->createNamedParameter($valid, IQueryBuilder::PARAM_STR_ARRAY)));
		if ($onlyNew) { $qb->andWhere($qb->expr()->eq('status', $qb->createNamedParameter('nouveau'))); }
		return $qb->orderBy('id', 'ASC')->executeQuery()->fetchAll();
	}
	/** Identifiants des prospects d'un commercial (ou non assignés si $from === '') filtrés par statut, les plus anciens d'abord. */
	public function idsFor(string $from, string $status, int $limit = 0): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('easycrm_prospects');
		if ($from === '') { $qb->where($qb->expr()->isNull('assigned_to')); } else { $qb->where($qb->expr()->eq('assigned_to', $qb->createNamedParameter($from))); }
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
				$q=$this->db->getQueryBuilder();$q->update('easycrm_prospects')->set('assigned_to',$q->createNamedParameter($to,$to===null?IQueryBuilder::PARAM_NULL:IQueryBuilder::PARAM_STR))
					->where($q->expr()->in('id',$q->createNamedParameter($chunk,IQueryBuilder::PARAM_INT_ARRAY)));
				$n+=$q->executeStatement();
				foreach ($old as $row) $this->changedClient((int)$row['id'],$actor,$row,['assigned_to'=>$to]);
			}
			if ($actor!==null) $this->db->commit();return $n;
		} catch (\Throwable $e) { if ($actor!==null) $this->db->rollBack();throw $e; }
	}
	private function assignmentSnapshot(array $ids): array {
		$q=$this->db->getQueryBuilder();$q->select('id','assigned_to')->from('easycrm_prospects')->where($q->expr()->in('id',$q->createNamedParameter($ids,IQueryBuilder::PARAM_INT_ARRAY)));
		return $q->executeQuery()->fetchAll();
	}
	/** Prospects par statut(s) (vide = tous) et par commercial ('__all' = tous, '' = non assignés, sinon identifiant). */
	public function idsByStatus(array $statuses, string $assigned, int $limit = 0): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('easycrm_prospects')->where($qb->expr()->neq('id', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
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
			$qb->update('easycrm_prospects')->set('status', $qb->createNamedParameter($status))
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
		$keys = \OCA\EasyCrm\Service\Statuses::callbackKeys();
		if (!$keys) { return 0; }
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('easycrm_calls')
			->where($qb->expr()->eq('prospect_id', $qb->createNamedParameter($prospectId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('result', $qb->createNamedParameter($keys, IQueryBuilder::PARAM_STR_ARRAY)));
		$ra = (int)($this->get($prospectId)['reset_at'] ?? 0);
		if ($ra > 0) { $qb->andWhere($qb->expr()->gte('created_at', $qb->createNamedParameter($ra, IQueryBuilder::PARAM_INT))); }
		return (int)$qb->executeQuery()->fetchOne();
	}
	/** Journal d'activité (transferts, clôtures automatiques, exports, imports…). */
	public function audit(?string $uid, string $action, ?int $pid = null, string $detail = ''): void {
		try { $this->insert('easycrm_audit', ['created_at' => time(), 'user_id' => $uid, 'action' => $action, 'prospect_id' => $pid, 'detail' => mb_substr($detail, 0, 4000)]); }
		catch (\Throwable $e) { /* le journal ne doit jamais bloquer l'action */ }
	}
	public function auditList(int $limit, int $off, string $action = ''): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('easycrm_audit')->orderBy('id', 'DESC')->setMaxResults($limit)->setFirstResult($off);
		if ($action !== '') { $qb->where($qb->expr()->eq('action', $qb->createNamedParameter($action))); }
		return $qb->executeQuery()->fetchAll();
	}
	public function auditCount(string $action = ''): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('easycrm_audit');
		if ($action !== '') { $qb->where($qb->expr()->eq('action', $qb->createNamedParameter($action))); }
		return (int)$qb->executeQuery()->fetchOne();
	}
	/** Rappels dont l'heure est dépassée (statuts « avec date de rappel »). */
	public function overdueCount(?string $uid, int $now): int {
		$keys = \OCA\EasyCrm\Service\Statuses::callbackKeys();
		if (!$keys) { return 0; }
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('easycrm_prospects')
			->where($qb->expr()->isNotNull('callback_at'))->andWhere($qb->expr()->lt('callback_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('status', $qb->createNamedParameter($keys, IQueryBuilder::PARAM_STR_ARRAY)));
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('assigned_to', $qb->createNamedParameter($uid))); }
		return (int)$qb->executeQuery()->fetchOne();
	}
	/** Nombre d'appels passés depuis $since, par commercial (user_id => n). */
	public function callsSince(?string $uid, int $since): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('user_id')->selectAlias($qb->func()->count('*'), 'n')->from('easycrm_calls')->groupBy('user_id')
			->where($qb->expr()->gte('created_at', $qb->createNamedParameter($since, IQueryBuilder::PARAM_INT)));
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('user_id', $qb->createNamedParameter($uid))); }
		$o = []; foreach ($qb->executeQuery()->fetchAll() as $r) { $o[$r['user_id']] = (int)$r['n']; }
		return $o;
	}
	/** Motifs de refus (motif => nombre d'appels) sur la même sélection que le journal. */
	public function reasonCounts(?string $uid, array $f): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.reason')->selectAlias($qb->func()->count('*'), 'n')->from('easycrm_calls', 'c')
			->innerJoin('c', 'easycrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))
			->groupBy('c.reason')->orderBy('n', 'DESC');
		$this->logWhere($qb, $uid, $f);
		$qb->andWhere($qb->expr()->isNotNull('c.reason'))->andWhere($qb->expr()->neq('c.reason', $qb->createNamedParameter('')));
		return $qb->executeQuery()->fetchAll();
	}
	public function unassigned(): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'c2')->from('easycrm_prospects')->where($qb->expr()->isNull('assigned_to'))->andWhere($qb->expr()->eq('status', $qb->createNamedParameter('nouveau')))->orderBy('id', 'ASC');
		return $qb->executeQuery()->fetchAll();
	}
	public function statusCounts(?string $uid, array $f = []): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('status')->selectAlias($qb->func()->count('*'), 'n')->from('easycrm_prospects')->groupBy('status');
		$this->where($qb, $uid, $f);
		if (!empty($f['from'])) { $qb->andWhere($qb->expr()->gte('last_call_at', $qb->createNamedParameter((int)$f['from'], IQueryBuilder::PARAM_INT))); }
		if (!empty($f['to'])) { $qb->andWhere($qb->expr()->lt('last_call_at', $qb->createNamedParameter((int)$f['to'], IQueryBuilder::PARAM_INT))); }
		return $qb->executeQuery()->fetchAll();
	}
	public function callCounts(?string $uid, array $f = []): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.user_id', 'c.result')->selectAlias($qb->func()->count('*'), 'n')->from('easycrm_calls', 'c')
			->innerJoin('c', 'easycrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))->groupBy('c.user_id', 'c.result');
		if ($uid !== null) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($uid))); }
		if (!empty($f['user'])) { $qb->andWhere($qb->expr()->eq('c.user_id', $qb->createNamedParameter($f['user']))); }
		if (!empty($f['result'])) { $qb->andWhere($qb->expr()->eq('c.result', $qb->createNamedParameter($f['result']))); }
		if (!empty($f['cat'])) { $qb->andWhere($qb->expr()->in('p.c2', $qb->createNamedParameter((array)$f['cat'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (isset($f['users']) && is_array($f['users'])) { $qb->andWhere($qb->expr()->in('c.user_id', $qb->createNamedParameter($f['users'] ?: ['-'], IQueryBuilder::PARAM_STR_ARRAY))); }
		if (!empty($f['from'])) { $qb->andWhere($qb->expr()->gte('c.created_at', $qb->createNamedParameter((int)$f['from'], IQueryBuilder::PARAM_INT))); }
		if (!empty($f['to'])) { $qb->andWhere($qb->expr()->lt('c.created_at', $qb->createNamedParameter((int)$f['to'], IQueryBuilder::PARAM_INT))); }
		return $qb->executeQuery()->fetchAll();
	}
	/** Horodatages des appels (pour le graphique par heure). */
	public function callTimes(?string $uid, array $f): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.created_at')->from('easycrm_calls', 'c')->innerJoin('c', 'easycrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))->setMaxResults(200000);
		$this->logWhere($qb, $uid, $f);
		return array_map('intval', $qb->executeQuery()->fetchAll(\PDO::FETCH_COLUMN));
	}
	public function callCountsOld(?string $uid): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('user_id', 'result')->selectAlias($qb->func()->count('*'), 'n')->from('easycrm_calls')->groupBy('user_id', 'result');
		if ($uid !== null) { $qb->where($qb->expr()->eq('user_id', $qb->createNamedParameter($uid))); }
		return $qb->executeQuery()->fetchAll();
	}
}
