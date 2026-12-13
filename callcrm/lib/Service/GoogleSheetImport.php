<?php
namespace OCA\CallCrm\Service;

use OCP\IConfig;
use OCP\IDBConnection;
use OCP\IGroupManager;
use OCP\IUserManager;

/**
 * Import automatique des réponses du formulaire Google (feuille « Lien Septembre », 04/12/2026) : lecture seule par un compte de service,
 * réponses postérieures au curseur (au départ le 1er décembre 2026), une fiche « Nouveau » par numéro (pas de doublon),
 * non attribuée par défaut ; réglage « assign » = team : confiée au commercial le moins chargé de l'équipe du produit (comme le robot WhatsApp).
 * Réglage `gsheet_import` (JSON) : sheet, range, since (« Y-m-d H:i:s »), enabled. Clé : fichier hors du dossier web, lisible par le seul service.
 */
class GoogleSheetImport {
	public const INTERVAL_KEY = 'gsheet_interval_minutes';
	public const DEFAULT_INTERVAL = 15;
	public const MIN_INTERVAL = 5;
	public const MAX_INTERVAL = 1440;
	public const KEY_FILE = '/home/csmtak11/.config/callcrm/google-service-account.json';
	public const DEFAULTS = ['enabled' => true, 'sheet' => '1bQPiuP04qacOPz3Q8k77Ih2FutEghZwz9thJJX8wd24', 'range' => "'Form Responses 1'!A:H",
		'since' => '2026-12-01 00:00:00', 'label' => 'Formulaire Google (Lien Septembre)', 'assign' => 'none'];  // assign : none (non attribué) | team

	public function __construct(private IConfig $config, private IDBConnection $db, private Store $store, private IGroupManager $groups, private IUserManager $users) {}

	public const PRIMARY = 'default';

	private function sourceKey(string $key, string $source): string {
		if ($source === self::PRIMARY) return $key;
		if (!preg_match('/^[a-f0-9]{16}$/D', $source)) throw new \InvalidArgumentException('Source Google Sheets inconnue.');
		return $key . '_' . $source;
	}

	public function sources(): array {
		$sources = [['id'=>self::PRIMARY] + $this->sourceSummary(self::PRIMARY)];
		foreach ($this->config->getAppKeys('callcrm') as $key) {
			if (preg_match('/^gsheet_import_([a-f0-9]{16})$/D', $key, $match)) {
				$sources[] = ['id'=>$match[1]] + $this->sourceSummary($match[1]);
			}
		}
		return $sources;
	}

	private function sourceSummary(string $source): array {
		$s = $this->settings($source);
		return ['label'=>$s['label'], 'enabled'=>(bool)$s['enabled'], 'interval_minutes'=>$this->intervalMinutes($source)];
	}

	public function settings(string $source = self::PRIMARY): array {
		$stored = $this->config->getAppValue('callcrm', $this->sourceKey('gsheet_import', $source), '');
		$s = json_decode($stored, true);
		if ($source !== self::PRIMARY && !is_array($s)) throw new \InvalidArgumentException('Source Google Sheets inconnue.');
		return array_replace(self::DEFAULTS, is_array($s) ? $s : []);
	}

	public function intervalMinutes(string $source = self::PRIMARY): int {
		$stored = $this->config->getAppValue('callcrm', $this->sourceKey(self::INTERVAL_KEY, $source), (string)self::DEFAULT_INTERVAL);
		return self::parseInterval($stored) ?? self::DEFAULT_INTERVAL;
	}

	public function saveSource(string $source, array $settings, ?int $interval): void {
		if ($interval !== null) {
			$this->config->setAppValue('callcrm', $this->sourceKey(self::INTERVAL_KEY, $source), (string)$interval);
		}
		$this->save($settings, $source);
	}

	/** Serialize all sources because they share the same prospect deduplication. */
	public function synchronized(callable $action): mixed {
		$locking = \OCP\Server::get(\OCP\Lock\ILockingProvider::class);
		$key = 'callcrm/gsheet-import';
		$locking->acquireLock($key, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE);
		try { return $action(); }
		finally { $locking->releaseLock($key, \OCP\Lock\ILockingProvider::LOCK_EXCLUSIVE); }
	}

	public static function parseInterval(mixed $value): ?int {
		if (!is_int($value) && !is_string($value)) return null;
		$minutes = filter_var($value, FILTER_VALIDATE_INT, [
			'options' => ['min_range' => self::MIN_INTERVAL, 'max_range' => self::MAX_INTERVAL],
		]);
		return $minutes === false ? null : $minutes;
	}

	private function save(array $s, string $source): void { $this->config->setAppValue('callcrm', $this->sourceKey('gsheet_import', $source), json_encode($s, JSON_UNESCAPED_UNICODE)); }

	public function history(string $source = self::PRIMARY): array {
		$rows=json_decode($this->config->getAppValue('callcrm',$this->sourceKey('gsheet_history', $source),''),true);
		return is_array($rows)?$rows:[];
	}

	public function lastSuccess(string $source = self::PRIMARY): ?array {
		$entry=json_decode($this->config->getAppValue('callcrm',$this->sourceKey('gsheet_last_success', $source),''),true);
		return is_array($entry)?$entry:null;
	}

	/** Fiches créées par jour (heure d'Alger) sur les $days derniers jours, du plus récent au plus ancien : total de toutes les feuilles
	 * et détail par feuille, les deux par jour de réponse au formulaire. */
	public function daily(int $days = 30): array {
		$tz = new \DateTimeZone('Africa/Algiers');
		$from = (new \DateTimeImmutable('today', $tz))->modify('-' . ($days - 1) . ' days');
		$out = [];
		for ($d = $days - 1; $d >= 0; $d--) $out[$from->modify("+$d days")->format('Y-m-d')] = ['total'=>0, 'sources'=>(object)[]];
		$q = $this->db->getQueryBuilder();
		$r = $q->select('created_at')->from('callcrm_prospects')->where($q->expr()->eq('source', $q->createNamedParameter('gsheet')))
			->andWhere($q->expr()->gte('created_at', $q->createNamedParameter($from->getTimestamp(), \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT)))->executeQuery();
		while (($t = $r->fetchOne()) !== false) {
			$k = (new \DateTimeImmutable('@' . (int)$t))->setTimezone($tz)->format('Y-m-d');
			if (isset($out[$k])) $out[$k]['total']++;
		}
		$r->closeCursor();
		foreach ($this->sources() as ['id'=>$id]) {
			foreach ($this->dailyCounts($id) as $k => $n) if (isset($out[$k])) $out[$k]['sources']->$id = (int)$n;
		}
		return array_map(fn($k) => ['day'=>$k] + $out[$k], array_keys($out));
	}

	private static function day(int $ts): string {
		return (new \DateTimeImmutable('@' . $ts))->setTimezone(new \DateTimeZone('Africa/Algiers'))->format('Y-m-d');
	}

	/** Ajoute des fiches créées au compteur par jour de réponse d'une feuille (gardé 62 jours). */
	private function addDaily(string $source, array $byDay, bool $replace = false): void {
		$daily = $replace ? [] : $this->dailyCounts($source);
		foreach ($byDay as $k => $n) $daily[$k] = ($daily[$k] ?? 0) + $n;
		krsort($daily);
		$this->config->setAppValue('callcrm', $this->sourceKey('gsheet_daily', $source), json_encode(array_slice($daily, 0, 62, true), JSON_THROW_ON_ERROR));
	}

	/** Recalcule les compteurs par feuille depuis les fiches existantes : une fiche est rattachée à la feuille dont une réponse
	 * a le même numéro et la même heure (heure de création = heure de réponse). Renvoie [rattachées, non rattachées]. */
	public function rebuildDaily(): array {
		$owner = [];
		foreach ($this->sources() as ['id'=>$id]) {
			$s = $this->settings($id);
			$data = self::http('https://sheets.googleapis.com/v4/spreadsheets/' . rawurlencode($s['sheet']) . '/values/' . rawurlencode($s['range']),
				[CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $this->token()]]);
			foreach (array_slice($data['values'] ?? [], 1) as $row) {
				$row = array_pad(array_map(fn($v) => trim((string)$v), $row), 3, '');
				$at = self::stamp($row[0]); $phone = self::phone($row[2]);
				if ($at === '' || $phone === null) continue;
				$owner[$phone . '|' . (new \DateTimeImmutable($at, new \DateTimeZone('Africa/Algiers')))->getTimestamp()] ??= $id;
			}
		}
		$counts = []; $miss = 0;
		$q = $this->db->getQueryBuilder();
		$r = $q->select('phone', 'created_at')->from('callcrm_prospects')->where($q->expr()->eq('source', $q->createNamedParameter('gsheet')))->executeQuery();
		while ($p = $r->fetch()) {
			$id = $owner[$p['phone'] . '|' . (int)$p['created_at']] ?? null;
			if ($id === null) { $miss++; continue; }
			$k = self::day((int)$p['created_at']); $counts[$id][$k] = ($counts[$id][$k] ?? 0) + 1;
		}
		$r->closeCursor();
		foreach ($this->sources() as ['id'=>$id]) $this->addDaily($id, $counts[$id] ?? [], true);
		return [array_sum(array_map('array_sum', $counts)), $miss];
	}

	private function dailyCounts(string $source): array {
		$v = json_decode($this->config->getAppValue('callcrm', $this->sourceKey('gsheet_daily', $source), ''), true);
		return is_array($v) ? $v : [];
	}

	private function logRun(array $entry, string $source): void {
		$entry+=['at'=>time()];
		if ($entry['success']) {
			$this->config->setAppValue('callcrm',$this->sourceKey('gsheet_last_success', $source),json_encode($entry,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));
		}
		$history=array_slice(array_merge([$entry],$this->history($source)),0,20);
		$this->config->setAppValue('callcrm',$this->sourceKey('gsheet_history', $source),json_encode($history,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));
	}

	private static function b64(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }

	private static function http(string $url, array $opts): array {
		$ch = curl_init($url);
		curl_setopt_array($ch, $opts + [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60, CURLOPT_CONNECTTIMEOUT => 10]);
		$body = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
		$json = is_string($body) ? json_decode($body, true) : null;
		if ($code !== 200 || !is_array($json)) throw new \RuntimeException('Google : réponse ' . $code . ' ' . (is_array($json) ? ($json['error']['message'] ?? $json['error'] ?? '') : ''));
		return $json;
	}

	/** Jeton d'accès en lecture seule (JWT signé par la clé du compte de service). */
	private function token(): string {
		$k = json_decode((string)@file_get_contents(self::KEY_FILE), true);
		if (!is_array($k) || empty($k['private_key']) || empty($k['client_email'])) throw new \RuntimeException('Clé du compte de service Google absente ou illisible.');
		$now = time();
		$jwt = self::b64(json_encode(['alg' => 'RS256', 'typ' => 'JWT'])) . '.' . self::b64(json_encode(['iss' => $k['client_email'],
			'scope' => 'https://www.googleapis.com/auth/spreadsheets.readonly', 'aud' => 'https://oauth2.googleapis.com/token', 'iat' => $now, 'exp' => $now + 3600]));
		if (!openssl_sign($jwt, $sig, $k['private_key'], 'sha256WithRSAEncryption')) throw new \RuntimeException('Signature du jeton Google impossible.');
		$t = self::http('https://oauth2.googleapis.com/token', [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query([
			'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => $jwt . '.' . self::b64($sig)])]);
		return (string)($t['access_token'] ?? '');
	}

	/** Normalise les horodatages du formulaire à l’heure d’Alger ; chaîne vide si illisible. */
	public static function stamp(string $v): string {
		if (preg_match('#^(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?#', trim($v), $m)) {
			return sprintf('%04d-%02d-%02d %02d:%02d:%02d', $m[3], $m[1], $m[2], $m[4], $m[5], $m[6] ?? 0);
		}
		if (preg_match('#^(\d{4})/(\d{1,2})/(\d{1,2})\s+(0?[1-9]|1[0-2]):([0-5]\d):([0-5]\d)\s+(AM|PM)\s+GMT([+-])(0?\d|1[0-4])(?::([0-5]\d))?$#iD', trim($v), $m)
			&& checkdate((int)$m[2], (int)$m[3], (int)$m[1])) {
			$hour = (int)$m[4] % 12 + (strtoupper($m[7]) === 'PM' ? 12 : 0);
			$stamp = sprintf('%04d-%02d-%02d %02d:%02d:%02d%s%02d:%02d',
				$m[1], $m[2], $m[3], $hour, $m[5], $m[6], $m[8], $m[9], $m[10] ?? 0);
			return (new \DateTimeImmutable($stamp))->setTimezone(new \DateTimeZone('Africa/Algiers'))->format('Y-m-d H:i:s');
		}
		return '';
	}

	/** Numéro algérien en format local « 0XXXXXXXXX », sinon null. */
	public static function phone(string $v): ?string {
		$d = preg_replace('/\D/', '', $v);
		if (preg_match('/^(?:00213|213|0)?([567]\d{8})$/', $d, $m)) return '0' . $m[1];
		if (preg_match('/^(?:00213|213|0)?([234]\d{7})$/', $d, $m)) return '0' . $m[1];
		return null;
	}

	/** Commercial actif de l'équipe du produit ayant le moins de fiches « Nouveau » ; null s'il n'y en a pas. */
	private function owner(string $category): ?string {
		$gid = Access::cats()[$category] ?? null;
		$group = $gid ? $this->groups->get($gid) : null;
		$sales = $this->groups->get(Access::groups()['commercial']);  // groupe des commerciaux réglé dans le Call CRM
		if (!$group || !$sales) return null;
		$com = array_map(fn($u) => $u->getUID(), $sales->getUsers());
		$members = array_values(array_filter(array_map(fn($u) => $u->getUID(), $group->getUsers()),
			fn($u) => in_array($u, $com, true) && ($this->users->get($u)?->isEnabled() ?? false)));
		if (!$members) return null;
		$load = array_fill_keys($members, 0);
		$q = $this->db->getQueryBuilder();
		foreach ($q->select('assigned_to')->selectAlias($q->func()->count('*'), 'n')->from('callcrm_prospects')
			->where($q->expr()->in('assigned_to', $q->createNamedParameter($members, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($q->expr()->eq('status', $q->createNamedParameter('nouveau')))->andWhere($q->expr()->isNull('archived_at'))
			->groupBy('assigned_to')->executeQuery()->fetchAll() as $r) $load[$r['assigned_to']] = (int)$r['n'];
		asort($load);
		return (string)array_key_first($load);
	}

	/** Une passe : renvoie [importées, doublons, ignorées]. Le curseur avance jusqu'à la dernière réponse traitée. */
	public function run(string $source = self::PRIMARY, ?string $actor = null): array {
		$s = $this->settings($source);
		if (!$s['enabled']) {
			ImportReport::record($this->store, $actor, 'import_google_sheet', [
				'status'=>'skipped', 'source'=>$s['label'], 'range'=>$s['range'], 'message'=>'Source désactivée.',
			]);
			return [0, 0, 0];
		}
		$data = self::http('https://sheets.googleapis.com/v4/spreadsheets/' . rawurlencode($s['sheet']) . '/values/' . rawurlencode($s['range']),
			[CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $this->token()]]);
		$rows = array_slice($data['values'] ?? [], 1);
		$cursor = (string)$s['since']; $last = $cursor; $n = $dup = $bad = 0;
		$issues=[]; $byDay=[]; $before=$badDate=$empty=$unassigned=$unrecognized=0; $reportIssues=[];
		$first=preg_match('/![A-Z]+(\d+)/i',(string)($data['range']??$s['range']),$range)?(int)$range[1]:1;
		foreach ($rows as $index=>$row) {
			$row = array_pad(array_map(fn($v) => trim((string)$v), $row), 8, '');
			if (!array_filter($row, fn($v) => $v !== '')) { $empty++; continue; }
			$at = self::stamp($row[0]);
			if ($at === '') {
				$badDate++;
				if (count($reportIssues) < 15) $reportIssues[] = ['line'=>$first+$index+1, 'reason'=>'Date absente ou invalide'];
				continue;
			}
			if ($at <= $cursor) { $before++; continue; }
			if ($at > $last) $last = $at;
			$phone = self::phone($row[2]);
			if ($phone === null) {
				$bad++;
				$issue = ['line'=>$first+$index+1,'reason'=>$row[2]===''?'Numéro de téléphone absent':'Numéro de téléphone invalide'];
				if (count($issues) < 20) $issues[] = $issue;
				if (count($reportIssues) < 15) $reportIssues[] = $issue;
				continue;
			}
			if ($this->store->prospectByPhone($phone)) { $dup++; continue; }
			$cat = Lookup::categorie($row[3]); $job = Lookup::emploi($row[4]); $wil = Lookup::wilaya($row[6]);
			$why = [];
			if ($row[3] !== '' && $cat === '') $why[] = 'Produit : ' . $row[3];
			if ($row[4] !== '' && $job === '') $why[] = 'Emploi : ' . $row[4];
			if ($row[6] !== '' && $wil === '') $why[] = 'Wilaya : ' . $row[6];
			$rem = trim($row[7] . ($why ? ' [Formulaire, valeur non reconnue — ' . implode(' ; ', $why) . ']' : ''));
			$to = ($s['assign'] ?? 'none') === 'team' && $cat !== '' ? $this->owner($cat) : null;
			if ($to === null) $unassigned++;
			if ($why) $unrecognized++;
			$created = (new \DateTimeImmutable($at, new \DateTimeZone('Africa/Algiers')))->getTimestamp();
			$id = $this->store->insert('callcrm_prospects', ['source' => 'gsheet', 'extra' => null, 'lastname' => mb_substr($row[1] ?: 'Client ' . $phone, 0, 255),
				'firstname' => '', 'email' => '', 'phone' => $phone, 'c1' => '', 'c2' => $cat, 'c3' => $job, 'c4' => Lookup::latin($row[5]), 'c5' => $wil,
				'remarque' => mb_substr($rem, 0, 4000), 'assigned_to' => $to, 'status' => 'nouveau', 'created_at' => min($created, time()),
				'last_note' => $s['label'] . ' · réponse du ' . $at]);
			$this->store->assignedAtCreation($id, 'gsheet', $to, 'gsheet');
			$day = self::day(min($created, time())); $byDay[$day] = ($byDay[$day] ?? 0) + 1;
			$n++;
		}
		if ($byDay) $this->addDaily($source, $byDay);
		$s['since'] = $last; $s['last_run'] = date('c'); $s['last_error'] = '';
		$s['last_result'] = "$n importée(s), $dup doublon(s), $bad numéro(s) invalide(s)";
		$this->save($s, $source);
		$this->logRun(['success'=>true,'imported'=>$n,'duplicates'=>$dup,'invalid'=>$bad,'issues'=>$issues], $source);
		ImportReport::record($this->store, $actor, 'import_google_sheet', [
			'status'=>'ok', 'source'=>$s['label'], 'range'=>$s['range'], 'cursor'=>$cursor, 'issues'=>$reportIssues,
			'counts'=>['read'=>count($rows), 'created'=>$n, 'duplicates'=>$dup, 'invalid'=>$bad, 'before_cursor'=>$before,
				'bad_date'=>$badDate, 'empty'=>$empty, 'unassigned'=>$unassigned, 'unrecognized'=>$unrecognized],
			'message'=>count($rows) === 0 ? 'Aucune réponse après l’en-tête dans l’onglet ou la plage lus.' : '',
		]);
		return [$n, $dup, $bad];
	}

	public function fail(string $message, string $source = self::PRIMARY, ?string $actor = null): void {
		$s = $this->settings($source); $s['last_run'] = date('c'); $s['last_error'] = mb_substr($message, 0, 300); $this->save($s, $source);
		$this->logRun(['success'=>false], $source);
		$reason = 'Erreur de lecture ou de traitement. Consulter le suivi de cette source.';
		if (preg_match('/^Google : réponse (\d{1,3})/', $message, $matches)) {
			$reason = 'Google Sheets · erreur HTTP ' . $matches[1] . match ($matches[1]) {
				'400'=>' · vérifier le nom de l’onglet ou la plage.', '401', '403'=>' · vérifier les droits du compte de service.',
				'404'=>' · vérifier le lien de la feuille et son partage.', default=>'.',
			};
		} elseif (str_starts_with($message, 'Clé du compte de service')) {
			$reason = 'Clé du compte de service absente ou illisible.';
		}
		ImportReport::record($this->store, $actor, 'import_google_sheet', [
			'status'=>'failed', 'source'=>$s['label'], 'range'=>$s['range'], 'cursor'=>$s['since'], 'message'=>$reason,
		]);
	}
}
