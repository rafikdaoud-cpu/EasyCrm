<?php
declare(strict_types=1);
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\Access;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\IRequest;

/** Pilotage → Catalogues (super administrateur, administrateurs et superviseurs) : visites des catalogues publics, calculées chaque heure par tools/catalogue_stats.py. */
class CatalogueStatsController extends Controller {
	public const FILE = '/home/csmtak11/.config/callcrm/catalogue-stats.json';
	/** Demande de recalcul : le cron VPS (chaque minute) lance tools/catalogue_stats.py s'il trouve ce fichier. */
	public const REQUEST = '/home/csmtak11/.config/callcrm/catalogue-stats.refresh';
	/** Résultat de la dernière période « du … au … » demandée. */
	public const PERIOD = '/home/csmtak11/.config/callcrm/catalogue-stats-periode.json';

	public function __construct(IRequest $request, private Access $access) {
		parent::__construct(Application::APP_ID, $request);
	}

	/** Super administrateur, administrateurs et superviseurs Call CRM. */
	public static function allowed(Access $a): bool {
		return $a->isSuperAdmin() || in_array($a->role(), ['admin', 'superviseur'], true);
	}

	#[NoAdminRequired]
	public function show(): JSONResponse {
		if (!self::allowed($this->access)) return new JSONResponse(['error' => 'Réservé aux administrateurs et superviseurs.'], 403);
		$data = json_decode((string)@file_get_contents(self::FILE), true);
		if (!is_array($data)) return new JSONResponse(['error' => 'Statistiques pas encore calculées (mise à jour chaque heure).'], 404);
		return new JSONResponse($data);
	}

	#[NoAdminRequired]
	public function refresh(): JSONResponse {
		if (!self::allowed($this->access)) return new JSONResponse(['error' => 'Réservé aux administrateurs et superviseurs.'], 403);
		$from = (string)$this->request->getParam('from', ''); $to = (string)$this->request->getParam('to', '');
		$range = '';
		if ($from !== '' || $to !== '') {
			$ok = static fn(string $d): bool => preg_match('/^\d{4}-\d{2}-\d{2}$/D', $d) === 1 && checkdate((int)substr($d, 5, 2), (int)substr($d, 8, 2), (int)substr($d, 0, 4));
			if (!$ok($from) || !$ok($to) || $from > $to) return new JSONResponse(['error' => 'Période invalide (du … au …).'], 400);
			$range = $from . ' ' . $to;
		}
		if (@file_put_contents(self::REQUEST, $range !== '' ? $range : (string)time()) === false) return new JSONResponse(['error' => 'Demande de recalcul impossible.'], 500);
		return new JSONResponse(['ok' => true]);
	}

	#[NoAdminRequired]
	public function period(): JSONResponse {
		if (!self::allowed($this->access)) return new JSONResponse(['error' => 'Réservé aux administrateurs et superviseurs.'], 403);
		$data = json_decode((string)@file_get_contents(self::PERIOD), true);
		return new JSONResponse(is_array($data) ? $data : ['du' => null]);
	}
}
