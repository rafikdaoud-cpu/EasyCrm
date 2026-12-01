<?php
namespace OCA\CallCrm\Service;

use OCP\IConfig;

class WaLearning {
	public const INTENTS = ['price', 'delivery', 'dossier', 'duration', 'eligibility'];
	private const WORD_MEANINGS = ['yes', 'no', 'price', 'delivery', 'dossier', 'duration', 'eligibility'];
	private const PREFIX = 'wa_learning_';
	private const LIMIT = 300;
	private const RETENTION = 30 * 86400;

	public function __construct(private IConfig $config) {}

	public function rows(): array {
		$rows = [];
		foreach ($this->config->getAppKeys('callcrm') as $key) {
			if (!str_starts_with($key, self::PREFIX)) continue;
			$row = json_decode($this->config->getAppValue('callcrm', $key), true);
			if (is_array($row) && ($row['status'] === 'published' || $row['updated'] >= time() - self::RETENTION)) {
				$rows[substr($key, strlen(self::PREFIX))] = $row;
			}
		}
		return $rows;
	}

	public function aliases(): array {
		$aliases = [];
		foreach ($this->rows() as $row) {
			if ($row['status'] === 'published' && ($row['kind'] ?? 'phrase') === 'phrase') $aliases[$row['phrase']] = $row['intent'];
		}
		return $aliases;
	}

	public function dictionary(): array {
		$words = [];
		foreach ($this->rows() as $row) {
			if ($row['status'] === 'published' && ($row['kind'] ?? '') === 'word') $words[$row['phrase']] = $row['intent'];
		}
		return $words;
	}

	private function write(string $id, array $row): void {
		$this->config->setAppValue('callcrm', self::PREFIX.$id, json_encode($row, JSON_THROW_ON_ERROR));
	}

	public function submit(string $phrase, ?string $intent, ?string $uid, string $kind = 'phrase'): string {
		$phrase = mb_strtolower(trim(preg_replace('/\s+/u', ' ', $phrase) ?? ''));
		$word = $kind === 'word';
		if (!in_array($kind, ['phrase', 'word'], true) || ($word && $uid === null)) {
			throw new \InvalidArgumentException('Type de suggestion invalide.');
		}
		$meanings = $word ? self::WORD_MEANINGS : self::INTENTS;
		if (($word && (!preg_match('/^[\p{L}\p{M}\p{N}-]{1,40}$/uD', $phrase) || !preg_match('/\p{L}/u', $phrase)))
			|| mb_strlen($phrase) < ($word ? 1 : 3) || mb_strlen($phrase) > 160 || !preg_match('/^[\p{L}\p{M}\p{N} ’\'؟?!.,-]+$/uD', $phrase)
			|| preg_match('/\p{N}(?:[ .-]*\p{N}){3,}/u', $phrase)
			|| ($intent !== null && !in_array($intent, $meanings, true))) {
			throw new \InvalidArgumentException('Saisis une courte formulation sans coordonnées ni référence de dossier.');
		}
		$folded = \Normalizer::normalize($phrase, \Normalizer::FORM_KD) ?: $phrase;
		$folded = preg_replace('/\p{M}+/u', '', $folded);
		$normalized = trim(preg_replace('/[^\p{L}\p{N}]+/u', ' ', $folded));
		if ($normalized === '') throw new \InvalidArgumentException('La formulation doit contenir des mots.');
		// Nextcloud limite les clés de configuration à 64 caractères, préfixe compris.
		$id = substr(hash('sha256', $word ? 'word:'.$normalized : $normalized), 0, 48);
		$rows = $this->rows();
		$row = $rows[$id] ?? ['phrase'=>$phrase, 'kind'=>$kind, 'count'=>0, 'intent'=>null, 'author'=>null, 'status'=>'pending'];
		if ($uid !== null && ($row['status'] !== 'pending' || ($row['author'] !== null && $row['author'] !== $uid))) {
			throw new \InvalidArgumentException('Cette formulation a déjà été proposée.');
		}
		if ($row['status'] !== 'pending') return $id;
		if (!isset($rows[$id]) && count($rows) >= self::LIMIT) throw new \InvalidArgumentException('La liste des suggestions est pleine.');
		if (!isset($rows[$id])) {
			foreach ($this->config->getAppKeys('callcrm') as $key) {
				if (str_starts_with($key, self::PREFIX) && !isset($rows[substr($key, strlen(self::PREFIX))])) {
					$this->config->deleteAppValue('callcrm', $key);
				}
			}
		}
		if ($uid === null) {
			$row['count']++;
		} else {
			$row['intent'] = $intent;
			$row['author'] = $uid;
		}
		$row['updated'] = time();
		$this->write($id, $row);
		return $id;
	}

	public function review(string $id, string $intent, bool $publish): void {
		$row = $this->rows()[$id] ?? null;
		$meanings = ($row['kind'] ?? 'phrase') === 'word' ? self::WORD_MEANINGS : self::INTENTS;
		if (!$row || ($publish && !in_array($intent, $meanings, true))) {
			throw new \InvalidArgumentException('Suggestion ou thème invalide.');
		}
		$row['intent'] = $publish ? $intent : null;
		$row['status'] = $publish ? 'published' : 'dismissed';
		$row['updated'] = time();
		$this->write($id, $row);
	}
}
