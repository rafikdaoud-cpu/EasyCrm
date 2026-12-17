<?php
declare(strict_types=1);

namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, Assistant, AssistantAnalysis, AssistantCustom, AssistantHelp, ImportReport};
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
		$summary = $meaning = '';
		$near = [];
		if (!is_string($report) || ($report !== '' && !isset(Assistant::REPORTS[$report])) ||
			!in_array($period, Assistant::PERIODS, true) || !is_string($question) || mb_strlen($question) > 500 ||
			!is_string($query) || mb_strlen($query) > 120 || !is_string($importType) || !isset(ImportReport::ACTIONS[$importType]) || !is_bool($analyse)) {
			return new JSONResponse(['error' => 'Question ou filtre invalide.'], 400);
		}
		$analyse = $analyse || Assistant::wantsAnalysis($question);
		$analysisFollowUp = false;
		try {
			$spec = $this->request->getParam('custom') === null ? null : AssistantCustom::clean($this->request->getParam('custom'));
		} catch (\InvalidArgumentException $e) {
			return new JSONResponse(['error'=>$e->getMessage()], 400);
		}
		if ($report === '') {
			$question = trim($question);
			if ($question === '') return new JSONResponse(['error' => 'Saisissez une question ou choisissez un rapport.'], 400);
			$previous = $this->request->getParam('previous_report', '');
			$followUp = Assistant::followUpPeriod($question);
			$wanted = AssistantCustom::plan($question);
			$custom = Assistant::reportAllowed($this->access, 'custom') ? $wanted : null;
			$analysisFollowUp = (!$custom && AssistantCustom::explainsPrevious($question) || in_array(AssistantHelp::key($question),
				['et ton avis', 'ton avis', 'donne moi ton avis', 'que recommandes tu', 'quelles priorites', 'analyse ce resultat', 'واش رايك'], true))
				&& in_array($previous, ['activity','sources','statuses','agents','reasons','callbacks','late_callbacks','interested','imports','agenda','whatsapp', ...($spec ? ['custom'] : [])], true);
			if ($analysisFollowUp) {
				$plan = ['report'=>$previous, 'period'=>'default'];
				$analyse = true;
			} elseif ($followUp && in_array($previous, ['activity','sources','statuses','agents','reasons','callbacks','late_callbacks','interested','imports','full', ...($spec ? ['custom'] : [])], true)) {
				$plan = ['report'=>$previous, 'period'=>$followUp];
			} elseif ($wanted && $wanted['x'] === '' && AssistantCustom::defines($question) && AssistantHelp::find($question) === '') {
				$plan = ['report'=>$custom ? 'custom' : 'guide', 'period'=>$custom ? Assistant::period($question) : 'default'];
				$spec = $custom;
				$analyse = true;
				if (!$custom) $meaning = $summary = implode(' ', AssistantCustom::about($wanted['measures']));
			} elseif ($custom && !AssistantHelp::asksHow($question) && ($custom['x'] !== '' || Assistant::period($question) !== 'default' || !AssistantHelp::isHow($question))) {
				$plan = ['report'=>'custom', 'period'=>Assistant::period($question)];
				$spec = $custom;
			} elseif (!AssistantHelp::isHow($question) && AssistantCustom::full($question) && Assistant::reportAllowed($this->access, 'full')) {
				$plan = ['report'=>'full', 'period'=>Assistant::period($question)];
			} elseif (AssistantHelp::isHow($question) || AssistantHelp::find($question) !== '') {
				$how = $this->assistant->how($this->access, $question);
				$plan = ['report'=>'guide', 'period'=>'default', 'query'=>$how['topic']];
				$near = $how['near'];
				if ($how['topic'] === '' && !$near) $summary = 'Je n’ai pas de fiche exacte pour cette question. Voici les rubriques d’aide.';
			} else {
				try {
					$plan = $this->assistant->interpret($question);
					// Le modèle rapide range volontiers une question précise dans un rapport général : le modèle des rapports vérifie.
					if (in_array($plan['report'], ['custom', 'activity', 'agents', 'sources'], true) && Assistant::reportAllowed($this->access, 'custom')) {
						try {
							$spec = $this->assistant->chooseCustom($question);
						} catch (\Throwable $e) {
							if ($plan['report'] === 'custom') throw $e;
						}
						if ($spec) $plan = ['report'=>'custom', 'period'=>$plan['period']];
						elseif ($plan['report'] === 'custom') $plan = ['report'=>'unsupported', 'period'=>'default'];
					}
				} catch (\Throwable $e) {
					$plan = ['report'=>'guide', 'period'=>'default'];
					$summary = 'Ollama est indisponible. Vous pouvez utiliser les rubriques d’aide ou sélectionner un rapport directement.';
				}
			}
			$report = $plan['report'];
			if ($report === 'imports' && !$followUp && !$analysisFollowUp) $importType = Assistant::importType($question);
			if ($report === 'unsupported') {
				$report = 'guide';
				$plan['query'] = '';
				$summary = 'Cette question ne correspond pas encore à une réponse vérifiée. Vous pouvez préciser le module ou choisir une rubrique.';
			}
			if ($period === 'default') $period = $plan['period'];
			if (in_array($report, ['client', 'catalog'], true) && trim($query) === '') {
				$candidate = trim($plan['query'] ?? '');
				if ($candidate !== '' && mb_stripos($question, $candidate) !== false) $query = $candidate;
			}
			if ($report === 'guide') $query = $plan['query'] ?? '';
		}
		// Question reconnue comme une aide sans tournure « comment » : même recherche, sans second appel à Ollama.
		if ($report === 'guide' && trim($query) === '' && !$near && $meaning === '' && count(explode(' ', AssistantHelp::key($question))) > 2) {
			$scores = AssistantHelp::candidates($this->access, $question);
			$query = AssistantHelp::clear($scores);
			$near = array_slice(array_keys($scores), 0, 6);
		}
		if ($report === 'guide' && trim($query) === '' && $near) {
			$summary = 'Je n’ai pas de fiche exacte pour cette question. Voici les plus proches.';
		}
		if (!Assistant::reportAllowed($this->access, $report)) {
			return new JSONResponse(['error'=>'Votre profil n’a pas accès à cette rubrique.'], 403);
		}
		if ($report === 'guide' && !AssistantHelp::allowed($this->access, trim($query))) {
			return new JSONResponse(['error'=>'Cette procédure demande un droit que votre profil n’a pas. Voyez avec votre responsable.'], 403);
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
		if ($report === 'custom' || $report === 'full') {
			try {
				if ($report === 'custom' && !$spec) throw new \InvalidArgumentException('Précisez le chiffre voulu, par exemple « appels perdus par heure cette semaine ».');
				$result = $report === 'full' ? $this->assistant->full($range, $now) : $this->assistant->custom($this->access, $spec, $range, $question, $analyse, $now);
			} catch (\InvalidArgumentException $e) {
				return new JSONResponse(['error'=>$e->getMessage()], 400);
			}
			return new JSONResponse($result + ['report'=>$report, 'summary'=>$summary]);
		}
		$result = $report === 'guide'
			? AssistantHelp::answer($this->access, $query, $near) + ['range'=>null, 'columns'=>[], 'rows'=>[], 'ids'=>[], 'can_export'=>false]
			: $this->assistant->run($this->access, $report, $range, $query, $importType,
				max(0, (int)$this->request->getParam('offset', 0)));
		if ($analyse) {
			$previousRange = AssistantAnalysis::previousRange($report, $range, $now);
			$previous = $previousRange ? $this->assistant->run($this->access, $report, $previousRange) : null;
			$about = AssistantCustom::metrics()['reports'][$report] ?? '';
			$analysis = AssistantAnalysis::build($report, $result, $previous, $previousRange);
			$result['analysis'] = $analysis === null && $about === '' ? null : ($analysis ?? ['facts'=>[], 'actions'=>[], 'reference'=>'']) + ['about'=>$about === '' ? [] : [$about]];
		}
		return new JSONResponse($result + ['report'=>$report, 'summary'=>$summary, 'query'=>$report === 'guide' ? '' : $query]);
	}
}
