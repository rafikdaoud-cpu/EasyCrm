<?php
declare(strict_types=1);
namespace OCP {
	interface IUserManager {} interface IRequest {} interface IDBConnection {} interface IGroupManager {}
	interface IConfig { public function getAppValue(string $app, string $key, string $default = ''): string; }
	class Server { public static array $services = []; public static function get(string $name): object { return self::$services[$name]; } }
}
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
		public function can(string $right): bool { return $right === 'view' ? $this->role !== 'none' : in_array($right, $this->rights, true); }
		public function canManageDuplicates(): bool { return $this->can('duplicates') && !$this->can('mask'); }
		public function canReadCallHistory(): bool { return in_array($this->role, ['admin', 'superviseur', 'commercial'], true); }
		public function isSuperAdmin(): bool { return false; }
		public function uid(): string { return $this->role === 'commercial' ? 'commercial-test' : 'superviseur-test'; }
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
		public function importAuditList(int $from, int $until, string $type, int $limit, int $offset): array {
			$this->queries[] = [$type, $limit, $offset];
			return [[
				'id'=>4, 'created_at'=>$from, 'user_id'=>null, 'action'=>'import_google_sheet',
				'detail'=>json_encode(['status'=>'ok', 'source'=>'Feuille B', 'counts'=>['read'=>5, 'created'=>0, 'before_cursor'=>5]]),
			]];
		}
	}
	class Statuses { public static function labels(): array { return ['nouveau' => 'Nouveau']; } }
	class Schedule { public static function current(): array { return ['week_start' => 7]; } }
	class Wa {
		public function unread(?string $uid): int { return $uid === 'superviseur-test' ? 9 : 20; }
		public function count(?string $uid, string $box): int { return $uid === 'superviseur-test' && $box === 'mine' ? 3 : 12; }
	}
	class ClientActivity {
		public function agenda(?string $uid, string $period, string $type, string $assign, string $search, int $offset, int $limit): array {
			return ['counts'=>['today'=>4,'tomorrow'=>2,'late'=>1], 'timezone'=>'Africa/Algiers'];
		}
	}
	class WaChatbot {
		public function publishedConfig(bool $forWhatsApp): array {
			return ['listing'=>[['reference'=>'CORAL', 'designation'=>'TWISTER CORAL', 'brand'=>'VMS', 'family'=>'Motos',
				'availability'=>'in_stock', 'm60'=>'13200', 'product_url'=>'https://csmtaksit.dz/coral', 'stock_quantity'=>4, 'purchase_ht'=>90000]]];
		}
	}
}
namespace {
	require __DIR__ . '/../callcrm/lib/Service/PresenceRange.php';
	require __DIR__ . '/../callcrm/lib/Service/Assistant.php';
	require __DIR__ . '/../callcrm/lib/Service/AssistantAnalysis.php';
	require __DIR__ . '/../callcrm/lib/Service/AssistantHelp.php';
	require __DIR__ . '/../callcrm/lib/Service/Analytics.php';
	require __DIR__ . '/../callcrm/lib/Service/AssistantCustom.php';
	require __DIR__ . '/../callcrm/lib/Service/ImportReport.php';
	require __DIR__ . '/../callcrm/lib/Controller/AssistantController.php';
	use OCA\CallCrm\Service\{Access, Assistant, Analytics, AssistantAnalysis, AssistantCustom, AssistantHelp, ImportReport, Store};
	use OCA\CallCrm\Controller\AssistantController;
	use OCP\Http\Client\IClientService;

	function verify(bool $condition, string $message): void {
		if (!$condition) throw new \RuntimeException($message);
	}
	$http = new class implements IClientService {
		public int $calls = 0;
		public string $expectedModel = 'qwen3:14b';
		public string $question = 'مصادر الزبائن هذا الأسبوع؟';
		public array $replies = [];
		public function newClient(): self { return $this; }
		public function post(string $url, array $options): object {
			$this->calls++;
			verify($url === 'http://127.0.0.1:11435/api/chat' && !$options['allow_redirects'], 'Requête limitée au tunnel.');
			$data = json_decode($options['body'], true, flags: JSON_THROW_ON_ERROR);
			$reply = array_shift($this->replies);
			verify($data['model'] === ($reply[0] ?? $this->expectedModel) && count($data['messages']) === 2
				&& $data['messages'][1] === ['role' => 'user', 'content' => $this->question], 'Seule la question est transmise.');
			return new class($reply[1] ?? '{"report":"sources","period":"week"}') {
				public function __construct(private string $content) {}
				public function getStatusCode(): int { return 200; }
				public function getBody(): string { return json_encode(['message' => ['content' => $this->content]]); }
			};
		}
	};
	$store = new Store();
	$config = new class implements \OCP\IConfig {
		public string $model = '';
		public string $reportModel = '';
		public function getAppValue(string $app, string $key, string $default = ''): string {
			verify($app === 'callcrm' && in_array($key, ['assistant_ollama_model', 'assistant_ollama_report_model'], true), 'Le paramètre est propre à Call CRM.');
			return $key === 'assistant_ollama_model' ? $this->model : $this->reportModel;
		}
	};
	$assistant = new Assistant($store, new class implements \OCP\IUserManager {}, $http, $config);
	$request = new class implements \OCP\IRequest {
		public array $fields = ['question' => 'مصادر الزبائن هذا الأسبوع؟'];
		public function getParam(string $key, mixed $default = null): mixed { return $this->fields[$key] ?? $default; }
	};
	$noAccess = new Access('none', []);
	verify((new AssistantController($request, $noAccess, $assistant))->ask()->status === 403, 'Le compte sans accès au CRM est refusé.');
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
	$request->fields = ['question'=>'Pourquoi mon import Google Sheets a donné zéro hier ?'];
	verify((new AssistantController($request, $scope, $assistant))->ask()->status === 403, 'Le droit IA seul ne donne pas accès au journal des imports.');
	$auditor = new Access('superviseur', ['audit', 'report', 'ai_assistant']);
	$res = (new AssistantController($request, $auditor, $assistant))->ask();
	verify($res->status === 200 && $http->calls === 1 && $store->queries[3] === ['google', 51, 0],
		'La question import et sa période sont reconnues sans faire appel à Ollama.');
	verify($res->data['rows'][0][2] === 'Feuille B' && $res->data['rows'][0][6] === 0 &&
		str_contains($res->data['summary'], 'date de reprise'), 'Le diagnostic explique pourquoi zéro ligne a été créée.');
	verify(Assistant::localImportPlan('استيراد البارح')['period'] === 'yesterday', 'Les demandes d’import en darija sont reconnues.');
	$request->fields = ['question'=>'Rapport des imports du 2026-12-07 au 2026-12-08'];
	$res = (new AssistantController($request, $auditor, $assistant))->ask();
	verify($res->data['range']['from'] === '2026-12-07' && $res->data['range']['to'] === '2026-12-08',
		'Les bornes explicites dans la question sont appliquées par le CRM.');
	verify(Assistant::localImportPlan('Lance un import Google Sheets') === null, 'Une demande d’action ne devient pas un rapport local.');
	$legacy = ImportReport::decode(['id'=>3,'created_at'=>1,'user_id'=>'alice','action'=>'import','detail'=>'12 importé(s), 3 doublon(s)']);
	verify($legacy['legacy'] && $legacy['counts'] === ['created'=>12,'duplicates'=>3], 'Les compteurs anciens disponibles sont conservés.');
	\OCP\Server::$services = [
		\OCA\CallCrm\Service\Wa::class => new \OCA\CallCrm\Service\Wa(),
		\OCA\CallCrm\Service\ClientActivity::class => new \OCA\CallCrm\Service\ClientActivity(),
		\OCA\CallCrm\Service\WaChatbot::class => new \OCA\CallCrm\Service\WaChatbot(),
	];
	$crmReader = new Access('superviseur', ['view', 'ai_assistant', 'report', 'audit']);
	$controller = new AssistantController($request, $crmReader, $assistant);
	$request->fields = ['question' => 'Kifach demander les documents ?'];
	$res = $controller->ask();
	verify($res->status === 200 && $res->data['report'] === 'guide' && count($res->data['guide']) === 4 && count($res->data['topics']) === 3 &&
		$res->data['destination'] === 'dossiers' && $http->calls === 1, 'La procédure en darija est résolue localement avec les étapes vérifiées.');
	$request->fields = ['report'=>'guide', 'query'=>'assign'];
	verify($controller->ask()->status === 403, 'La procédure d’attribution exige le droit correspondant.');
	$request->fields = ['question' => 'Comment répartir les prospects non attribués ?'];
	verify($controller->ask()->status === 403 && $http->calls === 1, 'Une question sur une procédure interdite est refusée sans Ollama.');
	$request->fields = ['question' => 'Comment réserver un billet d’avion ?'];
	$res = $controller->ask();
	verify($res->status === 200 && !isset($res->data['guide']) && str_contains($res->data['summary'], 'pas de fiche exacte') && $http->calls === 1,
		'Hors du logiciel, aucune fiche n’est affirmée et Ollama n’est pas interrogé.');
	$picker = new class implements IClientService {
		public string $pick = 'team_presence';
		public function newClient(): self { return $this; }
		public function post(string $url, array $options): object {
			$data = json_decode($options['body'], true, flags: JSON_THROW_ON_ERROR);
			verify(in_array('team_presence', $data['format']['properties']['guide']['enum'], true) && !in_array('assign', $data['format']['properties']['guide']['enum'], true),
				'Ollama ne choisit que parmi les fiches proches et permises.');
			return new class($this->pick) {
				public function __construct(private string $pick) {}
				public function getStatusCode(): int { return 200; }
				public function getBody(): string { return json_encode(['message' => ['content' => json_encode(['guide' => $this->pick])]]); }
			};
		}
	};
	$helper = new AssistantController($request, $crmReader, new Assistant($store, new class implements \OCP\IUserManager {}, $picker, $config));
	$request->fields = ['question' => 'Comment savoir qui est en pause ?'];
	$res = $helper->ask();
	verify($res->data['destination'] === 'commerciaux' && count($res->data['guide']) > 1, 'Ollama départage, la fiche vérifiée est affichée.');
	$picker->pick = 'assign';
	verify(!isset($helper->ask()->data['guide']), 'Un choix hors de la liste est ignoré.');
	foreach (['Stock du Coral', 'Combien de WhatsApp non lus ?', 'Je veux voir les dépenses', 'Pourquoi mon import a donné zéro ?', 'Mon agenda'] as $figures) {
		verify(!AssistantHelp::isHow($figures), 'Une demande de chiffres reste un rapport : ' . $figures);
	}
	// Chaque fiche ouvre un écran qui existe et utilise un droit connu.
	$screens = file_get_contents(__DIR__ . '/../callcrm/js/app.js');
	$rights = file_get_contents(__DIR__ . '/../callcrm/lib/Service/Access.php');
	foreach (json_decode(file_get_contents(__DIR__ . '/../callcrm/lib/Service/assistant_guides.json'), true, flags: JSON_THROW_ON_ERROR) as $key => $guide) {
		verify($guide['title'] !== '' && count($guide['steps']) > 1 && $guide['terms'] !== [], 'Fiche incomplète : ' . $key);
		verify($guide['page'] === '' || preg_match("/k\\s*===?\\s*'" . preg_quote($guide['page'], '/') . "'/", $screens) === 1, 'Écran inconnu : ' . $key);
		verify($guide['right'][0] === '@' || str_contains($rights, "'" . $guide['right'] . "'"), 'Droit inconnu : ' . $key);
	}
	$request->fields = ['question' => 'Combien de WhatsApp non lus ?'];
	$res = $controller->ask();
	verify($res->data['rows'] === [['Messages non lus', 9], ['Conversations ouvertes', 3]], 'Les compteurs WhatsApp suivent le périmètre utilisateur.');
	$request->fields = ['question'=>'Stock du Coral'];
	$res = $controller->ask();
	verify($res->data['rows'] === [['CORAL', 'TWISTER CORAL', 'Disponible', 13200.0, 'https://csmtaksit.dz/coral']],
		'Le catalogue publié fournit la disponibilité et la mensualité, sans prix d’achat ni quantité.');
	$request->fields = ['question'=>'Mon agenda'];
	verify($controller->ask()->data['rows'] === [['Aujourd’hui',4],['Demain',2],['En retard',1]], 'La synthèse repose sur les compteurs de l’agenda.');
	$request->fields = ['question'=>'Et hier ?', 'previous_report'=>'imports', 'import_type'=>'google'];
	$res = $controller->ask();
	verify($res->data['report'] === 'imports' && $res->data['import_type'] === 'google' && $http->calls === 1, 'Le suivi reprend le rapport et le type avec une autre période.');
	$request->fields = ['question'=>'Statut du client Karim Test'];
	verify($controller->ask()->data['ids'] === [7] && $http->calls === 1, 'Une recherche client explicite ne transmet pas le nom à Ollama.');
	foreach (['admin', 'superviseur', 'commercial', 'lecture'] as $role) {
		$request->fields = ['report'=>'guide'];
		$user = new AssistantController($request, new Access($role, []), $assistant);
		verify($user->ask()->status === 200, 'L’aide est ouverte au profil CRM ' . $role);
		$request->fields = ['report'=>'imports'];
		verify($user->ask()->status === 403, 'Le journal des imports exige le droit d’audit pour ' . $role);
		$request->fields = ['report'=>'agents'];
		verify($user->ask()->status === 403, 'Le rapport d’appels exige le droit Rapport pour ' . $role);
	}
	$request->fields = ['report'=>'client', 'query'=>'Karim'];
	$res = (new AssistantController($request, new Access('commercial', ['mask']), $assistant))->ask();
	verify($res->status === 200 && !$res->data['can_export'] &&
		$store->queries[array_key_last($store->queries)] === ['commercial-test', ['assistant_client'=>'Karim', 'nophone'=>true]],
		'Le commercial utilise son périmètre, le masquage et ses droits d’export.');
	$request->fields = ['report'=>'catalog'];
	verify((new AssistantController($request, new Access('commercial', []), $assistant))->ask()->status === 200,
		'Le commercial peut rechercher un produit publié.');
	verify((new AssistantController($request, new Access('lecture', []), $assistant))->ask()->status === 403,
		'Le profil lecture garde la même restriction que l’écran Produits.');
	$range = ['start'=>200000, 'end'=>286400];
	$previous = AssistantAnalysis::previousRange('sources', $range, 201800);
	verify($previous['start'] === 200000 - 604800 && $previous['end'] === 201800 - 604800, 'Une journée en cours est comparée au même jour de la semaine précédente, même temps écoulé.');
	$analysis = AssistantAnalysis::build('activity', ['rows'=>[['Prospects', 12], ['Traités', 7], ['Appels', 10]]],
		['rows'=>[['Prospects', 0], ['Traités', 5], ['Appels', 20]]], $previous);
	verify(!str_contains($analysis['facts'][1], '%') && str_contains($analysis['facts'][2], '−50,0 %'), 'Pas de pourcentage lorsque la référence vaut zéro.');
	verify(str_contains($analysis['actions'][0], 'nouveaux dossiers sans premier appel'), 'L’orientation répond à la baisse des appels et à la hausse des prospects.');
	$request->fields = ['question'=>'Analyse mes sources cette semaine'];
	$res = $controller->ask();
	verify($res->data['report'] === 'sources' && !empty($res->data['analysis']['facts']) && $http->calls === 1,
		'La demande d’analyse reconnue lance le rapport et la comparaison localement.');
	$request->fields = ['question'=>'Et ton avis ?', 'previous_report'=>'sources', 'previous_from'=>'2026-12-07', 'previous_to'=>'2026-12-08'];
	$res = $controller->ask();
	verify($res->data['range']['from'] === '2026-12-07' && $res->data['range']['to'] === '2026-12-08' &&
		!empty($res->data['analysis']['actions']) && $http->calls === 1, 'Une demande d’avis reprend le rapport et la période affichés.');
	$request->fields = ['report'=>'activity', 'analyse'=>true];
	verify((new AssistantController($request, new Access('commercial', []), $assistant))->ask()->status === 403,
		'L’analyse ne permet pas de contourner le droit du rapport.');
	$http->expectedModel = 'modele-rapports';
	$config->reportModel = ' modele-rapports ';
	verify($assistant->chooseCustom('مصادر الزبائن هذا الأسبوع؟') === null, 'Les réglages de rapport utilisent leur propre modèle et une réponse inconnue est refusée.');
	$config->model = ' qwen3:4b ';
	$http->expectedModel = 'qwen3:4b';
	verify($assistant->interpret('مصادر الزبائن هذا الأسبوع؟')['report'] === 'sources' && $http->calls === 3,
		'Le modèle configuré est utilisé pour interpréter les questions.');
	$calls = $http->calls;
	foreach ([
		['Taux de contact par commercial ce mois', ['calls_contact_rate'], 'user', ''],
		['Appels perdus par heure la semaine dernière', ['in_lost'], 'hour', ''],
		['Appels reçus par commercial hier', ['phone_in'], 'user', ''],
		['Nouveaux prospects par source et par semaine', ['dossiers_n'], 'source', 'week'],
		['Qui a fait le plus d’intéressés ce mois ?', ['calls_interested'], 'user', ''],
		['Évolution des SMS envoyés ce mois', ['sms_n'], 'day', ''],
		['مكالمات ضائعة هذا الأسبوع', ['in_lost'], '', ''],
	] as [$text, $measures, $x, $series]) {
		$plan = AssistantCustom::plan($text);
		verify($plan === ['measures'=>$measures, 'x'=>$x, 'series'=>$series], 'Réglage du rapport : ' . $text);
		Analytics::validate($plan, 1797177600);
	}
	foreach (['Combien de prospects intéressés sans rappel ?', 'Ventes TAKSIT par commercial', 'Rapport des imports', 'Mon agenda'] as $text) {
		verify(AssistantCustom::plan($text) === null, 'Pas un rapport à la demande : ' . $text);
	}
	foreach (['Rapport d’activité d’hier', 'Fais-moi le rapport du mois dernier', 'Rapport du 01/12 au 10/12', 'تقرير اليوم'] as $text) verify(AssistantCustom::full($text), $text);
	foreach (['Rapport de stock', 'Rapport des sources', 'Qui reçoit le rapport du jour ?', 'Envoyer le rapport du jour'] as $text) verify(!AssistantCustom::full($text), $text);
	$visible = array_keys(array_filter(Analytics::MEASURES, static fn(array $item): bool => $item[0][0] !== '_'));
	$described = array_keys(AssistantCustom::metrics()['measures']);
	sort($visible); sort($described);
	verify($visible === $described, 'Chaque mesure est expliquée.');
	$today = new \DateTimeImmutable('2026-12-16');
	verify(AssistantCustom::dates('en novembre', $today) === ['2026-11-01', '2026-11-30']
		&& AssistantCustom::dates('depuis le 5/12', $today) === ['2026-12-05', '2026-12-16']
		&& AssistantCustom::dates('le 31/12', $today) === ['2025-12-31', '2025-12-31']
		&& AssistantCustom::dates('32/13', $today) === null, 'Dates écrites dans la question.');
	$engine = new class extends Analytics {
		public function __construct() {}
		public function rows(string $ds, int $from, int $to): array {
			$row = static fn(int $at, string $wilaya, bool $reached = true): array => ['at'=>$at, 'user'=>'', 'wilaya'=>$wilaya, 'result'=>'x', 'f'=>['reached'=>$reached, 'interested'=>false, 'qualified'=>false]];
			return array_values(array_filter([...array_fill(0, 6, $row(1796690000, 'Alger')), ...array_fill(0, 4, $row(1796690000, 'Oran', false)),
				...array_fill(0, 2, $row(1796690000 - 604800, 'Alger')), ...array_fill(0, 5, $row(1796690000 - 604800, 'Oran'))], static fn(array $item): bool => $item['at'] >= $from && $item['at'] < $to));
		}
	};
	\OCP\Server::$services[Analytics::class] = $engine;
	$day = ['from'=>'2026-12-08', 'to'=>'2026-12-08', 'start'=>1796684400, 'end'=>1796770800];
	$admin = new Access('admin', ['analytics', 'export']);
	$result = $assistant->custom($admin, ['measures'=>['calls_n'], 'x'=>'wilaya', 'series'=>''], $day, '', true, 1797177600);
	$facts = implode(' ', $result['analysis']['facts']);
	verify(str_contains($facts, '10, contre 7 avant (+3, +42,9 %)') && str_contains($facts, 'La hausse vient surtout de : Alger (+4). À l’inverse : Oran (−1).')
		&& str_contains($result['analysis']['reference'], '2026-12-01 au 2026-12-01'), 'L’explication compare avec le même jour de la semaine précédente et montre d’où vient la hausse : ' . $facts);
	$result = $assistant->custom($admin, ['measures'=>['calls_contact_rate'], 'x'=>'', 'series'=>''], $day, '', false, 1797177600);
	verify(str_contains(AssistantCustom::explain($result, null, null)['facts'][0], '60 %, soit 6 (clients joints) sur 10'), 'Le taux montre son calcul.');
	$result = $assistant->custom($admin, ['measures'=>['calls_n'], 'x'=>'', 'series'=>''], $day, 'Appels saisis à Oran', false, 1797177600);
	verify($result['rows'][0][1] === 4 && str_ends_with($result['title'], '· Oran'), 'La wilaya citée filtre le rapport.');
	$result = $assistant->custom($admin, ['measures'=>['calls_contact_rate'], 'x'=>'wilaya', 'series'=>''], $day, '', true, 1797177600);
	verify($result['columns'] === ['Wilaya', 'Taux de contact', 'Appels saisis (dossiers traités)'] && $result['custom']['measures'] === ['calls_contact_rate']
		&& !str_contains(implode(' ', $result['analysis']['facts']), 'Plus haut'), 'Un taux s’affiche avec son volume ; aucun classement sous 20 cas : ' . implode(', ', $result['columns']));
	$request->fields = ['question'=>'Résultats saisis par wilaya hier'];
	$res = (new AssistantController($request, $admin, $assistant))->ask();
	verify($res->status === 200 && $res->data['report'] === 'custom' && $res->data['custom']['x'] === 'wilaya', 'La question lance le rapport à la demande.');
	$request->fields = ['question'=>'Explique-moi ces chiffres', 'previous_report'=>'custom', 'custom'=>$res->data['custom'], 'previous_from'=>'2026-12-08', 'previous_to'=>'2026-12-08'];
	$res = (new AssistantController($request, $admin, $assistant))->ask();
	verify($res->data['range']['from'] === '2026-12-08' && !empty($res->data['analysis']['about']), 'L’explication porte sur le rapport affiché.');
	$request->fields = ['report'=>'custom', 'custom'=>['measures'=>['DROP TABLE']]];
	verify((new AssistantController($request, $admin, $assistant))->ask()->status === 400, 'Une mesure inconnue est refusée.');
	verify((new AssistantController($request, new Access('commercial', []), $assistant))->ask()->status === 403, 'Le rapport à la demande exige le droit Mes analyses.');
	$request->fields = ['question'=>'C’est quoi le taux de contact ?'];
	$res = (new AssistantController($request, $admin, $assistant))->ask();
	verify($res->data['report'] === 'custom' && str_contains($res->data['analysis']['about'][0], 'Clients joints divisés'), 'La définition est donnée avec le chiffre.');
	$res = (new AssistantController($request, new Access('commercial', []), $assistant))->ask();
	verify($res->data['report'] === 'guide' && str_contains($res->data['summary'], 'Clients joints divisés'), 'Sans le droit, la définition seule est donnée.');
	$request->fields = ['report'=>'full'];
	verify((new AssistantController($request, new Access('commercial', []), $assistant))->ask()->status === 403, 'Le rapport complet exige le droit Rapport.');
	verify($http->calls === $calls, 'Aucun de ces rapports n’a besoin d’Ollama.');
	$request->fields = ['question'=>$http->question = 'chkoun li ja men b3id ?'];
	$http->replies = [['qwen3:4b', '{"report":"sources","period":"yesterday"}'], ['modele-rapports', '{"measure":"calls_n","by":"wilaya","then_by":"none"}']];
	$res = (new AssistantController($request, $admin, $assistant))->ask();
	verify($res->data['report'] === 'custom' && $res->data['custom']['x'] === 'wilaya' && $http->replies === [], 'Le modèle des rapports précise un rapport général.');
	echo "callcrm: assistant checks passed\n";
}
