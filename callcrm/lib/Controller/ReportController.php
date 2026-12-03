<?php
declare(strict_types=1);
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, DailyReport, Statuses, Store};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IUserManager;

/** Rapport d'activité : à la demande sur une période (droit « report ») ; réglages de l'envoi automatique : heure, destinataires (droit « report_settings »). */
class ReportController extends Controller {
	public function __construct(IRequest $request, private Access $access, private DailyReport $report, private Store $store, private IUserManager $users, private IGroupManager $groups) {
		parent::__construct(Application::APP_ID, $request);
	}
	private function deny(): JSONResponse { return new JSONResponse(['error' => 'Accès refusé'], 403); }
	private function name(string $u): string { return $u === '' ? 'Non attribué' : ($this->users->getDisplayName($u) ?: $u); }

	/** Période demandée (jours entiers, heure d'Alger), au plus 92 jours ; la fin ne dépasse pas maintenant. */
	private function period(): array {
		$zone = new \DateTimeZone('Africa/Algiers'); $today = new \DateTimeImmutable('today', $zone);
		$day = function (string $k) use ($zone, $today) {
			$v = (string)$this->request->getParam($k, '');
			$d = preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? \DateTimeImmutable::createFromFormat('!Y-m-d', $v, $zone) : false;
			return $d ?: $today;
		};
		$from = $day('from'); $to = $day('to');
		if ($from > $to) throw new \InvalidArgumentException('La date de début doit précéder la date de fin.');
		if ($from->diff($to)->days > 92) throw new \InvalidArgumentException('Période limitée à 3 mois.');
		return [$from->getTimestamp(), min(time(), $to->modify('+1 day')->getTimestamp())];
	}

	private function make(): array {
		[$from, $to] = $this->period();
		$r = $this->report->build($from, $to, time());
		return [$r, DailyReport::html($r, fn($u) => $this->name($u), Statuses::labels())];
	}

	#[NoAdminRequired]
	public function show(): JSONResponse {
		if (!$this->access->can('report')) return $this->deny();
		try { [$r, $html] = $this->make(); } catch (\InvalidArgumentException $e) { return new JSONResponse(['error' => $e->getMessage()], 400); }
		$s = $this->report->settings();
		return new JSONResponse(['html' => $html, 'analysis' => $r['analysis'], 'auto' => ['enabled' => $s['enabled'], 'time' => $s['time']]]);
	}

	/** Envoie tout de suite le rapport de la période choisie aux destinataires réglés. */
	#[NoAdminRequired]
	public function send(): JSONResponse {
		if (!$this->access->can('report')) return $this->deny();
		try { [$r, $html] = $this->make(); } catch (\InvalidArgumentException $e) { return new JSONResponse(['error' => $e->getMessage()], 400); }
		$zone = new \DateTimeZone('Africa/Algiers');
		$d = fn(int $t) => (new \DateTimeImmutable('@' . $t))->setTimezone($zone)->format('d/m/Y');
		[$sent, $failed] = $this->report->deliver('Rapport d’activité du ' . $d($r['from']) . ($d($r['from']) !== $d($r['to'] - 1) ? ' au ' . $d($r['to'] - 1) : ''), $html, $r['analysis']);
		$this->store->audit($this->access->uid(), 'daily_report', null, 'envoi manuel · ' . $sent . ' e-mail(s)' . ($failed ? ' · échecs : ' . implode(', ', $failed) : ''));
		return new JSONResponse(['sent' => $sent, 'failed' => $failed]);
	}

	#[NoAdminRequired]
	public function settings(): JSONResponse {
		if (!$this->access->can('report') || !$this->access->can('report_settings')) return $this->deny();
		$people = [];
		$groups = array_values(\OCA\CallCrm\Service\Access::groups());
		foreach (\OCA\CallCrm\Service\Access::customProfiles() as $p) $groups[] = $p['group'];
		foreach ($groups as $gid) foreach ($this->groups->get($gid)?->getUsers() ?? [] as $u) $people[$u->getUID()] = ['uid' => $u->getUID(), 'name' => $u->getDisplayName(), 'email' => (string)$u->getEMailAddress()];
		usort($people, fn($a, $b) => strcmp($a['name'], $b['name']));
		return new JSONResponse(['settings' => $this->report->settings(), 'people' => array_values($people)]);
	}

	#[NoAdminRequired]
	public function saveSettings(): JSONResponse {
		if (!$this->access->can('report') || !$this->access->can('report_settings')) return $this->deny();
		$emails = $this->request->getParam('emails', []);
		try { $s = $this->report->saveSettings((bool)$this->request->getParam('enabled', true), (array)$this->request->getParam('recipients', []), is_array($emails) ? $emails : preg_split('/[\s,;]+/', (string)$emails), (string)$this->request->getParam('time', '16:30')); }
		catch (\InvalidArgumentException $e) { return new JSONResponse(['error' => $e->getMessage()], 400); }
		$this->store->audit($this->access->uid(), 'daily_report', null, ($s['enabled'] ? 'activé à ' . $s['time'] : 'désactivé') . ' · ' . count($s['recipients']) . ' destinataire(s) + ' . count($s['emails']) . ' adresse(s)');
		return new JSONResponse(['settings' => $s]);
	}
}
