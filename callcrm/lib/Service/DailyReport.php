<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

use OCP\IConfig;
use OCP\IDBConnection;
use OCP\IUserManager;

/**
 * Rapport d'activité (quotidien à 16 h 30, ou à la demande sur une période) : chiffres clés comparés à la période précédente,
 * analyse rédigée, graphiques en HTML compatible avec les messageries, tableau par commercial, points d'attention.
 * Respecte le périmètre d'équipe de l'utilisateur connecté ; sans utilisateur (tâche de fond), toute l'activité.
 */
class DailyReport {
	public const KEY = 'daily_report';

	public function __construct(private IDBConnection $db, private IConfig $config, private Store $store, private IUserManager $users,
		private WaSurvey $survey, private Quality $quality) {}

	public function settings(): array {
		$v = json_decode($this->config->getAppValue('callcrm', self::KEY, ''), true);
		return ['enabled' => (bool)($v['enabled'] ?? true), 'recipients' => array_values(array_filter((array)($v['recipients'] ?? []), 'is_string')),
			'emails' => array_values(array_filter((array)($v['emails'] ?? []), 'is_string')), 'time' => self::sendTime((string)($v['time'] ?? '16:30')), 'last_sent' => (string)($v['last_sent'] ?? '')];
	}

	/** Heure d'envoi automatique « HH:MM » (heure d'Alger) ; 16:30 si la valeur n'est pas une heure valide. */
	public static function sendTime(string $t): string {
		return preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $t) ? $t : '16:30';
	}

	public function saveSettings(bool $enabled, array $recipients, array $emails, string $time = '16:30'): array {
		if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $time)) throw new \InvalidArgumentException('Heure d’envoi invalide (format HH:MM).');
		$recipients = array_values(array_unique(array_filter(array_map('strval', $recipients), fn($u) => $this->users->userExists($u))));
		$clean = [];
		foreach ($emails as $e) {
			$e = trim((string)$e);
			if ($e === '') continue;
			if (!filter_var($e, FILTER_VALIDATE_EMAIL)) throw new \InvalidArgumentException('Adresse e-mail invalide : ' . $e);
			$clean[$e] = true;
		}
		$v = ['enabled' => $enabled, 'recipients' => $recipients, 'emails' => array_keys($clean), 'time' => $time, 'last_sent' => $this->settings()['last_sent']];
		$this->config->setAppValue('callcrm', self::KEY, json_encode($v));
		return $v;
	}

	public function markSent(string $day): void {
		$v = $this->settings(); $v['last_sent'] = $day;
		$this->config->setAppValue('callcrm', self::KEY, json_encode($v));
	}

	/** Envoie le rapport par e-mail et par notification aux destinataires réglés ; renvoie [envoyés, en échec]. */
	public function deliver(string $subject, string $html, array $analysis): array {
		$s = $this->settings(); $mailer = \OCP\Server::get(\OCP\Mail\IMailer::class);
		$to = [];
		foreach ($s['recipients'] as $uid) {
			$u = $this->users->get($uid);
			if (!$u) continue;
			ClientNotify::send($uid, 'daily_report', 'daily_report', date('Ymd'), ['text' => $subject]);
			$mail = (string)$u->getEMailAddress();
			if ($mail !== '' && $mailer->validateMailAddress($mail)) $to[$mail] = $u->getDisplayName();
		}
		foreach ($s['emails'] as $mail) $to[$mail] = $mail;
		$sent = 0; $failed = [];
		foreach ($to as $mail => $label) {
			try {
				$m = $mailer->createMessage();
				$m->setTo([$mail => $label])->setSubject($subject)->setHtmlBody($html)->setPlainBody($subject . "\n\n- " . implode("\n- ", $analysis));
				$bad = $mailer->send($m);
				if ($bad) $failed[] = $mail; else $sent++;
			} catch (\Throwable $e) { $failed[] = $mail; }
		}
		return [$sent, $failed];
	}

	private function name(string $uid): string { return $uid === '' ? 'Non attribué' : ($this->users->getDisplayName($uid) ?: $uid); }

	/** Chiffres d'une période [$from, $to[. */
	public function figures(int $from, int $to): array {
		$f = ['from' => $from, 'to' => $to];
		$cb = Statuses::callbackKeys();
		$labels = Statuses::labels();
		$qualified = array_values(array_filter(array_keys($labels), fn($k) => (bool)preg_match('/qualifi/i', $labels[$k])));
		$agents = []; $results = []; $calls = 0; $contacts = 0; $interested = 0; $qual = 0;
		foreach ($this->store->callCounts(null, $f) as $c) {
			$n = (int)$c['n']; $u = (string)$c['user_id']; $r = (string)$c['result'];
			$a = &$agents[$u]; $a ??= ['calls' => 0, 'contacts' => 0, 'interested' => 0, 'qualified' => 0];
			$a['calls'] += $n; $calls += $n; $results[$r] = ($results[$r] ?? 0) + $n;
			// Contact = client joint : tout sauf « Ne répond pas », « À rappeler (occupé) », « Faux numéro ».
			if (!in_array($r, ['injoignable', 'rappel', 'faux_numero'], true)) { $a['contacts'] += $n; $contacts += $n; }
			if ($r === 'interesse') { $a['interested'] += $n; $interested += $n; }
			if (in_array($r, $qualified, true)) { $a['qualified'] += $n; $qual += $n; }
			unset($a);
		}
		$hours = array_fill(0, 24, 0);
		$zone = new \DateTimeZone('Africa/Algiers');
		foreach ($this->store->callTimes(null, $f) as $t) $hours[(int)(new \DateTimeImmutable('@' . (int)$t))->setTimezone($zone)->format('G')]++;
		$scope = TeamScope::users();
		// Périmètre d'équipe : identifiants passés en paramètres de la requête.
		$ids = $scope === null ? [] : ($scope ?: ['-']);
		$in = fn(string $col) => $scope === null ? '' : ' AND ' . $col . ' IN (' . implode(',', array_fill(0, count($ids), '?')) . ')';
		// Fiches et rappels non attribués : comptés pour tous, comme dans les Statistiques.
		$own = fn(string $col) => $scope === null ? '' : ' AND (' . $col . ' IS NULL OR ' . substr($in($col), 5) . ')';
		$created = $this->db->executeQuery('SELECT source, COUNT(*) AS n FROM `*PREFIX*callcrm_prospects` WHERE created_at >= ? AND created_at < ?' . $own('assigned_to') . ' GROUP BY source', array_merge([$from, $to], $ids))->fetchAll();
		$sources = [];
		foreach ($created as $r) $sources[(string)$r['source']]['created'] = (int)$r['n'];
		foreach ($this->db->executeQuery('SELECT p.source, c.result, COUNT(*) AS n FROM `*PREFIX*callcrm_calls` c JOIN `*PREFIX*callcrm_prospects` p ON p.id = c.prospect_id
			WHERE ' . Store::NO_REPEAT . ' AND c.created_at >= ? AND c.created_at < ?' . $in('c.user_id') . ' GROUP BY p.source, c.result', array_merge([$from, $to], $ids))->fetchAll() as $r) {
			if ($r['result'] === 'interesse') $sources[(string)$r['source']]['interested'] = ($sources[(string)$r['source']]['interested'] ?? 0) + (int)$r['n'];
			if (in_array($r['result'], $qualified, true)) $sources[(string)$r['source']]['qualified'] = ($sources[(string)$r['source']]['qualified'] ?? 0) + (int)$r['n'];
		}
		// WhatsApp : messages, réponses et délais (heures ouvrées) des conseillers.
		$msgs = $this->db->executeQuery('SELECT conv_id, direction, user_id, body, created_at FROM `*PREFIX*callcrm_wa_msg` WHERE created_at >= ? AND created_at < ? ORDER BY conv_id, created_at, id',
			[$from - 7 * 86400, $to])->fetchAll();
		$wa = ['in' => 0, 'agent' => 0, 'bot' => 0, 'conversations' => []];
		foreach ($msgs as $m) {
			if ((int)$m['created_at'] < $from) continue;
			$wa['conversations'][$m['conv_id']] = true;
			$u = (string)($m['user_id'] ?? '');
			if ($m['direction'] === 'in') $wa['in']++; elseif ($u === 'auto') $wa['bot']++; elseif ($u !== '') { $wa['agent']++; }
		}
		$wa['conversations'] = count($wa['conversations']);
		$delays = array_filter(WaResponse::analyse($msgs, $to)['delays'], fn($d) => $d['at'] >= $from && ($scope === null || in_array($d['agent'], $scope, true)));
		$wa['avg_delay'] = $delays ? (int)round(array_sum(array_column($delays, 'delay')) / count($delays)) : null;
		foreach ($delays as $d) { $a = &$agents[$d['agent']]; $a ??= ['calls' => 0, 'contacts' => 0, 'interested' => 0, 'qualified' => 0]; $a['wa'][] = $d['delay']; unset($a); }
		$missed = ['total' => 0, 'open' => 0];
		foreach ($this->db->executeQuery('SELECT assigned_to, state, COUNT(*) AS n FROM `*PREFIX*callcrm_missed` WHERE first_at >= ? AND first_at < ?' . $own('assigned_to') . ' GROUP BY assigned_to, state', array_merge([$from, $to], $ids))->fetchAll() as $r) {
			$missed['total'] += (int)$r['n'];
			if ($r['state'] === 'open') { $missed['open'] += (int)$r['n']; $a = &$agents[(string)$r['assigned_to']]; $a ??= ['calls' => 0, 'contacts' => 0, 'interested' => 0, 'qualified' => 0]; $a['missed_open'] = ($a['missed_open'] ?? 0) + (int)$r['n']; unset($a); }
		}
		// SMS envoyés (journal) : à l'unité (« sms »), en masse (« sms_bulk », nombre envoyé), automatiques (« sms_auto ») ; échecs exclus.
		$sms = ['total' => 0, 'manual' => 0, 'bulk' => 0, 'auto' => 0, 'auto_closed' => 0, 'auto_missed' => 0];
		foreach ($this->db->executeQuery("SELECT user_id, action, detail FROM `*PREFIX*callcrm_audit` WHERE action IN ('sms', 'sms_bulk', 'sms_auto') AND created_at >= ? AND created_at < ?" . $in('user_id'),
				array_merge([$from, $to], $ids))->fetchAll() as $r) {
			$d = (string)$r['detail']; $n = 0;
			if ($r['action'] === 'sms' && str_starts_with($d, 'envoyé')) { $n = 1; $sms['manual']++; }
			elseif ($r['action'] === 'sms_bulk' && preg_match('/^(\d+) envoyé/u', $d, $m)) { $n = (int)$m[1]; $sms['bulk'] += $n; }
			elseif ($r['action'] === 'sms_auto' && str_ends_with($d, '· envoyé')) { $sms['auto']++; $sms['total']++; $sms[str_starts_with($d, 'hors horaires') ? 'auto_closed' : 'auto_missed']++; continue; }
			if (!$n) continue;
			$sms['total'] += $n;
			$a = &$agents[(string)$r['user_id']]; $a ??= ['calls' => 0, 'contacts' => 0, 'interested' => 0, 'qualified' => 0]; $a['sms'] = ($a['sms'] ?? 0) + $n; unset($a);
		}
		$inbound = self::inbound($this->db->executeQuery("SELECT call_id, at, to_number, disposition FROM `*PREFIX*callcrm_pbx_cdr` WHERE call_type = 'inbound' AND at >= ? AND at < ? ORDER BY call_id, at",
			[$from, $to])->fetchAll());
		$sat = $this->survey->results($from, $to);
		foreach ($sat['agents'] as $s) { if ($scope !== null && !in_array($s['uid'], $scope, true)) continue; $a = &$agents[$s['uid']]; $a ??= ['calls' => 0, 'contacts' => 0, 'interested' => 0, 'qualified' => 0]; $a['satisfaction'] = $s['avg']; unset($a); }
		$qRows = $this->quality->report($from, $to, ['agent' => '', 'evaluator' => '', 'members' => null, 'kind' => ''], false);
		$q = Quality::aggregate($qRows);
		foreach ($q['agents'] as $s) { $a = &$agents[$s['uid']]; $a ??= ['calls' => 0, 'contacts' => 0, 'interested' => 0, 'qualified' => 0]; $a['quality'] = $s['avg']; unset($a); }
		foreach ($agents as $u => &$a) {
			$a['wa_avg'] = !empty($a['wa']) ? (int)round(array_sum($a['wa']) / count($a['wa'])) : null; $a['wa_replies'] = count($a['wa'] ?? []); unset($a['wa']);
		}
		unset($a);
		unset($agents['auto'], $agents['']);
		arsort($results);
		// Robot WhatsApp : refus de pré-qualification qu'il a classés, et ceux qu'un conseiller a validés (journal des changements de statut).
		$ev = fn(string $like) => $this->db->executeQuery('SELECT e.user_id, COUNT(*) AS n FROM `*PREFIX*callcrm_client_events` e JOIN `*PREFIX*callcrm_prospects` p ON p.id = e.prospect_id'
			. " WHERE e.kind = 'edit' AND e.body LIKE ? AND e.created_at >= ? AND e.created_at < ?" . $own('p.assigned_to') . ' GROUP BY e.user_id', array_merge([$like, $from, $to], $ids))->fetchAll();
		$robot = ['classified' => 0, 'validated' => [], 'pending' => (int)$this->db->executeQuery('SELECT COUNT(*) FROM `*PREFIX*callcrm_prospects` WHERE status = ?' . $own('assigned_to'), array_merge([Statuses::ROBOT], $ids))->fetchOne()];
		foreach ($ev('%"to":"' . Statuses::ROBOT . '"%') as $r) if ($r['user_id'] === 'chatbot') $robot['classified'] += (int)$r['n'];
		foreach ($ev('%"from":"' . Statuses::ROBOT . '"%') as $r) $robot['validated'][(string)$r['user_id']] = (int)$r['n'];
		return ['calls' => $calls, 'contacts' => $contacts, 'interested' => $interested, 'qualified' => $qual, 'created' => array_sum(array_column($created, 'n')),
			'results' => $results, 'hours' => $hours, 'sources' => $sources, 'wa' => $wa, 'missed' => $missed, 'sms' => $sms, 'inbound' => $inbound,
			'satisfaction' => ['avg' => $sat['avg'], 'answered' => $sat['answered'], 'sent' => $sat['sent']], 'quality' => ['count' => $q['count'], 'avg' => $q['count'] ? $q['avg'] : null] + self::qualityDetail($qRows, $q),
			'agents' => $agents, 'robot' => $robot, 'marketing' => self::marketing($from, $to)];
	}

	public static function marketingHtml(?array $m, int $gsheet, callable $e): string {
		$cell = 'padding:6px;border-top:1px solid #e5e7eb';
		$table = function (array $head, array $rows) use ($e, $cell) {
			$t = '<table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:8px"><tr style="background:#f3f4f6">';
			foreach ($head as $i => $x) $t .= '<th style="padding:6px;text-align:' . ($i ? 'center' : 'left') . '">' . $e($x) . '</th>';
			foreach ($rows as $r) { $t .= '<tr>'; foreach (array_values($r) as $i => $x) $t .= '<td style="' . $cell . ';text-align:' . ($i ? 'center' : 'left') . '">' . $e($x) . '</td>'; $t .= '</tr>'; }
			return $t . '</table>';
		};
		$h = '<h2 style="font-size:17px;margin:20px 0 6px">Marketing</h2>';
		$h .= '<p style="margin:0 0 8px">Prospects importés automatiquement depuis Google Sheets : <b>' . $gsheet . '</b></p>';
		if (!$m) return $h . '<p style="color:#6b7280;margin:0">Statistiques des catalogues et du formulaire indisponibles pour cette période.</p>';
		$t = $m['total']; $f = $m['form'];
		$h .= $table(['Catalogues en ligne', 'Visiteurs', 'Pages vues', 'Clics WhatsApp', 'Fiches créées depuis un catalogue'],
			[['Tous les catalogues', (int)($t['visiteurs'] ?? 0), (int)($t['vues'] ?? 0), (int)($t['whatsapp'] ?? 0), (int)($t['contacts'] ?? 0)]]);
		$names = ['motos' => 'Motos & quads', 'meubles' => 'Meubles', 'electromenager' => 'Électroménager', 'electronique' => 'TV & informatique', 'packs' => 'Packs électroménager'];
		$cats = $m['catalogues']; usort($cats, fn($a, $b) => ($b['visiteurs'] ?? 0) <=> ($a['visiteurs'] ?? 0));
		$h .= $table(['Catalogue', 'Visiteurs', 'Pages vues', 'Clics WhatsApp'], array_map(fn($r) => [$names[$r['catalogue'] ?? ''] ?? (string)($r['catalogue'] ?? ''), (int)($r['visiteurs'] ?? 0), (int)($r['vues'] ?? 0), (int)($r['whatsapp'] ?? 0)], $cats));
		if ($m['sources']) $h .= $table(['Provenance des visites (catalogues)', 'Pages vues'], array_map(fn($r) => [(string)($r['source'] ?? ''), (int)($r['vues'] ?? 0)], $m['sources']));
		$h .= $table(['Formulaire de demande', 'Visiteurs', 'Ont commencé', 'Envoyés', 'Abandons', 'Demandes reçues'],
			[['Page cloud.csmtaksit.dz/prospects', $f['visiteurs'], $f['commences'], $f['envoyes'], $f['abandons'], $f['demandes']]]);
		if ($f['par_source']) $h .= $table(['Demandes par provenance', 'Visites', 'Demandes'], array_map(fn($r) => [(string)($r['nom'] ?? ''), (int)($r['visites'] ?? 0), (int)($r['demandes'] ?? 0)], $f['par_source']));
		return $h;
	}

	/** Chiffres marketing (catalogues, formulaire de demande) de la période, lus dans le fichier calculé par le cron des statistiques. */
	public static function marketing(int $from, int $to, string $file = \OCA\CallCrm\Controller\CatalogueStatsController::FILE): ?array {
		$data = is_readable($file) ? json_decode((string)file_get_contents($file), true) : null;
		if (!is_array($data)) return null;
		$zone = new \DateTimeZone('Africa/Algiers');
		$du = (new \DateTimeImmutable('@' . $from))->setTimezone($zone)->format('Y-m-d');
		$au = (new \DateTimeImmutable('@' . max($from, $to - 1)))->setTimezone($zone)->format('Y-m-d');
		foreach (array_merge([$data], array_values($data['periodes'] ?? [])) as $p) {
			if (is_array($p) && ($p['du'] ?? null) === $du && ($p['au'] ?? null) === $au) {
				$f = $p['prospects'] ?? [];
				return ['total' => $p['total'] ?? [], 'catalogues' => $p['catalogues'] ?? [], 'sources' => array_slice($p['sources'] ?? [], 0, 6),
					'form' => ['visiteurs' => (int)($f['visiteurs'] ?? 0), 'commences' => (int)($f['commences'] ?? 0), 'envoyes' => (int)($f['envoyes'] ?? 0),
						'abandons' => (int)($f['abandons'] ?? 0), 'demandes' => (int)($f['demandes'] ?? 0), 'par_source' => $f['par_source'] ?? []],
					'generated_at' => (string)($p['generated_at'] ?? '')];
			}
		}
		return null;
	}

	/**
	 * Appels entrants du standard par heure (heure d'Alger) : reçus, répondus (un poste de conseiller 1xxx a décroché),
	 * perdus pendant l'ouverture (raccroché dans le menu ou la file), reçus établissement fermé (vendredi, avant 8 h 30, après 16 h 30).
	 * @param list<array{call_id:string,at:int|string,to_number:?string,disposition:?string}> $legs étapes triées par appel
	 */
	public static function inbound(array $legs): array {
		$zone = new \DateTimeZone('Africa/Algiers');
		$calls = [];
		foreach ($legs as $l) {
			$c = &$calls[(string)$l['call_id']]; $c ??= ['at' => (int)$l['at'], 'answered' => false];
			if (preg_match('/^1\d{3}$/', (string)$l['to_number']) && $l['disposition'] === 'ANSWERED') $c['answered'] = true;
			unset($c);
		}
		$hours = []; $tot = ['received' => 0, 'answered' => 0, 'lost' => 0, 'closed' => 0];
		foreach ($calls as $c) {
			$d = (new \DateTimeImmutable('@' . $c['at']))->setTimezone($zone); $m = (int)$d->format('G') * 60 + (int)$d->format('i');
			$k = $c['answered'] ? 'answered' : (($d->format('N') === '5' || $m < 510 || $m >= 990) ? 'closed' : 'lost');
			$h = &$hours[(int)$d->format('G')]; $h ??= ['received' => 0, 'answered' => 0, 'lost' => 0, 'closed' => 0];
			$h['received']++; $h[$k]++; $tot['received']++; $tot[$k]++; unset($h);
		}
		ksort($hours);
		return $tot + ['hours' => $hours];
	}

	/**
	 * Partie qualité du rapport : appels / WhatsApp (nombre, moyenne), éliminatoires, contestations, évaluations par évaluateur,
	 * critères les moins réussis, éliminatoires relevés, notes par commercial (de la plus basse à la plus haute). Une note éliminée compte 0.
	 */
	public static function qualityDetail(array $rows, array $agg): array {
		$kinds = ['call' => ['count' => 0, 'sum' => 0], 'wa' => ['count' => 0, 'sum' => 0]]; $eval = []; $elim = 0; $contested = 0;
		foreach ($rows as $r) {
			$k = ($r['kind'] ?? 'call') === 'wa' ? 'wa' : 'call'; $s = (int)$r['eliminated'] ? 0 : (int)$r['score'];
			$kinds[$k]['count']++; $kinds[$k]['sum'] += $s;
			$elim += (int)$r['eliminated'] ? 1 : 0; $contested += (int)($r['ack'] ?? 0) === 2 ? 1 : 0;
			$e = (string)($r['evaluator_uid'] ?? ''); $eval[$e] = ($eval[$e] ?? 0) + 1;
		}
		foreach ($kinds as &$v) { $v['avg'] = $v['count'] ? (int)round($v['sum'] / $v['count']) : null; unset($v['sum']); }
		unset($v); arsort($eval);
		$weak = array_slice(array_values(array_filter($agg['criteria'], fn($c) => !$c['eliminatory'] && $c['pct'] < 100)), 0, 5);
		$raised = array_values(array_filter($agg['criteria'], fn($c) => $c['eliminatory'] && $c['got'] > 0));
		return ['kinds' => $kinds, 'eliminated' => $elim, 'contested' => $contested, 'evaluators' => $eval, 'weak' => $weak, 'raised' => $raised,
			'by_agent' => array_map(fn($a) => ['uid' => $a['uid'], 'count' => $a['count'], 'avg' => $a['avg'], 'eliminated' => $a['eliminated']], $agg['agents'])];
	}

	/** Rapport complet : période, période précédente de même durée, analyse, points d'attention. */
	public function build(int $from, int $to, int $now): array {
		$cur = $this->figures($from, $to);
		$prev = $this->figures($from - ($to - $from), $from);
		$waiting = array_values(array_filter(\OCP\Server::get(WaResponse::class)->report($now)['waiting'], fn($w) => TeamScope::users() === null || $w['owner'] === '' || TeamScope::canTarget($w['owner'])));
		return ['from' => $from, 'to' => $to, 'current' => $cur, 'previous' => $prev, 'waiting' => count($waiting), 'analysis' => self::analysis($cur, $prev, count($waiting), fn($u) => $this->name($u))];
	}

	private static function trend(int|float|null $a, int|float|null $b): string {
		if ($a === null || $b === null || !$b) return '';
		$p = (int)round(100 * ($a - $b) / $b);
		return $p === 0 ? 'stable' : ($p > 0 ? '+' . $p . ' %' : $p . ' %');
	}

	/** Analyse rédigée à partir des chiffres (règles simples, sans IA). */
	public static function analysis(array $c, array $p, int $waiting, callable $name): array {
		$out = [];
		$pct = fn($a, $b) => $b ? (int)round(100 * $a / $b) : 0;
		if (!$c['calls'] && !$c['wa']['in']) return ['Aucune activité enregistrée sur la période.'];
		$t = self::trend($c['calls'], $p['calls']);
		$out[] = $c['calls'] . ' appels passés' . ($t !== '' ? ' (' . $t . ' par rapport à la période précédente)' : '') . ', dont ' . $c['contacts'] . ' contacts (taux de contact ' . $pct($c['contacts'], $c['calls']) . ' %).';
		$out[] = $c['interested'] . ' intéressés et ' . $c['qualified'] . ' qualifiés' . ($c['contacts'] ? ' : ' . $pct($c['interested'], $c['contacts']) . ' % des contacts sont intéressés.' : '.');
		if ($c['calls'] && $pct($c['contacts'], $c['calls']) < 40) $out[] = '⚠ Taux de contact faible (moins de 40 %) : vérifier les heures d’appel et la qualité des numéros.';
		$best = null;
		foreach ($c['agents'] as $u => $a) if ($a['interested'] > 0 && ($best === null || $a['interested'] > $c['agents'][$best]['interested'])) $best = $u;
		if ($best !== null) $out[] = '🏆 ' . $name($best) . ' obtient le plus d’intéressés (' . $c['agents'][$best]['interested'] . ').';
		$idle = array_keys(array_filter($c['agents'], fn($a) => $a['calls'] === 0 && ($a['wa_replies'] ?? 0) === 0 && !empty($a['missed_open'])));
		if ($idle) $out[] = '⚠ Sans appel ni réponse WhatsApp mais avec des appels manqués à rappeler : ' . implode(', ', array_map($name, $idle)) . '.';
		if ($c['wa']['in']) $out[] = 'WhatsApp : ' . $c['wa']['in'] . ' messages de clients, ' . $c['wa']['agent'] . ' réponses des conseillers et ' . $c['wa']['bot'] . ' du robot, ' . $c['wa']['conversations'] . ' conversations actives ; délai moyen de réponse ' . ($c['wa']['avg_delay'] === null ? 'non mesuré' : self::duration($c['wa']['avg_delay'])) . ' (heures ouvrées).';
		if ($waiting) $out[] = '⚠ ' . $waiting . ' client(s) WhatsApp attendent une réponse depuis plus de 2 heures ouvrées (Qualité → Délais de réponse).';
		if (($c['sms']['total'] ?? 0) > 0) { $t = self::trend($c['sms']['total'], $p['sms']['total'] ?? 0); $out[] = $c['sms']['total'] . ' SMS envoyés' . ($t !== '' ? ' (' . $t . ')' : '') . ' : ' . $c['sms']['manual'] . ' par les commerciaux, ' . $c['sms']['bulk'] . ' en envoi groupé, ' . $c['sms']['auto'] . ' automatiques.'; }
		$in = $c['inbound'] ?? null;
		if ($in && $in['received']) {
			$peak = ''; $best = 0;
			foreach ($in['hours'] as $hr => $v) if ($v['closed'] > $best) { $best = $v['closed']; $peak = sprintf('%02d h', $hr); }
			$out[] = $in['received'] . ' appels entrants : ' . $in['answered'] . ' répondus (' . (int)round(100 * $in['answered'] / $in['received']) . ' %), ' . $in['lost'] . ' perdus pendant l’ouverture, ' . $in['closed'] . ' reçus établissement fermé' . ($peak !== '' ? ' (surtout à ' . $peak . ')' : '') . '.';
			if ($in['lost'] > $in['answered']) $out[] = '⚠ Plus d’appels entrants perdus que répondus pendant l’ouverture : prévoir une permanence dédiée aux appels entrants.';
		}
		if ($c['missed']['open']) $out[] = '⚠ ' . $c['missed']['open'] . ' appel(s) manqué(s) de la période ne sont pas encore rappelés.';
		if ($c['satisfaction']['avg'] !== null) $out[] = 'Satisfaction client : ' . number_format((float)$c['satisfaction']['avg'], 1, ',', '') . ' / 5 sur ' . $c['satisfaction']['answered'] . ' réponse(s).';
		if ($c['quality']['avg'] !== null) {
			$qd = $c['quality']; $t = self::trend($qd['avg'], $p['quality']['avg'] ?? null);
			$out[] = 'Qualité : ' . $qd['count'] . ' évaluation(s), moyenne ' . $qd['avg'] . ' / 100' . ($t !== '' ? ' (' . $t . ')' : '')
				. (!empty($qd['eliminated']) ? ', dont ' . $qd['eliminated'] . ' éliminée(s)' : '') . '.';
			if (!empty($qd['weak'])) $out[] = 'Point faible le plus fréquent : « ' . $qd['weak'][0]['label'] . ' » (' . $qd['weak'][0]['pct'] . ' % de réussite) : à travailler en formation.';
			if (!empty($qd['by_agent']) && $qd['by_agent'][0]['avg'] < 60) $out[] = '⚠ ' . $name($qd['by_agent'][0]['uid']) . ' a la note qualité la plus basse (' . $qd['by_agent'][0]['avg'] . ' / 100) : prévoir un accompagnement.';
		}
		return $out;
	}

	public static function duration(?int $s): string {
		if ($s === null) return '—';
		return $s >= 3600 ? intdiv($s, 3600) . ' h ' . sprintf('%02d', intdiv($s % 3600, 60)) : max(1, (int)round($s / 60)) . ' min';
	}

	/** HTML autonome (e-mail, impression, PDF) : styles en ligne, graphiques en barres HTML. */
	/** Section « Qualité » du rapport (styles en ligne pour l'e-mail). */
	private static function qualityHtml(array $q, callable $name, callable $bars): string {
		$e = fn($v) => htmlspecialchars((string)$v, ENT_QUOTES);
		$h = '<h2 style="font-size:17px;margin:20px 0 6px">Qualité</h2>';
		if (empty($q['count'])) return $h . '<p style="color:#6b7280">Aucune évaluation qualité sur la période.</p>';
		$q += ['kinds' => ['call' => ['count' => 0, 'avg' => null], 'wa' => ['count' => 0, 'avg' => null]], 'eliminated' => 0, 'contested' => 0, 'evaluators' => [], 'weak' => [], 'raised' => [], 'by_agent' => []];
		$td = 'style="padding:6px;border-top:1px solid #e5e7eb"';
		$avg = fn($v) => $v === null ? '—' : $v . ' / 100';
		$h .= '<table style="border-collapse:collapse;font-size:13px;min-width:360px"><tr style="background:#f3f4f6"><th style="text-align:left;padding:6px">Évaluations</th><th style="padding:6px">Nombre</th><th style="padding:6px">Moyenne</th></tr>'
			. '<tr><td ' . $td . '>Appels</td><td ' . $td . ' align="center">' . $q['kinds']['call']['count'] . '</td><td ' . $td . ' align="center">' . $e($avg($q['kinds']['call']['avg'])) . '</td></tr>'
			. '<tr><td ' . $td . '>Conversations WhatsApp</td><td ' . $td . ' align="center">' . $q['kinds']['wa']['count'] . '</td><td ' . $td . ' align="center">' . $e($avg($q['kinds']['wa']['avg'])) . '</td></tr>'
			. '<tr><td ' . $td . '><b>Total</b></td><td ' . $td . ' align="center"><b>' . $q['count'] . '</b></td><td ' . $td . ' align="center"><b>' . $e($avg($q['avg'])) . '</b></td></tr></table>'
			. '<p style="font-size:13px;margin:6px 0">Évaluations éliminées : <b>' . (int)$q['eliminated'] . '</b> · contestées par le commercial : <b>' . (int)$q['contested'] . '</b></p>';
		if ($q['weak']) { $w = []; foreach ($q['weak'] as $c) $w[$c['label']] = $c['pct']; $h .= '<h3 style="font-size:15px;margin:12px 0 4px">Critères les moins réussis (% de réussite)</h3>' . $bars($w, '#dc2626'); }
		if ($q['raised']) { $w = []; foreach ($q['raised'] as $c) $w[$c['label']] = $c['got']; $h .= '<h3 style="font-size:15px;margin:12px 0 4px">Éliminatoires relevés (nombre d’évaluations)</h3>' . $bars($w, '#7f1d1d'); }
		$h .= '<h3 style="font-size:15px;margin:12px 0 4px">Notes par commercial (de la plus basse à la plus haute)</h3><table style="border-collapse:collapse;font-size:13px;min-width:360px"><tr style="background:#f3f4f6"><th style="text-align:left;padding:6px">Commercial</th><th style="padding:6px">Évaluations</th><th style="padding:6px">Moyenne</th><th style="padding:6px">Éliminées</th></tr>';
		foreach ($q['by_agent'] as $a) $h .= '<tr><td ' . $td . '>' . $e($name($a['uid'])) . '</td><td ' . $td . ' align="center">' . $a['count'] . '</td><td ' . $td . ' align="center" style="color:' . ($a['avg'] < 60 ? '#b91c1c' : ($a['avg'] < 80 ? '#b45309' : '#15803d')) . '">' . $a['avg'] . ' / 100</td><td ' . $td . ' align="center">' . $a['eliminated'] . '</td></tr>';
		$h .= '</table>';
		$ev = []; foreach ($q['evaluators'] as $u => $n) $ev[$name((string)$u)] = $n;
		return $h . '<h3 style="font-size:15px;margin:12px 0 4px">Évaluations par évaluateur</h3>' . $bars($ev, '#4f46e5');
	}

	public static function html(array $r, callable $name, array $statusLabels): string {
		$e = fn($v) => htmlspecialchars((string)$v, ENT_QUOTES);
		$c = $r['current']; $p = $r['previous'];
		$zone = new \DateTimeZone('Africa/Algiers');
		$day = fn(int $t) => (new \DateTimeImmutable('@' . $t))->setTimezone($zone)->format('d/m/Y H:i');
		$trend = function ($a, $b) use ($e) { $t = self::trend($a, $b); return $t === '' ? '' : '<div style="font-size:12px;color:' . (str_starts_with($t, '-') ? '#b91c1c' : '#15803d') . '">' . $e($t) . ' vs période précédente</div>'; };
		$kpi = fn(string $label, $value, $prev = null) => '<td style="padding:10px;border:1px solid #e5e7eb;border-radius:8px;vertical-align:top;width:16%"><div style="font-size:12px;color:#6b7280">' . $e($label)
			. '</div><div style="font-size:24px;font-weight:bold;color:#111827">' . $e($value) . '</div>' . ($prev !== null ? $trend(is_numeric($value) ? $value : null, $prev) : '') . '</td>';
		$bars = function (array $rows, string $color) use ($e) {
			if (!$rows) return '<p style="color:#6b7280">Aucune donnée.</p>';
			$max = max(1, ...array_values($rows)); $h = '<table style="width:100%;border-collapse:collapse">';
			foreach ($rows as $label => $n) $h .= '<tr><td style="padding:3px 6px;width:35%;font-size:13px">' . $e($label) . '</td><td style="padding:3px 0"><div style="background:' . $color . ';height:14px;width:' . max(1, (int)round(300 * $n / $max)) . 'px;display:inline-block"></div> <b style="font-size:13px">' . $e($n) . '</b></td></tr>';
			return $h . '</table>';
		};
		$pct = fn($a, $b) => $b ? (int)round(100 * $a / $b) . ' %' : '—';
		$h = '<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;max-width:900px">';
		$h .= '<h1 style="font-size:22px;margin:0 0 4px">Rapport d’activité CSM Taksit</h1><p style="color:#6b7280;margin:0 0 16px">Du ' . $e($day($r['from'])) . ' au ' . $e($day($r['to'])) . ' · comparé à la période précédente de même durée</p>';
		$h .= '<table style="width:100%;border-collapse:separate;border-spacing:6px"><tr>' . $kpi('Appels', $c['calls'], $p['calls']) . $kpi('Contacts', $c['contacts'], $p['contacts'])
			. $kpi('Intéressés', $c['interested'], $p['interested']) . $kpi('Qualifiés', $c['qualified'], $p['qualified']) . $kpi('Nouveaux dossiers', $c['created'], $p['created'])
			. $kpi('Messages WhatsApp reçus', $c['wa']['in'], $p['wa']['in']) . $kpi('SMS envoyés', $c['sms']['total'] ?? 0, $p['sms']['total'] ?? 0) . '</tr><tr>' . $kpi('Taux de contact', $pct($c['contacts'], $c['calls'])) . $kpi('Taux d’intérêt', $pct($c['interested'], $c['contacts']))
			. $kpi('Délai moyen WhatsApp', self::duration($c['wa']['avg_delay'])) . $kpi('Appels manqués non rappelés', $c['missed']['open'] . ' / ' . $c['missed']['total'])
			. $kpi('Satisfaction', $c['satisfaction']['avg'] === null ? '—' : number_format((float)$c['satisfaction']['avg'], 1, ',', '') . ' / 5') . $kpi('Qualité', $c['quality']['avg'] === null ? '—' : $c['quality']['avg'] . ' / 100') . '</tr></table>';
		$h .= '<h2 style="font-size:17px;margin:20px 0 6px">Analyse</h2><ul style="margin:0;padding-left:20px;line-height:1.6">' . implode('', array_map(fn($s) => '<li>' . $e($s) . '</li>', $r['analysis'])) . '</ul>';
		$results = []; foreach ($c['results'] as $k => $n) $results[$statusLabels[$k] ?? $k] = $n;
		$h .= '<h2 style="font-size:17px;margin:20px 0 6px">Résultats des appels</h2>' . $bars($results, '#2563eb');
		$rb = $c['robot'] ?? null;
		if ($rb && ($rb['classified'] || $rb['validated'] || $rb['pending'])) {
			$h .= '<h2 style="font-size:17px;margin:20px 0 6px">Classements du robot WhatsApp</h2><p style="margin:0 0 6px">Refus de pré-qualification classés « ' . $e($statusLabels[Statuses::ROBOT] ?? 'Non éligible (robot)') . ' » par le robot : <b>' . $rb['classified']
				. '</b> · encore à valider par un conseiller : <b>' . $rb['pending'] . '</b></p>';
			$val = []; foreach ($rb['validated'] as $u => $n) $val['Validé ou reclassé par ' . $name($u)] = $n;
			if ($val) $h .= $bars($val, '#b48ac6');
		}
		$hours = []; foreach ($c['hours'] as $hr => $n) if ($n) $hours[sprintf('%02d h', $hr)] = $n;
		$h .= '<h2 style="font-size:17px;margin:20px 0 6px">Appels par heure</h2>' . $bars($hours, '#7c3aed');
		$in = $c['inbound'] ?? ['received' => 0, 'hours' => []];
		$h .= '<h2 style="font-size:17px;margin:20px 0 6px">Appels entrants reçus et répondus par heure</h2>';
		if (!$in['received']) $h .= '<p style="color:#6b7280">Aucun appel entrant.</p>';
		else {
			$max = max(1, ...array_map(fn($v) => $v['received'], $in['hours']));
			$h .= '<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:#f3f4f6"><th style="text-align:left;padding:4px 6px">Heure</th><th></th><th style="padding:4px 6px">Reçus</th><th style="padding:4px 6px">Répondus</th><th style="padding:4px 6px">Perdus</th><th style="padding:4px 6px">Fermé</th></tr>';
			foreach ($in['hours'] as $hr => $v) {
				$seg = fn(int $n, string $col) => $n ? '<div style="display:inline-block;height:14px;background:' . $col . ';width:' . max(1, (int)round(260 * $n / $max)) . 'px"></div>' : '';
				$h .= '<tr><td style="padding:3px 6px">' . sprintf('%02d h', $hr) . '</td><td style="padding:3px 0;white-space:nowrap">' . $seg($v['answered'], '#16a34a') . $seg($v['lost'], '#f97316') . $seg($v['closed'], '#9ca3af') . '</td>'
					. '<td style="text-align:center">' . $v['received'] . '</td><td style="text-align:center">' . $v['answered'] . '</td><td style="text-align:center">' . $v['lost'] . '</td><td style="text-align:center">' . $v['closed'] . '</td></tr>';
			}
			$h .= '</table><p style="font-size:12px;color:#6b7280;margin:4px 0"><span style="display:inline-block;width:12px;height:12px;background:#16a34a;vertical-align:middle;margin-right:4px"></span>Répondus par un conseiller · <span style="display:inline-block;width:12px;height:12px;background:#f97316;vertical-align:middle;margin-right:4px"></span>Perdus pendant l’ouverture (raccroché dans le menu ou la file) · <span style="display:inline-block;width:12px;height:12px;background:#9ca3af;vertical-align:middle;margin-right:4px"></span>Établissement fermé</p>';
		}
		$s = $c['sms'] ?? [];
		$h .= '<h2 style="font-size:17px;margin:20px 0 6px">SMS envoyés</h2>' . $bars(array_filter(['Par les commerciaux' => $s['manual'] ?? 0, 'Envoi groupé' => $s['bulk'] ?? 0,
			'Automatiques hors horaires' => $s['auto_closed'] ?? 0, 'Automatiques après appel manqué' => $s['auto_missed'] ?? 0]), '#0891b2');
		$h .= self::qualityHtml($c['quality'] ?? [], $name, $bars);
		$srcLabels = ['formulaire' => 'Formulaire du site', 'gsheet' => 'Import auto (Google Sheets)', 'whatsapp' => 'WhatsApp', 'appel' => 'Appel entrant', 'manuel' => 'Saisie manuelle', 'import' => 'Import Excel', '' => 'Non renseignée'];
		$h .= self::marketingHtml($c['marketing'] ?? null, (int)($c['sources']['gsheet']['created'] ?? 0), $e);
		// Toutes les sources, même à zéro, puis les autres valeurs éventuelles, et le total (demande du 11/12/2026).
		$rows = []; foreach (array_keys($srcLabels) as $s) if ($s !== '' || isset($c['sources'][''])) $rows[$s] = $c['sources'][$s] ?? [];
		$rows += $c['sources'];
		$sum = fn(string $k) => array_sum(array_map(fn($v) => (int)($v[$k] ?? 0), $rows));
		$h .= '<h2 style="font-size:17px;margin:20px 0 6px">Nouveaux dossiers par source</h2><table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:#f3f4f6"><th style="text-align:left;padding:6px">Source</th><th style="padding:6px">Nouveaux dossiers</th><th style="padding:6px">Intéressés</th><th style="padding:6px">Qualifiés</th></tr>';
		foreach ($rows as $s => $v) $h .= '<tr><td style="padding:6px;border-top:1px solid #e5e7eb">' . $e($srcLabels[$s] ?? $s) . '</td><td style="text-align:center;border-top:1px solid #e5e7eb">' . (int)($v['created'] ?? 0) . '</td><td style="text-align:center;border-top:1px solid #e5e7eb">' . (int)($v['interested'] ?? 0) . '</td><td style="text-align:center;border-top:1px solid #e5e7eb">' . (int)($v['qualified'] ?? 0) . '</td></tr>';
		$h .= '<tr style="font-weight:bold;background:#f9fafb"><td style="padding:6px;border-top:2px solid #d1d5db">Total</td><td style="text-align:center;border-top:2px solid #d1d5db">' . $sum('created') . '</td><td style="text-align:center;border-top:2px solid #d1d5db">' . $sum('interested') . '</td><td style="text-align:center;border-top:2px solid #d1d5db">' . $sum('qualified') . '</td></tr></table>';
		$agents = $c['agents']; uasort($agents, fn($a, $b) => $b['interested'] <=> $a['interested'] ?: $b['calls'] <=> $a['calls']);
		$h .= '<h2 style="font-size:17px;margin:20px 0 6px">Par commercial</h2><table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:#f3f4f6">';
		foreach (['Commercial', 'Appels', 'Contacts', 'Taux de contact', 'Intéressés', 'Qualifiés', 'SMS', 'Réponses WhatsApp', 'Délai WhatsApp', 'Manqués non rappelés', 'Satisfaction', 'Qualité'] as $t) $h .= '<th style="padding:6px;text-align:left">' . $e($t) . '</th>';
		$h .= '</tr>';
		foreach ($agents as $u => $a) {
			$cells = [$name((string)$u), $a['calls'], $a['contacts'], $pct($a['contacts'], $a['calls']), $a['interested'], $a['qualified'], $a['sms'] ?? 0, $a['wa_replies'] ?? 0, self::duration($a['wa_avg'] ?? null),
				$a['missed_open'] ?? 0, isset($a['satisfaction']) && $a['satisfaction'] !== null ? number_format((float)$a['satisfaction'], 1, ',', '') . ' / 5' : '—', isset($a['quality']) ? $a['quality'] . ' / 100' : '—'];
			$h .= '<tr>' . implode('', array_map(fn($v) => '<td style="padding:6px;border-top:1px solid #e5e7eb">' . $e($v) . '</td>', $cells)) . '</tr>';
		}
		$h .= '</table><p style="color:#6b7280;font-size:12px;margin-top:20px">Délais WhatsApp en heures ouvrées (dimanche au jeudi et samedi, 8 h 30 – 16 h 30). Rapport généré automatiquement par Call CRM.</p></div>';
		return $h;
	}
}
