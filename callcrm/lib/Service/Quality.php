<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\IDBConnection;

/**
 * Qualité des appels : le service qualité écoute les appels enregistrés et les note avec une grille (critères notés de 0 au
 * maximum, critères éliminatoires qui mettent la note à 0), note sur 100, commentaire ; le commercial voit ses évaluations.
 * Une évaluation par enregistrement ; la grille utilisée est recopiée dans l'évaluation (une grille modifiée ne la fausse pas).
 */
class Quality {
	private const MAX_CRITERIA = 30;

	public function __construct(private IDBConnection $db, private IConfig $config) {}

	public static function defaultGrid(): array {
		$c = fn(string $label, int $max = 2) => ['label' => $label, 'max' => $max, 'eliminatory' => false];
		return ['criteria' => [
			$c('Accueil et présentation (nom, CSM Taksit)'),
			$c('Annonce de l’enregistrement de l’appel', 1),
			$c('Écoute et qualification du besoin (produit, wilaya)'),
			$c('Vérification de l’éligibilité (âge, salaire, mensualités en cours)'),
			$c('Explication claire de la mensualité, sans donner le prix'),
			$c('Réponse aux objections'),
			$c('Envoi ou explication de la liste des documents'),
			$c('Ton, politesse et patience'),
			$c('Conclusion et prochaine étape (rappel, rendez-vous, documents)'),
			$c('Respect du guide d’appel'),
			['label' => 'Fausse information donnée au client', 'max' => 0, 'eliminatory' => true],
			['label' => 'Comportement impoli ou agressif', 'max' => 0, 'eliminatory' => true],
		]];
	}

	/** Grille des conversations WhatsApp (écrit) : modifiable comme celle des appels. */
	public static function defaultGridWa(): array {
		$c = fn(string $label, int $max = 2) => ['label' => $label, 'max' => $max, 'eliminatory' => false];
		return ['criteria' => [
			$c('Délai de réponse (rapide pendant les heures d’ouverture)'),
			$c('Politesse et vouvoiement'),
			$c('Exactitude des informations (mensualité, pièces, conditions)'),
			$c('Réponse complète à la question du client'),
			$c('Qualification du besoin (produit, wilaya, situation professionnelle)'),
			$c('Clarté et orthographe (français ou arabe)', 1),
			$c('Relance et prochaine étape (rappel, pièces, rendez-vous)'),
			['label' => 'Fausse information donnée au client', 'max' => 0, 'eliminatory' => true],
			['label' => 'Comportement impoli ou agressif', 'max' => 0, 'eliminatory' => true],
			['label' => 'Données personnelles d’un autre client communiquées', 'max' => 0, 'eliminatory' => true],
		]];
	}

	private static function gridKey(string $kind): string { return $kind === 'wa' ? 'quality_grid_wa' : 'quality_grid'; }

	public function grid(string $kind = 'call'): array {
		$v = json_decode($this->config->getAppValue('callcrm', self::gridKey($kind), ''), true);
		return is_array($v) && !empty($v['criteria']) ? $v : ($kind === 'wa' ? self::defaultGridWa() : self::defaultGrid());
	}

	public function saveGrid(array $in, string $kind = 'call'): array {
		$out = [];
		foreach (array_slice((array)($in['criteria'] ?? []), 0, self::MAX_CRITERIA) as $c) {
			if (!is_array($c)) continue;
			$label = mb_substr(trim((string)($c['label'] ?? '')), 0, 160);
			if ($label === '') continue;
			$elim = !empty($c['eliminatory']);
			$out[] = ['label' => $label, 'max' => $elim ? 0 : max(1, min(10, (int)($c['max'] ?? 2))), 'eliminatory' => $elim];
		}
		if (!array_filter($out, fn($c) => !$c['eliminatory'])) throw new \InvalidArgumentException('La grille doit contenir au moins un critère noté.');
		$v = ['criteria' => $out];
		$this->config->setAppValue('callcrm', self::gridKey($kind), json_encode($v, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		return $v;
	}

	/** Critère sur la fiche visible, commun aux appels, aux conversations et aux tirages. */
	private function qualificationCondition(string $status, callable $param): string {
		if ($status === '') return '';
		$condition = 'p.status = ' . $param($status);
		$team = TeamScope::users();
		if ($team !== null) {
			$owners = implode(', ', array_map($param, array_merge($team, [''])));
			$condition .= ' AND (p.assigned_to IS NULL OR p.assigned_to IN (' . $owners . '))';
		}
		return $condition;
	}

	/** Appels enregistrés d'un commercial (audio disponible), avec leur évaluation éventuelle. */
	public function calls(array $f, int $offset): array {
		$q = $this->db->getQueryBuilder();
		$q->select('r.id', 'r.phone', 'r.user_id', 'r.direction', 'r.call_status', 'r.started_at', 'r.talk_duration', 'r.prospect_id', 'p.firstname', 'p.lastname',
				'q.score', 'q.eliminated', 'q.evaluator_uid', 'q.ack')
			->selectAlias('p.assigned_to','dossier_owner')->selectAlias('q.id', 'eval_id')->selectAlias('q.updated_at', 'evaluated_at')
			->from('callcrm_pbx_recordings', 'r')
			->leftJoin('r', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'r.prospect_id'))
			->leftJoin('r', 'callcrm_quality', 'q', $q->expr()->andX($q->expr()->eq('q.recording_id', 'r.id'), $q->expr()->eq('q.kind', $q->createNamedParameter('call'))))
			->where($q->expr()->eq('r.state', $q->createNamedParameter('ready')))
			->andWhere($q->expr()->neq('r.user_id', $q->createNamedParameter('')));
		TeamScope::actors($q,'r.user_id');
		$qualification = $this->qualificationCondition($f['qualification'] ?? '', fn(string $value) => $q->createNamedParameter($value));
		if ($qualification !== '') $q->andWhere($qualification);
		if (($f['agent'] ?? '') !== '') $q->andWhere($q->expr()->eq('r.user_id', $q->createNamedParameter($f['agent'])));
		if (($f['direction'] ?? '') !== '') $q->andWhere($q->expr()->eq('r.direction', $q->createNamedParameter($f['direction'])));
		if (($f['from'] ?? '') !== '') $q->andWhere($q->expr()->gte('r.started_at', $q->createNamedParameter($f['from'] . ' 00:00:00')));
		if (($f['to'] ?? '') !== '') $q->andWhere($q->expr()->lte('r.started_at', $q->createNamedParameter($f['to'] . ' 23:59:59')));
		if (($f['min'] ?? 0) > 0) $q->andWhere($q->expr()->gte('r.talk_duration', $q->createNamedParameter((int)$f['min'], IQueryBuilder::PARAM_INT)));
		if (($f['state'] ?? '') === 'todo') $q->andWhere($q->expr()->isNull('q.id'));
		if (($f['state'] ?? '') === 'done') $q->andWhere($q->expr()->isNotNull('q.id'));
		$rows = $q->orderBy('r.id', 'DESC')->setFirstResult(max(0, $offset))->setMaxResults(51)->executeQuery()->fetchAll();
		return ['rows' => array_slice($rows, 0, 50), 'has_more' => count($rows) > 50];
	}

	/** Tirage au hasard : jusqu'à $n appels non évalués par commercial, parmi les 7 derniers jours (contrôle équitable). */
	public function sample(int $n, string $qualification = ''): array {
		$n = max(1, min(20, $n));
		$since = date('Y-m-d H:i:s', time() - 7 * 86400);
		$agents = $this->db->executeQuery("SELECT DISTINCT user_id FROM *PREFIX*callcrm_pbx_recordings WHERE state = 'ready' AND user_id <> '' AND started_at >= ?", [$since])->fetchAll(\PDO::FETCH_COLUMN);
		$ids = [];
		$params = [];
		$condition = $this->qualificationCondition($qualification, static function (string $value) use (&$params): string {
			$params[] = $value;
			return '?';
		});
		$join = $condition === '' ? '' : ' JOIN *PREFIX*callcrm_prospects p ON p.id = r.prospect_id';
		$where = $condition === '' ? '' : ' AND ' . $condition;
		foreach ($agents as $agent) {
			if (!TeamScope::canTarget((string)$agent)) continue;
			$ids = array_merge($ids, $this->db->executeQuery("SELECT r.id FROM *PREFIX*callcrm_pbx_recordings r LEFT JOIN *PREFIX*callcrm_quality q ON q.recording_id = r.id" . $join . "
				WHERE r.state = 'ready' AND r.user_id = ? AND r.started_at >= ? AND r.talk_duration >= 30 AND q.id IS NULL" . $where . ' ORDER BY RAND() LIMIT ' . $n,
				[$agent, $since, ...$params])->fetchAll(\PDO::FETCH_COLUMN));
		}
		if (!$ids) return ['rows' => [], 'has_more' => false];
		$q = $this->db->getQueryBuilder();
		$rows = $q->select('r.id', 'r.phone', 'r.user_id', 'r.direction', 'r.call_status', 'r.started_at', 'r.talk_duration', 'r.prospect_id', 'p.firstname', 'p.lastname')
			->selectAlias('p.assigned_to','dossier_owner')->from('callcrm_pbx_recordings', 'r')->leftJoin('r', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'r.prospect_id'))
			->where($q->expr()->in('r.id', $q->createNamedParameter(array_map('intval', $ids), IQueryBuilder::PARAM_INT_ARRAY)))
			->orderBy('r.user_id')->addOrderBy('r.id', 'DESC')->executeQuery()->fetchAll();
		return ['rows' => $rows, 'has_more' => false];
	}

	public function recording(int $id): ?array {
		$q = $this->db->getQueryBuilder();
		return $q->select('*')->from('callcrm_pbx_recordings')->where($q->expr()->eq('id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))->executeQuery()->fetch() ?: null;
	}

	public function forRecording(int $rid): ?array {
		$q = $this->db->getQueryBuilder();
		$r = $q->select('*')->from('callcrm_quality')->where($q->expr()->eq('recording_id', $q->createNamedParameter($rid, IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->eq('kind', $q->createNamedParameter('call')))->executeQuery()->fetch();
		return $r ? self::decode($r) : null;
	}

	public function find(int $id): ?array {
		$q = $this->db->getQueryBuilder();
		$r = $q->select('*')->from('callcrm_quality')->where($q->expr()->eq('id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))->executeQuery()->fetch();
		return $r ? self::decode($r) : null;
	}

	private static function decode(array $r): array {
		$r['scores'] = json_decode((string)($r['scores'] ?? '[]'), true) ?: [];
		return $r;
	}

	/** Note un appel : $values = [index du critère => points ou 0/1 pour un critère éliminatoire]. Renvoie l'évaluation. */
	public function evaluate(int $rid, string $evaluator, array $values, string $comment, ?string $internal = null): array {
		$rec = $this->recording($rid);
		if (!$rec || $rec['state'] !== 'ready' || (string)$rec['user_id'] === '') throw new \InvalidArgumentException('Enregistrement introuvable ou sans commercial.');
		[$scores, $score, $elim] = self::score($this->grid()['criteria'], $values);
		$now = time(); $old = $this->forRecording($rid);
		$row = ['agent_uid' => (string)$rec['user_id'], 'evaluator_uid' => $evaluator, 'scores' => json_encode($scores, JSON_UNESCAPED_UNICODE),
			'score' => $score, 'eliminated' => $elim ? 1 : 0, 'comment' => mb_substr(trim($comment), 0, 4000), 'updated_at' => $now, 'read_at' => 0,
			'ack' => 0, 'ack_comment' => '', 'ack_at' => 0];
		if ($internal !== null) $row['internal_comment'] = mb_substr(trim($internal),0,4000);
		$q = $this->db->getQueryBuilder();
		if ($old) {
			$q->update('callcrm_quality');
			foreach ($row as $k => $v) $q->set($k, $q->createNamedParameter($v));
			$q->where($q->expr()->eq('id', $q->createNamedParameter((int)$old['id'], IQueryBuilder::PARAM_INT)))->executeStatement();
			$id = (int)$old['id'];
		} else {
			$q->insert('callcrm_quality');
			foreach ($row + ['recording_id' => $rid, 'created_at' => $now] as $k => $v) $q->setValue($k, $q->createNamedParameter($v));
			$q->executeStatement();
			$id = (int)$q->getLastInsertId();
		}
		return $this->find($id);
	}

	/** Points par critère, note sur 100 (0 si un critère éliminatoire est relevé). Un critère noté « NA » (non applicable) est
	 *  retiré du calcul : ni ses points ni son maximum ne comptent. Chaque critère peut porter un commentaire (500 caractères). */
	public static function score(array $criteria, array $values): array {
		$scores = []; $total = 0; $max = 0; $elim = false;
		foreach ($criteria as $i => $c) {
			$raw = $values[$i] ?? $values[(string)$i] ?? 0;
			$note = is_array($raw) ? mb_substr(trim((string)($raw['note'] ?? '')), 0, 500) : '';
			$raw = is_array($raw) ? ($raw['value'] ?? 0) : $raw;
			$na = !$c['eliminatory'] && strtolower((string)$raw) === 'na';
			$v = $na ? null : (int)$raw;
			if ($c['eliminatory']) { $v = $v ? 1 : 0; $elim = $elim || $v === 1; }
			elseif (!$na) { $v = max(0, min((int)$c['max'], $v)); $total += $v; $max += (int)$c['max']; }
			$scores[] = $c + ['value' => $v] + ($na ? ['na' => true] : []) + ($note !== '' ? ['note' => $note] : []);
		}
		return [$scores, $elim || !$max ? 0 : (int)round(100 * $total / $max), $elim];
	}

	// ---------- Conversations WhatsApp ----------

	/** Conversations où un commercial a écrit pendant la période (7 derniers jours par défaut), avec l'évaluation éventuelle. */
	public function waItems(array $f, int $offset, int $now): array {
		$from = ($f['from'] ?? '') !== '' ? strtotime($f['from'] . ' 00:00:00') : $now - 7 * 86400;
		$to = ($f['to'] ?? '') !== '' ? strtotime($f['to'] . ' 23:59:59') : $now;
		$args = [$from, $to]; $where = '';
		if (($f['agent'] ?? '') !== '') { $where = ' AND m.user_id = ?'; $args[] = $f['agent']; }
		$qualification = $this->qualificationCondition($f['qualification'] ?? '', static function (string $value) use (&$args): string {
			$args[] = $value;
			return '?';
		});
		if ($qualification !== '') $where .= ' AND ' . $qualification;
		$rows = $this->db->executeQuery('SELECT m.conv_id, m.user_id, COUNT(*) AS messages, MIN(m.created_at) AS first_at, MAX(m.created_at) AS last_at,
				c.name, c.phone, c.prospect_id, p.firstname, p.lastname, p.assigned_to AS dossier_owner
			FROM `*PREFIX*callcrm_wa_msg` m JOIN `*PREFIX*callcrm_wa_conv` c ON c.id = m.conv_id
			LEFT JOIN `*PREFIX*callcrm_prospects` p ON p.id = c.prospect_id
			WHERE m.direction = \'out\' AND m.user_id IS NOT NULL AND m.user_id NOT IN (\'\', \'auto\') AND m.created_at BETWEEN ? AND ?' . $where . '
			GROUP BY m.conv_id, m.user_id, c.name, c.phone, c.prospect_id, p.firstname, p.lastname, p.assigned_to ORDER BY last_at DESC LIMIT 2000', $args)->fetchAll();
		$out = [];
		foreach ($rows as $r) {
			if (!TeamScope::canTarget((string)$r['user_id'])) continue;
			$e = $this->waEvaluation((int)$r['conv_id'], (string)$r['user_id'], (int)$r['first_at']);
			if (($f['state'] ?? '') === 'todo' && $e) continue;
			if (($f['state'] ?? '') === 'done' && !$e) continue;
			$out[] = $r + ['eval_id' => $e['id'] ?? null, 'score' => $e['score'] ?? null, 'eliminated' => $e['eliminated'] ?? null, 'ack' => $e['ack'] ?? null,
				'evaluator_uid' => $e['evaluator_uid'] ?? null, 'period_from' => $from, 'period_to' => $to];
		}
		return ['rows' => array_slice($out, $offset, 50), 'has_more' => count($out) > $offset + 50];
	}

	/** Tirage au hasard : jusqu'à $n conversations non évaluées par commercial, parmi les 7 derniers jours. */
	public function waSample(int $n, int $now, string $qualification = ''): array {
		$n = max(1, min(20, $n)); $rows = []; $pool = [];
		foreach ($this->waAll(['state' => 'todo', 'qualification' => $qualification], $now) as $r) $pool[$r['user_id']][] = $r;
		foreach ($pool as $list) { shuffle($list); $rows = array_merge($rows, array_slice($list, 0, $n)); }
		return ['rows' => $rows, 'has_more' => false];
	}

	private function waAll(array $f, int $now): array {
		$rows = []; $offset = 0;
		do { $page = $this->waItems($f, $offset, $now); $rows = array_merge($rows, $page['rows']); $offset += 50; } while ($page['has_more'] && $offset < 2000);
		return $rows;
	}

	/** Évaluation WhatsApp d'un commercial dans une conversation, dont la période couvre ou suit $since. */
	public function waEvaluation(int $conv, string $agent, int $since): ?array {
		$r = $this->db->executeQuery('SELECT * FROM `*PREFIX*callcrm_quality` WHERE kind = \'wa\' AND conv_id = ? AND agent_uid = ? AND period_to >= ? ORDER BY id DESC LIMIT 1',
			[$conv, $agent, $since])->fetch();
		return $r ? self::decode($r) : null;
	}

	/** Messages de la conversation pendant la période (et la veille, pour le contexte), au plus 300. */
	public function waMessages(int $conv, int $from, int $to): array {
		return $this->db->executeQuery('SELECT id, direction, type, body, user_id, created_at FROM `*PREFIX*callcrm_wa_msg` WHERE conv_id = ? AND created_at BETWEEN ? AND ?
			ORDER BY created_at, id LIMIT 300', [$conv, $from - 86400, $to])->fetchAll();
	}

	public function waConversation(int $conv): ?array {
		return $this->db->executeQuery('SELECT c.id, c.name, c.phone, c.prospect_id, p.firstname, p.lastname, p.assigned_to AS dossier_owner FROM `*PREFIX*callcrm_wa_conv` c
			LEFT JOIN `*PREFIX*callcrm_prospects` p ON p.id = c.prospect_id WHERE c.id = ?', [$conv])->fetch() ?: null;
	}

	/** Note les messages d'un commercial dans une conversation sur une période ; $id = évaluation à revoir. */
	public function evaluateWa(int $conv, string $agent, int $from, int $to, string $evaluator, array $values, string $comment, ?string $internal, int $id = 0): array {
		if (!$this->waConversation($conv) || $agent === '' || $from <= 0 || $to < $from) throw new \InvalidArgumentException('Conversation ou période invalide.');
		[$scores, $score, $elim] = self::score($this->grid('wa')['criteria'], $values);
		$now = time(); $old = $id ? $this->find($id) : $this->waEvaluation($conv, $agent, $from);
		if ($old && (($old['kind'] ?? '') !== 'wa' || (int)$old['conv_id'] !== $conv)) throw new \InvalidArgumentException('Évaluation introuvable.');
		$row = ['agent_uid' => $agent, 'evaluator_uid' => $evaluator, 'scores' => json_encode($scores, JSON_UNESCAPED_UNICODE), 'score' => $score,
			'eliminated' => $elim ? 1 : 0, 'comment' => mb_substr(trim($comment), 0, 4000), 'updated_at' => $now, 'read_at' => 0, 'ack' => 0, 'ack_comment' => '', 'ack_at' => 0];
		if ($internal !== null) $row['internal_comment'] = mb_substr(trim($internal), 0, 4000);
		$q = $this->db->getQueryBuilder();
		if ($old) {
			$q->update('callcrm_quality');
			foreach ($row as $k => $v) $q->set($k, $q->createNamedParameter($v));
			$q->where($q->expr()->eq('id', $q->createNamedParameter((int)$old['id'], IQueryBuilder::PARAM_INT)))->executeStatement();
			return $this->find((int)$old['id']);
		}
		$q->insert('callcrm_quality');
		foreach ($row + ['kind' => 'wa', 'recording_id' => 0, 'conv_id' => $conv, 'period_from' => $from, 'period_to' => $to, 'created_at' => $now] as $k => $v)
			$q->setValue($k, $q->createNamedParameter($v));
		$q->executeStatement();
		return $this->find((int)$q->getLastInsertId());
	}

	// ---------- Objectifs d'évaluation ----------

	/** Objectifs par commercial et par semaine (du dimanche au samedi) : appels et conversations WhatsApp. */
	public function targets(): array {
		$v = json_decode($this->config->getAppValue('callcrm', 'quality_targets', ''), true);
		return ['call' => max(0, min(50, (int)($v['call'] ?? 2))), 'wa' => max(0, min(50, (int)($v['wa'] ?? 2)))];
	}

	public function saveTargets(int $call, int $wa): array {
		$v = ['call' => max(0, min(50, $call)), 'wa' => max(0, min(50, $wa))];
		$this->config->setAppValue('callcrm', 'quality_targets', json_encode($v));
		return $v;
	}

	/** Évaluations faites depuis $since, par commercial et par type. */
	public function doneSince(int $since): array {
		$out = [];
		foreach ($this->db->executeQuery('SELECT agent_uid, kind, COUNT(*) AS n FROM `*PREFIX*callcrm_quality` WHERE created_at >= ? GROUP BY agent_uid, kind', [$since])->fetchAll() as $r) {
			$out[(string)$r['agent_uid']][(string)$r['kind']] = (int)$r['n'];
		}
		return $out;
	}

	/** Évaluations d'un commercial (les plus récentes d'abord), avec l'appel concerné. */
	public function mine(string $uid, int $offset): array {
		$q = $this->db->getQueryBuilder();
		$rows = $q->select('q.id', 'q.recording_id', 'q.score', 'q.eliminated', 'q.comment', 'q.scores', 'q.updated_at', 'q.read_at', 'q.evaluator_uid', 'q.ack', 'q.ack_comment', 'q.ack_at',
				'q.kind', 'q.conv_id', 'q.period_from', 'q.period_to', 'r.phone', 'r.direction', 'r.started_at', 'r.talk_duration', 'p.firstname', 'p.lastname')
			->selectAlias('c.name', 'wa_name')->selectAlias('c.phone', 'wa_phone')
			->from('callcrm_quality', 'q')->leftJoin('q', 'callcrm_pbx_recordings', 'r', $q->expr()->eq('r.id', 'q.recording_id'))
			->leftJoin('q', 'callcrm_wa_conv', 'c', $q->expr()->eq('c.id', 'q.conv_id'))
			->leftJoin('r', 'callcrm_prospects', 'p', $q->expr()->eq('p.id', 'r.prospect_id'))
			->where($q->expr()->eq('q.agent_uid', $q->createNamedParameter($uid)))
			->orderBy('q.updated_at', 'DESC')->setFirstResult(max(0, $offset))->setMaxResults(51)->executeQuery()->fetchAll();
		return ['rows' => array_map(fn($r) => self::decode($r), array_slice($rows, 0, 50)), 'has_more' => count($rows) > 50];
	}

	public function markRead(int $id, string $uid): void {
		$q = $this->db->getQueryBuilder();
		$q->update('callcrm_quality')->set('read_at', $q->createNamedParameter(time(), IQueryBuilder::PARAM_INT))
			->where($q->expr()->eq('id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->eq('agent_uid', $q->createNamedParameter($uid)))->executeStatement();
	}

	/** Réponse du commercial à son évaluation : 1 = compris, 2 = contesté (commentaire obligatoire). Renvoie l'évaluation, ou null si elle n'est pas à lui. */
	public function ack(int $id, string $uid, int $state, string $comment): ?array {
		$e = $this->find($id);
		if (!$e || (string)$e['agent_uid'] !== $uid) return null;
		if (!in_array($state, [1, 2], true)) throw new \InvalidArgumentException('Réponse invalide.');
		$comment = mb_substr(trim($comment), 0, 2000);
		if ($state === 2 && $comment === '') throw new \InvalidArgumentException('Expliquez en quelques mots ce que vous contestez.');
		$q = $this->db->getQueryBuilder();
		$q->update('callcrm_quality')->set('ack', $q->createNamedParameter($state, IQueryBuilder::PARAM_INT))->set('ack_comment', $q->createNamedParameter($comment))
			->set('ack_at', $q->createNamedParameter(time(), IQueryBuilder::PARAM_INT))->set('read_at', $q->createNamedParameter(time(), IQueryBuilder::PARAM_INT))
			->where($q->expr()->eq('id', $q->createNamedParameter($id, IQueryBuilder::PARAM_INT)))->executeStatement();
		return $this->find($id);
	}

	/**
	 * Tableau de bord : par commercial (nombre, moyenne, éliminatoires, contestations), par critère (taux de points obtenus,
	 * ou fréquence pour un critère éliminatoire, du plus raté au mieux réussi) et moyenne par semaine. Une note éliminée compte 0.
	 */
	public function report(int $from, int $until, array $filters, bool $internal): array {
		$q = $this->db->getQueryBuilder();
		$q->select('q.id','q.recording_id','q.agent_uid','q.evaluator_uid','q.score','q.eliminated','q.scores','q.ack','q.updated_at','q.comment','q.kind','q.conv_id')
			->selectAlias('r.user_id','recording_agent')->selectAlias('p.id','prospect_id')->selectAlias('p.lastname','lastname')->selectAlias('p.firstname','firstname')
			->selectAlias('p.c5','wilaya')->selectAlias('p.c2','product')->selectAlias('p.assigned_to','dossier_owner')
			->from('callcrm_quality','q')->leftJoin('q','callcrm_pbx_recordings','r',$q->expr()->eq('q.recording_id','r.id'))
			->leftJoin('r','callcrm_prospects','p',$q->expr()->eq('r.prospect_id','p.id'))
			->where($q->expr()->gte('q.updated_at',$q->createNamedParameter($from,IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->lt('q.updated_at',$q->createNamedParameter($until,IQueryBuilder::PARAM_INT)));
		if ($internal) $q->addSelect('q.internal_comment');
		TeamScope::actors($q,'q.agent_uid');
		foreach (['agent'=>'q.agent_uid','evaluator'=>'q.evaluator_uid'] as $key=>$column) {
			if ($filters[$key]!=='') $q->andWhere($q->expr()->eq($column,$q->createNamedParameter($filters[$key])));
		}
		if (in_array($filters['kind'] ?? '', ['call', 'wa'], true)) $q->andWhere($q->expr()->eq('q.kind', $q->createNamedParameter($filters['kind'])));
		if ($filters['members'] !== null) {
			if (!$filters['members']) return [];
			$q->andWhere($q->expr()->in('q.agent_uid',$q->createNamedParameter($filters['members'],IQueryBuilder::PARAM_STR_ARRAY)));
		}
		$rows = $q->orderBy('q.updated_at','DESC')->addOrderBy('q.id','DESC')->setMaxResults(10001)->executeQuery()->fetchAll();
		if (count($rows)>10000) throw new \InvalidArgumentException('Plus de 10 000 évaluations. Réduisez la période.');
		return $rows;
	}

	public function reportUsers(): array {
		$q = $this->db->getQueryBuilder();
		$q->selectDistinct('agent_uid','evaluator_uid')->from('callcrm_quality');
		TeamScope::actors($q,'agent_uid');
		return $q->executeQuery()->fetchAll();
	}

	public static function aggregate(array $rows): array {
		$agents = []; $crit = []; $weeks = []; $sum = 0;
		foreach ($rows as $r) {
			$s = (int)$r['eliminated'] ? 0 : (int)$r['score']; $sum += $s;
			$a = &$agents[(string)$r['agent_uid']];
			$a ??= ['uid' => (string)$r['agent_uid'], 'count' => 0, 'sum' => 0, 'eliminated' => 0, 'contested' => 0, 'last' => 0];
			$a['count']++; $a['sum'] += $s; $a['eliminated'] += (int)$r['eliminated'] ? 1 : 0; $a['contested'] += (int)$r['ack'] === 2 ? 1 : 0; $a['last'] = max($a['last'], (int)$r['updated_at']);
			unset($a);
			$w = date('o-\SW', (int)$r['updated_at']);
			$weeks[$w] ??= ['week' => $w, 'count' => 0, 'sum' => 0]; $weeks[$w]['count']++; $weeks[$w]['sum'] += $s;
			foreach (json_decode((string)($r['scores'] ?? '[]'), true) ?: [] as $c) {
				$k = (string)($c['label'] ?? ''); if ($k === '') continue;
				$c2 = &$crit[$k];
				$c2 ??= ['label' => $k, 'eliminatory' => !empty($c['eliminatory']), 'n' => 0, 'got' => 0, 'max' => 0, 'na' => 0];
				if (!empty($c['na'])) { $c2['na']++; unset($c2); continue; }  // non applicable : hors statistiques du critère
				$c2['n']++; $c2['got'] += (int)($c['value'] ?? 0); $c2['max'] += (int)($c['max'] ?? 0);
				unset($c2);
			}
		}
		$agents = array_values(array_map(fn($a) => $a + ['avg' => (int)round($a['sum'] / $a['count'])], $agents));
		usort($agents, fn($x, $y) => $x['avg'] <=> $y['avg']);
		// pct : taux de réussite (0-100) ; pour un éliminatoire, pct = % d'appels où il a été relevé.
		$crit = array_values(array_map(fn($c) => $c + ['pct' => $c['eliminatory'] ? (int)round(100 * $c['got'] / max(1, $c['n'])) : (int)round(100 * $c['got'] / max(1, $c['max']))], $crit));
		usort($crit, fn($x, $y) => [$x['eliminatory'], $x['pct']] <=> [$y['eliminatory'], $y['pct']]);
		ksort($weeks);
		$weeks = array_values(array_map(fn($w) => $w + ['avg' => (int)round($w['sum'] / $w['count'])], array_slice($weeks, -12)));
		return ['count' => count($rows), 'avg' => $rows ? (int)round($sum / count($rows)) : 0, 'agents' => $agents, 'criteria' => $crit, 'weeks' => $weeks];
	}
}
