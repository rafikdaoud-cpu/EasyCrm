<?php
namespace OCA\CallCrm\BackgroundJob;
use OCP\BackgroundJob\TimedJob;use OCP\AppFramework\Utility\ITimeFactory;
use OCA\CallCrm\Service\GoogleSheetImport;
/** Import Google Sheets à l’intervalle défini dans les réglages. */
class ImportGoogleSheet extends TimedJob {
 public function __construct(ITimeFactory $time,private GoogleSheetImport $import){parent::__construct($time);$this->setInterval($this->import->intervalMinutes() * 60);}
 protected function run($argument):void{
  try{$this->import->run();}catch(\Throwable $e){$this->import->fail($e->getMessage());}
 }
}
