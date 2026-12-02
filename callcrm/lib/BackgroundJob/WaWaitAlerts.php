<?php
declare(strict_types=1);

namespace OCA\CallCrm\BackgroundJob;

use OCA\CallCrm\Service\{Access, ClientNotify, WaResponse};
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\IUserManager;

/**
 * Client WhatsApp sans réponse depuis 2 heures ouvrées : une notification aux profils qui peuvent attribuer les conversations
 * (droit « Attribuer et transférer », sauf administrateurs), une seule fois par attente commencée depuis moins de 48 h, pendant les heures d'ouverture.
 */
final class WaWaitAlerts extends TimedJob {
	public const RECENT = 2 * 86400;
	public function __construct(ITimeFactory $time, private WaResponse $response, private IConfig $config, private IGroupManager $groups, private IUserManager $users) {
		parent::__construct($time);
		$this->setInterval(900);
		$this->setAllowParallelRuns(false);
	}

	/** Comptes à prévenir : membres des groupes des profils ayant le droit « assign ». */
	public static function recipients(IGroupManager $groups): array {
		$byProfile = Access::groups();
		foreach (Access::customProfiles() as $p) $byProfile[$p['id']] = $p['group'];
		$uids = [];
		foreach (Access::rights()['assign'] ?? [] as $profile) {
			if ($profile === 'admin' || !isset($byProfile[$profile])) continue;
			foreach ($groups->get($byProfile[$profile])?->getUsers() ?? [] as $u) $uids[$u->getUID()] = true;
		}
		return array_keys($uids);
	}

	protected function run($argument): void {
		$now = time();
		if (WaResponse::businessSeconds($now - 60, $now) === 0) return;  // établissement fermé : pas d'alerte
		$sent = json_decode($this->config->getAppValue('callcrm', 'wa_wait_alerted', '{}'), true) ?: [];
		$keep = [];
		$recipients = self::recipients($this->groups);
		foreach ($this->response->report($now)['waiting'] as $w) {
			$key = (string)$w['conv_id'];
			$keep[$key] = $w['since'];
			// Attente ancienne (plus de 48 h) : visible dans Qualité → Délais de réponse, mais pas d'alerte (pas d'avalanche de notifications).
			if (($sent[$key] ?? 0) === $w['since'] || $now - $w['since'] > self::RECENT) continue;
			$owner = $w['owner'] !== '' ? ($this->users->getDisplayName($w['owner']) ?: $w['owner']) : '';
			foreach ($recipients as $uid) {
				ClientNotify::send($uid, 'wa_wait', 'wa_wait', $key, ['name' => $w['name'] ?: $w['phone'], 'minutes' => intdiv($w['wait'], 60), 'owner' => $owner]);
			}
		}
		$this->config->setAppValue('callcrm', 'wa_wait_alerted', json_encode($keep));
	}
}
