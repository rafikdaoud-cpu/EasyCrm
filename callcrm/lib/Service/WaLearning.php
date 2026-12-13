<?php
namespace OCA\CallCrm\Service;

use OCP\IConfig;

class WaLearning {
	public const INTENTS = ['price', 'delivery', 'dossier', 'duration', 'eligibility', 'showroom', 'callback', 'cash', 'fees', 'down_payment',
		'amount', 'islamic', 'tracking', 'website'];
	private const ANSWERS = 'wa_bot_answers';
	private const PAIRS_DONE = 'wa_learning_pairs_done';
	private const WORD_MEANINGS = ['yes', 'no', 'price', 'delivery', 'dossier', 'duration', 'eligibility', 'showroom', 'callback', 'cash'];
	private const PREFIX = 'wa_learning_';
	private const LIMIT = 300;
	private const RETENTION = 30 * 86400;

	public function __construct(private IConfig $config) {}

	public function collection(): ?bool {
		return match ($this->config->getAppValue('callcrm', 'wa_unresolved_collect', '')) {
			'1' => true,
			'0' => false,
			default => null,
		};
	}

	public function setCollection(bool $enabled): void {
		$this->config->setAppValue('callcrm', 'wa_unresolved_collect', $enabled ? '1' : '0');
	}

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

	/** Réponses types du robot, créées et validées par un responsable (souvent à partir d'une réponse de conseiller). */
	public function answers(): array {
		$list = json_decode($this->config->getAppValue('callcrm', self::ANSWERS, '[]'), true);
		return is_array($list) ? array_values($list) : [];
	}

	/** Enregistre (ou remplace, avec $id) une réponse type : formulations du client, texte français et arabe. */
	public function saveAnswer(array $phrases, string $fr, string $ar, string $uid, string $id = ''): array {
		$clean = [];
		foreach ($phrases as $p) {
			$p = mb_strtolower(trim(preg_replace('/\s+/u', ' ', (string)$p) ?? ''));
			if ($p === '') continue;
			if (mb_strlen($p) < 3 || mb_strlen($p) > 80 || preg_match('/\p{N}(?:[ .-]*\p{N}){5,}|@|https?:/u', $p)) {
				throw new \InvalidArgumentException('Formulation « ' . $p . ' » : 3 à 80 caractères, sans numéro ni adresse.');
			}
			$clean[$p] = true;
		}
		$fr = trim($fr); $ar = trim($ar);
		if (!$clean || count($clean) > 15) throw new \InvalidArgumentException('Indiquez 1 à 15 formulations du client.');
		if ($fr === '' && $ar === '') throw new \InvalidArgumentException('Rédigez la réponse en français ou en arabe.');
		foreach ([$fr, $ar] as $text) {
			if (mb_strlen($text) > 1000) throw new \InvalidArgumentException('Réponse trop longue (1 000 caractères au plus).');
			// Les prix changent : le robot les calcule lui-même, une réponse type n'en contient pas.
			if (preg_match('/\d[\d .,\x{00a0}\x{202f}]*\s*(?:da|dzd|dinars?|د\.?\s*ج|دج|دينار)(?!\p{L})/iu', $text)) {
				throw new \InvalidArgumentException('Pas de prix ni de mensualité dans une réponse type : le robot les calcule lui-même.');
			}
		}
		$list = $this->answers();
		$row = ['id' => $id !== '' ? $id : bin2hex(random_bytes(6)), 'phrases' => array_keys($clean), 'fr' => $fr, 'ar' => $ar, 'author' => $uid, 'updated' => time()];
		$found = false;
		foreach ($list as $i => $old) { if ($old['id'] === $row['id']) { $list[$i] = $row; $found = true; } }
		if (!$found) {
			if ($id !== '') throw new \InvalidArgumentException('Réponse type introuvable.');
			if (count($list) >= 200) throw new \InvalidArgumentException('200 réponses types au plus.');
			$list[] = $row;
		}
		$this->config->setAppValue('callcrm', self::ANSWERS, json_encode(array_values($list), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
		return $row;
	}

	public function deleteAnswer(string $id): void {
		$list = array_values(array_filter($this->answers(), fn($a) => $a['id'] !== $id));
		$this->config->setAppValue('callcrm', self::ANSWERS, json_encode($list, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
	}

	/** Version envoyée au robot : formulations et textes seulement. */
	public function botAnswers(): array {
		return array_map(fn($a) => ['phrases' => $a['phrases'], 'fr' => $a['fr'], 'ar' => $a['ar']], $this->answers());
	}

	/** Suggestions « question → réponse du conseiller » déjà traitées (transformées ou écartées). */
	public function pairsDone(): array {
		$list = json_decode($this->config->getAppValue('callcrm', self::PAIRS_DONE, '[]'), true);
		return is_array($list) ? $list : [];
	}

	public function markPair(string $hash): void {
		if (!preg_match('/^[0-9a-f]{16}$/D', $hash)) throw new \InvalidArgumentException('Suggestion invalide.');
		$list = array_values(array_unique(array_merge([$hash], $this->pairsDone())));
		$this->config->setAppValue('callcrm', self::PAIRS_DONE, json_encode(array_slice($list, 0, 1000)));
	}
}
