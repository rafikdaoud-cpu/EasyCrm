<?php
namespace OCA\CallCrm\Service;

use OCP\IConfig;

/** Banques du simulateur bancaire (crédit à la consommation) : liste et conditions modifiables par l'administrateur. */
class BankLoan {
	/** Liste par défaut : taux relevés dans les simulateurs et barèmes des banques (12/2026). */
	public const DEF = [
		['id' => 'albaraka', 'name' => 'Al Baraka (BAB)', 'rate' => 8.5, 'ttc' => 1.19, 'debt' => 30, 'minSalary' => 20000, 'minMonths' => 12, 'maxMonths' => 60, 'accountYearly' => 1190],
		['id' => 'abc', 'name' => 'ABC', 'rate' => 10, 'ttc' => 1.2065, 'debt' => 30, 'minSalary' => 25000, 'minMonths' => 12, 'maxMonths' => 60],
		['id' => 'agb', 'name' => 'AGB', 'rate' => 9.8, 'ttc' => 1.19, 'debt' => 30, 'minSalary' => 0, 'minMonths' => 12, 'maxMonths' => 60, 'filePercent' => 1.19, 'fileMin' => 3570, 'fileMax' => 17850, 'guarantee' => 2.2, 'insurance' => 0.027],
		['id' => 'bdl', 'name' => 'BDL', 'rate' => 8.5, 'ttc' => 1.19, 'debt' => 30, 'minSalary' => 0, 'minMonths' => 12, 'maxMonths' => 36],
		['id' => 'bna', 'name' => 'BNA', 'rate' => 8.25, 'ttc' => 1.19, 'debt' => 30, 'minSalary' => 0, 'minMonths' => 12, 'maxMonths' => 36, 'fees' => 4760],
		// CNEP-Banque : crédit consommation « Achat d'un véhicule neuf », retenu pour les motos (simulateur public, 12/2026).
		['id' => 'cnep', 'name' => 'CNEP', 'rate' => 8, 'ttc' => 1, 'debt' => 30, 'minSalary' => 40000, 'minMonths' => 12, 'maxMonths' => 60, 'insurance' => 0.023, 'minAge' => 19, 'maxAge' => 75,
			'maxAmount' => 4000000, 'minDown' => 30,
			'other' => 'Crédit « Achat d’un véhicule neuf » : véhicule produit ou assemblé en Algérie, prix jusqu’à 4 000 000 DA, 70 % du prix financé (30 % d’apport). Taux de 7 % pour les épargnants CNEP (LEP / LEL). Âge de 19 à 70 ans à la demande, 75 ans au plus à la dernière échéance. Résident en Algérie.'],
		// Al Salam Bank : simulateur « Motos » public (12/2026) : marge 9,5 % + TVA 19 %, sans apport, 12 à 60 mois, différé de 2 mois, mensualité en début de mois, endettement 30 %.
		['id' => 'alsalam', 'name' => 'Al Salam Bank', 'rate' => 9.5, 'ttc' => 1.19, 'debt' => 30, 'minSalary' => 0, 'minMonths' => 12, 'maxMonths' => 60, 'minAge' => 19, 'maxAge' => 75, 'grace' => 2, 'advance' => 1,
			'other' => 'Financement Mourabaha de motos (simulateur Al Salam : partenaire VMS), sans apport. Marge 9,5 % HT + TVA 19 %, différé de 2 mois. Âge de 19 à 75 ans à la dernière échéance. Domiciliation du salaire chez Al Salam ou prélèvement CCP / bancaire.'],
		// Trust Bank : simulateur public « Rahati Daradjati » (motos, 12/2026) : 10,70 % HT + TVA, 12 à 24 mois, prix de 300 000 DA au moins, 10 % d'apport.
		['id' => 'trustbank', 'name' => 'Trust Bank', 'rate' => 10.7, 'ttc' => 1.19, 'debt' => 30, 'minSalary' => 30000, 'minMonths' => 12, 'maxMonths' => 24, 'minAge' => 19, 'maxAge' => 75, 'minAmount' => 300000, 'minDown' => 10,
			'other' => 'Crédit « Rahati Daradjati » (motos) : prix de 300 000 DA au moins, 10 % d’apport, revenu du ménage de 30 000 DA au moins, mensualité limitée à 30 % du revenu, 75 ans au plus à la dernière échéance.'],
	];
	/** champ => [minimum, maximum] */
	private const NUM = ['rate' => [0, 100], 'ttc' => [0.5, 3], 'debt' => [1, 100], 'minSalary' => [0, 10000000], 'minMonths' => [1, 60], 'maxMonths' => [1, 60],
		'fees' => [0, 10000000], 'filePercent' => [0, 100], 'fileMin' => [0, 10000000], 'fileMax' => [0, 10000000], 'guarantee' => [0, 100],
		'insurance' => [0, 10], 'accountYearly' => [0, 10000000],
		'minAge' => [18, 99], 'maxAge' => [18, 99], 'minAmount' => [0, 1000000000], 'maxAmount' => [0, 1000000000], 'maxSalary' => [0, 10000000],
		'minDown' => [0, 99], 'seniority' => [0, 600], 'grace' => [0, 24], 'advance' => [0, 1]];
	/** Valeur d'un champ absent (anciennes listes enregistrées). */
	private const DEFAULT = ['ttc' => 1, 'minAge' => 19, 'maxAge' => 70];
	private static function cfg(): IConfig { return \OCP\Server::get(IConfig::class); }

	/** Mensualités 60 mois par banque sur le montant financé (prix moins l'apport minimal de la banque) ; null si la banque ne finance pas. */
	public static function banks60(float $price, ?array $banks = null): array {
		$out = [];
		foreach ($banks ?? self::all() as $b) { $out[$b['id']] = self::monthly($b, $price * (1 - ($b['minDown'] ?? 0) / 100), 60); }
		return $out;
	}

	/** « Moyenne 60 mois » de la page Produits : moyenne des banques qui financent ce produit sur 60 mois, null si aucune. */
	public static function average60(float $price): ?float {
		$v = array_values(array_filter(self::banks60($price), fn($m) => $m !== null));
		return $v ? round(array_sum($v) / count($v), 2) : null;
	}

	public static function all(): array {
		$j = json_decode((string)self::cfg()->getAppValue('callcrm', 'bank_loan_banks', ''), true);
		return array_map([self::class, 'clean'], is_array($j) ? $j : self::DEF);
	}

	/** Valeurs complètes et bornées (les champs absents valent 0). */
	private static function clean(array $b): array {
		$out = ['id' => (string)($b['id'] ?? ''), 'name' => (string)($b['name'] ?? '')];
		foreach (self::NUM as $k => [$lo, $hi]) { $out[$k] = (float)($b[$k] ?? self::DEFAULT[$k] ?? 0); }
		foreach (['minMonths', 'maxMonths', 'minAge', 'maxAge', 'seniority', 'grace', 'advance'] as $k) { $out[$k] = (int)$out[$k]; }
		$out['other'] = (string)($b['other'] ?? '');
		return $out;
	}

	/** Mensualité totale (crédit au taux TTC + assurance + tenue de compte) d'un prix TTC, null si la durée est hors conditions. */
	public static function monthly(array $b, float $price, int $months): ?float {
		if ($price <= 0 || $months < $b['minMonths'] || $months > $b['maxMonths'] || $price < ($b['minAmount'] ?? 0) || (!empty($b['maxAmount']) && $price > $b['maxAmount'])) { return null; }
		$rate = $b['rate'] * $b['ttc'] / 1200;
		$credit = $price / ($rate > 0 ? -expm1(-$months * log1p($rate)) / $rate : $months);
		// Différé : la marge des mois de différé s'ajoute au montant ; mensualité en début de mois : ÷ (1 + taux) (formule Al Salam).
		$credit *= (1 + $rate * ($b['grace'] ?? 0)) / (!empty($b['advance']) ? 1 + $rate : 1);
		return round($credit + $price * $b['insurance'] / 100 + $b['accountYearly'] / 12, 2);
	}

	public static function save($in): array {
		if (!is_array($in) || count($in) > 40) { throw new \InvalidArgumentException('Liste de banques invalide.'); }
		$out = []; $ids = [];
		foreach ($in as $b) {
			if (!is_array($b)) { throw new \InvalidArgumentException('Banque invalide.'); }
			$name = mb_substr(trim((string)($b['name'] ?? '')), 0, 60);
			if ($name === '') { continue; }
			$id = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower(iconv('UTF-8', 'ASCII//TRANSLIT', (string)($b['id'] ?? '') ?: $name) ?: $name)), '-') ?: 'banque';
			while (isset($ids[$id])) { $id .= '-2'; }
			$ids[$id] = true;
			$row = ['id' => $id, 'name' => $name];
			foreach (self::NUM as $k => [$lo, $hi]) {
				$v = $b[$k] ?? self::DEFAULT[$k] ?? 0;
				if (!is_numeric($v) || (float)$v < $lo || (float)$v > $hi) { throw new \InvalidArgumentException($name . ' : valeur invalide pour « ' . $k . ' ».'); }
				$row[$k] = round((float)$v, 4);
			}
			foreach (['minMonths', 'maxMonths', 'minAge', 'maxAge', 'seniority'] as $k) { $row[$k] = (int)$row[$k]; }
			$row['other'] = mb_substr(trim(str_replace("\r", '', (string)($b['other'] ?? ''))), 0, 1000);
			if ($row['minAge'] >= $row['maxAge']) { throw new \InvalidArgumentException($name . ' : âge minimum supérieur ou égal à l’âge maximum.'); }
			if ($row['maxAmount'] && $row['maxAmount'] < $row['minAmount']) { throw new \InvalidArgumentException($name . ' : montant maximum inférieur au minimum.'); }
			if ($row['minMonths'] > $row['maxMonths']) { throw new \InvalidArgumentException($name . ' : durée minimale supérieure à la durée maximale.'); }
			if ($row['fileMax'] && $row['fileMax'] < $row['fileMin']) { throw new \InvalidArgumentException($name . ' : frais de dossier maximum inférieur au minimum.'); }
			$out[] = $row;
		}
		self::cfg()->setAppValue('callcrm', 'bank_loan_banks', json_encode($out, JSON_UNESCAPED_UNICODE));
		return self::all();
	}
}
