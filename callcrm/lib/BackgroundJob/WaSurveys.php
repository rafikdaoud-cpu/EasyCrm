<?php
declare(strict_types=1);

namespace OCA\CallCrm\BackgroundJob;

use OCA\CallCrm\Service\WaSurvey;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;

/** Envoie les enquêtes de satisfaction WhatsApp dues (toutes les 5 minutes, si l'enquête est activée). */
final class WaSurveys extends TimedJob {
	public function __construct(ITimeFactory $time, private WaSurvey $survey) {
		parent::__construct($time);
		$this->setInterval(300);
		$this->setAllowParallelRuns(false);
	}

	protected function run($argument): void { $this->survey->sendDue(time()); }
}
