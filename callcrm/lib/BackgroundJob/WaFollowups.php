<?php
declare(strict_types=1);

namespace OCA\CallCrm\BackgroundJob;

use OCA\CallCrm\Service\Wa;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\TimedJob;
use OCP\Http\Client\IClientService;
use Psr\Log\LoggerInterface;

final class WaFollowups extends TimedJob {
	public function __construct(ITimeFactory $time, private Wa $wa, private IClientService $http, private LoggerInterface $logger) {
		parent::__construct($time);
		$this->setInterval(300);
		$this->setAllowParallelRuns(false);
	}

	protected function run($argument): void {
		$secret = $this->wa->conf('wa_secret');
		if (strlen($secret)<24) return;
		$url = rtrim($this->wa->conf('wa_service','http://127.0.0.1:8085'),'/').'/followup';
		$client = $this->http->newClient();
		foreach ($this->wa->followupCandidates(time()) as $id) {
			$message = $this->wa->pendingFollowup($id,time());
			if (!$message) continue;
			$arabic = preg_match('/[\x{0600}-\x{06FF}\x{0750}-\x{077F}\x{08A0}-\x{08FF}]/u',(string)$message['body']);
			$text = $arabic ? 'شكرًا لتواصلكم معنا. كيف يمكنني مساعدتكم؟' : 'Merci de nous avoir contactés. Comment puis-je vous aider ?';
			try {
				$response = $client->post($url,[
					'headers'=>['X-CRM-Secret'=>$secret,'Content-Type'=>'application/json'],
					'body'=>json_encode(['to'=>$message['wa_id'],'message_id'=>(int)$message['id'],
						'received_at'=>(int)$message['created_at'],'text'=>$text,'language'=>$arabic?'ar':'fr'],JSON_THROW_ON_ERROR),
					'timeout'=>25,'http_errors'=>false,'nextcloud'=>['allow_local_address'=>true],
				]);
				$result = json_decode((string)$response->getBody(),true);
				if ($response->getStatusCode()>=300 || empty($result['wamid'])) continue;
				$recipient = (string)$message['wa_id'];
				$this->wa->record(['wa_id'=>$recipient,'wamid'=>$result['wamid'],'type'=>'bot_followup','text'=>is_string($result['text']??null)?$result['text']:$text,
					'direction'=>'out','user'=>'auto','ts'=>(int)($result['sent_at']??time())]);
			} catch (\Throwable) {
				$this->logger->warning('Relance WhatsApp indisponible. Nouvelle tentative au prochain passage.', ['app'=>'callcrm']);
				break;
			}
		}
	}
}
