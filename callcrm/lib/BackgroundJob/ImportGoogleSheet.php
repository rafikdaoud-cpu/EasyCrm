<?php
namespace OCA\CallCrm\BackgroundJob;

use OCA\CallCrm\Service\GoogleSheetImport;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\Lock\LockedException;

/** Vérifie les échéances individuelles des sources Google Sheets. */
class ImportGoogleSheet extends TimedJob {
	public function __construct(ITimeFactory $time, private GoogleSheetImport $import) {
		parent::__construct($time);
		$this->setInterval(GoogleSheetImport::MIN_INTERVAL * 60);
	}

	protected function run($argument): void {
		foreach ($this->import->sources() as ['id'=>$id]) {
			try {
				$this->import->synchronized(function() use ($id): void {
					$s = $this->import->settings($id);
					$lastRun = strtotime($s['last_run'] ?? '') ?: 0;
					if (!$s['enabled'] || time() - $lastRun < $this->import->intervalMinutes($id) * 60) return;
					try { $this->import->run($id); }
					catch (\Throwable $e) { $this->import->fail($e->getMessage(), $id); }
				});
			} catch (LockedException $e) {
				return; // Un autre import est en cours. Le cron réessaiera.
			}
		}
	}
}
