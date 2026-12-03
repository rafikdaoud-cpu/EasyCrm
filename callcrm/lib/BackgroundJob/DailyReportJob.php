<?php
declare(strict_types=1);

namespace OCA\CallCrm\BackgroundJob;

use OCA\CallCrm\Service\{DailyReport, Statuses};
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\IUserManager;

/** Rapport d'activité du jour, envoyé à l'heure réglée (16 h 30 par défaut, Alger) les jours d'ouverture (pas le vendredi), une fois par jour. */
final class DailyReportJob extends TimedJob {
	public function __construct(ITimeFactory $time, private DailyReport $report, private IUserManager $users) {
		parent::__construct($time);
		$this->setInterval(300);
		$this->setAllowParallelRuns(false);
	}

	protected function run($argument): void {
		$s = $this->report->settings();
		$now = new \DateTimeImmutable('now', new \DateTimeZone('Africa/Algiers'));
		$today = $now->format('Y-m-d');
		if (!$s['enabled'] || $s['last_sent'] === $today || (int)$now->format('w') === 5 || $now->format('H:i') < $s['time']) return;
		$this->report->markSent($today);  // une seule tentative par jour, même si un envoi échoue
		$r = $this->report->build($now->setTime(0, 0)->getTimestamp(), $now->getTimestamp(), $now->getTimestamp());
		$html = DailyReport::html($r, fn($u) => $u === '' ? 'Non attribué' : ($this->users->getDisplayName($u) ?: $u), Statuses::labels());
		$this->report->deliver('Rapport d’activité du ' . $now->format('d/m/Y'), $html, $r['analysis']);
	}
}
