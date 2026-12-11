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
		if (@file_put_contents(self::REQUEST, (string)time()) === false) return new JSONResponse(['error' => 'Demande de recalcul impossible.'], 500);
		return new JSONResponse(['ok' => true]);
	}
}
