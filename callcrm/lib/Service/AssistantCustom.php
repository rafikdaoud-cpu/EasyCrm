<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

/**
 * Rapport à la demande de l’assistant : la question devient un réglage du moteur « Mes analyses », qui seul calcule.
 * Même logique que callcrm/assistant_custom.py de Gestion ; assistant_metrics.json y est copié à l’identique.
 */
final class AssistantCustom {
	public const EXPLAIN = '\b(?:explique|expliquer|expliquez|explication|explications|commente|interprete|detaille|pourquoi|fahemni|fehemni|chra7li|3lach|wa3lach)\b|اشرح|فسر|علاش|لماذا';
	/** « C’est quoi le taux de contact ? » : on donne la définition, et le chiffre si le profil y a droit. */
	private const DEFINE = '/^(?:bonjour |salut |svp |salam |dis moi |je veux savoir )*(?:c est quoi|que veut dire|que signifie|qu est ce que?|comment (?:est|sont|se|on|es) calcul\w*|a quoi correspond\w*|definition|signification|explique\w*(?!.* comment )|wach ma3na|wach hiya|wach howa|ما معنى|واش معنى|ما هو|ما هي|واش هو|واش هي)(?= |$)/u';
	/** « Rapport d’activité d’hier », sans autre sujet : le rapport complet. */
	private const FULL = '/^(?:^|.* )(?:rapports?|compte rendu|ra9port|تقرير)(?: (?:(?:d|du|de|des|l|la|le|les|ce|cette|en|pour|entre|depuis) )*(?:activite|activites|complet|general|global|jour|journalier|quotidien|journee|hebdomadaire|hebdo|mensuel|semaine|mois|hier|aujourd hui|lyoum|lbareh|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|\d.*|النشاط|اليوم|اليومي|البارح)(?: .*)?)?$/u';
	private const BY = '(?:par|selon|chaque|suivant|by|per|hasb|7asb|حسب|لكل|كل) (?:chaque )?(?:le |la |les |l )?';
	private const WHICH = '(?:quels?(?: sont les| est le)?|quelles?(?: sont les| est la)?|meilleure?s?|top \d*|top|classement des|classement par) ';
	/** Un standard ne rattache pas un appel reçu à un commercial : on prend alors la mesure équivalente du poste. */
	private const SWAP = ['in_received'=>'phone_in', 'in_answered'=>'phone_in_ok'];
	private const SPLIT = ['calls'=>'user', 'phone'=>'user', 'inbound'=>'hour', 'dossiers'=>'source', 'whatsapp'=>'sender', 'sms'=>'sms_kind', 'quality'=>'user'];
	private const TIME = ['day', 'week', 'month', 'hour', 'weekday'];
	private const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
	private static ?array $metrics = null;
	private static ?array $patterns = null;

	public static function metrics(): array {
		return self::$metrics ??= json_decode((string)file_get_contents(__DIR__ . '/assistant_metrics.json'), true, 16, JSON_THROW_ON_ERROR);
	}

	public static function explains(string $question): bool {
		return (bool)preg_match('/' . self::EXPLAIN . '/u', AssistantHelp::key($question));
	}

	/** « Explique ces chiffres », « pourquoi ça baisse » : porte sur le rapport affiché. */
	public static function explainsPrevious(string $question): bool {
		return (bool)preg_match('/^(?:' . self::EXPLAIN . ')(?: (?:moi|nous|li|lna|لي))?(?: (?:ca|ce|ces|cet|cette|cela|le resultat|les resultats|les chiffres|le rapport|hadi|hada|هذا|هذه)(?: .{0,60})?)?$/u',
			AssistantHelp::key($question));
	}

	public static function full(string $question): bool {
		$text = AssistantHelp::key($question);
		return preg_match(self::FULL, $text) && !preg_match('/mail|envoy|destinataire|recoi|imprim|taksit|import|qualite|catalogue/u', $text);
	}

	public static function defines(string $question): bool {
		return (bool)preg_match(self::DEFINE, AssistantHelp::key($question));
	}

	/** Ce que compte chaque mesure citée. */
	public static function about(array $measures): array {
		return array_map(static fn(string $key): string => Analytics::MEASURES[$key][0] . ' : ' . self::metrics()['measures'][$key]['about'], $measures);
	}

	private static function term(string $text): string {
		return implode(' ', array_map(static fn(string $word): string => (preg_match('/^\p{Arabic}/u', $word) ? '(?:ال)?' : '') . preg_quote($word, '/') . (in_array(substr($word, -1), ['s', 'x'], true) ? '' : 's?'),
			explode(' ', AssistantHelp::key($text))));
	}

	/** Formulations des mesures, la plus longue d’abord : [expression, mesure, faible]. */
	private static function patterns(): array {
		if (self::$patterns !== null) return self::$patterns;
		$found = [];
		foreach (self::metrics()['measures'] as $key=>$item) {
			foreach (['terms'=>false, 'weak'=>true] as $name=>$weak) {
				foreach ($item[$name] as $text) $found[] = [mb_strlen(AssistantHelp::key($text)), '/(?<!\w)' . self::term($text) . '(?!\w)/u', $key, $weak];
			}
		}
		usort($found, static fn(array $a, array $b): int => $b[0] <=> $a[0]);
		return self::$patterns = array_map(static fn(array $item): array => array_slice($item, 1), $found);
	}

	/** {measures, x, series} si la question nomme une mesure du CRM, sinon null. */
	public static function plan(string $question): ?array {
		$text = AssistantHelp::key($question);
		if (preg_match('/taksit|sans rappel|non lus|\bimport|google sheet|comptoir|livraison/u', $text)) return null;
		$rest = $text;
		$hits = $dims = [];
		foreach (self::metrics()['dims'] as $key=>$terms) {
			foreach ($terms as $term) {
				preg_match_all('/(?<!\w)(?:' . self::BY . '|' . self::WHICH . '|et (?:par )?)' . self::term($term) . '(?!\w)/u', $text, $matches, PREG_OFFSET_CAPTURE);
				foreach ($matches[0] as [$words, $at]) $hits[] = [$at, $words, $key];
			}
		}
		usort($hits, static fn(array $a, array $b): int => $a[0] <=> $b[0] ?: strlen($b[1]) <=> strlen($a[1]));
		foreach ($hits as [$at, $words, $key]) {
			if (in_array($key, $dims, true) || substr($rest, $at, strlen($words)) !== $words || (!$dims && str_starts_with($words, 'et '))) continue;
			$dims[] = $key;
			$rest = substr_replace($rest, str_repeat('#', strlen($words)), $at, strlen($words));
		}
		if (!$dims && preg_match('/(?:^| )qui (?:a|ont|fait|est|obtient)\b/u', $text)) $dims[] = 'user';
		if (!array_intersect($dims, self::TIME) && preg_match('/\b(?:evolution|courbe|tendance|تطور)\b/u', $text)) array_unshift($dims, 'day');
		$found = [];
		foreach (self::patterns() as [$pattern, $key, $weak]) {
			if (!preg_match($pattern, $rest, $match, PREG_OFFSET_CAPTURE)) continue;
			[$words, $at] = $match[0];
			$rest = substr_replace($rest, str_repeat('#', strlen($words)), $at, strlen($words));
			if (!$weak || $dims) $found[$at] = $key;
		}
		ksort($found);
		return $found ? self::spec(array_values($found), $dims) : null;
	}

	public static function spec(array $measures, array $dims): array {
		$dims = array_slice(array_values(array_filter($dims, static fn(string $key): bool => isset(self::metrics()['dims'][$key]))), 0, 2);
		if (array_intersect($dims, ['user', 'team'])) $measures = array_map(static fn(string $key): string => self::SWAP[$key] ?? $key, $measures);
		$source = Analytics::MEASURES[$measures[0]][1];
		$measures = array_filter(array_unique($measures), static fn(string $key): bool => Analytics::MEASURES[$key][1] === $source);
		return ['measures'=>array_slice(array_values($measures), 0, count($dims) > 1 ? 1 : 6), 'x'=>$dims[0] ?? '', 'series'=>$dims[1] ?? ''];
	}

	/** Réglage renvoyé par le navigateur : seules les clés connues, le moteur valide les valeurs. */
	public static function clean(mixed $spec): array {
		if (!is_array($spec) || !is_array($spec['measures'] ?? null) || !is_array($spec['filters'] ?? [])
			|| !is_string($spec['x'] ?? '') || !is_string($spec['series'] ?? '')) throw new \InvalidArgumentException('Rapport invalide.');
		return ['measures'=>array_slice(array_filter($spec['measures'], 'is_string'), 0, 6), 'x'=>$spec['x'] ?? '', 'series'=>$spec['series'] ?? '', 'filters'=>$spec['filters'] ?? []];
	}

	/** Dates écrites dans la question : 2026-12-01, 01/12, « en novembre », « depuis le 5/12 ». */
	public static function dates(string $question, \DateTimeImmutable $today): ?array {
		preg_match_all('/(?<![0-9])[0-9]{4}-[0-9]{2}-[0-9]{2}(?![0-9])/', $question, $iso);
		if (count($iso[0]) === 2) return $iso[0];
		$now = $today->format('Y-m-d');
		$days = [];
		preg_match_all('~(?<![\d/])(\d{1,2})/(\d{1,2})(?:/(\d{4}))?(?![\d/])~', $question, $matches, PREG_SET_ORDER);
		foreach ($matches as $match) {
			$year = (int)($match[3] ?? $today->format('Y'));
			if (!isset($match[3]) && sprintf('%04d-%02d-%02d', $year, $match[2], $match[1]) > $now) $year--;
			if (!checkdate((int)$match[2], (int)$match[1], $year)) return null;
			$days[] = sprintf('%04d-%02d-%02d', $year, $match[2], $match[1]);
		}
		$text = AssistantHelp::key($question);
		if ($days) {
			$last = $days[1] ?? (preg_match('/\b(?:depuis|a partir|من)\b/u', $text) ? $now : $days[0]);
			return [min($days[0], $last), max($days[0], $last)];
		}
		if (!preg_match('/\b(?:en|de|du mois de|mois de|d|au mois de) ?(' . implode('|', self::MONTHS) . ')(?: (\d{4}))?\b/u', $text, $match)) return null;
		$number = array_search($match[1], self::MONTHS, true) + 1;
		$year = (int)($match[2] ?? ((int)$today->format('Y') - ($number > (int)$today->format('n') ? 1 : 0)));
		$first = new \DateTimeImmutable(sprintf('%04d-%02d-01', $year, $number));
		return [$first->format('Y-m-d'), max($first->format('Y-m-d'), min($first->format('Y-m-t'), $now))];
	}

	/** Un taux par commercial ou par heure se lit avec son volume : 100 % sur deux appels ne dit rien. */
	private static function volume(array $spec): ?string {
		$kind = count($spec['measures']) === 1 && $spec['x'] !== '' && $spec['series'] === '' ? Analytics::MEASURES[$spec['measures'][0]][2] ?? [''] : [''];
		if ($kind[0] !== 'ratio') return null;
		return Analytics::MEASURES[$kind[2]][0][0] === '_' ? 'in_received' : $kind[2];
	}

	/** Calcule le rapport ; « now » borne la fin, pour comparer des durées écoulées égales. */
	public static function run(Analytics $engine, array $spec, array $range, int $now, string $question = ''): array {
		$data = $spec + ['from'=>$range['from'], 'to'=>$range['to']];
		if ($volume = self::volume($spec)) $data['measures'][] = $volume;
		$now = min($now, $range['end']);
		[$source, , , , $start, $end] = Analytics::validate($data, $now);
		$titles = [];
		$spec['filters'] ??= [];
		if ($question !== '' && !$spec['filters']) {
			$metrics = self::metrics();
			$known = AssistantHelp::key(implode(' ', array_merge(...array_values($metrics['dims']), ...array_map(static fn(array $item): array => [...$item['terms'], ...$item['weak']], array_values($metrics['measures'])))));
			$asked = array_diff(explode(' ', AssistantHelp::key($question)), explode(' ', $known));
			foreach (['user', 'wilaya'] as $dim) {
				if ($dim === $spec['x'] || !in_array($dim, Analytics::DATASETS[$source][1], true)) continue;
				// 90 jours de recul : une personne sans activité sur la période doit donner zéro, pas le total de tout le monde.
				foreach ([$start, $start - 90 * 86400] as $since) {
					$values = array_filter($engine->values($source, $dim, $since, $end), static fn(array $item): bool => $item['value'] !== ''
						&& array_intersect($asked, array_filter(explode(' ', AssistantHelp::key($item['label'])), static fn(string $word): bool => mb_strlen($word) > 3)));
					if ($values) break;
				}
				if ($values && count($values) <= 5) $spec['filters'][$dim] = array_column($values, 'value');
			}
		}
		$data['filters'] = $spec['filters'];
		$result = $engine->query($data, $now);
		foreach ($spec['filters'] as $dim=>$values) {
			if (isset(Analytics::DIMS[$dim]) && is_array($values)) $titles[] = implode(', ', array_map(static fn($value): string => $engine->label((string)$dim, (string)$value), $values));
		}
		$x = $spec['x'];
		$names = array_filter([Analytics::DIMS[$x] ?? '', Analytics::DIMS[$spec['series']] ?? '']);
		$rows = [];
		if ($x !== '') foreach ($result['x'] as $index=>$label) $rows[] = [$label, ...array_map(static fn(array $item): mixed => $item['data'][$index] ?? '—', $result['series'])];
		else $rows = array_map(static fn(array $item): array => [$item['label'], $item['value'] ?? '—'], $result['totals']);
		$result['xLabel'] = Analytics::DIMS[$x] ?? '';
		$chart = match (true) {
			$x === '' || count($rows) < 2=>'kpi',
			in_array($x, ['day', 'week', 'month'], true)=>'line',
			$spec['series'] !== '' && $result['totals'][0]['unit'] === ''=>'stacked',
			default=>'bar',
		};
		return ['title'=>implode(' · ', [implode(', ', array_column(array_slice($result['totals'], 0, count($spec['measures'])), 'label')) . ($names ? ' par ' . mb_strtolower(implode(' et ', $names)) : ''), ...$titles]),
			'columns'=>$x !== '' ? [Analytics::DIMS[$x], ...array_column($result['series'], 'label')] : ['Mesure', 'Valeur'],
			'rows'=>$rows, 'ids'=>[], 'range'=>$range, 'chart'=>$result, 'chart_type'=>$chart, 'custom'=>$spec];
	}

	public static function number(int|float|null $value, string $unit = ''): string {
		if ($value === null) return '—';
		$text = number_format((float)$value, 1, ',', ' ');
		return (str_ends_with($text, ',0') ? substr($text, 0, -2) : $text) . (['%'=>' %', 'min'=>' min', '/100'=>' / 100'][$unit] ?? '');
	}

	/** D’où vient la différence : catégories qui ont le plus bougé, dans le sens du total puis à l’inverse. */
	public static function movers(array $current, array $previous): string {
		$moves = [];
		foreach (array_keys($current + $previous) as $key) $moves[$key] = ($current[$key] ?? 0) - ($previous[$key] ?? 0);
		$delta = array_sum($moves);
		if (!$delta || count($moves) < 2) return '';
		$delta > 0 ? arsort($moves) : asort($moves);
		$show = static fn(array $items): string => implode(', ', array_map(static fn($key, $value): string => $key . ' (' . ($value > 0 ? '+' : '−') . self::number(abs($value)) . ')', array_keys($items), $items));
		$same = array_slice(array_filter($moves, static fn($value): bool => $value * $delta > 0), 0, 3, true);
		$other = array_slice(array_reverse(array_filter($moves, static fn($value): bool => $value * $delta < 0), true), 0, 2, true);
		return ($delta > 0 ? 'La hausse' : 'La baisse') . ' vient surtout de : ' . $show($same) . '.' . ($other ? ' À l’inverse : ' . $show($other) . '.' : '');
	}

	/** Premier poste et concentration, pour des nombres qui s’additionnent. */
	public static function shares(array $values): string {
		$total = array_sum($values);
		if ($total <= 0 || count($values) < 2) return '';
		arsort($values);
		$first = reset($values);
		$text = 'En tête : ' . array_key_first($values) . ', ' . self::number($first) . ' sur ' . self::number($total) . ' (' . self::number(100 * $first / $total) . ' %).';
		return $text . (count($values) > 5 ? ' Les trois premiers font ' . self::number(100 * array_sum(array_slice($values, 0, 3)) / $total) . ' % du total.' : '');
	}

	public static function explain(array $result, ?array $previous, ?array $reference): array {
		$chart = $result['chart'];
		$before = $previous['chart'] ?? null;
		$spec = $result['custom'];
		$facts = [];
		foreach (array_slice($chart['totals'], 0, 3) as $index=>$total) {
			$kind = Analytics::MEASURES[$total['key']][2];
			['value'=>$value, 'unit'=>$unit] = $total;
			$old = $before['totals'][$index]['value'] ?? null;
			$text = $total['label'] . ' : ' . self::number($value, $unit);
			if ($kind[0] === 'ratio') {
				$names = array_map(static fn(string $key): string => mb_strtolower(str_replace('_ouverture', 'Reçus pendant l’ouverture', Analytics::MEASURES[$key][0])), array_slice($kind, 1));
				$text .= ', soit ' . self::number($total['parts'][0]) . ' (' . $names[0] . ') sur ' . self::number($total['parts'][1]) . ' (' . $names[1] . ')';
				if ($total['parts'][1] > 0 && $total['parts'][1] < 20) $text .= '. Peu de cas : à lire avec prudence';
			}
			if ($old !== null && $value !== null) {
				$gap = round($value - $old, 1);
				$sign = $gap > 0 ? '+' : ($gap < 0 ? '−' : '');
				$points = in_array($unit, ['%', '/100'], true);
				$text .= ', contre ' . self::number($old, $unit) . ' avant (' . $sign . self::number(abs($gap)) . ($points ? ' points' : '')
					. ($old && !$points ? ', ' . $sign . self::number(abs(100 * $gap / $old)) . ' %' : '') . ')';
			}
			$facts[] = $text . '.';
		}
		$first = $chart['totals'][0];
		$unit = $first['unit'];
		$adds = in_array(Analytics::MEASURES[$first['key']][2][0], ['count', 'sum'], true);
		$sums = static function (array $data) use ($spec): array {
			$values = [];
			foreach ($data['x'] as $i=>$label) {
				$values[$label] = array_sum(array_map(static fn(array $item) => $item['data'][$i] ?? 0, $spec['series'] !== '' ? $data['series'] : array_slice($data['series'], 0, 1)));
			}
			return $values;
		};
		$extremes = static fn(array $values, string $high): string => $high . ' : ' . array_search(max($values), $values, true) . ' (' . self::number(max($values), $unit) . '). Plus bas : '
			. array_search(min($values), $values, true) . ' (' . self::number(min($values), $unit) . ').';
		$volumes = isset($chart['series'][1]) ? array_combine($chart['x'], $chart['series'][1]['data']) : [];
		if (in_array($spec['x'], self::TIME, true) && count($chart['x']) > 1 && ($spec['series'] === '' || $adds)) {
			$values = $sums($chart);
			if (self::volume($spec)) $values = array_filter($values, static fn($label): bool => ($volumes[$label] ?? 0) >= 20, ARRAY_FILTER_USE_KEY);
			if ($values && max($values) !== min($values)) $facts[] = $extremes($values, 'Plus haut');
			if ($before && $adds && in_array($spec['x'], ['hour', 'weekday'], true)) $facts = [...$facts, ...array_filter([self::movers($sums($chart), $sums($before))])];
		} elseif ($spec['x'] !== '' && $adds) {
			$facts = [...$facts, ...array_filter([self::shares($sums($chart)), $before ? self::movers($sums($chart), $sums($before)) : ''])];
		} elseif ($spec['x'] !== '' && $spec['series'] === '' && count($chart['x']) > 1) {
			$values = array_filter(array_combine($chart['x'], $chart['series'][0]['data']), static fn($value, $label): bool => $value !== null && (!self::volume($spec) || ($volumes[$label] ?? 0) >= 20), ARRAY_FILTER_USE_BOTH);
			if (count($values) > 1) $facts[] = $extremes($values, 'Plus haut') . (self::volume($spec) ? ' Les lignes de moins de 20 cas sont laissées de côté.' : '');
		}
		return ['facts'=>$facts, 'actions'=>[], 'reference'=>$reference ? 'Comparaison avec les mêmes jours de la semaine, du ' . $reference['from'] . ' au ' . $reference['to'] . '.' : '',
			'about'=>self::about(array_column($chart['totals'], 'key'))];
	}

	/** « Pourquoi… » sans détail demandé : on décompose pour montrer d’où vient l’écart. */
	public static function split(array $spec): array {
		if ($spec['x'] !== '' || count($spec['measures']) !== 1 || !isset(Analytics::MEASURES[$spec['measures'][0]])) return $spec;
		return ['x'=>self::SPLIT[Analytics::MEASURES[$spec['measures'][0]][1]]] + $spec;
	}
}
