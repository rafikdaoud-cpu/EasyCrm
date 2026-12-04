<?php
namespace OCA\CallCrm\BackgroundJob;
use OCP\BackgroundJob\TimedJob;use OCP\AppFramework\Utility\ITimeFactory;
use OCA\CallCrm\Service\GoogleSheetImport;
/** Toutes les 15 minutes : nouvelles réponses du formulaire Google importées dans le Call CRM (sans doublon). */
class ImportGoogleSheet extends TimedJob {
 public function __construct(ITimeFactory $time,private GoogleSheetImport $import){parent::__construct($time);$this->setInterval(900);}
 protected function run($argument):void{
  try{$this->import->run();}catch(\Throwable $e){$this->import->fail($e->getMessage());}
 }
}
