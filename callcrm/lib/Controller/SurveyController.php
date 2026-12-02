<?php
declare(strict_types=1);
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, Store, TeamScope, WaSurvey};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\IRequest;
use OCP\IUserManager;

/** Enquête de satisfaction WhatsApp : réglages et résultats (droit « satisfaction »). */
class SurveyController extends Controller {
	public function __construct(IRequest $request, private Access $access, private WaSurvey $survey, private Store $store, private IUserManager $users) {
		parent::__construct(Application::APP_ID, $request);
	}
	private function deny(): JSONResponse { return new JSONResponse(['error' => 'Accès refusé'], 403); }
	private function name(string $uid): string { return $uid === '' ? '' : ($this->users->getDisplayName($uid) ?: $uid); }

	#[NoAdminRequired]
	public function show(): JSONResponse {
		if (!$this->access->can('satisfaction')) return $this->deny();
		$day = fn(string $k, string $def) => preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$this->request->getParam($k, '')) ? (string)$this->request->getParam($k) : $def;
		$zone = new \DateTimeZone('Africa/Algiers');
		$from = new \DateTimeImmutable($day('from', date('Y-m-d', time() - 29 * 86400)) . ' 00:00:00', $zone);
		$to = new \DateTimeImmutable($day('to', date('Y-m-d')) . ' 23:59:59', $zone);
		$r = $this->survey->results($from->getTimestamp(), $to->getTimestamp());
		$r['agents'] = array_values(array_filter($r['agents'], fn($a) => TeamScope::canTarget($a['uid'])));
		foreach ($r['agents'] as &$a) $a['name'] = $this->name($a['uid']);
		unset($a);
		$r['recent'] = array_values(array_filter($r['recent'], fn($x) => TeamScope::canTarget($x['agent_uid'])));
		foreach ($r['recent'] as &$x) $x['agent_name'] = $this->name($x['agent_uid']);
		unset($x);
		return new JSONResponse(['settings' => $this->survey->settings(), 'results' => $r, 'from' => $from->format('Y-m-d'), 'to' => $to->format('Y-m-d')]);
	}

	#[NoAdminRequired]
	public function save(): JSONResponse {
		if (!$this->access->can('satisfaction')) return $this->deny();
		try {
			$s = $this->survey->save(['enabled' => $this->request->getParam('enabled'), 'delay' => $this->request->getParam('delay'), 'cooldown' => $this->request->getParam('cooldown'),
				'questions' => $this->request->getParam('questions', []), 'thanks' => $this->request->getParam('thanks', [])]);
		} catch (\InvalidArgumentException $e) { return new JSONResponse(['error' => $e->getMessage()], 400); }
		$this->store->audit($this->access->uid(), 'wa_survey', null, ($s['enabled'] ? 'activée' : 'désactivée') . ' · ' . count($s['questions']) . ' question(s) · ' . $s['delay'] . ' min après la fin de l’échange');
		return new JSONResponse(['settings' => $s]);
	}
}
