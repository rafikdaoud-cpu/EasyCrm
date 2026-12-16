<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

/**
 * Mode d’emploi de Call CRM : fiches vérifiées dans les écrans (assistant_guides.json, repris à l’identique dans Gestion).
 * Ollama choisit une fiche, il n’en rédige jamais le texte. Même logique que callcrm/assistant_help.py de Gestion.
 */
final class AssistantHelp {
	private const HOW = '/^(?:bonjour |salut |svp |salam |dis moi |je veux savoir |je voudrais savoir |aide moi a |aidez moi a )*(?:comment|a quoi sert|que veut dire|que signifie|quelle est la difference|difference entre|puis je|je n arrive pas|j arrive pas|je ne peux pas|je peux pas|je ne trouve pas|je trouve pas|je ne vois pas|je ne vois plus|je vois pas|impossible de|pourquoi je|j ai oublie|j ai perdu|mode d emploi|procedure|etapes|que faire|quoi faire|qui peut|kifach|kifah|kifech|kifache|kifeche|kif|wach nadir|wach ndir|wesh ndir|wach ma3na|ma n9derch|man9derch|manich|كيف|كيفاش|كيفية|ما معنى|واش معنى|واش ندير|هل يمكنني|هل استطيع)(?= |$)|(?:que|quoi|comment) faire$/u';
	/** Ces tournures peuvent aussi demander un chiffre : « je veux voir les dépenses », « c’est quoi le stock ce mois ». */
	private const MAYBE_HOW = '/^(?:bonjour |salut |svp |salam |dis moi |je veux savoir |je voudrais savoir |aide moi a |aidez moi a )*(?:ou(?! en (?:est|sont))|explique|expliquez|c est quoi|qu est ce que?|peut on|win|wine|wach hiya|wach howa|وين|اين|ما هو|ما هي|واش هو|واش هي|(?:je veux|je voudrais|je souhaite|j aimerais|je peux|est ce que je peux|est ce qu on peut) (?!voir |avoir |connaitre |consulter )\\w+(?:er|ir|re|oir)|(?:n7eb|nheb) (?!nchouf|na3ref)n\\w+|نحب (?!نشوف|نعرف)ن\\w+)(?= |$)/u';
	private const FIGURES = '/\\b(?:combien|ce mois|cette semaine|mois dernier|semaine derniere|hier|aujourd hui|lyoum|lbareh)\\b|اليوم|البارح|هذا الشهر|شحال/u';
	private const STOP = 'a aimerais arrive au aux avec bonjour c ce ces cette comment d dans de des du el elle en est et etre explique expliquez f faire fait faut fi il ils j je kif kifach kifah kifech l la le les leur li lui m ma me merci mes moi mon n n7eb nadir ndir ne nheb nos notre nous on ou par pas peut peux plus pour puis qu quand que quel quelle quelles quels qui quoi rah rahi s sa salut savoir se sert ses si son sont souhaite sur svp t ta ta3 te tes toi ton trouve tu un une veux voir vois vos votre voudrais vous wach win wine y اريد ال الى اين على عن في كيف كيفاش ما مع معنى من نحب هل هو هي واش وين';
	private static ?array $guides = null;
	private static ?array $index = null;

	private static function guides(): array {
		return self::$guides ??= json_decode((string)file_get_contents(__DIR__ . '/assistant_guides.json'), true, 16, JSON_THROW_ON_ERROR);
	}

	public static function title(string $topic): string { return self::guides()[$topic]['title'] ?? ''; }

	public static function key(string $text): string {
		$text = mb_strtolower($text);
		$folded = class_exists(\Normalizer::class) ? (\Normalizer::normalize($text, \Normalizer::FORM_KD) ?: $text) :
			strtr($text, ['à'=>'a','â'=>'a','ä'=>'a','ç'=>'c','é'=>'e','è'=>'e','ê'=>'e','ë'=>'e','î'=>'i','ï'=>'i',
				'ô'=>'o','ö'=>'o','ù'=>'u','û'=>'u','ü'=>'u','œ'=>'oe','أ'=>'ا','إ'=>'ا','آ'=>'ا']);
		$folded = preg_replace('/\p{M}+/u', '', $folded);
		return trim(preg_replace('/[^\p{L}\p{N}]+/u', ' ', $folded) ?? '');
	}

	/** @return string[] */
	private static function words(string $text): array {
		static $stop = null;
		$stop ??= array_flip(explode(' ', self::STOP));
		$found = [];
		foreach (explode(' ', self::key($text)) as $word) {
			if ($word === '' || isset($stop[$word])) continue;
			if (str_starts_with($word, 'ال') && mb_strlen($word) > 4) $word = mb_substr($word, 2);
			elseif (mb_strlen($word) > 3 && in_array($word[-1], ['s', 'x'], true)) $word = substr($word, 0, -1);
			$found[] = $word;
		}
		return $found;
	}

	/** Même mot, ou même début de cinq lettres au moins (réaffecter / réaffectation). */
	private static function near(string $a, string $b): float {
		if ($a === $b) return 1.0;
		$x = mb_str_split($a);
		$y = mb_str_split($b);
		$shortest = min(count($x), count($y));
		for ($common = 0; $common < $shortest && $x[$common] === $y[$common]; $common++);
		return $common >= 5 && $common >= $shortest - 2 ? 0.75 : 0.0;
	}

	/** @return array{0: array, 1: array} mots des formulations de chaque fiche, poids de chaque mot (rare = fort) */
	private static function index(): array {
		if (self::$index !== null) return self::$index;
		$phrases = $seen = [];
		foreach (self::guides() as $key=>$guide) {
			$phrases[$key] = array_map(self::words(...), [$guide['title'], ...$guide['terms']]);
			foreach (array_unique(array_merge(...$phrases[$key])) as $word) $seen[$word] = ($seen[$word] ?? 0) + 1;
		}
		return self::$index = [$phrases, array_map(static fn(int $count): float => 1 + log(count($phrases) / $count), $seen)];
	}

	/** Fiches classées par ressemblance avec la question : [clé => note], la meilleure d’abord. */
	public static function rank(string $question): array {
		[$phrases, $weights] = self::index();
		$asked = self::words($question);
		$scores = [];
		foreach ($asked ? $phrases : [] as $key=>$lists) {
			$best = 0.0;
			foreach ($lists as $words) {
				$total = $got = 0.0;
				foreach ($words as $word) {
					$total += $weights[$word];
					$got += $weights[$word] * max(array_map(static fn(string $other): float => self::near((string)$word, $other), $asked));
				}
				if ($total) $best = max($best, $got * $got / $total);
			}
			if ($best) $scores[$key] = $best;
		}
		arsort($scores);
		return $scores;
	}

	/** Tournure « comment… » sans équivoque, même si la question nomme un chiffre. */
	public static function asksHow(string $question): bool {
		return (bool)preg_match(self::HOW, self::key($question));
	}

	public static function isHow(string $question): bool {
		$text = self::key($question);
		return preg_match(self::HOW, $text) || (preg_match(self::MAYBE_HOW, $text) && !preg_match(self::FIGURES, $text));
	}

	public static function clear(array $scores): string {
		$values = array_values($scores);
		return !$values || $values[0] < 5 || (isset($values[1]) && $values[0] < 1.25 * $values[1]) ? '' : (string)array_key_first($scores);
	}

	/** Fiche évidente pour cette question, sinon chaîne vide. */
	public static function find(string $question): string {
		$key = self::key($question);
		foreach (self::guides() as $topic=>$guide) {
			if (in_array($key, array_map(self::key(...), $guide['terms']), true)) return $topic;
		}
		return self::isHow($question) ? self::clear(self::rank($question)) : '';
	}

	/** Fiches proches et permises, à départager par Ollama ou à proposer. */
	public static function candidates(Access $access, string $question): array {
		return array_slice(array_filter(self::rank($question),
			static fn(string $topic): bool => self::allowed($access, $topic), ARRAY_FILTER_USE_KEY), 0, 12, true);
	}

	public static function allowed(Access $access, string $topic): bool {
		if ($topic === '') return true;
		$guide = self::guides()[$topic] ?? null;
		if ($guide === null || !$access->can('view')) return false;
		return match ($guide['right']) {
			'@commercial'=>$access->role() === 'commercial',
			'@admin'=>$access->role() === 'admin',
			'@team'=>in_array($access->role(), ['admin', 'superviseur'], true),
			'@products'=>Assistant::reportAllowed($access, 'catalog'),
			'@duplicates'=>$access->canManageDuplicates(),
			'@call_history'=>$access->canReadCallHistory(),
			'@catalogue_stats'=>$access->isSuperAdmin() || in_array($access->role(), ['admin', 'superviseur'], true),
			default=>$access->can($guide['right']),
		};
	}

	/** @param string[] $topics */
	private static function topics(array $topics): array {
		return array_map(static fn(string $topic): array => ['key'=>$topic, 'title'=>self::title($topic)], array_values($topics));
	}

	/** @param string[] $near fiches à proposer quand aucune ne répond exactement */
	public static function answer(Access $access, string $topic, array $near = []): array {
		if ($topic !== '') {
			if (!self::allowed($access, $topic)) throw new \InvalidArgumentException('Cette procédure nécessite un droit que votre profil ne possède pas.');
			$guide = self::guides()[$topic];
			$related = array_diff(array_keys(self::candidates($access, $guide['title'])), [$topic]);
			return ['title'=>$guide['title'], 'guide'=>$guide['steps'], 'destination'=>$guide['page'], 'topics'=>self::topics(array_slice($related, 0, 3))];
		}
		return ['title'=>'Aide Call CRM', 'topics'=>self::topics($near ?:
			array_filter(array_keys(self::guides()), static fn(string $topic): bool => self::allowed($access, $topic)))];
	}
}
