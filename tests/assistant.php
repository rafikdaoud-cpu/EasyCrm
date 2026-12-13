<?php
declare(strict_types=1);
namespace OCP { interface IUserManager {} interface IRequest {} }
namespace OCP\Http\Client { interface IClientService {} }
namespace OCP\AppFramework { class Controller { public function __construct(string $app, protected \OCP\IRequest $request) {} } }
namespace OCP\AppFramework\Http { class JSONResponse { public function __construct(public array $data, public int $status = 200) {} } }
namespace OCP\AppFramework\Http\Attribute {
	#[\Attribute] class NoAdminRequired {}
	#[\Attribute] class UserRateLimit {}
}
namespace OCA\CallCrm\AppInfo { class Application { public const APP_ID = 'callcrm'; } }
namespace OCA\CallCrm\Service {
	class Access {
		public function __construct(private string $role, private array $rights) {}
		public function role(): string { return $this->role; }
		public function can(string $right): bool { return in_array($right, $this->rights, true); }
		public function uid(): string { return 'superviseur-test'; }
	}
	class Store {
		public array $queries = [];
		public function sourceCounts(?string $uid, array $filters): array {
			$this->queries[] = [$uid, $filters];
			return [['source' => 'WhatsApp', 'n' => '4'], ['source' => 'WhatsApp', 'n' => '2']];
		}
		public function count(?string $uid, array $filters): int {
			$this->queries[] = [$uid, $filters];
			return 1;
		}
		public function search(?string $uid, array $filters, int $limit, int $offset): array {
			return [['id' => 7, 'firstname' => 'Karim', 'lastname' => 'Test', 'phone' => '0550000000',
				'assigned_to' => null, 'status' => 'nouveau', 'callback_at' => null]];
		}
	}
	class Statuses { public static function labels(): array { return ['nouveau' => 'Nouveau']; } }
	class Schedule { public static function current(): array { return ['week_start' => 7]; } }
}
namespace {
	require __DIR__ . '/../callcrm/lib/Service/PresenceRange.php';
	require __DIR__ . '/../callcrm/lib/Service/Assistant.php';
	require __DIR__ . '/../callcrm/lib/Controller/AssistantController.php';
	use OCA\CallCrm\Service\{Access, Assistant, Store};
	use OCA\CallCrm\Controller\AssistantController;
	use OCP\Http\Client\IClientService;

	function verify(bool $condition, string $message): void {
		if (!$condition) throw new \RuntimeException($message);
	}
	$http = new class implements IClientService {
		public int $calls = 0;
		public function newClient(): self { return $this; }
		public function post(string $url, array $options): object {
			$this->calls++;
			verify($url === 'http://127.0.0.1:11435/api/chat' && !$options['allow_redirects'], 'Requête limitée au tunnel.');
			$data = json_decode($options['body'], true, flags: JSON_THROW_ON_ERROR);
			verify($data['model'] === 'qwen3:14b' && count($data['messages']) === 2
				&& $data['messages'][1] === ['role' => 'user', 'content' => 'مصادر الزبائن هذا الأسبوع؟'], 'Seule la question est transmise.');
			return new class {
				public function getStatusCode(): int { return 200; }
				public function getBody(): string { return json_encode(['message' => ['content' => '{"report":"sources","period":"week"}']]); }
			};
		}
	};
	$store = new Store();
	$assistant = new Assistant($store, new class implements \OCP\IUserManager {}, $http);
	$request = new class implements \OCP\IRequest {
		public array $fields = ['question' => 'مصادر الزبائن هذا الأسبوع؟'];
		public function getParam(string $key, mixed $default = null): mixed { return $this->fields[$key] ?? $default; }
	};
	foreach ([new Access('commercial', ['ai_assistant', 'report']), new Access('superviseur', ['ai_assistant']), new Access('lecture', [])] as $access) {
		verify((new AssistantController($request, $access, $assistant))->ask()->status === 403, 'Le pilote refuse le profil ou le droit manquant.');
	}
	verify($http->calls === 0 && $store->queries === [], 'Le refus n’interroge ni Ollama ni le CRM.');

	$scope = new Access('superviseur', ['report', 'ai_assistant']);
	$result = (new AssistantController($request, $scope, $assistant))->ask();
	verify($result->status === 200 && $result->data['rows'] === [['WhatsApp', 6]] && $http->calls === 1, 'Le sujet est interprété et le CRM agrège ses résultats.');
	verify($store->queries[0][0] === 'superviseur-test' && !$result->data['can_export'], 'Le droit de voir toutes les fiches et le droit export sont respectés.');

	$request->fields = ['report' => 'sources', 'period' => 'custom', 'from' => '2026-12-07', 'to' => '2026-12-08'];
	$res = (new AssistantController($request, new Access('admin', ['all', 'export', 'report', 'ai_assistant']), $assistant))->ask();
	verify($res->status === 200 && $res->data['can_export'] && $http->calls === 1, 'Les rapports directs fonctionnent sans modèle.');
	verify($store->queries[1] === [null, ['reg_from' => strtotime('2026-12-07 Africa/Algiers'), 'reg_to' => strtotime('2026-12-09 Africa/Algiers')]], 'Les dates correspondent à la création, borne finale comprise.');
	$request->fields['to'] = '2027-06-01';
	verify((new AssistantController($request, $scope, $assistant))->ask()->status === 400, 'La période est bornée côté serveur.');
	$request->fields = ['report' => 'client', 'query' => ' Karim Test '];
	$masked = new Access('superviseur', ['mask', 'report', 'ai_assistant']);
	$res = (new AssistantController($request, $masked, $assistant))->ask();
	verify($store->queries[2] === ['superviseur-test', ['assistant_client'=>'Karim Test', 'nophone'=>true]], 'La recherche suit le périmètre et le masquage des coordonnées.');
	verify($res->data['ids'] === [7] && $res->data['rows'] === [['Karim Test','Non attribué','Nouveau','—']], 'La liste renvoie la fiche sans coordonnées.');
	verify(Assistant::parseIntent('{"report":"sources","period":"day","sql":"DROP TABLE prospects"}')['report'] === 'unsupported', 'Le modèle ne peut injecter aucun paramètre additionnel.');
	verify(Assistant::parseIntent('{"report":"sources","period":["day"]}')['report'] === 'unsupported', 'Les données du modèle sont typées.');
	echo "callcrm: assistant checks passed\n";
}
