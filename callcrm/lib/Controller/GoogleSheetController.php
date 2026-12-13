<?php
declare(strict_types=1);
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, GoogleSheetImport, Store};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\IRequest;
use OCP\Lock\LockedException;

/** Administration → Import Google Sheets (super administrateur) : clé du compte de service, feuille, date de départ, import à la demande. */
class GoogleSheetController extends Controller {
	public function __construct(IRequest $request, private Access $access, private GoogleSheetImport $import, private Store $store) {
		parent::__construct(Application::APP_ID, $request);
	}
	private function deny(): JSONResponse { return new JSONResponse(['error' => 'Réservé au super administrateur.'], 403); }

	private function source(): string {
		return (string)$this->request->getParam('source', GoogleSheetImport::PRIMARY);
	}

	private function sourceError(\InvalidArgumentException|LockedException $error): JSONResponse {
		return $error instanceof LockedException
			? new JSONResponse(['error'=>'Un import Google Sheets est en cours. Réessayez dans un instant.'], 409)
			: new JSONResponse(['error'=>$error->getMessage()], 400);
	}

	private function state(string $source): array {
		$s = $this->import->settings($source);
		$k = json_decode((string)@file_get_contents(GoogleSheetImport::KEY_FILE), true);
		return ['source'=>$source, 'sources'=>$this->import->sources(), 'enabled' => (bool)$s['enabled'], 'sheet' => $s['sheet'], 'range' => $s['range'], 'since' => $s['since'], 'label' => $s['label'],
			'interval_minutes' => $this->import->intervalMinutes($source), 'assign' => $s['assign'] ?? 'none', 'service_email' => is_array($k) ? (string)($k['client_email'] ?? '') : '', 'last_run' => $s['last_run'] ?? '', 'last_result' => $s['last_result'] ?? '',
			'last_error' => $s['last_error'] ?? ''];
	}

	#[NoAdminRequired]
	public function show(): JSONResponse {
		if (!$this->access->isSuperAdmin()) return $this->deny();
		try { return new JSONResponse($this->state($this->source())); }
		catch (\InvalidArgumentException $error) { return $this->sourceError($error); }
	}

	#[NoAdminRequired]
	public function monitor(): JSONResponse {
		if (!$this->access->isSuperAdmin() && !in_array($this->access->role(), ['admin','superviseur'], true)) return $this->deny();
		$source = $this->source();
		try {
			return new JSONResponse(['source'=>$source,'sources'=>$this->import->sources(),
				'enabled'=>(bool)$this->import->settings($source)['enabled'],'interval_minutes'=>$this->import->intervalMinutes($source),
				'can_run'=>$this->access->isSuperAdmin(),'history'=>$this->import->history($source),'last_success'=>$this->import->lastSuccess($source),'daily'=>$this->import->daily()]);
		} catch (\InvalidArgumentException $error) { return $this->sourceError($error); }
	}

	/** Feuille (lien complet ou identifiant), onglet ou plage, date de départ (« Y-m-d » : relit depuis ce jour, sans doublon), activé. */
	#[NoAdminRequired]
	public function save(): JSONResponse {
		if (!$this->access->isSuperAdmin()) return $this->deny();
		try {
			return $this->import->synchronized(fn() => $this->saveSettings($this->source()));
		} catch (\InvalidArgumentException|LockedException $error) { return $this->sourceError($error); }
	}

	private function saveSettings(string $source): JSONResponse {
		$new = $source === 'new';
		if ($new && count($this->import->sources()) >= 20) {
			return new JSONResponse(['error'=>'Le nombre maximal de sources Google Sheets est de 20.'], 400);
		}
		$s = $new ? ['label'=>'Formulaire Google'] : $this->import->settings($source);
		$sheet = trim((string)$this->request->getParam('sheet', ''));
		if (preg_match('#/spreadsheets/d/([A-Za-z0-9_-]{20,})#', $sheet, $m)) $sheet = $m[1];
		if (!preg_match('/^[A-Za-z0-9_-]{20,100}$/', $sheet)) return new JSONResponse(['error' => 'Lien ou identifiant de feuille Google invalide.'], 400);
		$range = trim((string)$this->request->getParam('range', ''));
		if ($range === '' || mb_strlen($range) > 120) return new JSONResponse(['error' => 'Onglet ou plage invalide (ex. \'Form Responses 1\'!A:H).'], 400);
		if (!str_contains($range, '!')) $range = "'" . str_replace("'", "''", $range) . "'!A:H";
		$since = (string)$this->request->getParam('since', '');
		if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $since) || !(($date = \DateTimeImmutable::createFromFormat('!Y-m-d', $since)) && $date->format('Y-m-d') === $since)) return new JSONResponse(['error' => 'Date de départ invalide.'], 400);
		$restart = $new || substr((string)$s['since'], 0, 10) !== $since || $sheet !== $s['sheet'] || $range !== $s['range'];
		$assign = (string)$this->request->getParam('assign', 'none');
		if (!in_array($assign, ['none', 'team'], true)) return new JSONResponse(['error' => 'Mode d’attribution invalide.'], 400);
		$requestedInterval = $this->request->getParam('interval_minutes');
		$interval = GoogleSheetImport::parseInterval($requestedInterval);
		if ($requestedInterval !== null && $interval === null) {
			return new JSONResponse(['error' => 'La fréquence doit être un nombre entier de minutes, entre 5 et 1 440.'], 400);
		}
		$s = array_replace($s, ['sheet' => $sheet, 'range' => $range, 'enabled' => (bool)$this->request->getParam('enabled', true), 'assign' => $assign,
			'label' => mb_substr(trim((string)$this->request->getParam('label', $s['label'])) ?: $s['label'], 0, 80)]);
		if ($restart) $s['since'] = $since . ' 00:00:00';  // nouvelle date ou nouvelle feuille : relecture depuis ce jour (les numéros déjà présents sont ignorés)
		if ($new) $source = bin2hex(random_bytes(8));
		$this->import->saveSource($source, $s, $interval);
		$this->store->audit($this->access->uid(), 'settings', null, 'Import Google Sheets : ' . $s['label'] . ', à partir du ' . substr((string)$s['since'], 0, 10) . ', intervalle ' . $this->import->intervalMinutes($source) . ' min' . ($s['enabled'] ? '' : ', désactivé'));
		return new JSONResponse($this->state($source));
	}

	/** Clé JSON du compte de service : contrôlée, écrite hors du dossier web (lecture par le seul service), jamais renvoyée. */
	#[NoAdminRequired]
	public function key(): JSONResponse {
		if (!$this->access->isSuperAdmin()) return $this->deny();
		$raw = (string)$this->request->getParam('key', '');
		$k = strlen($raw) < 20000 ? json_decode($raw, true) : null;
		if (!is_array($k) || ($k['type'] ?? '') !== 'service_account' || empty($k['client_email']) || !str_contains((string)($k['private_key'] ?? ''), 'PRIVATE KEY')
			|| !openssl_pkey_get_private((string)$k['private_key'])) {
			return new JSONResponse(['error' => 'Ce fichier n’est pas une clé JSON de compte de service Google valide.'], 400);
		}
		$dir = dirname(GoogleSheetImport::KEY_FILE);
		if (!is_dir($dir) && !mkdir($dir, 0700, true)) return new JSONResponse(['error' => 'Dossier de la clé impossible à créer sur le serveur.'], 500);
		$tmp = $dir . '/.key-' . bin2hex(random_bytes(6));
		if (file_put_contents($tmp, json_encode($k)) === false || !chmod($tmp, 0600) || !rename($tmp, GoogleSheetImport::KEY_FILE)) {
			@unlink($tmp);
			return new JSONResponse(['error' => 'Enregistrement de la clé impossible.'], 500);
		}
		$this->store->audit($this->access->uid(), 'settings', null, 'Import Google Sheets : clé du compte de service ' . $k['client_email'] . ' importée');
		return new JSONResponse($this->state(GoogleSheetImport::PRIMARY));
	}

	#[NoAdminRequired]
	public function run(): JSONResponse {
		if (!$this->access->isSuperAdmin()) return $this->deny();
		$source = $this->source();
		try {
			return $this->import->synchronized(function() use ($source): JSONResponse {
				$this->import->settings($source); // Valider la source avant de journaliser un éventuel échec.
				try {
					[$n, $dup, $bad] = $this->import->run($source, $this->access->uid());
				} catch (\Throwable $error) {
					$this->import->fail($error->getMessage(), $source, $this->access->uid());
					return new JSONResponse(['error'=>'Import impossible : ' . $error->getMessage()] + $this->state($source), 502);
				}
				return new JSONResponse(['imported'=>$n, 'duplicates'=>$dup, 'invalid'=>$bad] + $this->state($source));
			});
		} catch (\InvalidArgumentException|LockedException $error) { return $this->sourceError($error); }
	}
}
