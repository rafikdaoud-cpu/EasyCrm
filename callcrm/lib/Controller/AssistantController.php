<?php
declare(strict_types=1);

namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, Assistant, AssistantAnalysis, AssistantHelp, ImportReport};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\{NoAdminRequired, UserRateLimit};
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;

final class AssistantController extends Controller {
	public function __construct(IRequest $request, private Access $access, private Assistant $assistant) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[NoAdminRequired]
	#[UserRateLimit(limit: 6, period: 60)]
	public function ask(): JSONResponse {
		if (!Assistant::allowed($this->access)) {
			return new JSONResponse(['error' => 'Accès refusé'], 403);
		}
		$report = $this->request->getParam('report', '');
		$period = $this->request->getParam('period', 'default');
		$question = $this->request->getParam('question', '');
		$query = $this->request->getParam('query', '');
		$importType = $this->request->getParam('import_type', 'all');
		$analyse = $this->request->getParam('analyse', false);
		$summary = '';
		if (!is_string($report) || ($report !== '' && !isset(Assistant::REPORTS[$report])) ||
			!in_array($period, Assistant::PERIODS, true) || !is_string($question) || mb_strlen($question) > 500 ||
			!is_string($query) || mb_strlen($query) > 120 || !is_string($importType) || !isset(ImportReport::ACTIONS[$importType]) || !is_bool($analyse)) {
			return new JSONResponse(['error' => 'Question ou filtre invalide.'], 400);
		}
		$analyse = $analyse || Assistant::wantsAnalysis($question);
		$analysisFollowUp = false;
		if ($report === '') {
			$question = trim($question);
			if ($question === '') return new JSONResponse(['error' => 'Saisissez une question ou choisissez un rapport.'], 400);
			$previous = $this->request->getParam('previous_report', '');
			$followUp = Assistant::followUpPeriod($question);
			$analysisFollowUp = in_array(AssistantHelp::key($question),
				['et ton avis', 'ton avis', 'donne moi ton avis', 'que recommandes tu', 'quelles priorites', 'analyse ce resultat', 'واش رايك'], true)
				&& in_array($previous, ['activity','sources','statuses','agents','reasons','callbacks','late_callbacks','interested','imports','agenda','whatsapp'], true);
			if ($analysisFollowUp) {
				$plan = ['report'=>$previous, 'period'=>'default'];
				$analyse = true;
			} elseif ($followUp && in_array($previous, ['activity','sources','statuses','agents','reasons','callbacks','late_callbacks','interested','imports'], true)) {
				$plan = ['report'=>$previous, 'period'=>$followUp];
			} else {
				try {
					$plan = $this->assistant->interpret($question);
				} catch (\Throwable $e) {
					$plan = ['report'=>'guide', 'period'=>'default'];
					$summary = 'Ollama est indisponible. Vous pouvez utiliser les rubriques d’aide ou sélectionner un rapport directement.';
				}
			}
			$report = $plan['report'];
			if ($report === 'imports' && !$followUp && !$analysisFollowUp) $importType = Assistant::importType($question);
			if ($report === 'unsupported') {
				$report = 'guide';
				$summary = 'Cette question ne correspond pas encore à une réponse vérifiée. Vous pouvez préciser le module ou choisir une rubrique.';
			}
			if ($period === 'default') $period = $plan['period'];
			if (in_array($report, ['client', 'catalog'], true) && trim($query) === '') {
				$candidate = trim($plan['query'] ?? '');
				if ($candidate !== '' && mb_stripos($question, $candidate) !== false) $query = $candidate;
			}
			if ($report === 'guide') $query = $plan['query'] ?? '';
		}
		if ($report === 'guide' && trim($query) === '' && trim($question) !== '') {
			$query = AssistantHelp::local($question)['query'] ?? '';
		}
		if (!Assistant::reportAllowed($this->access, $report) ||
			($report === 'guide' && !AssistantHelp::allowed($this->access, trim($query)))) {
			return new JSONResponse(['error'=>'Votre profil n’a pas accès à cette rubrique.'], 403);
		}
		$query = trim($query);
		if ($report === 'client' && mb_strlen($query) < 3) {
			return new JSONResponse(['error' => 'Renseignez le nom ou le numéro du client (au moins trois caractères).'], 400);
		}
		$from = $this->request->getParam('from');
		$to = $this->request->getParam('to');
		if ($analysisFollowUp && $period === 'default' && $from === null && $to === null) {
			$from = $this->request->getParam('previous_from');
			$to = $this->request->getParam('previous_to');
			if ($from !== null && $to !== null) $period = 'custom';
		}
		if ($from === null && $to === null && in_array($period, ['default', 'custom'], true)
			&& ($dates = Assistant::explicitDates($question)) !== null) {
			[$from, $to] = $dates;
			$period = 'custom';
		}
		$now = time();
		try {
			$range = Assistant::range($period, $report, $from, $to, $now);
		} catch (\InvalidArgumentException $e) {
			return new JSONResponse(['error' => $e->getMessage()], 400);
		}
		$result = $this->assistant->run($this->access, $report, $range, $query, $importType,
			max(0, (int)$this->request->getParam('offset', 0)));
		if ($analyse) {
			$previousRange = AssistantAnalysis::previousRange($report, $range, $now);
			$previous = $previousRange ? $this->assistant->run($this->access, $report, $previousRange) : null;
			$result['analysis'] = AssistantAnalysis::build($report, $result, $previous, $previousRange);
		}
		return new JSONResponse($result + ['report'=>$report, 'summary'=>$summary]);
	}
}
