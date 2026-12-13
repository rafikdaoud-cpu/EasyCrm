<?php
namespace OCA\CallCrm\Controller;
use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\Access;
use OCA\CallCrm\Service\ClientActivity;
use OCA\CallCrm\Service\Lookup;
use OCA\CallCrm\Service\ImportReport;
use OCA\CallCrm\Service\Store;
use OCA\CallCrm\Service\Wa;
use OCA\CallCrm\Service\WaChatbot;
use OCA\CallCrm\Service\WaLearning;
use OCA\CallCrm\Service\WaInsights;
use OCA\CallCrm\Service\WaSurvey;
use OCP\Server;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\DataDownloadResponse;
use OCP\AppFramework\Http\StreamResponse;
use OCP\Files\IRootFolder;
use OCP\Http\Client\IClientService;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IUserManager;
/**
 * WhatsApp dans le CRM.
 * Entrées publiques (inbound, status) : appelées par le service wa-nextcloud, protégées par un secret partagé (wa_secret).
 * Envoi : le CRM demande au service local (wa_service, 127.0.0.1) d'envoyer ; le jeton Meta ne quitte jamais le service.
 */
class WaController extends Controller {
	public function __construct(IRequest $r, private Access $a, private Store $s, private Wa $wa, private IGroupManager $gm, private IUserManager $um,
		private IRootFolder $root, private IClientService $http) {
		parent::__construct(Application::APP_ID, $r);
	}
	private function err(string $m, int $c = Http::STATUS_BAD_REQUEST): JSONResponse { return new JSONResponse(['error' => $m], $c); }
	private function deny(): JSONResponse { return $this->err('Accès refusé', Http::STATUS_FORBIDDEN); }
	private function canReply(): bool { return in_array($this->a->role(), ['admin', 'superviseur', 'commercial'], true); }
	private function canAssign(): bool { return in_array($this->a->role(), ['admin', 'superviseur'], true); }
	/** null = voit tout ; sinon uid du commercial (ne voit que ses conversations) */
	private function scope(): ?string { return $this->a->can('all') ? null : $this->a->uid(); }
	private ?array $memoCom = null;
	private function commerciaux(): array {
		if ($this->memoCom !== null) { return $this->memoCom; }
		$g = $this->gm->get(Access::groups()['commercial']);
		return $this->memoCom = $g ? array_values(array_map(fn($u) => $u->getUID(), $g->getUsers())) : [];
	}
	private function name(?string $uid): string { return $uid ? ($this->um->getDisplayName($uid) ?: $uid) : ''; }
	/** Conversation si l'utilisateur a le droit de la voir */
	private function visible(int $id): ?array {
		$c = $this->wa->conv($id);
		if (!$c) { return null; }
		$sc = $this->scope();
		return ($sc === null ? \OCA\CallCrm\Service\TeamScope::canSee($c['owner']) : $c['owner']===$sc) ? $c : null;
	}
	private function out(array $c): array {
		$linked = $c['linked'] && ($this->scope()===null
			? \OCA\CallCrm\Service\TeamScope::canSee($c['p_assigned'] ?? null)
			: ($c['p_assigned'] ?? null)===$this->a->uid());
		return ['id' => (int)$c['id'], 'wa_id' => $c['wa_id'], 'bsuid' => $c['bsuid'] ?? null, 'username' => Wa::isBsuid((string)$c['wa_id']), 'phone' => $c['phone'], 'name' => $c['name'], 'prospect_id' => $linked ? (int)$c['prospect_id'] : null,
			'prospect_name' => $linked ? trim(($c['p_lastname'] ?? '') . ' ' . ($c['p_firstname'] ?? '')) : null, 'prospect_status' => $linked ? $c['p_status'] : null,
			'owner' => $c['owner'], 'owner_name' => $this->name($c['owner']), 'status' => $c['status'], 'unread' => (int)$c['unread'],
			'last_msg_at' => (int)$c['last_msg_at'], 'last_in_at' => (int)$c['last_in_at'], 'preview' => $c['last_preview'],
			'window_open' => $c['window_open'], 'window_ends' => $c['window_ends']];
	}
	private function secretOk(): bool {
		$want = $this->wa->conf('wa_secret');
		$got = (string)$this->request->getHeader('X-CRM-Secret');
		return strlen($want) >= 24 && $got !== '' && hash_equals($want, $got);
	}

	private function routeByExtension(array $event): ?array {
		if (($event['direction'] ?? 'in') !== 'in' || ($event['type'] ?? 'text') !== 'text' || !is_string($event['text'] ?? null)) return null;
		$extension = trim($event['text']);
		if (!preg_match('/^\d{1,10}$/D',$extension)) return null;
		$settings = \OCP\Server::get(\OCA\CallCrm\Service\YeastarSettings::class)->settings();
		foreach ($settings['extensions'] as $mapping) {
			if ($mapping['extension'] !== $extension) continue;
			$uid = $mapping['uid'];
			$groups = [Access::groups()['commercial']];
			foreach (Access::customProfiles() as $profile) if ($profile['base']==='commercial') $groups[]=$profile['group'];
			$user = $this->um->get($uid);
			if (!$user || !$user->isEnabled()) return null;
			foreach ($groups as $group) {
				if ($this->gm->isInGroup($uid,$group)) return ['uid'=>$uid,'extension'=>$extension];
			}
		}
		return null;
	}

	// ---------- appels du service WhatsApp ----------
	#[PublicPage]
	#[NoCSRFRequired]
	public function inbound(): JSONResponse {
		if (!$this->secretOk()) { return $this->deny(); }
		$ev = $this->request->getParams();
		$route = $this->routeByExtension($ev);
		try { $r = $this->wa->record($ev, $route); } catch (\InvalidArgumentException $e) { return $this->err($e->getMessage()); }
		$c = null;
		$survey = null;
		$next = null;
		$data = ['ok'=>true, 'routed'=>$route !== null, 'recent_reply'=>false] + $r;
		if ($r['created'] && ($ev['direction'] ?? 'in') === 'in') {
			$c = $this->wa->conv($r['conv']);
			$this->s->audit(null, 'wa_in', $c && $c['linked'] ? (int)$c['prospect_id'] : null, ($c['wa_id'] ?? '') . ' → ' . ($c && $c['owner'] ? $c['owner'] : 'file d’attente'));
			$now = time();
			$type = (string)($ev['type'] ?? 'text');
			if ($c && $type === 'text') {
				$survey = Server::get(WaSurvey::class);
				$next = $survey->answer((int)$c['id'], (string)($ev['text'] ?? ''), $now);
			}
			$data['recent_reply'] = !empty($c['last_out_at']) && (int)$c['last_out_at'] > $now - Wa::WINDOW;
			if ($c && !$route && $next === null && ($ev['chatbot'] ?? false) === true) {
				$at = (int)($ev['ts'] ?? 0);
				if ($at <= 0 || $at > $now + 300) $at = $now;
				$data['stale_inbound'] = (int)$c['last_in_at'] > $at;
				$fresh = !$data['stale_inbound'] && $at <= $now && $at > $now - Wa::WINDOW
					&& trim((string)($ev['text'] ?? '')) !== '';
				$data += $this->wa->chatbotControl((int)$c['id'], $at, $fresh && $type === 'text', $now, $fresh && $type === 'interactive');
			}
			if ($c && $c['owner']) {
				$who = ($c['linked'] ? trim(($c['p_firstname'] ?? '') . ' ' . ($c['p_lastname'] ?? '')) : '') ?: ((string)($c['name'] ?? '') ?: (string)($c['wa_id'] ?? ''));
				\OCA\CallCrm\Service\ClientNotify::send((string)$c['owner'], 'client_message', 'wa', (string)$c['id'],
					['name' => $who, 'kind' => $type, 'text' => mb_substr(trim((string)($ev['text'] ?? '')), 0, 120),
						'waiting_minutes' => $data['waiting_minutes'] ?? 0]);
			}
		}
		if ($next !== null) {
			$survey->deliver((string)$c['wa_id'], $next);
			return new JSONResponse(['ok' => true, 'survey' => true, 'routed' => false] + $r);
		}
		if (isset($data['human_reply']) && !$data['stale_inbound']) {
			if (!$data['human_reply'] || $data['after_hours_handoff'] || ($ev['chatbot_requested'] ?? false) === true) {
				$data['chatbot'] = Server::get(WaChatbot::class)->publishedConfig(true);
				$data['chatbot']['learning_enabled'] = true;
				$learning = Server::get(WaLearning::class);
				$data['chatbot']['learning_collect'] = $learning->collection();
				$data['chatbot']['aliases'] = $learning->aliases();
				$data['chatbot']['dictionary'] = $learning->dictionary();
				$data['chatbot']['answers'] = $learning->botAnswers();
			}
		}
		return new JSONResponse($data);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	public function resumePending(int $conv, int $msg, string $mode = ''): JSONResponse {
		if (!$this->secretOk()) { return $this->deny(); }
		return new JSONResponse(['pending' => $this->wa->resumePending($conv, $msg, time(), $mode === 'after_hours')]);
	}

	/**
	 * Réponses du chatbot (produit, modèle, wilaya) : la fiche prospect est créée ou complétée, et une fiche
	 * sans commercial va au commercial le moins chargé de l'équipe du produit, qui est prévenu.
	 */
	#[PublicPage]
	#[NoCSRFRequired]
	public function bot(): JSONResponse {
		if (!$this->secretOk()) { return $this->deny(); }
		$key = Wa::waId((string)$this->request->getParam('wa_id', ''));
		$row = $key !== '' ? $this->wa->convByWaId($key) : null;
		$c = $row ? $this->wa->conv((int)$row['id']) : null;
		if (!$c) { return $this->err('Conversation inconnue', Http::STATUS_NOT_FOUND); }
		$cat = (string)$this->request->getParam('category', '');
		if (!in_array($cat, Lookup::CATEGORIES, true)) { $cat = ''; }
		$wilaya = Lookup::wilaya(mb_substr(trim((string)$this->request->getParam('wilaya', '')), 0, 80));
		$model = mb_substr(trim((string)$this->request->getParam('model', '')), 0, 120);
		$pid = $c['linked'] ? (int)$c['prospect_id'] : 0;
		if (!$pid) {
			$phone = Wa::localPhone((string)$c['wa_id']);
			if (!$phone) { return new JSONResponse(['ok' => true, 'prospect' => null]); } // numéro étranger : fiche à créer à la main
			if ($ex = $this->s->prospectByPhone($phone)) {
				$pid = (int)$ex['id'];
			} else {
				$pid = $this->s->insert('callcrm_prospects', ['source' => 'whatsapp', 'lastname' => mb_substr(trim((string)$c['name']) ?: 'Client WhatsApp ' . $phone, 0, 255),
					'firstname' => '', 'email' => '', 'phone' => $phone, 'c1' => '', 'c2' => $cat, 'c5' => $wilaya, 'status' => 'nouveau',
					'created_at' => time(), 'assigned_to' => null, 'last_note' => 'Fiche créée par le chatbot WhatsApp']);
				$this->s->audit(null, 'wa_prospect', $pid, $phone . ' (chatbot)');
			}
			$this->wa->updateConv((int)$c['id'], ['prospect_id' => $pid]);
		}
		$p = $this->s->get($pid);
		if (!$p) { return $this->err('Fiche introuvable', Http::STATUS_NOT_FOUND); }
		$upd = [];
		if ($cat !== '' && trim((string)$p['c2']) === '') { $upd['c2'] = $cat; }
		if ($wilaya !== '' && trim((string)$p['c5']) === '') { $upd['c5'] = $wilaya; }
		$pq = $this->request->getParam('prequal');
		$refused = false;
		if (is_array($pq)) {
			[$more, $pqNote, $refused] = self::prequal($pq, $p, (string)($c['name'] ?? ''));
			$upd = $more + $upd;
		}
		$routed = null;
		$category = $cat !== '' ? $cat : (string)$p['c2'];
		// Non éligible d'après ses réponses : pas d'attribution à un commercial (la fiche reste visible, classée « Non éligible »).
		if (!$refused && empty($p['assigned_to']) && empty($c['routed_to']) && $category !== '') {
			$gid = Access::cats()[$category] ?? null;
			$group = $gid ? $this->gm->get($gid) : null;
			$com = $this->commerciaux();
			$members = $group ? array_values(array_filter(array_map(fn($u) => $u->getUID(), array_values($group->getUsers())),
				fn($u) => in_array($u, $com, true) && ($this->um->get($u)?->isEnabled() ?? false))) : [];
			$routed = $this->wa->leastBusy($members);
			if ($routed) { $upd['assigned_to'] = $routed; }
		}
		if ($upd) { $this->s->update($pid, $upd, 'chatbot'); }
		if (!empty($pqNote)) { $this->s->addClientNote($pid, 'chatbot', $pqNote); }
		$said = array_filter(['produit' => $cat, 'modèle' => $model, 'wilaya' => $wilaya]);
		if ($said) {
			$this->s->addClientNote($pid, 'chatbot', 'WhatsApp (chatbot) : ' . implode(', ', array_map(fn($k, $v) => $k . ' ' . $v, array_keys($said), $said)));
		}
		if ($routed) {
			$this->s->audit(null, 'wa_bot_route', $pid, ($c['wa_id'] ?? '') . ' → ' . $routed . ' (' . $category . ')');
			$this->s->addClientNote($pid, 'chatbot', 'Attribuée automatiquement par le robot WhatsApp à ' . $this->name($routed) . ' (' . $category . ').');
			try {
				$m = Server::get(\OCP\Notification\IManager::class);
				$n = $m->createNotification();
				$n->setApp('callcrm')->setUser($routed)->setDateTime(new \DateTime())->setObject('prospect', (string)$pid)
					->setSubject('wa_routed', ['name' => trim(($p['firstname'] ?? '') . ' ' . ($p['lastname'] ?? '')), 'category' => $category]);
				$m->notify($n);
			} catch (\Throwable $e) {}
		}
		return new JSONResponse(['ok' => true, 'prospect' => $pid, 'routed' => $routed]);
	}

	/** Clé d'un champ de fiche d'après son libellé (champs personnalisés réglés par l'admin), ou '' s'il n'existe pas. */
	private static function fieldKey(string ...$labels): string {
		$want = array_map(fn($l) => mb_strtolower(Lookup::latin($l)), $labels);
		foreach (\OCA\CallCrm\Service\Fields::all() as $f) {
			if (in_array(mb_strtolower(Lookup::latin((string)$f['label'])), $want, true)) { return (string)$f['key']; }
		}
		return '';
	}

	/**
	 * Réponses de pré-qualification du robot → champs de la fiche (sans écraser ce qu'un conseiller a déjà saisi) ;
	 * en fin de parcours, une note récapitulative ; refus (revenu, âge) : statut « Non éligible » si la fiche est encore « Nouveau ».
	 * @return array{0: array, 1: string, 2: bool}
	 */
	public static function prequal(array $pq, array $p, string $profile = ''): array {
		$upd = [];
		$name = mb_substr(trim((string)($pq['name'] ?? '')), 0, 120);
		// Le nom déclaré remplace le nom du profil WhatsApp, jamais un nom saisi par un conseiller.
		$current = trim((string)$p['lastname']);
		if ($name !== '' && ($current === '' || str_starts_with($current, 'Client WhatsApp') || $current === trim($profile))) {
			$upd['lastname'] = $name;
		}
		$email = trim((string)($pq['email'] ?? ''));
		if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL) && trim((string)$p['email']) === '') { $upd['email'] = mb_substr($email, 0, 255); }
		$jobs = ['public' => 'Salarié', 'private' => 'Salarié', 'military' => 'Militaire', 'retired' => 'Retraité', 'self' => 'Profession libre'];
		$job = (string)($pq['job'] ?? '');
		if (isset($jobs[$job]) && trim((string)$p['c3']) === '') { $upd['c3'] = $jobs[$job]; }
		$income = isset($pq['income']) && is_numeric($pq['income']) ? (int)$pq['income'] : null;
		if ($income !== null && trim((string)$p['c4']) === '') { $upd['c4'] = number_format($income, 0, ',', ' '); }
		$extra = json_decode((string)($p['extra'] ?? ''), true) ?: [];
		$before = $extra;
		$account = ['ccp' => 'حساب بريد جاري - CCP', 'public_bank' => 'حساب بنكي', 'private_bank' => 'حساب بنكي'][(string)($pq['bank'] ?? '')] ?? '';
		$contract = ['cdi' => 'CDI', 'cdd' => 'CDD', 'other' => 'Autre'][(string)($pq['contract'] ?? '')] ?? '';
		$charges = ($pq['loan'] ?? '') === 'no' ? 0 : (isset($pq['loan_amount']) && is_numeric($pq['loan_amount']) ? (int)$pq['loan_amount'] : null);
		foreach ([[self::fieldKey('Age', 'Âge'), isset($pq['age']) && is_numeric($pq['age']) ? (int)$pq['age'] : null],
				[self::fieldKey('Type de compte'), $account ?: null], [self::fieldKey('Type de contrat'), $contract ?: null],
				[self::fieldKey('Charges mensuelles en cours (DA)', 'Charges mensuelles en cours'), $charges]] as [$key, $value]) {
			if ($key !== '' && $value !== null && ($extra[$key] ?? '') === '') { $extra[$key] = $value; }
		}
		if ($extra !== $before) { $upd['extra'] = json_encode($extra, JSON_UNESCAPED_UNICODE); }
		$verdict = (string)($pq['verdict'] ?? '');
		$refused = in_array($verdict, ['income', 'age'], true);
		$note = '';
		if (!empty($pq['final'])) {
			$yes = ['yes' => 'oui', 'no' => 'non', 'unknown' => 'ne sait pas', 'depends' => 'selon le montant'];
			$parts = array_filter([
				$name !== '' ? 'nom ' . $name : '', isset($pq['age']) ? 'âge ' . (int)$pq['age'] . ' ans' : '', $email !== '' ? 'e-mail ' . $email : '',
				$job !== '' ? 'situation ' . (['none' => 'sans revenu fixe', 'public' => 'salarié public', 'private' => 'salarié privé'][$job] ?? mb_strtolower($jobs[$job] ?? $job)) : '',
				$contract !== '' ? 'contrat ' . $contract : '', $income !== null ? 'revenu ' . number_format($income, 0, ',', ' ') . ' DA' : '',
				isset($pq['loan']) ? 'crédit en cours ' . ($pq['loan'] === 'yes' ? 'oui' . ($charges ? ' (' . number_format($charges, 0, ',', ' ') . ' DA/mois)' : '') : 'non') : '',
				isset($pq['bank']) ? 'domiciliation ' . (['ccp' => 'CCP', 'public_bank' => 'banque publique', 'private_bank' => 'banque privée', 'no_account' => 'pas de compte'][$pq['bank']] ?? '') : '',
				isset($pq['statement']) ? 'relevé 6 mois ' . ($yes[$pq['statement']] ?? '') : '', isset($pq['down']) ? 'apport ' . ($yes[$pq['down']] ?? '') : '']);
			$result = ['income' => 'NON ÉLIGIBLE (revenu : sans revenu fixe ou moins de 25 000 DA)', 'age' => 'NON ÉLIGIBLE (moins de 19 ans)',
				'cdd' => 'CDD : à rappeler pour confirmer et étudier le dossier', 'self' => 'commerçant / profession libérale : à rappeler pour étudier le dossier', 'senior' => '70 ans ou plus : à rappeler pour traiter le dossier', 'debt' => 'crédits en cours au-delà de 30 % du revenu : à rappeler pour étudier le dossier', 'ok' => 'éligible à étudier'][$verdict] ?? '';
			$note = 'Pré-qualification WhatsApp : ' . implode(', ', $parts) . ($result !== '' ? '. Résultat : ' . $result . '.' : '.');
			if ($refused && ($p['status'] ?? '') === 'nouveau') { $upd['status'] = \OCA\CallCrm\Service\Statuses::ROBOT; }
		}
		return [$upd, $note, $refused];
	}

	#[PublicPage]
	#[NoCSRFRequired]
	public function status(): JSONResponse {
		if (!$this->secretOk()) { return $this->deny(); }
		$ok = $this->wa->setStatus((string)$this->request->getParam('wamid', ''), (string)$this->request->getParam('status', ''), (string)$this->request->getParam('error', ''));
		return new JSONResponse(['ok' => $ok]);
	}

	#[NoAdminRequired]
	public function products(): JSONResponse {
		if (!$this->canReply() || !$this->a->can('view')) return $this->deny();
		$manage = $this->request->getParam('manage')==='1';
		if ($manage && $this->a->role()!=='admin') return $this->deny();
		$stockDetails = $this->a->role() === 'admin' && ($manage || $this->request->getParam('stock_details') === '1');
		$chatbot = Server::get(WaChatbot::class);
		$listing = $chatbot->get()['listing'];
		$hidden = $chatbot->hiddenProducts();
		$photos = Server::get(\OCA\CallCrm\Service\ProductPhotos::class)->ids();
		$query = mb_substr(trim((string)$this->request->getParam('q','')),0,120);
		$family = mb_substr(trim((string)$this->request->getParam('family','')),0,120);
		$normalize = static function(string $value): string {
			$value = mb_strtolower($value);
			$ascii = iconv('UTF-8','ASCII//TRANSLIT',$value);
			return $ascii !== false && !str_contains($ascii,'?') ? strtolower($ascii) : $value;
		};
		$words = preg_split('/\s+/u',$normalize($query),-1,PREG_SPLIT_NO_EMPTY) ?: [];
		$rows = [];
		$prices = [];
		$families = [];
		foreach ($listing as $row) {
			$item = WaChatbot::publicProduct($row, $manage);
			if (!$item) continue;
			$id = WaChatbot::productId($item);
			$published = !isset($hidden[$id]);
			if (!$published && !$manage) continue;
			if (isset($photos[$id])) $item['photo'] = $id;
			if ($manage) $item += ['id'=>$id,'published'=>$published,'purchase_ht'=>$row['purchase_ht'] ?? '', 'sale_ttc'=>$row['sale_ttc'] ?? ''];
			if ($stockDetails) $item += ['stock_quantity'=>(string)($row['stock_quantity'] ?? '')];
			if ($manage) $item += ['stock_location'=>(string)($row['stock_location'] ?? '')];
			if ($item['family']!=='') $families[$item['family']] = true;
			if ($family!=='' && $item['family']!==$family) continue;
			$search = $normalize(implode(' ',[$item['reference'],$item['designation'],$item['brand'],$item['family']]));
			foreach ($words as $word) if (!str_contains($search,$word)) continue 2;
			$rows[] = $item;
			$prices[$id] = (float)($row['sale_ttc'] ?? 0);
		}
		$families = array_keys($families);
		natcasesort($families);
		$banks = $manage ? [] : \OCA\CallCrm\Service\BankLoan::all();
		$sort = (string)$this->request->getParam('sort','designation');
		$direction = $this->request->getParam('dir') === 'desc' ? -1 : 1;
		$textFields = ['reference','designation','brand','family','availability'];
		if ($manage) $textFields[] = 'stock_location';
		$numberFields = $manage ? ['purchase_ht','sale_ttc','m12','m24','m36','m48','m60','published'] : ['avg60'];
		if ($stockDetails) $numberFields[] = 'stock_quantity';
		$bankFields = array_combine(array_map(fn($b) => 'bank:' . $b['id'], $banks), $banks);
		if (!in_array($sort, [...$textFields,...$numberFields], true) && !isset($bankFields[$sort])) {
			$sort = 'designation';
			$direction = 1;
		}
		$numeric = in_array($sort, $numberFields, true) || isset($bankFields[$sort]);
		$monthly = static fn($item, $offers) => \OCA\CallCrm\Service\BankLoan::banks60(
			(float)($prices[WaChatbot::productId($item)] ?? 0), $offers
		);
		$availabilityLabels = ['in_stock'=>'Disponible','out_of_stock'=>'Indisponible','supplier'=>'Chez le fournisseur'];
		foreach ($rows as &$item) {
			$item['_sort'] = match (true) {
				$sort === 'avg60' => (static function(array $payments): ?float {
					$payments = array_filter($payments, static fn($value) => $value !== null);
					return $payments ? round(array_sum($payments) / count($payments), 2) : null;
				})($monthly($item, $banks)),
				isset($bankFields[$sort]) => $monthly($item, [$bankFields[$sort]])[$bankFields[$sort]['id']],
				$sort === 'availability' => $availabilityLabels[$item['availability']] ?? 'À confirmer',
				$sort === 'published' => (int)$item['published'],
				default => $item[$sort] !== '' ? $item[$sort] : null,
			};
		}
		unset($item);
		usort($rows, static function($a,$b) use ($numeric,$direction) {
			$left = $a['_sort'];
			$right = $b['_sort'];
			$missing = ($left === null) <=> ($right === null);
			$order = $missing ?: ($left === null ? 0 : $direction * ($numeric
				? ((float)$left <=> (float)$right) : strnatcasecmp($left,$right)));
			return $order ?: strnatcasecmp($a['designation'],$b['designation']) ?: strnatcasecmp($a['reference'],$b['reference']);
		});
		$offset = max(0,(int)$this->request->getParam('offset',0));
		$page = array_slice($rows,$offset,50);
		foreach ($page as &$item) {
			unset($item['_sort']);
			if ($banks) { $item['banks60'] = $monthly($item, $banks); }
		}
		unset($item);
		return new JSONResponse(['rows'=>$page,'total'=>count($rows),'families'=>array_values($families),'banks'=>array_map(fn($b)=>['id'=>$b['id'],'name'=>$b['name']],$banks)]);
	}

	#[NoAdminRequired]
	public function productPayment(): JSONResponse {
		if (!$this->canReply() || !$this->a->can('view') || $this->a->can('mask')) return $this->deny();
		try {
			$payment = Server::get(WaChatbot::class)->productPayment(
				(string)$this->request->getParam('key',''), (int)$this->request->getParam('months',0),
				$this->request->getParam('rate'), $this->request->getParam('down'));
			return new JSONResponse(['payment'=>$payment]);
		} catch (\InvalidArgumentException $error) {
			return $this->err($error->getMessage());
		}
	}

	#[NoAdminRequired]
	public function updateProductUrl(): JSONResponse {
		if ($this->a->role()!=='admin') return $this->deny();
		$id = (string)$this->request->getParam('id','');
		try {
			Server::get(WaChatbot::class)->updateProductUrl($id,(string)$this->request->getParam('url',''),$this->request->getParam('availability'));
		} catch (\InvalidArgumentException $error) {
			return $this->err($error->getMessage());
		}
		$this->s->audit($this->a->uid(),'product_url',null,$id);
		return new JSONResponse(['ok'=>true]);
	}

	#[NoAdminRequired]
	public function updateProductPrices(): JSONResponse {
		if ($this->a->role()!=='admin') return $this->deny();
		try {
			$count = Server::get(WaChatbot::class)->updatePrices((array)$this->request->getParam('ids',[]),
				$this->request->getParam('purchase_ht'), $this->request->getParam('sale_ttc'), $this->request->getParam('margin'));
		} catch (\InvalidArgumentException $error) {
			return $this->err($error->getMessage());
		}
		$this->s->audit($this->a->uid(),'product_prices',null,$count.' produit(s) mis à jour');
		return new JSONResponse(['count'=>$count]);
	}

	#[NoAdminRequired]
	public function setProductPublished(): JSONResponse {
		if ($this->a->role()!=='admin') return $this->deny();
		$id = (string)$this->request->getParam('id','');
		$published = $this->request->getParam('published');
		if (!preg_match('/^[a-f0-9]{48}$/D',$id) || !is_bool($published)) {
			return $this->err('Référence ou statut de publication invalide.');
		}
		$product = Server::get(WaChatbot::class)->setProductPublished($id,$published);
		if (!$product) return new JSONResponse(['error'=>'Ce produit ne figure plus dans le listing.'],404);
		$this->s->audit($this->a->uid(),'product_publication',null,
			$product['reference'].' · '.$product['designation'].' · '.($published?'publié':'masqué'));
		return new JSONResponse(['published'=>$published]);
	}

	/** Photo d'un produit du listing (mêmes droits que la liste des produits). */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function productPhoto(string $id): \OCP\AppFramework\Http\Response {
		if (!$this->canReply() || !$this->a->can('view')) return $this->deny();
		$file = Server::get(\OCA\CallCrm\Service\ProductPhotos::class)->get($id);
		if (!$file) return new JSONResponse(['error'=>'Photo introuvable.'], 404);
		$response = new \OCP\AppFramework\Http\FileDisplayResponse($file, 200, ['Content-Type'=>'image/jpeg']);
		$response->cacheFor(86400, false, true);
		return $response;
	}

	#[NoAdminRequired]
	public function importProducts(): JSONResponse {
		if ($this->a->role()!=='admin') return $this->deny();
		$rows = $this->request->getParam('listing');
		if (!is_array($rows) || !$rows) return $this->err('Le listing doit contenir au moins un produit avec mensualité.');
		$source = ImportReport::filename($this->request->getParam('source_name'));
		$replace = $this->request->getParam('mode') === 'replace';
		$confirmed = $this->request->getParam('confirmation', '') !== '';
		$chatbot = Server::get(WaChatbot::class);
		try {
			if ($replace) {
				$confirmation = $this->request->getParam('confirmation','');
				if (!is_string($confirmation) || ($confirmation !== '' && !preg_match('/^[a-f0-9]{64}$/D',$confirmation))) {
					return $this->err('Confirmation invalide. Relancez l’aperçu.');
				}
				$result = $chatbot->replaceListing($rows,$confirmation);
				if ($confirmation !== '') {
					ImportReport::record($this->s, $this->a->uid(), 'products_replace', ['status'=>'ok', 'source'=>$source,
						'counts'=>['read'=>count($rows), 'created'=>$result['added'], 'kept'=>$result['kept'], 'removed'=>$result['removed'],
							'ignored'=>count($result['skipped_rows']), 'total'=>$result['count']],
						'message'=>'Remplacement du catalogue' . ($result['skipped_rows'] ? ' · références ignorées sans désignation ou tarif.' : '.')]);
				}
				return new JSONResponse($result);
			}
			$result = $chatbot->mergeListing($rows,$this->request->getParam('update_prices') === true);
		} catch (\DomainException|\InvalidArgumentException $error) {
			if (!$replace || $confirmed) ImportReport::record($this->s, $this->a->uid(), $replace ? 'products_replace' : 'products_import', [
				'status'=>'failed', 'source'=>$source, 'message'=>$error instanceof \DomainException
					? 'Catalogue modifié depuis l’aperçu. Relancez la vérification.' : 'Le classeur contient des valeurs ou références invalides.',
			]);
			return $this->err($error->getMessage(), $error instanceof \DomainException ? 409 : 400);
		}
		ImportReport::record($this->s, $this->a->uid(), 'products_import', ['status'=>'ok', 'source'=>$source,
			'counts'=>['read'=>count($rows), 'created'=>$result['added'], 'updated'=>$result['updated'],
				'duplicates'=>$result['duplicates'], 'ignored'=>$result['unmatched'], 'total'=>$result['count']],
			'message'=>$result['unmatched'] ? 'Références ignorées sans désignation ou tarif pour la création.' : 'Ajout ou mise à jour du catalogue.']);
		return new JSONResponse($result);
	}

	#[NoAdminRequired]
	public function clearProducts(): JSONResponse {
		if ($this->a->role() !== 'admin') return $this->deny();
		$confirmation = $this->request->getParam('confirmation','');
		if (!is_string($confirmation) || ($confirmation !== '' && !preg_match('/^[a-f0-9]{64}$/D',$confirmation))) {
			return $this->err('Confirmation invalide.');
		}
		try {
			$result = Server::get(ClientActivity::class)->clearProducts(Server::get(WaChatbot::class),$confirmation);
		} catch (\DomainException $error) {
			return $this->err($error->getMessage(),409);
		}
		if ($confirmation !== '' && ($result['removed'] || $result['detached'])) {
			$this->s->audit($this->a->uid(),'products_clear',null,$result['removed'].' produit(s) retiré(s) du catalogue · '.$result['detached'].' retrait(s) des fiches');
		}
		return new JSONResponse($result);
	}

	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function productBackup(): DataDownloadResponse|JSONResponse {
		if ($this->a->role() !== 'admin') return $this->deny();
		$backup = Server::get(WaChatbot::class)->listingBackup();
		if ($backup === '') return $this->err('Aucune sauvegarde de remplacement disponible.',404);
		$response = new DataDownloadResponse($backup,'callcrm-catalogue-avant-remplacement.json','application/json');
		$response->addHeader('Cache-Control','private, no-store');
		return $response;
	}

	#[NoAdminRequired]
	public function chatbot(): JSONResponse {
		if ($this->a->role() !== 'admin') return $this->deny();
		return new JSONResponse(Server::get(WaChatbot::class)->get());
	}

	#[NoAdminRequired]
	public function saveChatbot(): JSONResponse {
		if ($this->a->role() !== 'admin') return $this->deny();
		try {
			$config = Server::get(WaChatbot::class)->save($this->request->getParams());
		} catch (\InvalidArgumentException $e) {
			return $this->err($e->getMessage());
		}
		$this->s->audit($this->a->uid(),'wa_chatbot',null,count($config['catalog']).' modèles · '.count($config['faq']).' réponses FAQ');
		return new JSONResponse($config);
	}

	#[PublicPage]
	#[NoCSRFRequired]
	public function collectLearning(): JSONResponse {
		if (!$this->secretOk()) return $this->deny();
		$learning = Server::get(WaLearning::class);
		if ($learning->collection() === false) return new JSONResponse(['ok'=>false]);
		try {
			$learning->submit((string)$this->request->getParam('phrase', ''), null, null);
		} catch (\InvalidArgumentException) {
			return new JSONResponse(['ok'=>false]);
		}
		return new JSONResponse(['ok'=>true]);
	}

	#[NoAdminRequired]
	public function learning(): JSONResponse {
		if (!$this->canReply()) return $this->deny();
		$rows = [];
		foreach (Server::get(WaLearning::class)->rows() as $id=>$row) {
			if (!$this->a->can('bot_learning') && $row['author'] !== $this->a->uid()) continue;
			$rows[] = ['id'=>$id, 'author_name'=>$this->name($row['author'])] + $row;
		}
		usort($rows, static fn($a,$b) => ($b['count'] <=> $a['count']) ?: ($b['updated'] <=> $a['updated']));
		$review = $this->a->can('bot_learning');
		return new JSONResponse(['rows'=>$rows, 'review'=>$review, 'answers'=>$review ? Server::get(WaLearning::class)->answers() : []]);
	}

	#[NoAdminRequired]
	public function proposeLearning(): JSONResponse {
		if (!$this->canReply()) return $this->deny();
		try {
			$id = Server::get(WaLearning::class)->submit((string)$this->request->getParam('phrase', ''),
				(string)$this->request->getParam('intent', ''), $this->a->uid(),
				(string)$this->request->getParam('kind', 'phrase'));
		} catch (\InvalidArgumentException $e) {
			return $this->err($e->getMessage());
		}
		$this->s->audit($this->a->uid(), 'wa_learning_propose', null, $id);
		return new JSONResponse(['ok'=>true]);
	}

	#[NoAdminRequired]
	public function reviewLearning(): JSONResponse {
		if (!$this->a->can('bot_learning')) return $this->deny();
		$id = (string)$this->request->getParam('id', '');
		$publish = $this->request->getParam('publish') === true;
		try {
			Server::get(WaLearning::class)->review($id, (string)$this->request->getParam('intent', ''), $publish);
		} catch (\InvalidArgumentException $e) {
			return $this->err($e->getMessage());
		}
		$this->s->audit($this->a->uid(), $publish ? 'wa_learning_publish' : 'wa_learning_dismiss', null, $id);
		return new JSONResponse(['ok'=>true]);
	}

	/** Questions des clients auxquelles un conseiller a répondu : à transformer en réponses types. */
	#[NoAdminRequired]
	public function learningPairs(): JSONResponse {
		if (!$this->a->can('bot_learning')) return $this->deny();
		return new JSONResponse(['rows' => Server::get(WaInsights::class)->pairs(Server::get(WaLearning::class)->pairsDone())]);
	}

	#[NoAdminRequired]
	public function dismissLearningPair(): JSONResponse {
		if (!$this->a->can('bot_learning')) return $this->deny();
		try { Server::get(WaLearning::class)->markPair((string)$this->request->getParam('hash', '')); }
		catch (\InvalidArgumentException $e) { return $this->err($e->getMessage()); }
		return new JSONResponse(['ok' => true]);
	}

	/** Réponse type du robot (création, modification) ; « pair » marque la suggestion d'origine comme traitée. */
	#[NoAdminRequired]
	public function saveLearningAnswer(): JSONResponse {
		if (!$this->a->can('bot_learning')) return $this->deny();
		$learning = Server::get(WaLearning::class);
		$phrases = $this->request->getParam('phrases', []);
		try {
			$row = $learning->saveAnswer(is_array($phrases) ? $phrases : preg_split('/[\n,;]+/u', (string)$phrases), (string)$this->request->getParam('fr', ''),
				(string)$this->request->getParam('ar', ''), $this->a->uid(), (string)$this->request->getParam('id', ''));
			if (($pair = (string)$this->request->getParam('pair', '')) !== '') $learning->markPair($pair);
		} catch (\InvalidArgumentException $e) { return $this->err($e->getMessage()); }
		$this->s->audit($this->a->uid(), 'wa_bot_answer', null, $row['id'] . ' · ' . implode(' | ', $row['phrases']));
		return new JSONResponse(['answer' => $row]);
	}

	#[NoAdminRequired]
	public function deleteLearningAnswer(): JSONResponse {
		if (!$this->a->can('bot_learning')) return $this->deny();
		$id = (string)$this->request->getParam('id', '');
		Server::get(WaLearning::class)->deleteAnswer($id);
		$this->s->audit($this->a->uid(), 'wa_bot_answer_delete', null, $id);
		return new JSONResponse(['ok' => true]);
	}

	/** Bilan du robot : 7 derniers jours et semaine précédente, formulations non comprises les plus fréquentes. */
	#[NoAdminRequired]
	public function learningStats(): JSONResponse {
		if (!$this->a->can('bot_learning')) return $this->deny();
		$learning = Server::get(WaLearning::class);
		$pending = array_filter($learning->rows(), fn($r) => $r['status'] === 'pending'
			&& ($r['kind'] ?? 'phrase') === 'phrase' && $r['count'] > 0);
		uasort($pending, fn($a, $b) => ($b['count'] <=> $a['count']) ?: ($b['updated'] <=> $a['updated']));
		$unresolved = [];
		foreach (array_slice($pending, 0, 20, true) as $id=>$row) {
			$unresolved[] = ['id'=>$id, 'phrase'=>$row['phrase'], 'count'=>$row['count']];
		}
		return new JSONResponse(Server::get(WaInsights::class)->stats() + ['unresolved'=>$unresolved, 'collection'=>$learning->collection()]);
	}

	#[NoAdminRequired]
	public function learningCollection(): JSONResponse {
		if (!$this->a->can('bot_learning')) return $this->deny();
		$enabled = $this->request->getParam('enabled');
		if (!is_bool($enabled)) return $this->err('Choisissez d’activer ou de désactiver la collecte.');
		Server::get(WaLearning::class)->setCollection($enabled);
		$this->s->audit($this->a->uid(), 'wa_learning_collection', null, $enabled ? 'activée' : 'désactivée');
		return new JSONResponse(['collection'=>$enabled]);
	}

	// ---------- interface ----------
	#[NoAdminRequired]
	public function list(): JSONResponse {
		if (!$this->a->can('view')) { return $this->deny(); }
		$box = (string)$this->request->getParam('box', 'open');
		if (!in_array($box, ['mine', 'queue', 'all', 'open', 'resolved'], true)) { $box = 'open'; }
		if ($box === 'queue' && $this->scope() !== null) { $box = 'mine'; }
		$q = trim((string)$this->request->getParam('q', ''));
		$user = $this->scope() === null ? trim((string)$this->request->getParam('user', '')) : '';
		$lim = 30; $off = max(0, (int)$this->request->getParam('offset', 0));
		$rows = array_map(fn($c) => $this->out($c), $this->wa->search($this->scope(), $box, $q, $user, $lim, $off));
		return new JSONResponse(['rows' => $rows, 'total' => $this->wa->count($this->scope(), $box, $q, $user), 'limit' => $lim]);
	}
	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function counters(): JSONResponse {
		if (!$this->a->can('view')) { return $this->deny(); }
		$sc = $this->scope();
		// commercial : ses messages non lus ; superviseur / admin / lecture : messages non lus de la file d'attente
		$unread = $this->wa->unreadSnapshot($sc, $sc === null ? 'queue' : 'all');
		$response = new JSONResponse($unread + ['queue' => $sc === null ? $this->wa->count(null, 'queue') : 0]);
		$response->addHeader('Cache-Control', 'private, no-store');
		return $response;
	}
	#[NoAdminRequired]
	public function show(int $id): JSONResponse {
		if (!$this->a->can('view')) { return $this->deny(); }
		$c = $this->visible($id);
		if (!$c) { return $this->err('Introuvable', Http::STATUS_NOT_FOUND); }
		$me = $this->a->uid();
		// marquer comme lu : le commercial propriétaire, ou un superviseur pour une conversation en file d'attente
		if ((int)$c['unread'] > 0 && ($c['owner'] === $me || ($c['owner'] === null && $this->canAssign()))) { $this->wa->updateConv($id, ['unread' => 0]); $c['unread'] = 0; }
		\OCA\CallCrm\Service\ClientNotify::clear($me, 'wa', (string)$id);  // conversation ouverte : notification lue
		$msgs = array_map(function ($m) {
			return ['id' => (int)$m['id'], 'dir' => $m['direction'], 'type' => $m['type'], 'body' => $m['body'], 'file' => $m['file_path'] ? true : false,
				'file_name' => $m['file_name'] ?: ($m['file_path'] ? basename((string)$m['file_path']) : null), 'mime' => $m['mime'], 'user' => $m['user_id'], 'user_name' => $this->name($m['user_id'] && !in_array($m['user_id'], ['auto', 'app'], true) ? $m['user_id'] : null) ?: ($m['user_id'] === 'auto' ? 'Réponse automatique' : ($m['user_id'] === 'app' ? 'Appli WhatsApp' : '')),
				'status' => $m['status'], 'at' => (int)$m['created_at']];
		}, $this->wa->messages($id));
		return new JSONResponse(['conv' => $this->out($c), 'messages' => $msgs,
			'handoff' => WaInsights::handoffSummary($msgs), 'can' => ['reply' => $this->canReply(), 'assign' => $this->canAssign()]]);
	}
	/** Conversation liée à une fiche (bloc WhatsApp de la fiche prospect) */
	#[NoAdminRequired]
	public function forProspect(int $pid): JSONResponse {
		if (!$this->a->can('view')) { return $this->deny(); }
		$p = $this->s->get($pid);
		if (!$p || ($this->scope() !== null && $p['assigned_to'] !== $this->a->uid()) || !\OCA\CallCrm\Service\TeamScope::canSee($p['assigned_to'])) { return $this->err('Introuvable', Http::STATUS_NOT_FOUND); }
		$c = $this->wa->convForProspect($pid, $p['phone'] ?? null);
		if ($c && !$c['linked'] && !empty($p['phone'])) { $this->wa->relinkPhone($p['phone'], $pid); $c = $this->wa->conv((int)$c['id']); }
		if ($c) $c = $this->visible((int)$c['id']);
		return new JSONResponse(['conv' => $c ? $this->out($c) : null]);
	}
	#[NoAdminRequired]
	public function resolve(int $id): JSONResponse {
		$c = $this->visible($id);
		if (!$c || !$this->canReply()) { return $this->deny(); }
		$st = $c['status'] === 'resolu' ? 'ouvert' : 'resolu';
		$this->wa->updateConv($id, ['status' => $st, 'unread' => 0]);
		return new JSONResponse(['ok' => true, 'status' => $st]);
	}
	/** Attribuer : conversation rattachée → on réattribue la fiche (la conversation suit) ; sinon la conversation seule. */
	#[NoAdminRequired]
	public function assign(int $id): JSONResponse {
		if (!$this->canAssign()) { return $this->deny(); }
		$c = $this->visible($id);
		if (!$c) { return $this->err('Introuvable', Http::STATUS_NOT_FOUND); }
		$uid = trim((string)$this->request->getParam('uid', ''));
		if ($uid !== '' && !in_array($uid, $this->commerciaux(), true)) { return $this->err('Utilisateur non commercial'); }
		if (!\OCA\CallCrm\Service\TeamScope::canTarget($uid) && $uid !== '') return $this->deny();
		if ($c['linked']) {
			if (!\OCA\CallCrm\Service\TeamScope::canSee($c['p_assigned'])) return $this->deny();
			$this->wa->updateConv($id, ['routed_to'=>null]);
			$this->s->update((int)$c['prospect_id'], ['assigned_to' => $uid === '' ? null : $uid], $this->a->uid());
			$this->s->audit($this->a->uid(), 'assign', (int)$c['prospect_id'], ($c['owner'] ?? '—') . ' → ' . ($uid === '' ? '—' : $uid) . ' (depuis WhatsApp)');
		} else {
			$this->wa->updateConv($id, ['assigned_to' => $uid === '' ? null : $uid, 'routed_to'=>null]);
			$this->s->audit($this->a->uid(), 'wa_assign', null, $c['wa_id'] . ' : ' . ($c['owner'] ?? '—') . ' → ' . ($uid === '' ? '—' : $uid));
		}
		return new JSONResponse(['ok' => true]);
	}
	/** Créer la fiche prospect d'un numéro inconnu (ou rattacher la fiche existante du même numéro). */
	#[NoAdminRequired]
	public function createProspect(int $id): JSONResponse {
		if (!$this->canAssign()) { return $this->deny(); }
		$c = $this->visible($id);
		if (!$c) { return $this->err('Introuvable', Http::STATUS_NOT_FOUND); }
		if ($c['linked'] && !\OCA\CallCrm\Service\TeamScope::canSee($c['p_assigned'])) return $this->deny();
		if ($c['linked']) { return new JSONResponse(['ok' => true, 'id' => (int)$c['prospect_id'], 'existing' => true]); }
		$phone = Wa::localPhone((string)$c['wa_id']);
		if (!$phone) { return $this->err('Numéro non algérien : la fiche doit être créée à la main.'); }
		$uid = trim((string)$this->request->getParam('uid', ''));
		if ($uid !== '' && !in_array($uid, $this->commerciaux(), true)) { return $this->err('Utilisateur non commercial'); }
		if ($uid === '' && $c['owner']) { $uid = (string)$c['owner']; }
		if ($ex = $this->s->prospectByPhone($phone)) {
			if (!\OCA\CallCrm\Service\TeamScope::canSee($ex['assigned_to'])) return $this->deny();
			$this->wa->updateConv($id, ['prospect_id' => (int)$ex['id']]);
			return new JSONResponse(['ok' => true, 'id' => (int)$ex['id'], 'existing' => true]);
		}
		$name = trim((string)$this->request->getParam('name', '')) ?: (trim((string)$c['name']) ?: 'Client WhatsApp ' . $phone);
		$cat = trim((string)$this->request->getParam('c2', ''));
		$pid = $this->s->insert('callcrm_prospects', ['source' => 'whatsapp', 'lastname' => mb_substr($name, 0, 255), 'firstname' => '', 'email' => '', 'phone' => $phone, 'c1' => '', 'c2' => mb_substr($cat, 0, 255),
			'status' => 'nouveau', 'created_at' => time(), 'assigned_to' => $uid !== '' ? $uid : null, 'last_note' => 'Fiche créée depuis WhatsApp']);
		$this->wa->updateConv($id, ['prospect_id' => $pid]);
		$this->s->assignedAtCreation($pid, $this->a->uid(), $uid !== '' ? $uid : null, 'whatsapp');
		$this->s->audit($this->a->uid(), 'wa_prospect', $pid, $phone . ' → ' . ($uid !== '' ? $uid : 'non assigné'));
		return new JSONResponse(['ok' => true, 'id' => $pid, 'existing' => false]);
	}
	/** Réponse d'un commercial : texte et/ou fichier (photo, PDF…), dans la fenêtre de 24 h. */
	#[NoAdminRequired]
	public function send(int $id): JSONResponse {
		if (!$this->canReply()) { return $this->deny(); }
		$c = $this->visible($id);
		if (!$c) { return $this->err('Introuvable', Http::STATUS_NOT_FOUND); }
		if ($this->a->role() === 'commercial' && $c['owner'] !== $this->a->uid()) { return $this->deny(); }
		return $this->deliver($c);
	}
	/** Modèles de messages approuvés par Meta (premier message ou relance après 24 h) */
	#[NoAdminRequired]
	public function templates(): JSONResponse {
		if (!$this->canReply()) { return $this->deny(); }
		try {
			$res = $this->http->newClient()->get(rtrim($this->wa->conf('wa_service', 'http://127.0.0.1:8085'), '/') . '/templates', [
				'headers' => ['X-CRM-Secret' => $this->wa->conf('wa_secret')], 'timeout' => 40, 'http_errors' => false, 'nextcloud' => ['allow_local_address' => true]]);
			$j = json_decode((string)$res->getBody(), true) ?: [];
			if ($res->getStatusCode() >= 300) { return $this->err('Modèles indisponibles : ' . ($j['error'] ?? ('erreur ' . $res->getStatusCode())), Http::STATUS_BAD_GATEWAY); }
		} catch (\Throwable $e) { return $this->err('Service WhatsApp injoignable : ' . $e->getMessage(), Http::STATUS_BAD_GATEWAY); }
		return new JSONResponse(['templates' => array_values($j['templates'] ?? [])]);
	}
	/** Écrire à un client depuis sa fiche, même s'il n'a jamais écrit : conversation créée et rattachée à la fiche. */
	#[NoAdminRequired]
	public function sendProspect(int $pid): JSONResponse {
		if (!$this->canReply()) { return $this->deny(); }
		$p = $this->s->get($pid);
		if (!$p || ($this->scope() !== null && $p['assigned_to'] !== $this->a->uid()) || !\OCA\CallCrm\Service\TeamScope::canSee($p['assigned_to'])) { return $this->err('Introuvable', Http::STATUS_NOT_FOUND); }
		if ($this->a->role() === 'commercial' && $p['assigned_to'] !== $this->a->uid()) { return $this->deny(); }
		// Numéro WhatsApp de la fiche (algérien ou international) en priorité, sinon le téléphone principal.
		$wa = \OCA\CallCrm\Service\Fields::whatsappOf($p);
		$phone = $wa !== null ? (str_starts_with($wa, '213') ? Wa::localPhone($wa) : $wa) : Wa::localPhone((string)($p['phone'] ?? ''));
		if (!$phone) { return $this->err('Numéro WhatsApp absent ou invalide : renseignez le champ WhatsApp ou le téléphone de la fiche.'); }
		$c = $this->wa->convForProspect($pid, $phone);
		if (!$c) {
			$raw = $this->wa->ensureConv(Wa::waId($phone), trim(($p['lastname'] ?? '') . ' ' . ($p['firstname'] ?? '')));
			if (empty($raw['id'])) { return $this->err('Conversation WhatsApp impossible à créer', Http::STATUS_INTERNAL_SERVER_ERROR); }
			if (empty($raw['prospect_id'])) { $this->wa->updateConv((int)$raw['id'], ['prospect_id' => $pid]); }
			$c = $this->wa->conv((int)$raw['id']);
		} elseif (!$c['linked']) { $this->wa->relinkPhone($phone, $pid); $c = $this->wa->conv((int)$c['id']); }
		if (!$c) { return $this->err('Conversation WhatsApp introuvable', Http::STATUS_INTERNAL_SERVER_ERROR); }
		if (!$this->visible((int)$c['id'])) return $this->deny();
		$r = $this->deliver($c);
		if ($r->getStatus() < 300) { $d = $r->getData(); $d['conv'] = (int)$c['id']; $r->setData($d); }
		return $r;
	}
	/** Envoi effectif : modèle approuvé (toujours possible) ou message libre (fenêtre de 24 h ouverte). */
	private function deliver(array $c): JSONResponse {
		$id = (int)$c['id'];
		$tpl = trim((string)$this->request->getParam('template', ''));
		if ($tpl !== '') {
			$lang = trim((string)$this->request->getParam('language', ''));
			$values = $this->request->getParam('values', []);
			if (!is_array($values) || !preg_match('/^[a-z0-9_]{1,512}$/', $tpl) || !preg_match('/^[A-Za-z_]{2,10}$/', $lang)) { return $this->err('Modèle invalide'); }
			$clean = [];
			foreach (['header', 'body', 'button'] as $part) {
				foreach ((array)($values[$part] ?? []) as $k => $v) {
					if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', (string)$k) || !is_scalar($v)) { return $this->err('Variable de modèle invalide'); }
					$clean[$part][(string)$k] = mb_substr(trim((string)$v), 0, 1000);
				}
			}
			$me = $this->a->uid();
			$payload = ['to' => $c['wa_id'], 'template' => ['name' => $tpl, 'language' => $lang], 'values' => $clean, 'user' => $me, 'user_name' => $this->name($me)];
			try {
				$res = $this->http->newClient()->post(rtrim($this->wa->conf('wa_service', 'http://127.0.0.1:8085'), '/') . '/send', [
					'headers' => ['X-CRM-Secret' => $this->wa->conf('wa_secret'), 'Content-Type' => 'application/json'], 'body' => json_encode($payload), 'timeout' => 60, 'http_errors' => false, 'nextcloud' => ['allow_local_address' => true]]);
				$j = json_decode((string)$res->getBody(), true) ?: [];
				if ($res->getStatusCode() >= 300 || empty($j['wamid'])) { return $this->err('Envoi refusé : ' . ($j['error'] ?? ('erreur ' . $res->getStatusCode())), $res->getStatusCode() === 400 ? Http::STATUS_BAD_REQUEST : Http::STATUS_BAD_GATEWAY); }
			} catch (\Throwable $e) { return $this->err('Service WhatsApp injoignable : ' . $e->getMessage(), Http::STATUS_BAD_GATEWAY); }
			$this->wa->record(['wa_id' => $c['wa_id'], 'wamid' => $j['wamid'], 'direction' => 'out', 'type' => 'text', 'text' => '📋 Modèle « ' . $tpl . ' »' . "\n" . (string)($j['text'] ?? ''),
				'user' => $me, 'ts' => time(), 'status' => 'sent']);
			$this->wa->updateConv($id, ['status' => 'ouvert']);
			return new JSONResponse(['ok' => true, 'wamid' => $j['wamid']]);
		}
		if (!$c['window_open']) { return $this->err('Plus de 24 h depuis le dernier message du client (ou il n’a jamais écrit) : WhatsApp n’autorise qu’un modèle approuvé. Choisissez un modèle ou appelez le client.'); }
		$text = trim((string)$this->request->getParam('text', ''));
		$f = $this->request->getUploadedFile('file');
		$file = null;
		if ($f && !empty($f['tmp_name']) && is_uploaded_file($f['tmp_name'])) {
			if ((int)$f['size'] > 50 * 1024 * 1024) { return $this->err('Fichier trop volumineux (50 Mo maximum)'); }
			$bytes = (string)file_get_contents($f['tmp_name']);
			$sniff = (string)(new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
			if (str_starts_with($bytes, "#!AMR")) $sniff = 'audio/amr';  // non reconnu par finfo
			// Fichier audio joint : envoyé comme vocal WhatsApp (converti par le service), comme un enregistrement.
			if (str_starts_with($sniff, 'audio/') || $sniff === 'application/ogg' || ($sniff === 'video/mp4' && preg_match('/\.m4a$/i', (string)$f['name']))) {
				if ($text !== '') return $this->err('Envoyez le vocal séparément.');
				if ((int)$f['size'] > 16 * 1024 * 1024) return $this->err('Fichier audio trop volumineux (16 Mo maximum).');
				try { \OCA\CallCrm\Service\Antivirus::scan($bytes, (string)$f['name']); } catch (\InvalidArgumentException $e) { return $this->err($e->getMessage()); }
				$file = ['name' => 'vocal.ogg', 'mime' => $sniff, 'b64' => base64_encode($bytes), 'voice' => true];
			} else {
				try { $mime = \OCA\CallCrm\Service\Antivirus::vet($bytes, (string)$f['name']); } catch (\InvalidArgumentException $e) { return $this->err($e->getMessage()); }
				$file = ['name' => basename((string)$f['name']), 'mime' => $mime, 'b64' => base64_encode($bytes)];
			}
		}
		$voice = $this->request->getUploadedFile('voice');
		if ($voice) {
			if ($file || $text !== '') return $this->err('Envoyez le vocal séparément.');
			if (empty($voice['tmp_name']) || !is_uploaded_file($voice['tmp_name']) || (int)$voice['size'] < 1
				|| (int)$voice['size'] > 16*1024*1024) return $this->err('Vocal vide ou trop volumineux (16 Mo maximum).');
			$bytes = (string)file_get_contents($voice['tmp_name']);
			$mime = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes);
			if (!in_array($mime,['audio/ogg','application/ogg','audio/webm','video/webm','audio/mp4','video/mp4'],true)) {
				return $this->err('Format de vocal incompatible.');
			}
			try { \OCA\CallCrm\Service\Antivirus::scan($bytes,'vocal WhatsApp'); }
			catch (\InvalidArgumentException $error) { return $this->err($error->getMessage()); }
			$file = ['name'=>'vocal.ogg','mime'=>$mime,'b64'=>base64_encode($bytes),'voice'=>true];
		}
		if ($text === '' && !$file) { return $this->err('Message vide'); }
		if (mb_strlen($text) > 4000) { return $this->err('Message trop long (4000 caractères maximum)'); }
		$me = $this->a->uid();
		$payload = ['to' => $c['wa_id'], 'text' => $text, 'user' => $me, 'user_name' => $this->name($me)];
		if ($file) { $payload['file'] = $file; }
		try {
			$res = $this->http->newClient()->post(rtrim($this->wa->conf('wa_service', 'http://127.0.0.1:8085'), '/') . '/send', [
				'headers' => ['X-CRM-Secret' => $this->wa->conf('wa_secret'), 'Content-Type' => 'application/json'], 'body' => json_encode($payload), 'timeout' => 120, 'http_errors' => false, 'nextcloud' => ['allow_local_address' => true]]);
			$j = json_decode((string)$res->getBody(), true) ?: [];
			if ($res->getStatusCode() >= 300 || empty($j['wamid'])) { return $this->err('Envoi refusé : ' . ($j['error'] ?? ('erreur ' . $res->getStatusCode())), Http::STATUS_BAD_GATEWAY); }
		} catch (\Throwable $e) { return $this->err('Service WhatsApp injoignable : ' . $e->getMessage(), Http::STATUS_BAD_GATEWAY); }
		$isAudio = $voice || !empty($file['voice']);
		$type = $isAudio ? 'audio' : ($file ? (str_starts_with($file['mime'], 'image/') ? 'image' : 'document') : 'text');
		$this->wa->record(['wa_id' => $c['wa_id'], 'wamid' => $j['wamid'], 'direction' => 'out', 'type' => $type, 'text' => $isAudio && empty($j['file_path']) ? '🎤 Vocal envoyé' : $text, 'file_path' => $j['file_path'] ?? '',
			'file_name' => $file['name'] ?? '', 'mime' => $isAudio ? 'audio/ogg' : ($file['mime'] ?? ''), 'user' => $me, 'ts' => time(), 'status' => 'sent']);
		$this->wa->updateConv($id, ['status' => 'ouvert']);
		return new JSONResponse(['ok' => true, 'wamid' => $j['wamid']]);
	}
	/** Affiche / télécharge une pièce (stockée dans CsmCloud, dossier WhatsApp/<numéro>/ du compte de service) */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	public function file(int $mid): StreamResponse|JSONResponse {
		$m = $this->wa->message($mid);
		if (!$m || !$m['file_path'] || !$this->visible((int)$m['conv_id'])) { return $this->err('Introuvable', Http::STATUS_NOT_FOUND); }
		$owner = $this->wa->conf('wa_files_user');
		if ($owner === '') { return $this->err('Réglage wa_files_user manquant', Http::STATUS_INTERNAL_SERVER_ERROR); }
		$path = ltrim(str_replace(['..', '\\'], '', (string)$m['file_path']), '/');
		try {
			$node = $this->root->getUserFolder($owner)->get($path);
			if (!($node instanceof \OCP\Files\File)) { throw new \Exception('pas un fichier'); }
			$mime = $node->getMimeType() ?: 'application/octet-stream';
			$r = new StreamResponse($node->fopen('rb'));
			$inline = preg_match('#^(image/|audio/|video/|application/pdf)#', $mime);
			$r->addHeader('Content-Type', $mime);
			$r->addHeader('Content-Disposition', ($inline ? 'inline' : 'attachment') . '; filename="' . rawurlencode($node->getName()) . '"');
			$r->addHeader('X-Content-Type-Options', 'nosniff');
			return $r;
		} catch (\Throwable $e) { return $this->err('Fichier introuvable dans CsmCloud', Http::STATUS_NOT_FOUND); }
	}
}
