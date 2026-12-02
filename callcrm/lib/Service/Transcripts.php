<?php
namespace OCA\CallCrm\Service;

use OCP\IConfig;
use OCP\IDBConnection;

/**
 * Transcriptions des enregistrements d'appels. Un service externe (Whisper, serveur de bureau) réserve des appels,
 * télécharge l'audio et renvoie le texte avec un jeton secret (seul son empreinte SHA-256 est gardée).
 * Segments : [{ch: 0 gauche = appelant | 1 droite = appelé | null mono, start, end, text}].
 */
class Transcripts {
	public const LEASE = 1800;
	public const MAX_ATTEMPTS = 3;
	/** Seul ce compte peut autoriser, renouveler ou arrêter le service (décision de la direction, 03/12/2026). */
	public const OWNER = 'admin.csm.nextcloud';
	public static function isOwner(string $uid): bool { return strtolower($uid) === self::OWNER; }
	public function __construct(private IDBConnection $db, private IConfig $config) {}

	public function enabled(): bool { return $this->config->getAppValue('callcrm', 'transcribe_token_hash', '') !== ''; }

	/** Nouveau jeton (montré une fois à l'administrateur) ; l'ancien cesse de fonctionner. */
	public function newToken(): string {
		$token = bin2hex(random_bytes(32));
		$this->config->setAppValue('callcrm', 'transcribe_token_hash', hash('sha256', $token));
		return $token;
	}
	public function disable(): void { $this->config->deleteAppValue('callcrm', 'transcribe_token_hash'); }

	public function checkToken(string $authorization): bool {
		$hash = $this->config->getAppValue('callcrm', 'transcribe_token_hash', '');
		if ($hash === '' || !preg_match('/^Bearer ([0-9a-f]{64})$/D', trim($authorization), $m)) return false;
		return hash_equals($hash, hash('sha256', $m[1]));
	}

	private function row(int $rid): ?array {
		$q = $this->db->getQueryBuilder();
		return $q->select('*')->from('callcrm_transcripts')->where($q->expr()->eq('recording_id', $q->createNamedParameter($rid)))->executeQuery()->fetch() ?: null;
	}

	/** Réserve jusqu'à $limit appels prêts à transcrire (les plus récents d'abord) pendant 30 minutes. */
	public function claim(int $limit, int $now): array {
		$limit = max(1, min(20, $limit));
		$sql = 'SELECT r.id, r.mime, r.direction, r.started_at, r.talk_duration, r.size FROM `*PREFIX*callcrm_pbx_recordings` r'
			. ' LEFT JOIN `*PREFIX*callcrm_transcripts` t ON t.recording_id = r.id'
			. " WHERE r.state = 'ready' AND (t.id IS NULL OR (t.state = 'processing' AND t.lease_until < ?) OR (t.state = 'failed' AND t.attempts < ? AND t.lease_until < ?))"
			. ' ORDER BY r.id DESC LIMIT ' . ($limit * 3);
		$out = [];
		foreach ($this->db->executeQuery($sql, [$now, self::MAX_ATTEMPTS, $now])->fetchAll() as $r) {
			if (count($out) >= $limit) break;
			$rid = (int)$r['id'];
			$t = $this->row($rid);
			if ($t === null) {
				try {
					$this->db->insertIfNotExist('*PREFIX*callcrm_transcripts', ['recording_id' => $rid, 'state' => 'processing', 'lease_until' => $now + self::LEASE,
						'attempts' => 0, 'created_at' => $now, 'updated_at' => $now], ['recording_id']) || throw new \RuntimeException();
				} catch (\Throwable $e) { continue; }  // déjà réservé par un autre passage
			} else {
				$q = $this->db->getQueryBuilder();
				$n = $q->update('callcrm_transcripts')->set('state', $q->createNamedParameter('processing'))->set('lease_until', $q->createNamedParameter($now + self::LEASE))
					->set('updated_at', $q->createNamedParameter($now))
					->where($q->expr()->eq('id', $q->createNamedParameter((int)$t['id'])))->andWhere($q->expr()->eq('lease_until', $q->createNamedParameter((int)$t['lease_until'])))
					->executeStatement();
				if ($n !== 1) continue;
			}
			$out[] = ['id' => $rid, 'mime' => $r['mime'], 'direction' => $r['direction'], 'started_at' => $r['started_at'], 'talk_duration' => (int)$r['talk_duration'], 'size' => (int)$r['size']];
		}
		return $out;
	}

	/** Résultat du service : texte et segments, ou erreur (nouvel essai plus tard, 3 au plus). */
	public function save(int $rid, $in, int $now): void {
		$t = $this->row($rid);
		if ($t === null || $t['state'] !== 'processing') throw new \InvalidArgumentException('Appel non réservé pour la transcription.');
		if (!is_array($in)) throw new \InvalidArgumentException('Résultat invalide.');
		$q = $this->db->getQueryBuilder();
		$q->update('callcrm_transcripts')->set('updated_at', $q->createNamedParameter($now))->set('lease_until', $q->createNamedParameter(0));
		if (($in['error'] ?? '') !== '') {
			$q->set('state', $q->createNamedParameter('failed'))->set('error', $q->createNamedParameter(mb_substr((string)$in['error'], 0, 255)))
				->set('attempts', $q->createNamedParameter((int)$t['attempts'] + 1))->set('lease_until', $q->createNamedParameter($now + 600));
		} else {
			$c = self::clean($in);
			$q->set('state', $q->createNamedParameter('done'))->set('text', $q->createNamedParameter($c['text']))
				->set('segments', $q->createNamedParameter(json_encode($c['segments'], JSON_UNESCAPED_UNICODE)))
				->set('model', $q->createNamedParameter($c['model']))->set('language', $q->createNamedParameter($c['language']))
				->set('error', $q->createNamedParameter(''));
		}
		$q->where($q->expr()->eq('id', $q->createNamedParameter((int)$t['id'])))->executeStatement();
	}

	/** Résultat validé et borné : segments (5 000 au plus, piste 0 / 1 / null), texte (200 000 caractères), modèle, langue. */
	public static function clean(array $in): array {
		$segments = [];
		foreach (array_slice(is_array($in['segments'] ?? null) ? $in['segments'] : [], 0, 5000) as $s) {
			if (!is_array($s) || !is_numeric($s['start'] ?? null) || !is_numeric($s['end'] ?? null)) throw new \InvalidArgumentException('Segment invalide.');
			$ch = $s['ch'] ?? null;
			$segments[] = ['ch' => $ch === 0 || $ch === 1 ? $ch : null, 'start' => round((float)$s['start'], 2), 'end' => round((float)$s['end'], 2),
				'text' => mb_substr(trim((string)($s['text'] ?? '')), 0, 2000)];
		}
		return ['segments' => $segments, 'text' => mb_substr(trim((string)($in['text'] ?? implode(' ', array_column($segments, 'text')))), 0, 200000),
			'model' => mb_substr((string)($in['model'] ?? ''), 0, 80), 'language' => mb_substr((string)($in['language'] ?? ''), 0, 16)];
	}

	/** Transcription terminée d'un appel (affichage), null sinon. */
	public function get(int $rid): ?array {
		$t = $this->row($rid);
		if ($t === null || $t['state'] !== 'done') return null;
		return ['text' => (string)$t['text'], 'segments' => json_decode((string)$t['segments'], true) ?: [], 'model' => (string)$t['model'], 'language' => (string)$t['language']];
	}

	public function stats(): array {
		$rows = $this->db->executeQuery('SELECT state, COUNT(*) n FROM `*PREFIX*callcrm_transcripts` GROUP BY state')->fetchAll();
		$ready = (int)$this->db->executeQuery("SELECT COUNT(*) FROM `*PREFIX*callcrm_pbx_recordings` WHERE state = 'ready'")->fetchOne();
		$out = ['enabled' => $this->enabled(), 'recordings' => $ready, 'done' => 0, 'processing' => 0, 'failed' => 0];
		foreach ($rows as $r) $out[$r['state']] = (int)$r['n'];
		return $out;
	}
}
