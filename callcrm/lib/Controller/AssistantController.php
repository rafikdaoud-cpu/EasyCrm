<?php
declare(strict_types=1);

namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, Assistant};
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
		if (!is_string($report) || ($report !== '' && !isset(Assistant::REPORTS[$report])) ||
			!in_array($period, Assistant::PERIODS, true) || !is_string($question) || mb_strlen($question) > 500) {
			return new JSONResponse(['error' => 'Question ou filtre invalide.'], 400);
		}
		if ($report === '') {
			$question = trim($question);
			if ($question === '') return new JSONResponse(['error' => 'Saisissez une question ou choisissez un rapport.'], 400);
			try {
				$plan = $this->assistant->interpret($question);
			} catch (\Throwable $e) {
				return new JSONResponse(['error' => 'Ollama est indisponible. Vous pouvez ouvrir directement un des rapports proposés.'], 503);
			}
			$report = $plan['report'];
			if ($report === 'unsupported') {
				return new JSONResponse(['error' => 'Cette demande ne correspond pas aux rapports disponibles pour ce test.'], 422);
			}
			if ($period === 'default') $period = $plan['period'];
		}
		try {
			$range = Assistant::range($period, $report, $this->request->getParam('from'), $this->request->getParam('to'), time());
		} catch (\InvalidArgumentException $e) {
			return new JSONResponse(['error' => $e->getMessage()], 400);
		}
		return new JSONResponse($this->assistant->run($this->access, $report, $range));
	}
}
