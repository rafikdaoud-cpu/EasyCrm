<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

use OCP\Http\Client\IClientService;
use OCP\IConfig;
use OCP\IDBConnection;

/**
 * Enquête de satisfaction WhatsApp : après un échange avec un commercial (dernier message = réponse d'un conseiller, plus de
 * réponse du client depuis le délai réglé, fenêtre WhatsApp de 24 h encore ouverte), le client reçoit 1 à 3 questions notées
 * de 1 à 5. Questions, remerciement, délai et intervalle entre deux enquêtes se règlent (droit « satisfaction »).
 */
class WaSurvey {
	public const KEY = 'wa_survey';
	private const WINDOW = 23 * 3600;   // marge sous la fenêtre WhatsApp de 24 h

	public function __construct(private IDBConnection $db, private IConfig $config, private Wa $wa, private IClientService $http) {}

	public static function defaults(): array {
		return ['enabled' => false, 'delay' => 30, 'cooldown' => 30,
			'questions' => [[
				'fr' => 'Merci pour votre échange avec notre conseiller. Comment notez-vous notre service ? Répondez par un chiffre de 1 (mauvais) à 5 (excellent).',
				'ar' => 'شكرًا على تواصلكم مع مستشارنا. كيف تقيّمون خدمتنا؟ أجيبوا برقم من 1 (سيء) إلى 5 (ممتاز).',
			]],
			'thanks' => ['fr' => 'Merci pour votre réponse, elle nous aide à nous améliorer.', 'ar' => 'شكرًا على إجابتكم، فهي تساعدنا على التحسن.']];
	}

	public function settings(): array {
		$v = json_decode($this->config->getAppValue('callcrm', self::KEY, ''), true);
		return is_array($v) ? array_replace(self::defaults(), $v) : self::defaults();
	}

	/** Réglages validés : 1 à 3 questions (français et arabe), délai 15 min à 23 h, intervalle 1 à 365 jours. */
	public function save(array $in): array {
		$text = fn($v, int $max) => mb_substr(trim((string)$v), 0, $max);
		$questions = [];
		foreach (array_slice(is_array($in['questions'] ?? null) ? $in['questions'] : [], 0, 3) as $q) {
			$fr = $text($q['fr'] ?? '', 600); $ar = $text($q['ar'] ?? '', 600);
			if ($fr === '' && $ar === '') continue;
			if ($fr === '' || $ar === '') throw new \InvalidArgumentException('Chaque question doit être rédigée en français et en arabe.');
			$questions[] = ['fr' => $fr, 'ar' => $ar];
		}
		if (!$questions) throw new \InvalidArgumentException('Indiquez au moins une question.');
		$thanks = ['fr' => $text($in['thanks']['fr'] ?? '', 600), 'ar' => $text($in['thanks']['ar'] ?? '', 600)];
		if ($thanks['fr'] === '' || $thanks['ar'] === '') throw new \InvalidArgumentException('Rédigez le message de remerciement en français et en arabe.');
		$v = ['enabled' => !empty($in['enabled']), 'delay' => max(15, min(1380, (int)($in['delay'] ?? 30))),
			'cooldown' => max(1, min(365, (int)($in['cooldown'] ?? 30))), 'questions' => $questions, 'thanks' => $thanks];
		$this->config->setAppValue('callcrm', self::KEY, json_encode($v, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		return $v;
	}

	/** Langue du client : écriture arabe ou darija (même en lettres latines) → arabe ; sinon français. */
	public static function lang(string $text): string {
		$arabic = preg_match_all('/\p{Arabic}/u', $text); $latin = preg_match_all('/[a-zà-ÿ]/iu', $text);
		if ($arabic && $arabic >= $latin) return 'ar';
		if (preg_match('/\b(wach|wesh|kayen|kayna|ch7al|chhal|bch7al|9dah|kifach|salam|slm|sahit|saha|bghit|nheb|rani|rak|mazal|khoya|3and\w*|ta3|bezaf|inchallah|hamdoulah)\b/iu', $text)
			|| preg_match('/[a-z][379][a-z]/i', $text)) return 'ar';
		return 'fr';
	}

	/** Note de 1 à 5 : « 4 », « ٤ », « 4/5 », « 4️⃣ », « ⭐⭐⭐⭐ » ; null si le message n'est pas une note. */
	public static function rating(string $text): ?int {
		$t = trim(strtr($text, ['١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', "\u{FE0F}" => '', "\u{20E3}" => '']));
		if (mb_strlen($t) > 20) return null;
		if (preg_match('/^([1-5])\s*(?:\/\s*5)?\s*[!.⭐*]*$/u', $t, $m)) return (int)$m[1];
		$stars = preg_match_all('/⭐|★/u', $t);
		return $stars >= 1 && $stars <= 5 && trim(preg_replace('/⭐|★/u', '', $t)) === '' ? $stars : null;
	}

	private function convs(int $now, array $s): array {
		return $this->db->executeQuery('SELECT c.id, c.wa_id, c.last_in_at, c.last_out_at FROM `*PREFIX*callcrm_wa_conv` c
			WHERE c.last_out_at > c.last_in_at AND c.last_in_at > ? AND c.last_out_at <= ?
			AND NOT EXISTS (SELECT 1 FROM `*PREFIX*callcrm_wa_survey` s WHERE s.conv_id = c.id AND s.sent_at > ?) LIMIT 50',
			[$now - self::WINDOW, $now - 60 * (int)$s['delay'], $now - 86400 * (int)$s['cooldown']])->fetchAll();
	}

	private function lastMessage(int $conv, string $direction): ?array {
		return $this->db->executeQuery('SELECT body, user_id, created_at FROM `*PREFIX*callcrm_wa_msg` WHERE conv_id = ? AND direction = ? ORDER BY created_at DESC, id DESC LIMIT 1',
			[$conv, $direction])->fetch() ?: null;
	}

	/** Le nom du commercial n'est jamais communiqué au client (consigne du 03/12/2026) : {conseiller} = « notre conseiller ». */
	public static function fill(string $text, string $lang): string {
		return str_replace('{conseiller}', $lang === 'ar' ? 'مستشارنا' : 'notre conseiller', $text);
	}

	/** Envoie les enquêtes dues (tâche de fond) ; renvoie le nombre d'envois. 8 h – 20 h (Alger), sauf le vendredi. */
	public function sendDue(int $now): int {
		$s = $this->settings();
		$local = (new \DateTimeImmutable('@' . $now))->setTimezone(new \DateTimeZone('Africa/Algiers'));
		if (!$s['enabled'] || (int)$local->format('w') === 5 || (int)$local->format('G') < 8 || (int)$local->format('G') >= 20) return 0;
		$sent = 0;
		foreach ($this->convs($now, $s) as $c) {
			$out = $this->lastMessage((int)$c['id'], 'out');
			// Le dernier message doit venir d'un conseiller (pas du robot ni d'une relance automatique).
			if (!$out || in_array((string)$out['user_id'], ['', 'auto'], true) || (int)$out['created_at'] < (int)$c['last_out_at']) continue;
			$in = $this->lastMessage((int)$c['id'], 'in');
			$lang = self::lang((string)($in['body'] ?? ''));
			$agent = (string)$out['user_id'];
			$text = self::fill($s['questions'][0][$lang], $lang);
			if (!$this->deliver((string)$c['wa_id'], $text)) continue;
			$this->db->executeStatement('INSERT INTO `*PREFIX*callcrm_wa_survey` (conv_id, agent_uid, lang, questions, step, answers, score, state, sent_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, 0, ?, ?, ?)',
				[(int)$c['id'], $agent, $lang, count($s['questions']), '[]', 'pending', $now, $now]);
			$sent++;
		}
		return $sent;
	}

	/** Message envoyé au client par le service WhatsApp et enregistré dans la conversation (auteur « auto »). */
	public function deliver(string $waId, string $text): bool {
		try {
			$res = $this->http->newClient()->post(rtrim($this->wa->conf('wa_service', 'http://127.0.0.1:8085'), '/') . '/send', [
				'headers' => ['X-CRM-Secret' => $this->wa->conf('wa_secret'), 'Content-Type' => 'application/json'],
				'body' => json_encode(['to' => $waId, 'text' => $text, 'user' => 'auto', 'user_name' => 'Enquête de satisfaction'], JSON_THROW_ON_ERROR),
				'timeout' => 30, 'http_errors' => false, 'nextcloud' => ['allow_local_address' => true]]);
			$j = json_decode((string)$res->getBody(), true) ?: [];
			if ($res->getStatusCode() >= 300 || empty($j['wamid'])) return false;
			$this->wa->record(['wa_id' => $waId, 'wamid' => $j['wamid'], 'direction' => 'out', 'type' => 'text', 'text' => $text, 'user' => 'auto', 'ts' => time(), 'status' => 'sent']);
			return true;
		} catch (\Throwable $e) { return false; }
	}

	/**
	 * Message du client pendant une enquête en cours (24 h) : une note enregistre la réponse et renvoie la question suivante ou
	 * le remerciement ; un autre message clôt l'enquête et renvoie null (le message suit son cours normal).
	 */
	public function answer(int $conv, string $text, int $now): ?string {
		$row = $this->db->executeQuery('SELECT * FROM `*PREFIX*callcrm_wa_survey` WHERE conv_id = ? AND state = ? AND sent_at > ? ORDER BY id DESC LIMIT 1',
			[$conv, 'pending', $now - 86400])->fetch();
		if (!$row) return null;
		$rating = self::rating($text);
		if ($rating === null) {
			$this->db->executeStatement('UPDATE `*PREFIX*callcrm_wa_survey` SET state = ?, updated_at = ? WHERE id = ?', [((int)$row['step'] ? 'done' : 'abandoned'), $now, (int)$row['id']]);
			return null;
		}
		$answers = json_decode((string)$row['answers'], true) ?: [];
		$answers[] = $rating;
		$step = count($answers);
		$s = $this->settings();
		$last = $step >= (int)$row['questions'] || !isset($s['questions'][$step]);
		$score = (int)round(100 * array_sum($answers) / count($answers));
		$this->db->executeStatement('UPDATE `*PREFIX*callcrm_wa_survey` SET answers = ?, step = ?, score = ?, state = ?, updated_at = ? WHERE id = ?',
			[json_encode($answers), $step, $score, $last ? 'done' : 'pending', $now, (int)$row['id']]);
		$lang = $row['lang'] === 'ar' ? 'ar' : 'fr';
		return $last ? self::fill($s['thanks'][$lang], $lang) : self::fill($s['questions'][$step][$lang], $lang);
	}

	/** Résultats sur la période : par commercial (envois, réponses, note moyenne), par question, réponses récentes. */
	public function results(int $from, int $to): array {
		$rows = $this->db->executeQuery('SELECT s.*, c.name, c.phone FROM `*PREFIX*callcrm_wa_survey` s LEFT JOIN `*PREFIX*callcrm_wa_conv` c ON c.id = s.conv_id
			WHERE s.sent_at BETWEEN ? AND ? ORDER BY s.sent_at DESC', [$from, $to])->fetchAll();
		return self::aggregate($rows);
	}

	public static function aggregate(array $rows): array {
		$agents = []; $questions = []; $all = []; $recent = [];
		foreach ($rows as $r) {
			$a = &$agents[(string)$r['agent_uid']];
			$a ??= ['uid' => (string)$r['agent_uid'], 'sent' => 0, 'answered' => 0, 'sum' => 0, 'n' => 0];
			$a['sent']++;
			$answers = json_decode((string)$r['answers'], true) ?: [];
			if ($answers) {
				$a['answered']++;
				foreach ($answers as $i => $v) { $a['sum'] += $v; $a['n']++; $questions[$i][] = $v; $all[] = $v; }
				if (count($recent) < 50) $recent[] = ['agent_uid' => (string)$r['agent_uid'], 'name' => (string)($r['name'] ?? ''), 'conv_id' => (int)$r['conv_id'],
					'answers' => $answers, 'at' => (int)$r['updated_at']];
			}
			unset($a);
		}
		$avg = fn(array $l) => $l ? round(array_sum($l) / count($l), 2) : null;
		$agents = array_values(array_map(fn($a) => ['uid' => $a['uid'], 'sent' => $a['sent'], 'answered' => $a['answered'],
			'rate' => (int)round(100 * $a['answered'] / max(1, $a['sent'])), 'avg' => $a['n'] ? round($a['sum'] / $a['n'], 2) : null], $agents));
		usort($agents, fn($x, $y) => ($y['avg'] ?? -1) <=> ($x['avg'] ?? -1));
		ksort($questions);
		return ['sent' => count($rows), 'answered' => count(array_filter($rows, fn($r) => (json_decode((string)$r['answers'], true) ?: []) !== [])),
			'avg' => $avg($all), 'agents' => $agents, 'questions' => array_map($avg, array_values($questions)), 'recent' => $recent];
	}
}
