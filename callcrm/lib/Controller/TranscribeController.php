<?php
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access,Store,Transcripts,YeastarRecordings};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\{JSONResponse,DataDisplayResponse};
use OCP\AppFramework\Http\Attribute\{BruteForceProtection,NoAdminRequired,NoCSRFRequired,PublicPage};
use OCP\IRequest;

/**
 * Transcription des appels. Service Whisper (jeton « Authorization: Bearer … ») : POST /api/transcribe/claim,
 * GET /api/transcribe/{id}/audio, POST /api/transcribe/{id}. Compte admin.csm.nextcloud seulement : état, jeton, arrêt.
 */
class TranscribeController extends Controller {
	public function __construct(IRequest $request, private Access $access, private Store $store, private Transcripts $transcripts, private YeastarRecordings $recordings) {
		parent::__construct(Application::APP_ID, $request);
	}
	private function refused(): JSONResponse {
		$r = new JSONResponse(['error' => 'Jeton refusé.'], 401);
		$r->throttle(['action' => 'callcrm_transcribe']);
		return $r;
	}
	private function service(): bool { return $this->transcripts->checkToken((string)$this->request->getHeader('Authorization')); }

	#[PublicPage] #[NoCSRFRequired] #[BruteForceProtection(action: 'callcrm_transcribe')]
	public function claim(): JSONResponse {
		if (!$this->service()) return $this->refused();
		return new JSONResponse(['calls' => $this->transcripts->claim((int)$this->request->getParam('limit', 5), time())]);
	}

	#[PublicPage] #[NoCSRFRequired] #[BruteForceProtection(action: 'callcrm_transcribe')]
	public function claimRequested(): JSONResponse {
		if (!$this->service()) return $this->refused();
		return new JSONResponse(['calls' => $this->transcripts->claim(1, time(), true)]);
	}

	#[PublicPage] #[NoCSRFRequired] #[BruteForceProtection(action: 'callcrm_transcribe')]
	public function audio(int $id): DataDisplayResponse|JSONResponse {
		if (!$this->service()) return $this->refused();
		$r = $this->recordings->find($id);
		if (!$r) return new JSONResponse(['error' => 'Appel introuvable.'], 404);
		try { $bytes = $this->recordings->bytes($r); } catch (\Throwable $e) { return new JSONResponse(['error' => 'Audio indisponible.'], 404); }
		$response = new DataDisplayResponse($bytes, 200, ['Content-Type' => $r['mime']]);
		$response->addHeader('Cache-Control', 'private, no-store');
		return $response;
	}

	#[PublicPage] #[NoCSRFRequired] #[BruteForceProtection(action: 'callcrm_transcribe')]
	public function result(int $id): JSONResponse {
		if (!$this->service()) return $this->refused();
		try { $this->transcripts->save($id, $this->request->getParams()['result'] ?? null, time(), (int)$this->request->getParam('lease', 0)); }
		catch (\InvalidArgumentException $e) { return new JSONResponse(['error' => $e->getMessage()], 400); }
		return new JSONResponse(['ok' => true]);
	}

	#[NoAdminRequired]
	public function status(): JSONResponse {
		if (!Transcripts::isOwner($this->access->uid())) return new JSONResponse(['error' => 'Réservé au compte admin.csm.nextcloud.'], 403);
		return new JSONResponse($this->transcripts->stats());
	}

	#[NoAdminRequired]
	public function token(): JSONResponse {
		if (!Transcripts::isOwner($this->access->uid())) return new JSONResponse(['error' => 'Réservé au compte admin.csm.nextcloud.'], 403);
		if ($this->request->getParam('disable')) {
			$this->transcripts->disable();
			$this->store->audit($this->access->uid(), 'transcribe_disable');
			return new JSONResponse(['token' => null]);
		}
		$token = $this->transcripts->newToken();
		$this->store->audit($this->access->uid(), 'transcribe_token');
		return new JSONResponse(['token' => $token]);
	}
}
