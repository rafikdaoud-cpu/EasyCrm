<?php
declare(strict_types=1);
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\Access;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\IRequest;

/** Pilotage → Catalogues (super administrateur) : visites des catalogues publics, calculées chaque heure par tools/catalogue_stats.py. */
class CatalogueStatsController extends Controller {
	public const FILE = '/home/csmtak11/.config/callcrm/catalogue-stats.json';

	public function __construct(IRequest $request, private Access $access) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[NoAdminRequired]
	public function show(): JSONResponse {
		if (!$this->access->isSuperAdmin()) return new JSONResponse(['error' => 'Réservé au super administrateur.'], 403);
		$data = json_decode((string)@file_get_contents(self::FILE), true);
		if (!is_array($data)) return new JSONResponse(['error' => 'Statistiques pas encore calculées (mise à jour chaque heure).'], 404);
		return new JSONResponse($data);
	}
}
