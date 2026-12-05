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

	public function settings(): array {
		$s = json_decode($this->config->getAppValue('callcrm', 'gsheet_import', ''), true);
		return array_replace(self::DEFAULTS, is_array($s) ? $s : []);
	}

	public function intervalMinutes(): int {
		$stored = $this->config->getAppValue('callcrm', self::INTERVAL_KEY, (string)self::DEFAULT_INTERVAL);
		return self::parseInterval($stored) ?? self::DEFAULT_INTERVAL;
	}

	public static function parseInterval(mixed $value): ?int {
		if (!is_int($value) && !is_string($value)) return null;
		$minutes = filter_var($value, FILTER_VALIDATE_INT, [
			'options' => ['min_range' => self::MIN_INTERVAL, 'max_range' => self::MAX_INTERVAL],
		]);
		return $minutes === false ? null : $minutes;
	}

	private function save(array $s): void { $this->config->setAppValue('callcrm', 'gsheet_import', json_encode($s, JSON_UNESCAPED_UNICODE)); }

	public function history(): array {
		$rows=json_decode($this->config->getAppValue('callcrm','gsheet_history',''),true);
		return is_array($rows)?$rows:[];
	}

	public function lastSuccess(): ?array {
		$entry=json_decode($this->config->getAppValue('callcrm','gsheet_last_success',''),true);
		return is_array($entry)?$entry:null;
	}

	private function logRun(array $entry): void {
		$entry+=['at'=>time()];
		if ($entry['success']) {
			$this->config->setAppValue('callcrm','gsheet_last_success',json_encode($entry,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));
		}
		$history=array_slice(array_merge([$entry],$this->history()),0,20);
		$this->config->setAppValue('callcrm','gsheet_history',json_encode($history,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR));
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

	/** « 12/4/2026 10:52:27 » (format du formulaire, mois/jour/année) → « 2026-12-04 10:52:27 » ; '' si illisible. */
	public static function stamp(string $v): string {
		if (preg_match('#^(\d{1,2})/(\d{1,2})/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?#', trim($v), $m)) {
			return sprintf('%04d-%02d-%02d %02d:%02d:%02d', $m[3], $m[1], $m[2], $m[4], $m[5], $m[6] ?? 0);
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
	public function run(): array {
		$s = $this->settings();
		if (!$s['enabled']) return [0, 0, 0];
		$data = self::http('https://sheets.googleapis.com/v4/spreadsheets/' . rawurlencode($s['sheet']) . '/values/' . rawurlencode($s['range']),
			[CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $this->token()]]);
		$rows = array_slice($data['values'] ?? [], 1);
		$cursor = (string)$s['since']; $last = $cursor; $n = $dup = $bad = 0;
		$issues=[];
		$first=preg_match('/![A-Z]+(\d+)/i',(string)($data['range']??$s['range']),$range)?(int)$range[1]:1;
		foreach ($rows as $index=>$row) {
			$row = array_pad(array_map(fn($v) => trim((string)$v), $row), 8, '');
			$at = self::stamp($row[0]);
			if ($at === '' || $at <= $cursor) continue;
			if ($at > $last) $last = $at;
			$phone = self::phone($row[2]);
			if ($phone === null) {
				$bad++;
				if(count($issues)<20)$issues[]=['line'=>$first+$index+1,'reason'=>$row[2]===''?'Numéro de téléphone absent':'Numéro de téléphone invalide'];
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
			$created = (new \DateTimeImmutable($at, new \DateTimeZone('Africa/Algiers')))->getTimestamp();
			$id = $this->store->insert('callcrm_prospects', ['source' => 'formulaire', 'extra' => null, 'lastname' => mb_substr($row[1] ?: 'Client ' . $phone, 0, 255),
				'firstname' => '', 'email' => '', 'phone' => $phone, 'c1' => '', 'c2' => $cat, 'c3' => $job, 'c4' => Lookup::latin($row[5]), 'c5' => $wil,
				'remarque' => mb_substr($rem, 0, 4000), 'assigned_to' => $to, 'status' => 'nouveau', 'created_at' => min($created, time()),
				'last_note' => $s['label'] . ' · réponse du ' . $at]);
			$this->store->assignedAtCreation($id, 'formulaire', $to, 'formulaire');
			$n++;
		}
		$s['since'] = $last; $s['last_run'] = date('c'); $s['last_error'] = '';
		$s['last_result'] = "$n importée(s), $dup doublon(s), $bad numéro(s) invalide(s)";
		$this->save($s);
		$this->logRun(['success'=>true,'imported'=>$n,'duplicates'=>$dup,'invalid'=>$bad,'issues'=>$issues]);
		if ($n || $dup || $bad) $this->store->audit(null, 'import', null, $s['label'] . ' : ' . $s['last_result']);
		return [$n, $dup, $bad];
	}

	public function fail(string $message): void {
		$s = $this->settings(); $s['last_run'] = date('c'); $s['last_error'] = mb_substr($message, 0, 300); $this->save($s);
		$this->logRun(['success'=>false]);
	}
}
