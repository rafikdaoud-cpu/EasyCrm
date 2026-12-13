<?php
namespace OCA\CallCrm\Service;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\IDBConnection;
/**
 * WhatsApp : conversations et messages.
 * Règle d'attribution : client connu (fiche avec commercial) → ce commercial ;
 * numéro inconnu ou fiche non assignée → file d'attente du superviseur.
 * Une orientation explicite par poste Yeastar prime sur l’affectation héritée de la fiche.
 */
class Wa {
	public const WINDOW = 86400; // fenêtre de réponse libre de Meta (24 h)
	public function __construct(private IDBConnection $db, private IConfig $cfg) {}

	public function conf(string $k, string $def = ''): string {
		$v = trim((string)$this->cfg->getAppValue('callcrm', $k, ''));
		return $v !== '' ? $v : $def;
	}
	/** 213770351427 / +213 770… / 0770… → 0770351427 (format des fiches) ; null si non algérien */
	public static function localPhone(string $raw): ?string {
		if (self::isBsuid($raw)) { return null; }
		$d = preg_replace('/\D+/', '', Lookup::latin($raw));
		if (str_starts_with($d, '00213')) { $d = substr($d, 5); } elseif (str_starts_with($d, '213') && strlen($d) >= 11) { $d = substr($d, 3); }
		if ($d !== '' && $d[0] !== '0') { $d = '0' . $d; }
		return (preg_match('/^0[567]\d{8}$/', $d) || preg_match('/^0[2349]\d{7,8}$/', $d)) ? $d : null;
	}
	public static function waId(string $raw): string {
		if (self::isBsuid($raw)) { return trim($raw); }
		$d = preg_replace('/\D+/', '', $raw);
		if (str_starts_with($d, '00')) return substr($d,2);
		return str_starts_with($d, '0') ? '213' . substr($d, 1) : $d;
	}

	/** Identifiant WhatsApp sans numéro (client avec nom d'utilisateur), ex. DZ.1828231388191250 */
	public static function isBsuid(string $s): bool { return (bool)preg_match('/^[A-Z]{2}\.[A-Za-z0-9.]{1,140}$/', trim($s)); }

	// ---------- lecture ----------
	public function conv(int $id): ?array {
		$qb = $this->base();
		$qb->where($qb->expr()->eq('c.id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
		$r = $qb->executeQuery()->fetch();
		return $r ? $this->decorate($r) : null;
	}
	public function convByWaId(string $waId): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_wa_conv')->where($qb->expr()->eq('wa_id', $qb->createNamedParameter($waId)))->setMaxResults(1);
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	/** Parmi ces commerciaux, celui qui a le moins de conversations WhatsApp ouvertes (à égalité : le premier). */
	public function leastBusy(array $uids): ?string {
		if (!$uids) return null;
		$qb = $this->db->getQueryBuilder();
		$qb->select('p.assigned_to')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_wa_conv', 'c')
			->innerJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'))
			->where($qb->expr()->eq('c.status', $qb->createNamedParameter('ouvert')))
			->andWhere($qb->expr()->in('p.assigned_to', $qb->createNamedParameter($uids, IQueryBuilder::PARAM_STR_ARRAY)))
			->groupBy('p.assigned_to');
		$load = array_fill_keys($uids, 0);
		foreach ($qb->executeQuery()->fetchAll() as $r) { $load[$r['assigned_to']] = (int)$r['n']; }
		asort($load, SORT_NUMERIC);
		return (string)array_key_first($load);
	}
	public function convByBsuid(string $b): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_wa_conv')->where($qb->expr()->eq('bsuid', $qb->createNamedParameter($b)))->setMaxResults(1);
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	public function convForProspect(int $pid, ?string $phone): ?array {
		$qb = $this->base();
		$or = [$qb->expr()->eq('c.prospect_id', $qb->createNamedParameter($pid, IQueryBuilder::PARAM_INT))];
		if ($phone) { $or[] = $qb->expr()->eq('c.phone', $qb->createNamedParameter($phone)); }
		$qb->where($qb->expr()->orX(...$or))->setMaxResults(1);
		$r = $qb->executeQuery()->fetch();
		return $r ? $this->decorate($r) : null;
	}
	private function base(): IQueryBuilder {
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.*')->selectAlias('p.assigned_to', 'p_assigned')->selectAlias('p.lastname', 'p_lastname')->selectAlias('p.firstname', 'p_firstname')->selectAlias('p.status', 'p_status')->selectAlias('p.id', 'p_id')
			->from('callcrm_wa_conv', 'c')->leftJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'));
		return $qb;
	}
	/** Propriétaire effectif + état de la fenêtre de 24 h */
	private function decorate(array $r): array {
		$linked = !empty($r['p_id']);
		$r['owner'] = $r['routed_to'] ?? ($linked ? ($r['p_assigned'] ?: null) : ($r['assigned_to'] ?: null));
		$r['linked'] = $linked;
		if (!$linked) { $r['prospect_id'] = null; }
		$r['window_open'] = !empty($r['last_in_at']) && (int)$r['last_in_at'] > time() - self::WINDOW;
		$r['window_ends'] = !empty($r['last_in_at']) ? (int)$r['last_in_at'] + self::WINDOW : null;
		return $r;
	}
	/** @param string $box mine|queue|all|open|resolved ; $uid = utilisateur restreint (commercial) ou null */
	private function filter(IQueryBuilder $qb, ?string $uid, string $box, string $q, string $user): void {
		$e = $qb->expr();
		$ownerCondition = fn(callable $match) => $e->orX(
			$e->andX($e->isNotNull('c.routed_to'), $match('c.routed_to')),
			$e->andX($e->isNull('c.routed_to'), $e->orX(
				$e->andX($e->isNotNull('p.id'), $match('p.assigned_to')),
				$e->andX($e->isNull('p.id'), $match('c.assigned_to'))))
		);
		$owner = fn(string $u) => $ownerCondition(fn($col)=>$e->eq($col,$qb->createNamedParameter($u)));
		if ($uid !== null) { $qb->andWhere($owner($uid)); }
		elseif (($scopeUsers = TeamScope::users()) !== null) {
			$qb->andWhere($ownerCondition(fn($col)=>$e->orX(
				$e->in($col,$qb->createNamedParameter($scopeUsers ?: ['-'],IQueryBuilder::PARAM_STR_ARRAY)),
				$e->isNull($col))));
		}
		if ($box === 'queue') {
			$qb->andWhere($ownerCondition(fn($col)=>$e->isNull($col)));
		}
		if ($box === 'open' || $box === 'mine' || $box === 'queue') { $qb->andWhere($e->eq('c.status', $qb->createNamedParameter('ouvert'))); }
		if ($box === 'resolved') { $qb->andWhere($e->eq('c.status', $qb->createNamedParameter('resolu'))); }
		if ($user !== '') { $qb->andWhere($owner($user)); }
		if ($q !== '') {
			$l = $qb->createNamedParameter('%' . $this->db->escapeLikeParameter($q) . '%');
			$qb->andWhere($e->orX($e->iLike('c.name', $l), $e->iLike('c.phone', $l), $e->iLike('c.wa_id', $l), $e->iLike('p.lastname', $l), $e->iLike('p.firstname', $l), $e->iLike('c.last_preview', $l)));
		}
	}
	public function search(?string $uid, string $box, string $q, string $user, int $limit, int $off): array {
		$qb = $this->base();
		$this->filter($qb, $uid, $box, $q, $user);
		$qb->orderBy('c.last_msg_at', 'DESC')->addOrderBy('c.id', 'DESC')->setMaxResults($limit)->setFirstResult($off);
		return array_map(fn($r) => $this->decorate($r), $qb->executeQuery()->fetchAll());
	}
	public function count(?string $uid, string $box, string $q = '', string $user = ''): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('callcrm_wa_conv', 'c')->leftJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'));
		$this->filter($qb, $uid, $box, $q, $user);
		return (int)$qb->executeQuery()->fetchOne();
	}
	/** Somme des messages non lus des conversations visibles */
	public function unread(?string $uid, string $box = 'all'): int {
		return $this->unreadSnapshot($uid, $box)['unread'];
	}
	public function unreadSnapshot(?string $uid, string $box = 'all'): array {
		$qb = $this->db->getQueryBuilder();
		$qb->selectAlias($qb->func()->sum('c.unread'), 'unread')
			->selectAlias($qb->func()->max('c.last_in_at'), 'latest_unread')
			->from('callcrm_wa_conv', 'c')->leftJoin('c', 'callcrm_prospects', 'p', $qb->expr()->eq('c.prospect_id', 'p.id'));
		$this->filter($qb, $uid, $box, '', '');
		$qb->andWhere($qb->expr()->gt('c.unread', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT)));
		$row = $qb->executeQuery()->fetchAssociative();
		return ['unread' => (int)($row['unread'] ?? 0), 'latest_unread' => (int)($row['latest_unread'] ?? 0)];
	}
	public function messages(int $convId, int $limit = 300): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_wa_msg')->where($qb->expr()->eq('conv_id', $qb->createNamedParameter($convId, IQueryBuilder::PARAM_INT)))
			->orderBy('created_at', 'DESC')->addOrderBy('id', 'DESC')->setMaxResults($limit);
		return array_reverse($qb->executeQuery()->fetchAll());
	}
	public function priorityHandoffs(string $uid): array {
		$q=$this->base();
		$this->filter($q,$uid,'open','','');
		$q->andWhere($q->expr()->isNull('p.archived_at'))
			->andWhere("EXISTS (SELECT 1 FROM *PREFIX*callcrm_wa_msg m WHERE m.conv_id=c.id AND m.type='bot_handoff' AND m.direction='out' AND m.user_id='auto'
			AND NOT EXISTS (SELECT 1 FROM *PREFIX*callcrm_wa_msg h WHERE h.conv_id=c.id AND h.direction='out' AND h.user_id IS NOT NULL AND h.user_id<>'' AND h.user_id<>'auto'
			AND (h.created_at>m.created_at OR (h.created_at=m.created_at AND h.id>m.id))))");
		return array_map(static fn($r)=>['kind'=>'whatsapp','conv_id'=>(int)$r['id'],
			'prospect_id'=>($r['p_assigned']??null)===$uid?(int)$r['p_id']:null,
			'name'=>(($r['p_assigned']??null)===$uid?trim(($r['p_firstname']??'').' '.($r['p_lastname']??'')):'') ?: ($r['name']?:'Client WhatsApp'),
			'since'=>(int)$r['last_in_at']],$q->executeQuery()->fetchAll());
	}

	/** Les accusés de réception automatiques ne constituent pas une prise en charge. */
	public function lastHumanReply(int $convId): ?array {
		$q = $this->db->getQueryBuilder();
		return $q->select('id','created_at')->from('callcrm_wa_msg')
			->where($q->expr()->eq('conv_id',$q->createNamedParameter($convId,IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->eq('direction',$q->createNamedParameter('out')))
			->andWhere($q->expr()->isNotNull('user_id'))
			->andWhere($q->expr()->neq('user_id',$q->createNamedParameter('')))
			->andWhere($q->expr()->neq('user_id',$q->createNamedParameter('auto')))
			->orderBy('created_at','DESC')->addOrderBy('id','DESC')
			->setMaxResults(1)->executeQuery()->fetch() ?: null;
	}

	public const FOLLOWUP_DELAY = 23 * 3600;
	public const RESUME_DELAY = 30 * 60;

	/** État de la prise en main après un nouveau message client enregistré. */
	public function chatbotControl(int $convId, int $at, bool $canResume, ?int $now = null, bool $interactive = false): array {
		$last = $this->db->executeQuery(
			"SELECT id, created_at, type, user_id FROM `*PREFIX*callcrm_wa_msg`
			 WHERE conv_id = ? AND direction = 'out' AND user_id <> ''
			 AND (user_id <> 'auto' OR type IN ('bot_handoff', 'bot_resume', 'bot_followup'))
			 ORDER BY created_at DESC, id DESC LIMIT 1", [$convId])->fetch();
		$humanControl = $last && $last['user_id'] !== 'auto';
		$handoff = ($last['type'] ?? '') === 'bot_handoff' && !$humanControl;
		$afterHoursHandoff = $handoff && ($canResume || $interactive) && $now !== null && WaResponse::businessSeconds($now, $now + 1) === 0;
		$control = ['human_reply' => $humanControl || $handoff, 'bot_resume' => false, 'waiting_minutes' => 0,
			'after_hours_handoff' => $afterHoursHandoff];
		if (!$canResume) return $control;

		// La première demande depuis la dernière réponse humaine démarre l'attente.
		// Un transfert explicite par le robot démarre aussi une attente, même avant la première réponse du conseiller.
		$since = $humanControl ? $this->firstInboundAfter($convId, $last) :
			($handoff ? (int)$last['created_at'] : null);
		if ($since === null || $at - $since < self::RESUME_DELAY) return $control;

		return ['human_reply' => false, 'bot_resume' => true, 'waiting_minutes' => intdiv($at - $since, 60),
			'after_hours_handoff' => $afterHoursHandoff];
	}

	/** Vérification avant l’envoi, après un éventuel appel à Ollama. */
	public function resumePending(int $convId, int $messageId, int $now, bool $afterHours = false): bool {
		$inbound = $this->db->executeQuery(
			"SELECT id, type, created_at FROM `*PREFIX*callcrm_wa_msg` WHERE conv_id = ? AND direction = 'in'
			 ORDER BY created_at DESC, id DESC LIMIT 1", [$convId])->fetch();
		if (!$inbound || (int)$inbound['id'] !== $messageId) return false;
		$text = $inbound['type'] === 'text';
		$interactive = $afterHours && $inbound['type'] === 'interactive';
		if (!$text && !$interactive) return false;
		$at = (int)$inbound['created_at'];
		if ($at > $now || $at <= $now - self::WINDOW) return false;
		$control = $this->chatbotControl($convId, $at, $text, $now, $interactive);
		return $control[$afterHours ? 'after_hours_handoff' : 'bot_resume'];
	}

	private function firstInboundAfter(int $convId, array $human): ?int {
		$at = (int)$human['created_at'];
		$row = $this->db->executeQuery(
			"SELECT created_at FROM `*PREFIX*callcrm_wa_msg` WHERE conv_id = ? AND direction = 'in'
			 AND (created_at > ? OR (created_at = ? AND id > ?)) ORDER BY created_at, id LIMIT 1",
			[$convId, $at, $at, (int)$human['id']])->fetch();
		return $row ? (int)$row['created_at'] : null;
	}

	private function latestBotControl(int $convId, array $types): ?array {
		$q = $this->db->getQueryBuilder();
		return $q->select('id','created_at','type')->from('callcrm_wa_msg')
			->where($q->expr()->eq('conv_id',$q->createNamedParameter($convId)))
			->andWhere($q->expr()->eq('direction',$q->createNamedParameter('out')))
			->andWhere($q->expr()->eq('user_id',$q->createNamedParameter('auto')))
			->andWhere($q->expr()->in('type',$q->createNamedParameter($types,IQueryBuilder::PARAM_STR_ARRAY)))
			->orderBy('created_at','DESC')->addOrderBy('id','DESC')->setMaxResults(1)->executeQuery()->fetch() ?: null;
	}

	public function followupCandidates(int $now): array {
		$q = $this->db->getQueryBuilder();
		$q->select('c.id')->from('callcrm_wa_conv','c')
			->where($q->expr()->gt('c.last_in_at',$q->createNamedParameter($now-self::WINDOW)))
			->andWhere($q->expr()->lte('c.last_in_at',$q->createNamedParameter($now-self::FOLLOWUP_DELAY)))
			->andWhere("NOT EXISTS (SELECT 1 FROM *PREFIX*callcrm_wa_msg m WHERE m.conv_id=c.id AND m.direction='out' AND m.created_at>=c.last_in_at AND ((m.user_id IS NOT NULL AND m.user_id<>'' AND m.user_id<>'auto') OR (m.user_id='auto' AND m.type IN ('bot_followup', 'bot_resume', 'bot_after_hours'))))")
			->orderBy('c.last_in_at','ASC')->setMaxResults(25);
		return array_map('intval',array_column($q->executeQuery()->fetchAll(),'id'));
	}

	public function pendingFollowup(int $convId, int $now): ?array {
		$c = $this->conv($convId);
		if (!$c || !$c['wa_id']) return null;
		$q = $this->db->getQueryBuilder();
		$in = $q->select('id','created_at','body')->from('callcrm_wa_msg')
			->where($q->expr()->eq('conv_id',$q->createNamedParameter($convId)))
			->andWhere($q->expr()->eq('direction',$q->createNamedParameter('in')))
			->orderBy('created_at','DESC')->addOrderBy('id','DESC')->setMaxResults(1)->executeQuery()->fetch();
		if (!$in || $now-(int)$in['created_at']<self::FOLLOWUP_DELAY || $now-(int)$in['created_at']>=self::WINDOW) return null;
		foreach ([$this->lastHumanReply($convId),$this->latestBotControl($convId, ['bot_followup', 'bot_resume', 'bot_after_hours'])] as $out) {
			if ($out && (int)$out['created_at']>=(int)$in['created_at']) return null;
		}
		return $in+['wa_id'=>$c['wa_id']];
	}

	public function message(int $id): ?array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from('callcrm_wa_msg')->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
		$r = $qb->executeQuery()->fetch();
		return $r ?: null;
	}
	private function msgExists(string $wamid): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('callcrm_wa_msg')->where($qb->expr()->eq('wamid', $qb->createNamedParameter($wamid)))->setMaxResults(1);
		return (bool)$qb->executeQuery()->fetch();
	}
	private function prospectsByPhone(?string $phone, string $waNumber): array {
		$q = $this->db->getQueryBuilder();
		$byWhatsApp = $q->expr()->like('extra',$q->createNamedParameter('%'.$this->db->escapeLikeParameter($waNumber).'%'));
		$filter = $byWhatsApp;
		$phones = $phone===null ? [] : YeastarEvents::phoneVariants($phone);
		if ($phones) {
			$variants = $q->createNamedParameter($phones,IQueryBuilder::PARAM_STR_ARRAY);
			$filter = $q->expr()->orX($q->expr()->in('phone',$variants),$byWhatsApp);
		}
		$result = $q->select('id','phone','extra')->from('callcrm_prospects')->where($filter)->executeQuery();
		$matches = [];
		try {
			while ($row = $result->fetch()) {
				if (in_array($row['phone'],$phones,true) || Fields::whatsappOf($row)===$waNumber) {
					$matches[] = $row;
					if (count($matches)===2) break;
				}
			}
		} finally {
			$result->closeCursor();
		}
		return $matches;
	}

	private function linkInboundProspect(array $conversation): void {
		$number = (string)$conversation['wa_id'];
		if (!empty($conversation['prospect_id']) || !preg_match('/^[1-9]\d{7,14}$/D',$number)) return;
		$phone = str_starts_with($number,'213') ? self::localPhone($number) : null;
		// Un numéro portant l’indicatif algérien doit être valide avant de créer une fiche.
		if ($phone===null && str_starts_with($number,'213')) return;
		$matches = $this->prospectsByPhone($phone,$number);
		if (count($matches)>1) return;
		$key = $phone===null && !$matches ? Fields::whatsappKey() : null;
		if ($phone===null && !$matches && $key===null) return;

		$owner = $conversation['assigned_to'] ?: null;
		$name = trim((string)$conversation['name']) ?: 'Client WhatsApp '.($phone ?? '+'.$number);
		$pid = $matches ? (int)$matches[0]['id'] : $this->insert('callcrm_prospects',[
			'source'=>'whatsapp','lastname'=>$name,'firstname'=>'','email'=>'','phone'=>$phone,'c1'=>'','c2'=>'',
			'extra'=>$key===null ? null : json_encode([$key=>'+'.$number],JSON_THROW_ON_ERROR),
			'status'=>'nouveau','created_at'=>time(),'assigned_to'=>$owner,'last_note'=>'Fiche créée depuis WhatsApp',
		]);
		if (!$matches && $owner) {  // affectation à la création (conseiller de la conversation), tracée pour « Assigné par / le »
			$this->insert('callcrm_client_events', ['prospect_id'=>$pid,'user_id'=>'system','kind'=>'assign','body'=>json_encode(['from'=>null,'to'=>$owner,'creation'=>'whatsapp'],JSON_THROW_ON_ERROR),'created_at'=>time()]);
		}
		$cid = (int)$conversation['id'];
		$q = $this->db->getQueryBuilder();
		$linked = $q->update('callcrm_wa_conv')->set('prospect_id',$q->createNamedParameter($pid,IQueryBuilder::PARAM_INT))
			->where($q->expr()->eq('id',$q->createNamedParameter($cid,IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->isNull('prospect_id'))->executeStatement();
		if ($linked !== 1) throw new \RuntimeException('La conversation a été rattachée pendant la réception du message.');
		if (!$matches) {
			$this->insert('callcrm_audit',[
				'created_at'=>time(),'user_id'=>null,'action'=>'wa_prospect','prospect_id'=>$pid,
				'detail'=>'Création automatique depuis la conversation WhatsApp #'.$cid,
			]);
		}
	}

	// ---------- écriture ----------
	private function set(string $table, int $id, array $v): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update($table);
		foreach ($v as $k => $x) { $qb->set($k, $qb->createNamedParameter($x, $x === null ? IQueryBuilder::PARAM_NULL : (is_int($x) ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_STR))); }
		$qb->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))->executeStatement();
	}
	private function insert(string $table, array $v): int {
		$qb = $this->db->getQueryBuilder();
		$qb->insert($table);
		foreach ($v as $k => $x) { $qb->setValue($k, $qb->createNamedParameter($x, $x === null ? IQueryBuilder::PARAM_NULL : (is_int($x) ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_STR))); }
		$qb->executeStatement();
		return (int)$qb->getLastInsertId();
	}
	public function updateConv(int $id, array $v): void { $this->set('callcrm_wa_conv', $id, $v); }

	/**
	 * Conversation du client, créée si besoin et rattachée à la fiche du même numéro.
	 * $waId : numéro international (peut être vide si le client a un nom d'utilisateur) ; $bsuid : identifiant WhatsApp (BSUID).
	 */
	public function ensureConv(string $waId, string $name, string $bsuid = '', bool $linkExisting = true): array {
		$c = $waId !== '' ? $this->convByWaId($waId) : null;
		if (!$c && $bsuid !== '') { $c = $this->convByBsuid($bsuid) ?? $this->convByWaId($bsuid); }
		$phone = str_starts_with($waId,'213') ? self::localPhone($waId) : null;
		if (!$c) {
			$matches = $linkExisting && preg_match('/^[1-9]\d{7,14}$/D',$waId) ? $this->prospectsByPhone($phone,$waId) : [];
			$p = count($matches)===1 ? $matches[0] : null;
			$key = $waId !== '' ? $waId : $bsuid;
			$this->insert('callcrm_wa_conv', ['wa_id' => $key, 'phone' => $phone, 'name' => mb_substr($name, 0, 255) ?: null, 'bsuid' => $bsuid !== '' ? $bsuid : null,
				'prospect_id' => $p ? (int)$p['id'] : null, 'assigned_to' => null, 'status' => 'ouvert', 'unread' => 0, 'created_at' => time()]);
			return $this->convByWaId($key) ?? [];
		}
		$upd = [];
		if ($name !== '' && $name !== ($c['name'] ?? '')) { $upd['name'] = mb_substr($name, 0, 255); }
		if ($bsuid !== '' && empty($c['bsuid'])) { $upd['bsuid'] = $bsuid; }
		// le numéro est apparu (client avec nom d'utilisateur qui nous a donné son numéro) : la conversation prend le numéro
		if ($waId !== '' && self::isBsuid((string)$c['wa_id']) && !$this->convByWaId($waId)) { $upd['wa_id'] = $waId; $upd['phone'] = $phone; }
		$number = $waId ?: (string)$c['wa_id'];
		if ($linkExisting && empty($c['prospect_id']) && preg_match('/^[1-9]\d{7,14}$/D',$number)) {
			$matches = $this->prospectsByPhone($phone,$number);
			if (count($matches)===1) $upd['prospect_id'] = (int)$matches[0]['id'];
		}
		if ($upd) { $this->updateConv((int)$c['id'], $upd); $c = array_merge($c, $upd); }
		return $c;
	}
	public static function preview(string $type, string $body, string $file): string {
		$icon = ['image' => '📷 Photo', 'document' => '📄 ' . ($file ?: 'Document'), 'audio' => '🎤 Vocal', 'video' => '🎬 Vidéo', 'sticker' => 'Autocollant', 'location' => '📍 Position'][$type] ?? '';
		$t = trim(($icon !== '' ? $icon . ($body !== '' ? ' · ' : '') : '') . $body);
		return mb_substr($t !== '' ? $t : '(' . $type . ')', 0, 250);
	}
	/**
	 * Enregistre un message (entrant du service WhatsApp, ou sortant). Idempotent sur wamid.
	 * @return array{conv:int,msg:?int,created:bool}
	 */
	public function record(array $ev, ?array $route = null): array {
		if (($ev['direction'] ?? 'in') === 'out' && $route === null) return $this->recordMessage($ev, null);
		$this->db->beginTransaction();
		try {
			$result = $this->recordMessage($ev, $route);
			$this->db->commit();
			return $result;
		} catch (\Throwable $error) {
			$this->db->rollBack();
			throw $error;
		}
	}

	private function recordMessage(array $ev, ?array $route): array {
		$waId = trim((string)($ev['wa_id'] ?? '')) !== '' ? self::waId((string)$ev['wa_id']) : '';
		$bsuid = trim((string)($ev['user_id'] ?? ''));
		if (!self::isBsuid($bsuid)) { $bsuid = ''; }
		if (self::isBsuid($waId)) { $bsuid = $bsuid ?: $waId; $waId = ''; }
		if ($waId === '' && $bsuid === '') { throw new \InvalidArgumentException('wa_id manquant'); }
		$wamid = trim((string)($ev['wamid'] ?? ''));
		$dir = ($ev['direction'] ?? 'in') === 'out' ? 'out' : 'in';
		$c = $this->ensureConv($waId, trim((string)($ev['name'] ?? '')), $bsuid, $dir==='out');
		$cid = (int)$c['id'];
		if ($wamid !== '' && $this->msgExists($wamid)) { return ['conv' => $cid, 'msg' => null, 'created' => false]; }
		$type = preg_replace('/[^a-z_]/', '', (string)($ev['type'] ?? 'text')) ?: 'text';
		$body = mb_substr((string)($ev['text'] ?? ''), 0, 8000);
		$ts = (int)($ev['ts'] ?? 0); if ($ts <= 0 || $ts > time() + 300) { $ts = time(); }
		$fname = mb_substr((string)($ev['file_name'] ?? ''), 0, 255);
		$mid = $this->insert('callcrm_wa_msg', ['conv_id' => $cid, 'wamid' => $wamid !== '' ? $wamid : null, 'direction' => $dir, 'type' => mb_substr($type, 0, 20), 'body' => $body,
			'file_path' => ($ev['file_path'] ?? '') !== '' ? mb_substr((string)$ev['file_path'], 0, 512) : null, 'file_name' => $fname !== '' ? $fname : null,
			'mime' => ($ev['mime'] ?? '') !== '' ? mb_substr((string)$ev['mime'], 0, 100) : null,
			'user_id' => ($ev['user'] ?? '') !== '' ? mb_substr((string)$ev['user'], 0, 64) : null, 'status' => $dir === 'out' ? (string)($ev['status'] ?? 'sent') : null, 'created_at' => $ts]);
		$upd = ['last_preview' => ($dir === 'out' ? '↪ ' : '') . self::preview($type, $body, $fname)];
		if ((int)($c['last_msg_at'] ?? 0) <= $ts) { $upd['last_msg_at'] = $ts; }
		if ($dir === 'in') {
			$upd['unread'] = (int)($c['unread'] ?? 0) + 1;
			$upd['status'] = 'ouvert';
			if ((int)($c['last_in_at'] ?? 0) < $ts) { $upd['last_in_at'] = $ts; }
		} elseif ((int)($c['last_out_at'] ?? 0) < $ts) { $upd['last_out_at'] = $ts; }
		if ($dir==='in') $this->linkInboundProspect($c);
		if ($route && $dir==='in' && $type==='text' && trim($body)===$route['extension'] && (int)($c['last_in_at'] ?? 0)<=$ts) {
			$this->routeConversation($cid,$route,$ts);
		}
		$this->updateConv($cid, $upd);
		return ['conv' => $cid, 'msg' => $mid, 'created' => true];
	}
	private function routeConversation(int $id, array $route, int $at): void {
		$current = $this->conv($id);
		if (!$current || ($current['routed_to'] ?? null)===$route['uid']) return;
		$q = $this->db->getQueryBuilder();
		$q->update('callcrm_wa_conv')->set('routed_to',$q->createNamedParameter($route['uid']))
			->where($q->expr()->eq('id',$q->createNamedParameter($id,IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->orX($q->expr()->isNull('last_in_at'),
				$q->expr()->lte('last_in_at',$q->createNamedParameter($at,IQueryBuilder::PARAM_INT))));
		$previous = $current['routed_to'] ?? null;
		$q->andWhere($previous===null ? $q->expr()->isNull('routed_to') : $q->expr()->eq('routed_to',$q->createNamedParameter($previous)));
		if (!$q->executeStatement()) return;
		$this->insert('callcrm_audit', ['created_at'=>time(),'user_id'=>null,'action'=>'wa_route',
			'prospect_id'=>$current['prospect_id'] ? (int)$current['prospect_id'] : null,
			'detail'=>'Conversation #'.$id.' · Poste '.$route['extension'].' · '.($current['owner'] ?? '—').' → '.$route['uid']]);
	}

	/** Statut de livraison d'un message sortant (sent, delivered, read, failed) */
	public function setStatus(string $wamid, string $status, string $error = ''): bool {
		$rank = ['sent' => 1, 'delivered' => 2, 'read' => 3, 'failed' => 9];
		if (!isset($rank[$status]) || $wamid === '') { return false; }
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'status', 'body')->from('callcrm_wa_msg')->where($qb->expr()->eq('wamid', $qb->createNamedParameter($wamid)))->setMaxResults(1);
		$m = $qb->executeQuery()->fetch();
		if (!$m) { return false; }
		if ($status !== 'failed' && ($rank[$m['status']] ?? 0) >= $rank[$status]) { return true; }
		$v = ['status' => $status];
		if ($status === 'failed' && $error !== '') { $v['body'] = trim((string)$m['body'] . "\n⚠ Non délivré : " . mb_substr($error, 0, 300)); }
		$this->set('callcrm_wa_msg', (int)$m['id'], $v);
		return true;
	}
	/** Fiches recréées ou importées après coup : rattache les conversations orphelines au numéro. */
	public function relinkPhone(string $phone, int $pid): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('callcrm_wa_conv')->set('prospect_id', $qb->createNamedParameter($pid, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('phone', $qb->createNamedParameter($phone)))->andWhere($qb->expr()->isNull('prospect_id'))->executeStatement();
	}
	/** Délai médian (secondes) de première réponse et volumes par commercial depuis $from */
	public function stats(int $from, int $to): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('m.user_id')->selectAlias($qb->func()->count('*'), 'n')->from('callcrm_wa_msg', 'm')
			->where($qb->expr()->eq('m.direction', $qb->createNamedParameter('out')))->andWhere($qb->expr()->isNotNull('m.user_id'))
			->andWhere($qb->expr()->gte('m.created_at', $qb->createNamedParameter($from, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->lt('m.created_at', $qb->createNamedParameter($to, IQueryBuilder::PARAM_INT)))->groupBy('m.user_id');
		$out = []; foreach ($qb->executeQuery()->fetchAll() as $r) { $out[$r['user_id']] = (int)$r['n']; }
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*', 'n'))->from('callcrm_wa_msg')->where($qb->expr()->eq('direction', $qb->createNamedParameter('in')))
			->andWhere($qb->expr()->gte('created_at', $qb->createNamedParameter($from, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->lt('created_at', $qb->createNamedParameter($to, IQueryBuilder::PARAM_INT)));
		return ['received' => (int)$qb->executeQuery()->fetchOne(), 'sent_by' => $out];
	}
}
