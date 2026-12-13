<?php
namespace OCA\CallCrm\Service;

use OCP\IDBConnection;

/**
 * Apprentissage du robot WhatsApp à partir des conversations : questions des clients auxquelles un conseiller a répondu
 * (le robot n'avait pas de réponse), et bilan de la semaine. Rien n'est envoyé aux clients : un responsable valide.
 */
class WaInsights {
	/** Messages du robot qui passent la main à un conseiller. */
	public const HANDOFF = ['سيتابع أحد مستشارينا', 'Un commercial reprendra', 'Un conseiller reprendra', 'سنرد عليكم عند استئناف العمل',
		// Relance automatique et message hors horaires : ce ne sont pas des réponses à la question du client.
		'Comment puis-je vous aider', 'كيف يمكنني مساعدتكم', 'Message automatique', 'رسالة آلية'];

	public function __construct(private IDBConnection $db) {}

	public static function isHandoff(string $text, string $type = ''): bool {
		if (in_array($type, ['bot_resume', 'bot_after_hours'], true)) return false;
		if ($type === 'bot_handoff') return true;
		foreach (self::HANDOFF as $mark) { if (str_contains($text, $mark)) return true; }
		return false;
	}

	/** Résumé composé de messages réels, dans la conversation déjà autorisée. */
	public static function handoffSummary(array $messages): ?array {
		$handoff = null;
		$client = [];
		$answers = [];
		$model = '';
		foreach (array_slice($messages, -30) as $message) {
			$text = trim((string)$message['body']);
			if ($message['dir'] === 'in') {
				if ($text !== '' && in_array($message['type'], ['text', 'interactive'], true)) {
					$client = array_slice([...$client, mb_substr($text, 0, 240)], -3);
				}
				continue;
			}
			if ($message['status'] === 'failed' || $text === '') continue;
			if ($message['user'] !== 'auto') {
				if ($message['user']) { $handoff = null; $client = []; $answers = []; $model = ''; }
				continue;
			}
			if (preg_match('/(?:Pour le |بالنسبة لـ )([^,،\n]+)(?:, la mensualité|، القسط)/u', $text, $m)
				|| preg_match('/^([^\n.]+?) (?:est disponible en stock|متوفر في المخزون)\./mu', $text, $m)) {
				$model = mb_substr($m[1], 0, 100);
			}
			if ($message['type'] === 'bot_handoff') {
				$handoff = mb_substr($text, 0, 360);
			} elseif (!self::isHandoff($text, $message['type'])) {
				$answers = array_slice([...$answers, mb_substr($text, 0, 260)], -3);
				// Après le transfert, une réponse complémentaire du robot ne vaut pas clôture par le commercial.
				if ($handoff === null) $client = [];
			}
		}
		return $handoff === null ? null : ['model'=>$model, 'answers'=>$answers, 'pending'=>$client, 'handoff'=>$handoff];
	}

	private function messages(int $since): array {
		return $this->db->executeQuery('SELECT conv_id, direction, type, body, user_id, created_at FROM `*PREFIX*callcrm_wa_msg`'
			. ' WHERE created_at >= ? ORDER BY conv_id, created_at, id', [$since])->fetchAll();
	}

	/**
	 * Couples « question du client → première réponse d'un conseiller » (dans les 12 h), quand le robot n'a pas répondu
	 * lui-même ou a passé la main. Les plus récents d'abord, une fois par question, sans ceux déjà traités.
	 */
	public static function pairsFrom(array $rows, array $done, int $limit = 40): array {
		$pairs = []; $conv = null; $question = []; $asked = 0;
		foreach ($rows as $r) {
			if ($r['conv_id'] !== $conv) { $conv = $r['conv_id']; $question = []; }
			$body = trim((string)$r['body']);
			if ($r['direction'] === 'in') {
				if ($r['type'] === 'text' && $body !== '') { $question[] = $body; $question = array_slice($question, -3); $asked = (int)$r['created_at']; }
				continue;
			}
			$user = (string)($r['user_id'] ?? '');
			if ($user === 'auto') { if (!self::isHandoff($body, (string)($r['type'] ?? ''))) $question = []; continue; }
			if ($user === '' || !$question || $body === '' || (int)$r['created_at'] - $asked > 12 * 3600) { $question = []; continue; }
			$q = mb_substr(implode(' / ', $question), 0, 300);
			$hash = substr(hash('sha256', mb_strtolower($q) . "\n" . $body), 0, 16);
			$key = mb_strtolower(preg_replace('/[^\p{L}\p{N}]+/u', ' ', $q));
			if (mb_strlen($body) >= 5 && !in_array($hash, $done, true)) {
				$pairs[$key] = ['hash' => $hash, 'question' => $q, 'answer' => mb_substr($body, 0, 1000), 'at' => (int)$r['created_at']];
			}
			$question = [];
		}
		$pairs = array_values($pairs);
		usort($pairs, fn($a, $b) => $b['at'] <=> $a['at']);
		return array_slice($pairs, 0, $limit);
	}

	public function pairs(array $done): array { return self::pairsFrom($this->messages(time() - 30 * 86400), $done); }

	/** Bilan : 7 derniers jours et les 7 précédents. */
	public static function statsFrom(array $rows, int $now): array {
		$week = fn() => ['conversations' => [], 'questions' => 0, 'bot' => 0, 'handoffs' => 0, 'agents' => 0];
		$out = ['current' => $week(), 'previous' => $week()];
		foreach ($rows as $r) {
			$age = $now - (int)$r['created_at'];
			$k = $age < 7 * 86400 ? 'current' : ($age < 14 * 86400 ? 'previous' : null);
			if ($k === null) continue;
			$out[$k]['conversations'][$r['conv_id']] = true;
			$user = (string)($r['user_id'] ?? '');
			if ($r['direction'] === 'in') $out[$k]['questions']++;
			elseif ($user === 'auto') { $out[$k]['bot']++; if (self::isHandoff((string)$r['body'], (string)($r['type'] ?? ''))) $out[$k]['handoffs']++; }
			elseif ($user !== '') $out[$k]['agents']++;
		}
		foreach ($out as $k => $v) {
			$out[$k]['conversations'] = count($v['conversations']);
			$out[$k]['handoff_rate'] = $v['bot'] ? round(100 * $v['handoffs'] / $v['bot']) : 0;
		}
		return $out;
	}

	public function stats(): array { return self::statsFrom($this->messages(time() - 14 * 86400), time()); }
}
