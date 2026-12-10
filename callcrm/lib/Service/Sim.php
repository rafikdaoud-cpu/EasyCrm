<?php
namespace OCA\CallCrm\Service;

use OCP\IConfig;

/** Simulateur de devis « cuisine équipée » (version 2 du classeur) : paramètres modifiables + calcul (identique au calcul JavaScript de l'écran). */
class Sim {
	public const DEF = [
		'models' => [['name' => 'Classique', 'price' => 37000], ['name' => 'Casquette', 'price' => 42000]],
		'high_pct' => 100,      // prix des meubles hauts en % du prix des bas
		'extras' => [['name' => 'Terroir', 'price' => 5000], ['name' => 'Casserolier', 'price' => 5000]],
		'col_width' => 0.6, 'col_price' => 48000, // colonne : largeur retirée des caissons bas et hauts, prix ajouté
		// équipements présents : largeur retirée des meubles bas (low) et/ou hauts (high)
		'equip' => [
			['name' => 'Cuisinière', 'deduct' => 0.6, 'low' => true, 'high' => false],
			['name' => 'Machine à laver', 'deduct' => 0.6, 'low' => true, 'high' => false],
			['name' => 'Lave-vaisselle', 'deduct' => 0.6, 'low' => true, 'high' => false],
		],
		'angle_low' => 0.6, 'angle_high' => 0.35, // déduction par angle (1 en L, 2 en U)
		'misc' => 0, 'calib' => 1.05,
		'depth' => 0.65, 'm2' => 17000, 'labour' => 15000, 'plinth' => 5000, 'wt_deduct' => 0.6, 'coef' => 1.3, 'sink' => 15000,
		'range' => 2, 'round' => 1000, 'vat' => 19,
		'loans' => [['months' => 60, 'rate' => 8.5], ['months' => 84, 'rate' => 6.75]],
		'wilayas' => [
			['name' => 'Adrar', 'transport' => 65050, 'handling' => 0],
			['name' => 'Aflou', 'transport' => 20250, 'handling' => 0],
			['name' => 'Aïn Defla', 'transport' => 10000, 'handling' => 0],
			['name' => 'Aïn Oussara', 'transport' => 12000, 'handling' => 0],
			['name' => 'Aïn Témouchent', 'transport' => 23600, 'handling' => 0],
			['name' => 'Alger', 'transport' => 10000, 'handling' => 0],
			['name' => 'Annaba', 'transport' => 27250, 'handling' => 0],
			['name' => 'Barika', 'transport' => 15600, 'handling' => 0],
			['name' => 'Batna', 'transport' => 19450, 'handling' => 0],
			['name' => 'Béchar', 'transport' => 49650, 'handling' => 0],
			['name' => 'Béjaïa', 'transport' => 15000, 'handling' => 0],
			['name' => 'Béni Abbès', 'transport' => 61150, 'handling' => 0],
			['name' => 'Bir El Ater', 'transport' => 30650, 'handling' => 0],
			['name' => 'Biskra', 'transport' => 19950, 'handling' => 0],
			['name' => 'Blida', 'transport' => 12000, 'handling' => 0],
			['name' => 'Bordj Badji Mokhtar', 'transport' => 110150, 'handling' => 0],
			['name' => 'Bordj Bou Arréridj', 'transport' => 15000, 'handling' => 0],
			['name' => 'Bou Saâda', 'transport' => 15000, 'handling' => 0],
			['name' => 'Bouira', 'transport' => 15000, 'handling' => 0],
			['name' => 'Boumerdès', 'transport' => 12000, 'handling' => 0],
			['name' => 'Chlef', 'transport' => 12000, 'handling' => 0],
			['name' => 'Constantine', 'transport' => 19450, 'handling' => 0],
			['name' => 'Djanet', 'transport' => 108400, 'handling' => 0],
			['name' => 'Djelfa', 'transport' => 14950, 'handling' => 0],
			['name' => 'El Abiodh Sidi Cheikh', 'transport' => 29850, 'handling' => 0],
			['name' => 'El Aricha', 'transport' => 24150, 'handling' => 0],
			['name' => 'El Bayadh', 'transport' => 23850, 'handling' => 0],
			['name' => 'El Kantara', 'transport' => 18000, 'handling' => 0],
			['name' => 'El Menia', 'transport' => 43400, 'handling' => 0],
			['name' => 'El M\'Ghair', 'transport' => 24200, 'handling' => 0],
			['name' => 'El Oued', 'transport' => 30100, 'handling' => 0],
			['name' => 'El Tarf', 'transport' => 29450, 'handling' => 0],
			['name' => 'Ghardaïa', 'transport' => 29900, 'handling' => 0],
			['name' => 'Guelma', 'transport' => 24350, 'handling' => 0],
			['name' => 'Illizi', 'transport' => 75450, 'handling' => 0],
			['name' => 'In Guezzam', 'transport' => 116150, 'handling' => 0],
			['name' => 'In Salah', 'transport' => 63200, 'handling' => 0],
			['name' => 'Jijel', 'transport' => 15900, 'handling' => 0],
			['name' => 'Khenchela', 'transport' => 23150, 'handling' => 0],
			['name' => 'Ksar Chellala', 'transport' => 12000, 'handling' => 0],
			['name' => 'Ksar El Boukhari', 'transport' => 12000, 'handling' => 0],
			['name' => 'Laghouat', 'transport' => 20350, 'handling' => 0],
			['name' => 'Mascara', 'transport' => 18300, 'handling' => 0],
			['name' => 'Médéa', 'transport' => 12000, 'handling' => 0],
			['name' => 'Messaad', 'transport' => 18500, 'handling' => 0],
			['name' => 'Mila', 'transport' => 18600, 'handling' => 0],
			['name' => 'Mostaganem', 'transport' => 16550, 'handling' => 0],
			['name' => 'M\'Sila', 'transport' => 12000, 'handling' => 0],
			['name' => 'Naâma', 'transport' => 34550, 'handling' => 0],
			['name' => 'Oran', 'transport' => 20650, 'handling' => 0],
			['name' => 'Ouargla', 'transport' => 39300, 'handling' => 0],
			['name' => 'Ouled Djellal', 'transport' => 18900, 'handling' => 0],
			['name' => 'Oum El Bouaghi', 'transport' => 23200, 'handling' => 0],
			['name' => 'Relizane', 'transport' => 14700, 'handling' => 0],
			['name' => 'Saïda', 'transport' => 22050, 'handling' => 0],
			['name' => 'Sétif', 'transport' => 13350, 'handling' => 0],
			['name' => 'Sidi Bel Abbès', 'transport' => 21650, 'handling' => 0],
			['name' => 'Skikda', 'transport' => 23650, 'handling' => 0],
			['name' => 'Souk Ahras', 'transport' => 29450, 'handling' => 0],
			['name' => 'Tamanrasset', 'transport' => 96550, 'handling' => 0],
			['name' => 'Tébessa', 'transport' => 29000, 'handling' => 0],
			['name' => 'Tiaret', 'transport' => 15000, 'handling' => 0],
			['name' => 'Timimoun', 'transport' => 55200, 'handling' => 0],
			['name' => 'Tindouf', 'transport' => 86200, 'handling' => 0],
			['name' => 'Tipaza', 'transport' => 12000, 'handling' => 0],
			['name' => 'Tissemsilt', 'transport' => 15000, 'handling' => 0],
			['name' => 'Tizi Ouzou', 'transport' => 12000, 'handling' => 0],
			['name' => 'Tlemcen', 'transport' => 25700, 'handling' => 0],
			['name' => 'Touggourt', 'transport' => 29050, 'handling' => 0]
		],
	];
	private const NUMBERS = ['high_pct' => 500, 'col_width' => 5, 'col_price' => 1e8, 'angle_low' => 5, 'angle_high' => 5, 'misc' => 1e8, 'calib' => 10,
		'depth' => 3, 'm2' => 1e8, 'labour' => 1e8, 'plinth' => 1e8, 'wt_deduct' => 5, 'coef' => 10, 'sink' => 1e8, 'range' => 50, 'round' => 100000, 'vat' => 100];
	private static function cfg(): IConfig { return \OCP\Server::get(IConfig::class); }
	public static function all(): array {
		$j = json_decode((string)self::cfg()->getAppValue('callcrm', 'sim_cfg', ''), true);
		$c = is_array($j) ? array_intersect_key(array_replace(self::DEF, $j), self::DEF) : self::DEF;
		foreach (['models', 'extras', 'loans', 'wilayas'] as $k) { if (!is_array($c[$k]) || !$c[$k]) { $c[$k] = self::DEF[$k]; } }
		// réglage enregistré avant la version 2 (équipements « déduire si présent/absent ») : nouvelles valeurs par défaut
		if (!is_array($c['equip']) || array_filter($c['equip'], fn($e) => !isset($e['low']))) { $c['equip'] = self::DEF['equip']; }
		return $c;
	}
	private static function rows($in, string $what, array $fields, bool $required = true): array {
		$out = [];
		foreach ((array)$in as $x) {
			$n = trim((string)($x['name'] ?? '')); if ($n === '') { continue; }
			$row = ['name' => mb_substr($n, 0, 60)];
			foreach ($fields as $f => $max) {
				if ($max === true) { $row[$f] = !empty($x[$f]) && $x[$f] !== 'false'; continue; }
				$v = (float)($x[$f] ?? 0);
				if ($v < 0 || $v > $max) { throw new \InvalidArgumentException('Valeur invalide : ' . $n); }
				$row[$f] = $v;
			}
			$out[] = $row;
		}
		if ($required && !$out) { throw new \InvalidArgumentException('Au moins un élément requis : ' . $what); }
		return $out;
	}
	public static function save(array $in): array {
		$c = self::all();
		$c['models'] = self::rows($in['models'] ?? $c['models'], 'modèles', ['price' => 1e8]);
		$c['extras'] = self::rows($in['extras'] ?? $c['extras'], 'suppléments', ['price' => 1e8], false);
		if (isset($in['equip'])) { $c['equip'] = self::rows($in['equip'], 'équipements', ['deduct' => 10, 'low' => true, 'high' => true], false); }
		if (isset($in['wilayas'])) { $c['wilayas'] = self::rows($in['wilayas'], 'wilayas', ['transport' => 1e8, 'handling' => 1e8]); }
		if (isset($in['loans'])) {
			$c['loans'] = [];
			foreach ((array)$in['loans'] as $l) {
				$m = (int)($l['months'] ?? 0); $r = (float)($l['rate'] ?? 0);
				if ($m < 1 || $m > 240 || $r < 0 || $r > 50) { throw new \InvalidArgumentException('Financement invalide'); }
				$c['loans'][] = ['months' => $m, 'rate' => $r];
			}
		}
		foreach (self::NUMBERS as $k => $max) {
			if (isset($in[$k])) { $v = (float)$in[$k]; if ($v < 0 || $v > $max) { throw new \InvalidArgumentException('Valeur invalide : ' . $k); } $c[$k] = $v; }
		}
		self::cfg()->setAppValue('callcrm', 'sim_cfg', json_encode($c, JSON_UNESCAPED_UNICODE));
		return $c;
	}
	/** Wilayas où le plan de travail en marbre est livrable. */
	public const WT_ZONE = ['alger', 'blida', 'boumerdes', 'tipaza'];
	public static function wtZone(string $w): bool {
		$k = strtolower(preg_replace('/^\d+\s*[-–]?\s*/u', '', trim(strtr($w, ['è' => 'e', 'é' => 'e', 'È' => 'E', 'É' => 'E']))));
		return in_array($k, self::WT_ZONE, true);
	}
	/** Lignes de mensualités : meubles, puis plan de travail et total si le plan est pris. */
	public static function monthlyLines(array $r): array {
		$col = fn($k) => array_map(fn($l) => [$l[$k], $l['months']], $r['loans']);
		return $r['with_wt'] ? ['Meubles' => $col('furniture'), 'Plan de travail' => $col('worktop'), 'Total' => $col('monthly')] : ['Meubles' => $col('furniture')];
	}
	/** Mensualité (formule PMT du tableur) ; taux annuel en %. */
	public static function pmt(float $rate, int $months, float $amount): float {
		$r = $rate / 1200;
		return $r ? $amount * $r / (1 - (1 + $r) ** -$months) : $amount / $months;
	}
	/** Human-readable estimate generated from server-validated input and current prices. */
	public static function summary(array $c, array $in, array $r): string {
		$money = fn($n) => number_format(round($n), 0, ',', ' ') . ' DA';
		$metres = fn($n) => str_replace('.', ',', (string)(float)$n) . ' m';
		$step = (float)($c['round'] ?: 1000);
		$rounded = fn($n) => round($n / $step) * $step;
		$equip = array_keys(array_filter($in['eq']));
		if ($in['col']) { array_unshift($equip, 'Colonne'); }
		if ($in['sink'] && $r['with_wt']) { $equip[] = 'Évier sous plan'; }
		$extras = [];
		foreach ($r['extras_n'] as $name=>$count) { $extras[] = $count . ' × ' . $name; }
		$lines = [];
		foreach (self::monthlyLines($r) as $label => $l) { $lines[] = 'Mensualité ' . ($label === 'Total' ? 'totale' : mb_strtolower($label)) . ' : ' . implode(' ou ', array_map(fn($x) => $money($x[0]) . ' × ' . $x[1] . ' mois', $l)); }
		$wtNote = $r['wt_zone'] ? ($r['with_wt'] ? '' : 'Sans plan de travail (choix du client).') : 'Plan de travail non proposé : marbre livré seulement à Alger, Blida, Boumerdès et Tipaza.';
		return '*' . implode("\n", array_filter([
			'Cuisine équipée ' . ($in['shape'] === 'U' ? 'en U' : 'en L') . ' — modèle ' . $in['model'],
			'Dimensions : ' . $metres($in['w']) . ' × ' . $metres($in['l']) . ($in['shape'] === 'U' ? ' × ' . $metres($in['u']) : ''),
			!empty($in['hl']) ? 'Meubles hauts et bas' : 'Meubles bas',
			'Équipements : ' . ($equip ? implode(', ', $equip) : 'Aucun'),
			'Suppléments : ' . ($extras ? implode(', ', $extras) : 'Aucun'),
			$r['delivery'] ? 'Livraison ' . $in['wilaya'] . ' : ' . $money($r['delivery']) : '',
			...$lines,
			$wtNote,
			'Estimation indicative, à confirmer après prise de mesures.'
		])) . '*';
	}
	/** $in : shape (L|U), w, l, u (m), hl, col, eq {nom: présent}, model, extras {nom: nombre}, sink, wilaya, transport, handling. */
	public static function compute(array $c, array $in): array {
		$u = ($in['shape'] ?? 'L') === 'U';
		$w = (float)($in['w'] ?? 0); $l = (float)($in['l'] ?? 0); $third = $u ? (float)($in['u'] ?? 0) : 0;
		foreach ($u ? [$w, $l, $third] : [$w, $l] as $m) {
			if ($m < 0.5 || $m > 20) { throw new \InvalidArgumentException('Chaque mur : entre 0,5 et 20 m'); }
		}
		$price = null;
		foreach ($c['models'] as $m) { if ($m['name'] === ($in['model'] ?? '')) { $price = (float)$m['price']; } }
		if ($price === null) { throw new \InvalidArgumentException('Modèle inconnu'); }
		$walls = $w + $l + $third; $angles = $u ? 2 : 1;
		$col = !empty($in['col']) ? (float)$c['col_width'] : 0;
		$eqLow = $eqHigh = 0;
		foreach ($c['equip'] as $e) {
			if (empty($in['eq'][$e['name']])) { continue; }
			if ($e['low']) { $eqLow += $e['deduct']; }
			if ($e['high']) { $eqHigh += $e['deduct']; }
		}
		$low = max(0, $walls - $c['angle_low'] * $angles - $col - $eqLow);
		$high = !empty($in['hl']) ? max(0, $walls - $c['angle_high'] * $angles - $col - $eqHigh) : 0;
		$furn = $low * $price + $high * $price * $c['high_pct'] / 100;
		$ex = 0; $exl = [];
		foreach ($c['extras'] as $e) {
			$n = max(0, min(20, (int)($in['extras'][$e['name']] ?? 0)));
			if ($n) { $ex += $n * $e['price']; $exl[$e['name']] = $n; }
		}
		$column = !empty($in['col']) ? (float)$c['col_price'] : 0;
		$kitchen = ($furn + $ex + $column + $c['misc']) * $c['calib'];
		$len = max(0, $walls - $c['wt_deduct'] * $angles);
		$wt = ($len * $c['depth'] * $c['m2'] + $c['labour'] + $c['plinth']) * $c['coef'] + (!empty($in['sink']) ? (float)$c['sink'] : 0);
		$delivery = 0; $warn = [];
		if (!$low || (!empty($in['hl']) && !$high)) { $warn[] = 'Longueur nette nulle : colonne et équipements dépassent les murs.'; }
		if (!empty($in['transport']) || !empty($in['handling'])) {
			$wil = null;
			foreach ($c['wilayas'] as $x) { if ($x['name'] === ($in['wilaya'] ?? '')) { $wil = $x; } }
			if (!$wil) { throw new \InvalidArgumentException('Choisissez la wilaya de livraison'); }
			foreach (['transport' => 'transport', 'handling' => 'manutention'] as $k => $label) {
				if (empty($in[$k])) { continue; }
				if (!$wil[$k]) { $warn[] = 'Barème de ' . $label . ' à renseigner pour ' . $wil['name'] . '.'; }
				$delivery += $wil[$k];
			}
		}
		// Plan de travail en marbre : seulement dans WT_ZONE et si le client le prend.
		$wtZone = self::wtZone((string)($in['wilaya'] ?? '')); $withWt = $wtZone && ($in['wt'] ?? true) !== false;
		$wt = $withWt ? $wt : 0;
		$total = $kitchen + $wt + $delivery;
		$lo = $total * (1 - $c['range'] / 100); $hi = $total * (1 + $c['range'] / 100);
		$ttc = $hi * (1 + $c['vat'] / 100); // comme le classeur : prix de vente TTC sur l'estimation haute
		$k = (1 + $c['range'] / 100) * (1 + $c['vat'] / 100);
		$loans = array_map(fn($x) => ['months' => $x['months'], 'rate' => $x['rate'], 'monthly' => self::pmt($x['rate'], $x['months'], $ttc),
			'furniture' => self::pmt($x['rate'], $x['months'], ($kitchen + $delivery) * $k), 'worktop' => self::pmt($x['rate'], $x['months'], $wt * $k)], $c['loans']);
		return ['low' => $low, 'high' => $high, 'furniture' => $furn, 'extras' => $ex, 'column' => $column, 'kitchen' => $kitchen, 'worktop' => $wt,
			'delivery' => $delivery, 'total' => $total, 'lo' => $lo, 'hi' => $hi, 'ttc' => $ttc, 'loans' => $loans, 'warn' => $warn, 'extras_n' => $exl, 'wt_zone' => $wtZone, 'with_wt' => $withWt];
	}
}
