<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

use OCP\IConfig;
use OCP\IDBConnection;
use OCP\IGroupManager;
use OCP\IUserManager;

/**
 * Analyses personnalisées (Statistiques → Mes analyses) : uniquement des sources, dimensions et mesures de cette liste fermée,
 * aucune requête libre. Le périmètre d'équipe d'un superviseur (TeamScope) s'applique comme dans les statistiques.
 */
class Analytics {
	public const MAX_DAYS = 366;
	public const MAX_ROWS = 300000;
	public const MAX_X = 60;        // catégories affichées (hors dimensions de temps)
	public const MAX_SERIES = 12;
	private const NOT_REACHED = ['injoignable', 'rappel', 'faux_numero'];
	private const TIME = ['day', 'week', 'month', 'hour', 'weekday'];

	public const DIMS = [
		'user' => 'Commercial', 'team' => 'Équipe', 'day' => 'Jour', 'week' => 'Semaine', 'month' => 'Mois', 'hour' => 'Heure',
		'weekday' => 'Jour de la semaine', 'result' => 'Réponse d’appel / statut', 'source' => 'Source', 'wilaya' => 'Wilaya',
		'product' => 'Catégorie de produit', 'direction' => 'Sens de l’appel', 'outcome' => 'Issue de l’appel entrant',
		'sender' => 'Expéditeur WhatsApp', 'sms_kind' => 'Type de SMS', 'kind' => 'Type d’évaluation', 'evaluator' => 'Évaluateur',
	];

	/** source => [libellé, dimensions possibles] */
	public const DATASETS = [
		'calls' => ['Appels saisis dans le CRM', ['user', 'team', 'day', 'week', 'month', 'hour', 'weekday', 'result', 'source', 'wilaya', 'product']],
		'phone' => ['Standard : appels par commercial', ['user', 'team', 'day', 'week', 'month', 'hour', 'weekday', 'direction']],
		'inbound' => ['Standard : appels entrants reçus', ['day', 'week', 'month', 'hour', 'weekday', 'outcome']],
		'dossiers' => ['Nouveaux dossiers clients', ['user', 'team', 'day', 'week', 'month', 'hour', 'weekday', 'source', 'wilaya', 'product', 'result']],
		'whatsapp' => ['Messages WhatsApp', ['user', 'team', 'day', 'week', 'month', 'hour', 'weekday', 'sender']],
		'sms' => ['SMS envoyés', ['user', 'team', 'day', 'week', 'month', 'hour', 'weekday', 'sms_kind']],
		'quality' => ['Évaluations qualité', ['user', 'team', 'day', 'week', 'month', 'weekday', 'kind', 'evaluator']],
	];

	/**
	 * mesure => [libellé, source, calcul, unité] ; calcul : ['count', filtre?] | ['sum', champ] | ['avg', champ, filtre?] |
	 * ['distinct', champ] | ['ratio', mesure numérateur, mesure dénominateur] (en %). Les mesures dont le libellé commence par « _ » sont internes.
	 */
	public const MEASURES = [
		'calls_n' => ['Appels saisis (dossiers traités)', 'calls', ['count'], ''],
		'calls_contacts' => ['Clients joints', 'calls', ['count', 'reached'], ''],
		'calls_interested' => ['Intéressés', 'calls', ['count', 'interested'], ''],
		'calls_qualified' => ['Qualifiés', 'calls', ['count', 'qualified'], ''],
		'calls_contact_rate' => ['Taux de contact', 'calls', ['ratio', 'calls_contacts', 'calls_n'], '%'],
		'calls_interest_rate' => ['Taux d’intérêt (sur les clients joints)', 'calls', ['ratio', 'calls_interested', 'calls_contacts'], '%'],
		'phone_out' => ['Appels sortants', 'phone', ['count', 'outbound'], ''],
		'phone_out_ok' => ['Appels sortants aboutis', 'phone', ['count', 'outbound_ok'], ''],
		'phone_in' => ['Appels entrants proposés', 'phone', ['count', 'inbound'], ''],
		'phone_in_ok' => ['Appels entrants décrochés', 'phone', ['count', 'inbound_ok'], ''],
		'phone_ok' => ['Appels aboutis (conversation)', 'phone', ['count', 'talked'], ''],
		'phone_talk' => ['Temps de conversation (minutes)', 'phone', ['sum', 'talk_min'], 'min'],
		'phone_avg_talk' => ['Durée moyenne d’une conversation (minutes)', 'phone', ['avg', 'talk_min', 'talked'], 'min'],
		'phone_out_rate' => ['Taux d’aboutissement des sortants', 'phone', ['ratio', 'phone_out_ok', 'phone_out'], '%'],
		'in_received' => ['Appels entrants reçus', 'inbound', ['count'], ''],
		'in_answered' => ['Répondus par un conseiller', 'inbound', ['count', 'answered'], ''],
		'in_lost' => ['Perdus pendant l’ouverture', 'inbound', ['count', 'lost'], ''],
		'in_closed' => ['Reçus établissement fermé', 'inbound', ['count', 'closed'], ''],
		'in_open' => ['_ouverture', 'inbound', ['count', 'open'], ''],
		'in_answer_rate' => ['Taux de réponse pendant l’ouverture', 'inbound', ['ratio', 'in_answered', 'in_open'], '%'],
		'dossiers_n' => ['Nouveaux dossiers', 'dossiers', ['count'], ''],
		'wa_in' => ['Messages reçus des clients', 'whatsapp', ['count', 'from_client'], ''],
		'wa_agent' => ['Messages envoyés par les conseillers', 'whatsapp', ['count', 'from_agent'], ''],
		'wa_bot' => ['Messages envoyés par le robot', 'whatsapp', ['count', 'from_bot'], ''],
		'wa_conversations' => ['Conversations actives', 'whatsapp', ['distinct', 'conv'], ''],
		'sms_n' => ['SMS envoyés', 'sms', ['sum', 'n'], ''],
		'q_n' => ['Évaluations', 'quality', ['count'], ''],
		'q_avg' => ['Note qualité moyenne (/ 100)', 'quality', ['avg', 'score'], '/100'],
		'q_elim' => ['Évaluations éliminées', 'quality', ['count', 'eliminated'], ''],
	];

	public const CHARTS = ['bar' => 'Barres', 'stacked' => 'Barres empilées', 'line' => 'Courbe', 'area' => 'Aire', 'pie' => 'Camembert',
		'donut' => 'Anneau', 'table' => 'Tableau croisé', 'kpi' => 'Chiffre clé', 'heatmap' => 'Carte de chaleur'];

	private ?array $teamOf = null;
	private array $names = [];

	public function __construct(private IDBConnection $db, private IUserManager $users, private IGroupManager $groups, private IConfig $config) {}

	public static function catalog(): array {
		$m = [];
		foreach (self::MEASURES as $k => [$label, $ds, , $unit]) if ($label[0] !== '_') $m[] = ['key' => $k, 'label' => $label, 'dataset' => $ds, 'unit' => $unit];
		$d = [];
		foreach (self::DATASETS as $k => [$label, $dims]) $d[] = ['key' => $k, 'label' => $label, 'dims' => $dims];
		return ['dims' => array_map(fn($k, $v) => ['key' => $k, 'label' => $v, 'time' => in_array($k, self::TIME, true)], array_keys(self::DIMS), self::DIMS),
			'measures' => $m, 'datasets' => $d, 'charts' => array_map(fn($k, $v) => ['key' => $k, 'label' => $v], array_keys(self::CHARTS), self::CHARTS)];
	}

	/** Valide une demande ; renvoie [source, mesures, x, série, début, fin, filtres]. */
	public static function validate(array $in, int $now): array {
		$measures = array_values(array_unique(array_filter(array_map('strval', (array)($in['measures'] ?? [])), fn($k) => isset(self::MEASURES[$k]) && self::MEASURES[$k][0][0] !== '_')));
		if (!$measures) throw new \InvalidArgumentException('Ajoutez au moins une mesure (zone « Valeurs »).');
		if (count($measures) > 6) throw new \InvalidArgumentException('Six mesures au plus par graphique.');
		$ds = self::MEASURES[$measures[0]][1];
		foreach ($measures as $k) if (self::MEASURES[$k][1] !== $ds) throw new \InvalidArgumentException('Les mesures d’un même graphique doivent venir de la même source (« ' . self::DATASETS[$ds][0] . ' »).');
		$allowed = self::DATASETS[$ds][1];
		$x = (string)($in['x'] ?? ''); $series = (string)($in['series'] ?? '');
		foreach (['x' => $x, 'series' => $series] as $zone => $dim) {
			if ($dim !== '' && !in_array($dim, $allowed, true)) throw new \InvalidArgumentException('« ' . (self::DIMS[$dim] ?? $dim) . ' » n’est pas disponible pour « ' . self::DATASETS[$ds][0] . ' ».');
		}
		if ($series !== '' && $series === $x) throw new \InvalidArgumentException('Choisissez deux dimensions différentes pour l’axe et la couleur.');
		if ($series !== '' && count($measures) > 1) throw new \InvalidArgumentException('Avec une dimension en couleur, une seule mesure par graphique.');
		$zone = new \DateTimeZone('Africa/Algiers');
		$day = function (string $k, string $def) use ($in, $zone) {
			$v = (string)($in[$k] ?? '');
			$d = preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? \DateTimeImmutable::createFromFormat('!Y-m-d', $v, $zone) : false;
			return $d ?: new \DateTimeImmutable($def, $zone);
		};
		$from = $day('from', 'first day of this month midnight'); $to = $day('to', 'today');
		if ($from > $to) throw new \InvalidArgumentException('La date de début doit précéder la date de fin.');
		if ($from->diff($to)->days > self::MAX_DAYS) throw new \InvalidArgumentException('Période limitée à un an.');
		$filters = [];
		foreach ((array)($in['filters'] ?? []) as $dim => $values) {
			if (!in_array((string)$dim, $allowed, true) || !is_array($values) || !$values) continue;
			$filters[(string)$dim] = array_slice(array_map('strval', $values), 0, 200);
		}
		return [$ds, $measures, $x, $series, $from->getTimestamp(), min($now, $to->modify('+1 day')->getTimestamp()), $filters];
	}

	public function query(array $in, int $now): array {
		[$ds, $measures, $x, $series, $from, $to, $filters] = self::validate($in, $now);
		$rows = $this->rows($ds, $from, $to);
		$dims = array_values(array_unique(array_filter([$x, $series, ...array_keys($filters)])));
		$need = $this->needed($measures);
		$cells = []; $tot = [];
		foreach ($rows as $r) {
			$vals = [];
			foreach ($dims as $d) $vals[$d] = $this->dimValue($d, $r);
			foreach ($filters as $d => $allowed) if (!in_array($vals[$d], $allowed, true)) continue 2;
			$xk = $x === '' ? '' : $vals[$x]; $sk = $series === '' ? '' : $vals[$series];
			foreach ($need as $m) {
				$this->feed($cells[$xk][$sk][$m], $m, $r);
				$this->feed($tot[$m], $m, $r);
			}
		}
		$xs = array_keys($cells);
		$isTime = in_array($x, self::TIME, true);
		$first = $measures[0];
		$score = fn($k) => array_sum(array_map(fn($s) => (float)$this->value($first, $s), $cells[$k]));
		if ($isTime || $x === '') sort($xs, SORT_STRING);
		else { usort($xs, fn($a, $b) => $score($b) <=> $score($a)); $xs = array_slice($xs, 0, self::MAX_X); }
		$sks = [];
		foreach ($cells as $byS) foreach ($byS as $s => $_) $sks[$s] = ($sks[$s] ?? 0) + (float)$this->value($first, $byS[$s]);
		if (in_array($series, self::TIME, true)) { $sk = array_keys($sks); sort($sk, SORT_STRING); }
		else { arsort($sks); $sk = array_slice(array_keys($sks), 0, self::MAX_SERIES); }
		$out = [];
		if ($series === '') {
			foreach ($measures as $m) $out[] = ['key' => $m, 'label' => self::MEASURES[$m][0], 'unit' => self::MEASURES[$m][3],
				'data' => array_map(fn($k) => $this->value($m, $cells[$k][''] ?? []), $xs)];
		} else {
			foreach ($sk as $s) $out[] = ['key' => (string)$s, 'label' => $this->label($series, (string)$s), 'unit' => self::MEASURES[$first][3],
				'data' => array_map(fn($k) => $this->value($first, $cells[$k][$s] ?? []), $xs)];
		}
		return ['dataset' => $ds, 'x' => array_map(fn($k) => $this->label($x, (string)$k), $xs), 'series' => $out,
			'totals' => array_map(fn($m) => ['key' => $m, 'label' => self::MEASURES[$m][0], 'unit' => self::MEASURES[$m][3], 'value' => $this->value($m, $tot),
				'parts' => self::MEASURES[$m][2][0] === 'ratio' ? array_map(fn($k) => $this->value($k, $tot), array_slice(self::MEASURES[$m][2], 1)) : []], $measures),
			'truncated' => !$isTime && $x !== '' && count($cells) > self::MAX_X, 'rows' => count($rows)];
	}

	/** Valeurs possibles d'une dimension (filtres), d'après les données de la période. */
	public function values(string $ds, string $dim, int $from, int $to): array {
		if (!isset(self::DATASETS[$ds]) || !in_array($dim, self::DATASETS[$ds][1], true)) throw new \InvalidArgumentException('Dimension indisponible.');
		$seen = [];
		foreach ($this->rows($ds, $from, $to) as $r) $seen[$this->dimValue($dim, $r)] = true;
		$keys = array_keys($seen); sort($keys, SORT_STRING);
		return array_map(fn($k) => ['value' => (string)$k, 'label' => $this->label($dim, (string)$k)], array_slice($keys, 0, 500));
	}

	/** Mesures à calculer (y compris celles d'un taux). */
	private function needed(array $measures): array {
		$need = [];
		foreach ($measures as $m) {
			$calc = self::MEASURES[$m][2];
			if ($calc[0] === 'ratio') { $need[] = $calc[1]; $need[] = $calc[2]; } else $need[] = $m;
		}
		return array_values(array_unique($need));
	}

	private function feed(?array &$acc, string $m, array $r): void {
		$calc = self::MEASURES[$m][2];
		$acc ??= ['n' => 0, 'sum' => 0.0, 'set' => []];
		$flag = $calc[0] === 'count' ? ($calc[1] ?? null) : ($calc[0] === 'avg' ? ($calc[2] ?? null) : null);
		if ($flag !== null && empty($r['f'][$flag])) return;
		if ($calc[0] === 'count') $acc['n']++;
		elseif ($calc[0] === 'sum') $acc['sum'] += (float)($r[$calc[1]] ?? 0);
		elseif ($calc[0] === 'avg') { $acc['n']++; $acc['sum'] += (float)($r[$calc[1]] ?? 0); }
		elseif ($calc[0] === 'distinct') $acc['set'][(string)$r[$calc[1]]] = true;
	}

	/** Valeur d'une mesure pour une cellule (tableau mesure → accumulateur). */
	private function value(string $m, array $cell): float|int|null {
		$calc = self::MEASURES[$m][2];
		if ($calc[0] === 'ratio') {
			$num = $this->value($calc[1], $cell); $den = $this->value($calc[2], $cell);
			return $den ? round(100 * $num / $den, 1) : null;
		}
		$acc = $cell[$m] ?? ['n' => 0, 'sum' => 0.0, 'set' => []];
		return match ($calc[0]) {
			'count' => $acc['n'],
			'sum' => round($acc['sum'], 1),
			'avg' => $acc['n'] ? round($acc['sum'] / $acc['n'], 1) : null,
			'distinct' => count($acc['set']),
		};
	}

	private function dimValue(string $d, array $r): string {
		static $zone = null; $zone ??= new \DateTimeZone('Africa/Algiers');
		if (in_array($d, self::TIME, true)) {
			$t = (new \DateTimeImmutable('@' . (int)$r['at']))->setTimezone($zone);
			return match ($d) { 'day' => $t->format('Y-m-d'), 'week' => $t->format('o-\SW'), 'month' => $t->format('Y-m'), 'hour' => $t->format('H'), 'weekday' => $t->format('N') };
		}
		if ($d === 'team') return $this->team((string)($r['user'] ?? ''));
		return (string)($r[$d] ?? '');
	}

	public function label(string $d, string $v): string {
		if ($d === '') return 'Total';
		if ($d === 'user' || $d === 'evaluator') return $v === '' ? 'Non attribué' : ($this->names[$v] ??= ($this->users->getDisplayName($v) ?: $v));
		if ($d === 'team') return $v === '' ? 'Sans équipe' : (Access::teams()[$v] ?? $v);
		if ($d === 'result') return $v === '' ? 'Sans réponse' : (Statuses::labels()[$v] ?? $v);
		if ($d === 'hour') return $v . ' h';
		if ($d === 'weekday') return ['1' => 'Lundi', '2' => 'Mardi', '3' => 'Mercredi', '4' => 'Jeudi', '5' => 'Vendredi', '6' => 'Samedi', '7' => 'Dimanche'][$v] ?? $v;
		if ($d === 'day') return implode('/', array_reverse(explode('-', $v)));
		if ($d === 'month') { [$y, $m] = explode('-', $v . '-'); return $m . '/' . $y; }
		if ($d === 'week') return str_replace('-S', ' · semaine ', $v);
		$fixed = ['direction' => ['inbound' => 'Entrant', 'outbound' => 'Sortant'], 'outcome' => ['answered' => 'Répondu', 'lost' => 'Perdu (ouverture)', 'closed' => 'Établissement fermé'],
			'sender' => ['client' => 'Client', 'agent' => 'Conseiller', 'bot' => 'Robot'], 'sms_kind' => ['manual' => 'Par un commercial', 'bulk' => 'Envoi groupé', 'auto' => 'Automatique'],
			'kind' => ['call' => 'Appel', 'wa' => 'WhatsApp'],
			'source' => ['import' => 'Import', 'formulaire' => 'Formulaire du site', 'appel' => 'Appel entrant', 'manuel' => 'Saisie manuelle', 'whatsapp' => 'WhatsApp', 'gsheet' => 'Import auto (Google Sheets)']];
		return $fixed[$d][$v] ?? ($v === '' ? 'Non renseigné' : $v);
	}

	private function team(string $uid): string {
		if ($this->teamOf === null) {
			$this->teamOf = [];
			foreach (Access::teams() as $gid => $_) foreach ($this->groups->get($gid)?->getUsers() ?? [] as $u) $this->teamOf[$u->getUID()] ??= (string)$gid;
		}
		return $this->teamOf[$uid] ?? '';
	}

	/** Lignes brutes d'une source sur la période, périmètre d'équipe appliqué ; chaque ligne : at, dimensions, champs et indicateurs « f ». */
	public function rows(string $ds, int $from, int $to): array {
		$scope = TeamScope::users();
		$in = function (string $col) use ($scope): array {
			if ($scope === null) return ['', []];
			$ids = $scope ?: ['-'];
			return [' AND ' . $col . ' IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids];
		};
		$q = function (string $sql, array $params) { return $this->db->executeQuery($sql, $params)->fetchAll(); };
		$out = [];
		switch ($ds) {
			case 'calls':
				[$w, $ids] = $in('c.user_id');
				$labels = Statuses::labels();
				$qualified = array_flip(array_filter(array_keys($labels), fn($k) => (bool)preg_match('/qualifi/i', $labels[$k])));
				foreach ($q('SELECT c.created_at AS at, c.user_id AS user, c.result, p.source, p.c5 AS wilaya, p.c2 AS product FROM `*PREFIX*callcrm_calls` c
						LEFT JOIN `*PREFIX*callcrm_prospects` p ON p.id = c.prospect_id WHERE ' . Store::NO_REPEAT . ' AND c.created_at >= ? AND c.created_at < ?' . $w . ' LIMIT ' . (self::MAX_ROWS + 1), array_merge([$from, $to], $ids)) as $r) {
					$res = (string)$r['result'];
					$r['f'] = ['reached' => !in_array($res, self::NOT_REACHED, true), 'interested' => $res === 'interesse', 'qualified' => isset($qualified[$res])];
					$out[] = $r;
				}
				break;
			case 'phone':
				[$w, $ids] = $in('user_id');
				foreach ($q('SELECT created_at AS at, user_id AS user, direction, call_status, talk_duration FROM `*PREFIX*callcrm_pbx_recordings`
						WHERE created_at >= ? AND created_at < ? AND user_id IS NOT NULL AND user_id <> \'\'' . $w . ' LIMIT ' . (self::MAX_ROWS + 1), array_merge([$from, $to], $ids)) as $r) {
					$talked = $r['call_status'] === 'ANSWERED' && (int)$r['talk_duration'] > 0;
					$r['talk_min'] = (int)$r['talk_duration'] / 60;
					$r['f'] = ['outbound' => $r['direction'] === 'outbound', 'inbound' => $r['direction'] === 'inbound', 'talked' => $talked,
						'outbound_ok' => $talked && $r['direction'] === 'outbound', 'inbound_ok' => $talked && $r['direction'] === 'inbound'];
					$out[] = $r;
				}
				break;
			case 'inbound':
				$legs = $q("SELECT call_id, at, to_number, disposition FROM `*PREFIX*callcrm_pbx_cdr` WHERE call_type = 'inbound' AND at >= ? AND at < ? ORDER BY call_id, at LIMIT " . (self::MAX_ROWS + 1), [$from, $to]);
				$calls = [];
				foreach ($legs as $l) {
					$c = &$calls[(string)$l['call_id']]; $c ??= ['at' => (int)$l['at'], 'ok' => false];
					if (preg_match('/^1\d{3}$/', (string)$l['to_number']) && $l['disposition'] === 'ANSWERED') $c['ok'] = true;
					unset($c);
				}
				$zone = new \DateTimeZone('Africa/Algiers');
				foreach ($calls as $c) {
					$d = (new \DateTimeImmutable('@' . $c['at']))->setTimezone($zone); $min = (int)$d->format('G') * 60 + (int)$d->format('i');
					$outcome = $c['ok'] ? 'answered' : (($d->format('N') === '5' || $min < 510 || $min >= 990) ? 'closed' : 'lost');
					$out[] = ['at' => $c['at'], 'outcome' => $outcome, 'f' => ['answered' => $outcome === 'answered', 'lost' => $outcome === 'lost', 'closed' => $outcome === 'closed', 'open' => $outcome !== 'closed']];
				}
				break;
			case 'dossiers':
				[$w, $ids] = $scope === null ? ['', []] : [' AND (assigned_to IS NULL OR assigned_to IN (' . implode(',', array_fill(0, count($scope ?: ['-']), '?')) . '))', $scope ?: ['-']];
				foreach ($q('SELECT created_at AS at, assigned_to AS user, source, c5 AS wilaya, c2 AS product, status AS result FROM `*PREFIX*callcrm_prospects`
						WHERE created_at >= ? AND created_at < ?' . $w . ' LIMIT ' . (self::MAX_ROWS + 1), array_merge([$from, $to], $ids)) as $r) { $r['f'] = []; $out[] = $r; }
				break;
			case 'whatsapp':
				foreach ($q('SELECT created_at AS at, direction, user_id, conv_id AS conv FROM `*PREFIX*callcrm_wa_msg` WHERE created_at >= ? AND created_at < ? LIMIT ' . (self::MAX_ROWS + 1), [$from, $to]) as $r) {
					$u = (string)($r['user_id'] ?? '');
					$sender = $r['direction'] === 'in' ? 'client' : ($u === 'auto' ? 'bot' : 'agent');
					$user = $sender === 'agent' ? $u : '';
					if ($scope !== null && $user !== '' && !in_array($user, $scope, true)) continue;
					$out[] = ['at' => $r['at'], 'user' => $user, 'sender' => $sender, 'conv' => $r['conv'], 'f' => ['from_client' => $sender === 'client', 'from_agent' => $sender === 'agent', 'from_bot' => $sender === 'bot']];
				}
				break;
			case 'sms':
				foreach ($q("SELECT created_at AS at, user_id, action, detail FROM `*PREFIX*callcrm_audit` WHERE action IN ('sms', 'sms_bulk', 'sms_auto') AND created_at >= ? AND created_at < ? LIMIT " . (self::MAX_ROWS + 1), [$from, $to]) as $r) {
					$d = (string)$r['detail']; $n = 0; $kind = '';
					if ($r['action'] === 'sms' && str_starts_with($d, 'envoyé')) { $n = 1; $kind = 'manual'; }
					elseif ($r['action'] === 'sms_bulk' && preg_match('/^(\d+) envoyé/u', $d, $m)) { $n = (int)$m[1]; $kind = 'bulk'; }
					elseif ($r['action'] === 'sms_auto' && str_ends_with($d, '· envoyé')) { $n = 1; $kind = 'auto'; }
					$user = $kind === 'auto' ? '' : (string)($r['user_id'] ?? '');
					if (!$n || ($scope !== null && $user !== '' && !in_array($user, $scope, true))) continue;
					$out[] = ['at' => $r['at'], 'user' => $user, 'sms_kind' => $kind, 'n' => $n, 'f' => []];
				}
				break;
			case 'quality':
				[$w, $ids] = $in('agent_uid');
				foreach ($q('SELECT updated_at AS at, agent_uid AS user, evaluator_uid AS evaluator, kind, score, eliminated FROM `*PREFIX*callcrm_quality`
						WHERE updated_at >= ? AND updated_at < ?' . $w . ' LIMIT ' . (self::MAX_ROWS + 1), array_merge([$from, $to], $ids)) as $r) {
					$r['score'] = (int)$r['eliminated'] ? 0 : (int)$r['score'];
					$r['f'] = ['eliminated' => (bool)(int)$r['eliminated']];
					$out[] = $r;
				}
				break;
		}
		if (count($out) > self::MAX_ROWS) throw new \InvalidArgumentException('Trop de données sur cette période : choisissez une période plus courte.');
		return $out;
	}

	/* Analyses enregistrées (par utilisateur). */
	public function saved(string $uid): array {
		$v = json_decode((string)$this->config->getUserValue($uid, 'callcrm', 'analyses', '[]'), true);
		return is_array($v) ? array_values($v) : [];
	}

	public function save(string $uid, array $in): array {
		$name = mb_substr(trim((string)($in['name'] ?? '')), 0, 80);
		if ($name === '') throw new \InvalidArgumentException('Donnez un nom à l’analyse.');
		$cfg = (array)($in['config'] ?? []);
		self::validate($cfg, time());
		$chart = (string)($cfg['chart'] ?? 'bar');
		if (!isset(self::CHARTS[$chart])) throw new \InvalidArgumentException('Type de graphique inconnu.');
		$keep = ['measures' => array_values((array)$cfg['measures']), 'x' => (string)($cfg['x'] ?? ''), 'series' => (string)($cfg['series'] ?? ''), 'chart' => $chart,
			'period' => in_array($cfg['period'] ?? '', ['today', '7', '30', 'month', 'lastmonth', '90', 'year', 'custom'], true) ? $cfg['period'] : 'month',
			'from' => (string)($cfg['from'] ?? ''), 'to' => (string)($cfg['to'] ?? ''), 'filters' => (array)($cfg['filters'] ?? [])];
		if (strlen(json_encode($keep)) > 8000) throw new \InvalidArgumentException('Analyse trop volumineuse (filtres).');
		$list = array_values(array_filter($this->saved($uid), fn($a) => ($a['id'] ?? '') !== ($in['id'] ?? '')));
		if (count($list) >= 50) throw new \InvalidArgumentException('Cinquante analyses enregistrées au plus.');
		$id = preg_match('/^[a-f0-9]{12}$/', (string)($in['id'] ?? '')) ? (string)$in['id'] : bin2hex(random_bytes(6));
		$shared = $this->sharedAll();
		if (isset($shared[$id]) && $shared[$id]['owner'] !== $uid) $id = bin2hex(random_bytes(6));  // analyse partagée d'un autre : enregistrée comme copie
		$item = ['id' => $id, 'name' => $name, 'config' => $keep, 'shared' => !empty($in['shared']), 'updated' => time()];
		array_unshift($list, $item);
		$this->config->setUserValue($uid, 'callcrm', 'analyses', json_encode($list));
		if ($item['shared']) $shared[$id] = $item + ['owner' => $uid]; else unset($shared[$id]);
		$this->saveShared($shared);
		return $item;
	}

	public function delete(string $uid, string $id): void {
		$this->config->setUserValue($uid, 'callcrm', 'analyses', json_encode(array_values(array_filter($this->saved($uid), fn($a) => ($a['id'] ?? '') !== $id))));
		$shared = $this->sharedAll();
		if (($shared[$id]['owner'] ?? '') === $uid) { unset($shared[$id]); $this->saveShared($shared); }
	}

	/* Analyses partagées : visibles de tous ceux qui ont le droit, calculées sur le périmètre de celui qui les ouvre. */
	private function sharedAll(): array {
		$v = json_decode((string)$this->config->getAppValue('callcrm', 'analyses_shared', '{}'), true);
		return is_array($v) ? $v : [];
	}
	private function saveShared(array $all): void {
		uasort($all, fn($a, $b) => ($b['updated'] ?? 0) <=> ($a['updated'] ?? 0));
		$this->config->setAppValue('callcrm', 'analyses_shared', json_encode(array_slice($all, 0, 200, true)));
	}
	/** Analyses partagées par les autres (nom de l'auteur résolu). */
	public function sharedFor(string $uid): array {
		$out = [];
		foreach ($this->sharedAll() as $a) if (($a['owner'] ?? '') !== $uid) $out[] = $a + ['owner_name' => $this->users->getDisplayName((string)$a['owner']) ?: (string)$a['owner']];
		return $out;
	}

	/* Tableau de bord personnel : analyses (siennes ou partagées) dans l'ordre choisi, en demi ou pleine largeur. */
	public function board(string $uid): array {
		$known = array_column(array_merge($this->saved($uid), $this->sharedFor($uid)), 'id');
		$v = json_decode((string)$this->config->getUserValue($uid, 'callcrm', 'analyses_board', '[]'), true);
		return array_values(array_filter(is_array($v) ? $v : [], fn($c) => is_array($c) && in_array($c['id'] ?? '', $known, true)));
	}
	public function saveBoard(string $uid, $cards): array {
		if (!is_array($cards) || count($cards) > 24) throw new \InvalidArgumentException('Vingt-quatre graphiques au plus sur le tableau de bord.');
		$known = array_column(array_merge($this->saved($uid), $this->sharedFor($uid)), 'id'); $out = [];
		foreach ($cards as $c) {
			$id = (string)($c['id'] ?? '');
			if (!in_array($id, $known, true) || isset($out[$id])) continue;
			$out[$id] = ['id' => $id, 'size' => ($c['size'] ?? '') === 'full' ? 'full' : 'half'];
			// Période et filtres propres à ce tableau de bord (l'analyse d'origine reste inchangée).
			if (in_array($c['period'] ?? '', ['today', '7', '30', 'month', 'lastmonth', '90', 'year', 'custom'], true)) $out[$id]['period'] = $c['period'];
			foreach (['from', 'to'] as $k) if (preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)($c[$k] ?? ''))) $out[$id][$k] = $c[$k];
			if (isset($c['filters']) && is_array($c['filters'])) {
				$f = [];
				foreach (array_slice($c['filters'], 0, 10, true) as $dim => $vals) if (isset(self::DIMS[$dim]) && is_array($vals)) $f[$dim] = array_slice(array_map('strval', $vals), 0, 200);
				$out[$id]['filters'] = (object)$f;
			}
		}
		if (strlen(json_encode(array_values($out))) > 60000) throw new \InvalidArgumentException('Filtres du tableau de bord trop volumineux.');
		$this->config->setUserValue($uid, 'callcrm', 'analyses_board', json_encode(array_values($out)));
		return array_values($out);
	}
}
