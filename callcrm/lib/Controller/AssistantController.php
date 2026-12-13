<?php
declare(strict_types=1);

namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, Assistant, ImportReport};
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
		if (!is_string($report) || ($report !== '' && !isset(Assistant::REPORTS[$report])) ||
			!in_array($period, Assistant::PERIODS, true) || !is_string($question) || mb_strlen($question) > 500 ||
			!is_string($query) || mb_strlen($query) > 120 || !is_string($importType) || !isset(ImportReport::ACTIONS[$importType])) {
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
			if ($report === 'imports') $importType = Assistant::importType($question);
			if ($report === 'unsupported') {
				return new JSONResponse(['error' => 'Cette demande ne correspond pas aux rapports disponibles pour ce test.'], 422);
			}
			if ($period === 'default') $period = $plan['period'];
			if ($report === 'client' && trim($query) === '') {
				$candidate = trim($plan['query'] ?? '');
				if ($candidate !== '' && mb_stripos($question, $candidate) !== false) $query = $candidate;
			}
		}
		if ($report === 'imports' && !$this->access->can('audit')) return new JSONResponse(['error'=>'Accès au journal des imports refusé.'], 403);
		$query = trim($query);
		if ($report === 'client' && mb_strlen($query) < 3) {
			return new JSONResponse(['error' => 'Renseignez le nom ou le numéro du client (au moins trois caractères).'], 400);
		}
		$from = $this->request->getParam('from');
		$to = $this->request->getParam('to');
		if ($from === null && $to === null && in_array($period, ['default', 'custom'], true)
			&& ($dates = Assistant::explicitDates($question)) !== null) {
			[$from, $to] = $dates;
			$period = 'custom';
		}
		try {
			$range = Assistant::range($period, $report, $from, $to, time());
		} catch (\InvalidArgumentException $e) {
			return new JSONResponse(['error' => $e->getMessage()], 400);
		}
		return new JSONResponse($this->assistant->run($this->access, $report, $range, $query, $importType,
			max(0, (int)$this->request->getParam('offset', 0))));
	}
}
