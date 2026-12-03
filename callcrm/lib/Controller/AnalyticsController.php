<?php
declare(strict_types=1);
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, Analytics};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\IRequest;

/** Statistiques → Mes analyses : graphiques construits par glisser-déposer (droit « analytics »). */
class AnalyticsController extends Controller {
	public function __construct(IRequest $request, private Access $access, private Analytics $analytics) {
		parent::__construct(Application::APP_ID, $request);
	}
	private function deny(): JSONResponse { return new JSONResponse(['error' => 'Accès refusé'], 403); }
	private function bad(\InvalidArgumentException $e): JSONResponse { return new JSONResponse(['error' => $e->getMessage()], 400); }

	#[NoAdminRequired]
	public function catalog(): JSONResponse {
		if (!$this->access->can('analytics')) return $this->deny();
		$uid = $this->access->uid();
		return new JSONResponse(Analytics::catalog() + ['saved' => $this->analytics->saved($uid), 'shared' => $this->analytics->sharedFor($uid), 'board' => $this->analytics->board($uid)]);
	}

	#[NoAdminRequired]
	public function query(): JSONResponse {
		if (!$this->access->can('analytics')) return $this->deny();
		try { return new JSONResponse($this->analytics->query($this->request->getParams(), time())); }
		catch (\InvalidArgumentException $e) { return $this->bad($e); }
	}

	#[NoAdminRequired]
	public function values(): JSONResponse {
		if (!$this->access->can('analytics')) return $this->deny();
		try {
			$p = $this->request->getParams();
			[, , , , $from, $to] = Analytics::validate(['measures' => [array_key_first(array_filter(Analytics::MEASURES, fn($m) => $m[1] === ($p['dataset'] ?? '') && $m[0][0] !== '_')) ?? ''],
				'from' => $p['from'] ?? '', 'to' => $p['to'] ?? ''], time());
			return new JSONResponse(['values' => $this->analytics->values((string)($p['dataset'] ?? ''), (string)($p['dim'] ?? ''), $from, $to)]);
		} catch (\InvalidArgumentException $e) { return $this->bad($e); }
	}

	#[NoAdminRequired]
	public function save(): JSONResponse {
		if (!$this->access->can('analytics')) return $this->deny();
		try { return new JSONResponse(['analysis' => $this->analytics->save($this->access->uid(), $this->request->getParams())]); }
		catch (\InvalidArgumentException $e) { return $this->bad($e); }
	}

	#[NoAdminRequired]
	public function board(): JSONResponse {
		if (!$this->access->can('analytics')) return $this->deny();
		try { return new JSONResponse(['board' => $this->analytics->saveBoard($this->access->uid(), $this->request->getParam('cards', []))]); }
		catch (\InvalidArgumentException $e) { return $this->bad($e); }
	}

	#[NoAdminRequired]
	public function delete(string $id): JSONResponse {
		if (!$this->access->can('analytics')) return $this->deny();
		$this->analytics->delete($this->access->uid(), $id);
		return new JSONResponse(['ok' => true]);
	}
}
