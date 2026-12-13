<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

use OCP\IDBConnection;

/**
 * Délais de réponse WhatsApp des commerciaux, en heures ouvrées (dimanche au jeudi et samedi, 8 h 30 – 16 h 30, Alger ;
 * vendredi fermé, comme le robot). Un délai court du premier message du client resté sans réponse jusqu'à la réponse d'un
 * conseiller ; une vraie réponse du robot l'annule, un passage de main du robot non.
 */
class WaResponse {
	public const WAIT_ALERT = 2 * 3600;   // client sans réponse depuis 2 heures ouvrées : alerte au superviseur
	private const OPEN = 8 * 3600 + 30 * 60, CLOSE = 16 * 3600 + 30 * 60;

	public function __construct(private IDBConnection $db) {}

	/** Secondes ouvrées entre $a et $b. */
	public static function businessSeconds(int $a, int $b): int {
		if ($b <= $a) return 0;
		$zone = new \DateTimeZone('Africa/Algiers');
		$day = (new \DateTimeImmutable('@' . $a))->setTimezone($zone)->setTime(0, 0);
		$total = 0;
		for ($i = 0; $i < 62 && $day->getTimestamp() < $b; $i++, $day = $day->modify('+1 day')) {
			if ((int)$day->format('w') === 5) continue;  // vendredi
			$start = $day->getTimestamp() + self::OPEN; $end = $day->getTimestamp() + self::CLOSE;
			$total += max(0, min($b, $end) - max($a, $start));
		}
		return $total;
	}

	/**
	 * Parcourt les messages (triés par conversation puis par date) : délais de première réponse par conseiller, et conversations
	 * dont le client attend encore à $now. $rows : conv_id, direction, type, user_id, body, created_at.
	 */
	public static function analyse(array $rows, int $now): array {
		$delays = []; $waiting = []; $conv = null; $pending = null;
		$flush = function () use (&$waiting, &$conv, &$pending, $now) {
			if ($conv !== null && $pending !== null) $waiting[$conv] = ['conv_id' => (int)$conv, 'since' => $pending, 'wait' => self::businessSeconds($pending, $now)];
		};
		foreach ($rows as $r) {
			if ($r['conv_id'] !== $conv) { $flush(); $conv = $r['conv_id']; $pending = null; }
			$at = (int)$r['created_at']; $user = (string)($r['user_id'] ?? '');
			if ($r['direction'] === 'in') { $pending ??= $at; continue; }
			if ($user === 'auto') { if (!WaInsights::isHandoff((string)$r['body'], (string)($r['type'] ?? ''))) $pending = null; continue; }
			if ($user !== '' && $pending !== null) { $delays[] = ['agent' => $user, 'at' => $at, 'delay' => self::businessSeconds($pending, $at)]; $pending = null; }
		}
		$flush();
		return ['delays' => $delays, 'waiting' => array_values($waiting)];
	}

	private function messages(int $since): array {
		return $this->db->executeQuery('SELECT conv_id, direction, type, user_id, body, created_at FROM `*PREFIX*callcrm_wa_msg` WHERE created_at >= ? ORDER BY conv_id, created_at, id', [$since])->fetchAll();
	}

	/** Par conseiller : réponses, délai moyen et médian (heures ouvrées), part sous 1 h — 7 derniers jours et 7 précédents. */
	public static function weekly(array $delays, int $now): array {
		$out = [];
		foreach ($delays as $d) {
			$age = $now - $d['at'];
			$k = $age < 7 * 86400 ? 'current' : ($age < 14 * 86400 ? 'previous' : null);
			if ($k !== null) $out[$d['agent']][$k][] = $d['delay'];
		}
		$sum = function (array $list): array {
			sort($list); $n = count($list);
			return ['replies' => $n, 'avg' => $n ? (int)round(array_sum($list) / $n) : null, 'median' => $n ? $list[intdiv($n, 2)] : null,
				'within_hour' => $n ? (int)round(100 * count(array_filter($list, fn($s) => $s <= 3600)) / $n) : null];
		};
		foreach ($out as $agent => $weeks) $out[$agent] = ['current' => $sum($weeks['current'] ?? []), 'previous' => $sum($weeks['previous'] ?? [])];
		return $out;
	}

	/** Tableau complet et conversations en attente (clients sans réponse), avec le commercial de la conversation. */
	public function report(int $now): array {
		$a = self::analyse($this->messages($now - 21 * 86400), $now);
		$waiting = array_values(array_filter($a['waiting'], fn($w) => $w['wait'] >= self::WAIT_ALERT));
		if ($waiting) {
			$ids = array_column($waiting, 'conv_id');
			$convs = [];
			foreach ($this->db->executeQuery('SELECT id, name, phone, assigned_to, status FROM `*PREFIX*callcrm_wa_conv` WHERE id IN (' . implode(',', array_map('intval', $ids)) . ')')->fetchAll() as $c) $convs[(int)$c['id']] = $c;
			// Conversation classée (lue / résolue) : le client n'attend plus.
			$waiting = array_values(array_filter(array_map(fn($w) => $w + ['name' => $convs[$w['conv_id']]['name'] ?? '', 'phone' => $convs[$w['conv_id']]['phone'] ?? '',
				'owner' => (string)($convs[$w['conv_id']]['assigned_to'] ?? ''), 'status' => (string)($convs[$w['conv_id']]['status'] ?? '')], $waiting),
				fn($w) => $w['status'] !== 'resolu'));
			usort($waiting, fn($x, $y) => $y['wait'] <=> $x['wait']);
		}
		return ['agents' => self::weekly($a['delays'], $now), 'waiting' => $waiting];
	}
}
