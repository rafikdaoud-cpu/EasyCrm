<?php
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access, ClientNotify, MissedCalls, Prefs, Quality, Statuses, Store, TeamScope, WaResponse};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IUserManager;

/** Qualité : écoute et notation des appels enregistrés (droit « quality »), évaluations reçues par le commercial. */
class QualityController extends Controller {
	public function __construct(IRequest $request, private Access $access, private Quality $quality, private Store $store, private IUserManager $users, private IGroupManager $groups) {
		parent::__construct(Application::APP_ID, $request);
	}
	private function deny(): JSONResponse { return new JSONResponse(['error' => 'Accès refusé'], 403); }
	private function qualification(): ?string {
		$status = $this->request->getParam('qualification', '');
		return is_string($status) && ($status === '' || Statuses::get($status) !== null) ? $status : null;
	}
	private function names(array $rows, array $keys): array {
		$memo = [];
		foreach ($rows as &$r) foreach ($keys as $k => $out) { $u = (string)($r[$k] ?? ''); $r[$out] = $u === '' ? '' : ($memo[$u] ??= ($this->users->getDisplayName($u) ?: $u)); }
		return $rows;
	}

	private function disclose(?array $evaluation, bool $withInternal = false): ?array {
		if ($evaluation !== null && !$withInternal) unset($evaluation['internal_comment']);
		return $evaluation;
	}

	#[NoAdminRequired]
	public function calls(): JSONResponse {
		if (!$this->access->can('quality')) return $this->deny();
		$qualification = $this->qualification();
		if ($qualification === null) return new JSONResponse(['error' => 'Qualification inconnue.'], 400);
		$p = fn($k) => trim((string)$this->request->getParam($k, ''));
		$sample = (int)$p('sample');
		$r = $sample > 0 ? $this->quality->sample($sample, $qualification) : $this->quality->calls([
			'qualification' => $qualification,
			'agent' => $p('agent'), 'direction' => in_array($p('direction'), ['inbound', 'outbound'], true) ? $p('direction') : '',
			'from' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $p('from')) ? $p('from') : '', 'to' => preg_match('/^\d{4}-\d{2}-\d{2}$/', $p('to')) ? $p('to') : '',
			'min' => (int)$p('min'), 'state' => in_array($p('state'), ['todo', 'done'], true) ? $p('state') : ''], max(0, (int)$p('offset')));
		foreach ($r['rows'] as &$row) {
			if (!TeamScope::canSee($row['dossier_owner']??null)) $row['prospect_id'] = null;
			unset($row['dossier_owner']);
		}
		unset($row);
		if (!$this->access->can('quality_scope')) {
			foreach ($r['rows'] as &$row) unset($row['score'],$row['eliminated'],$row['evaluator_uid'],$row['ack']);
			unset($row);
		}
		$r['rows'] = $this->names($r['rows'], ['user_id' => 'agent_name', 'evaluator_uid' => 'evaluator_name']);
		$agents = [];
		foreach ($this->groups->get(Access::groups()['commercial'])?->getUsers() ?? [] as $u) {
			if (TeamScope::canTarget($u->getUID())) $agents[] = ['uid'=>$u->getUID(),'name'=>$u->getDisplayName()];
		}
		usort($agents, fn($a, $b) => strcmp($a['name'], $b['name']));
		return new JSONResponse($r + ['agents' => $agents, 'grid' => $this->quality->grid()]);
	}

	#[NoAdminRequired]
	public function show(int $id): JSONResponse {
		if (!$this->access->can('quality')) return $this->deny();
		$rec = $this->quality->recording($id);
		if (!$rec || !TeamScope::canTarget((string)$rec['user_id'])) return $this->deny();
		$evaluation = $this->quality->forRecording($id);
		if ($evaluation && (!$this->access->can('quality_scope') || !TeamScope::canTarget((string)$evaluation['agent_uid']))) return $this->deny();
		$p = $rec['prospect_id'] ? $this->store->get((int)$rec['prospect_id']) : null;
		$canOpenFull = $p && $this->access->can('view') && TeamScope::canSee($p['assigned_to']) &&
			($this->access->can('all') || $p['assigned_to']===$this->access->uid() ||
			 ($this->access->role()==='commercial' && $this->store->hasSharedAccess((int)$p['id'],$this->access->uid())));
		$rec = ['id'=>(int)$rec['id'],'phone'=>$rec['phone'],'direction'=>$rec['direction'],'started_at'=>$rec['started_at'],'talk_duration'=>$rec['talk_duration'],
			'firstname'=>$p['firstname'] ?? '', 'lastname'=>$p['lastname'] ?? '',
			'prospect_id'=>$p && TeamScope::canSee($p['assigned_to']) ? (int)$p['id'] : null,
			'full_dossier'=>(bool)$canOpenFull,
			'agent_name'=>$this->users->getDisplayName((string)$rec['user_id']) ?: (string)$rec['user_id']];
		return new JSONResponse(['evaluation' => $this->disclose($evaluation,$this->access->can('quality_internal')), 'grid' => $this->quality->grid(), 'recording' => $rec]);
	}

	/** Accès en lecture seule au dossier lié à un enregistrement du périmètre Qualité. */
	#[NoAdminRequired]
	public function dossier(int $id): JSONResponse {
		$canEvaluate = $this->access->can('quality');
		$canReport = $this->access->can('quality_scope');
		if (!$canEvaluate && !$canReport) return $this->deny();
		$rec = $this->quality->recording($id);
		if (!$rec || !TeamScope::canTarget((string)$rec['user_id'])) return $this->deny();
		if (!$canEvaluate || $rec['state']!=='ready') {
			$evaluation = $canReport ? $this->quality->forRecording($id) : null;
			if (!$evaluation || !TeamScope::canTarget((string)$evaluation['agent_uid'])) return $this->deny();
		}
		$p = !empty($rec['prospect_id']) ? $this->store->get((int)$rec['prospect_id']) : null;
		if (!$p || !TeamScope::canSee($p['assigned_to'])) {
			return new JSONResponse(['error'=>'Dossier lié indisponible.'],404);
		}
		$data = [
			'id'=>(int)$p['id'],'client'=>trim(($p['firstname']??'').' '.($p['lastname']??'')),
			'wilaya'=>$p['c5']??'','product'=>$p['c2']??'','emploi'=>$p['c3']??'',
			'status'=>Statuses::labels()[$p['status']]??$p['status'],
			'assigned_name'=>$p['assigned_to'] ? ($this->users->getDisplayName($p['assigned_to']) ?: '') : '',
			'archived'=>!empty($p['archived_at']),
			'can_evaluate'=>$canEvaluate && $rec['state']==='ready' && ($canReport || !$this->quality->forRecording($id)),
		];
		if (!$this->access->can('mask')) $data['phone'] = (string)($p['phone']??'');
		return new JSONResponse($data);
	}

	#[NoAdminRequired]
	public function evaluate(int $id): JSONResponse {
		if (!$this->access->can('quality')) return $this->deny();
		$rec = $this->quality->recording($id);
		if (!$rec || !TeamScope::canTarget((string)$rec['user_id'])) return $this->deny();
		$previous = $this->quality->forRecording($id);
		if ($previous && (!$this->access->can('quality_scope') || !TeamScope::canTarget((string)$previous['agent_uid']))) return $this->deny();
		$values = self::withNotes($this->request->getParam('values', []), $this->request->getParam('notes', []));
		$canInternal = $this->access->can('quality_internal');
		$internal = $this->request->getParam('internal_comment');
		if ($internal !== null && !$canInternal) return $this->deny();
		if ($internal !== null && !is_string($internal)) return new JSONResponse(['error'=>'Commentaire interne invalide.'],400);
		try { $e = $this->quality->evaluate($id, $this->access->uid(), is_array($values) ? $values : [], (string)$this->request->getParam('comment', ''),$internal); }
		catch (\InvalidArgumentException $x) { return new JSONResponse(['error' => $x->getMessage()], 400); }
		$this->store->audit($this->access->uid(), 'quality_eval', null, 'appel ' . $id . ' · ' . $e['agent_uid'] . ' · ' . $e['score'] . '/100' . ($e['eliminated'] ? ' (éliminatoire)' : ''));
		ClientNotify::send((string)$e['agent_uid'], 'quality_eval', 'quality', (string)$e['id'], []);
		return new JSONResponse(['evaluation' => $this->disclose($e,$canInternal)]);
	}

	#[NoAdminRequired]
	public function mine(): JSONResponse {
		if (!$this->access->can('quality_mine')) return $this->deny();
		$r = $this->quality->mine($this->access->uid(), max(0, (int)$this->request->getParam('offset', 0)));
		$r['rows'] = $this->names($r['rows'], ['evaluator_uid' => 'evaluator_name']);
		return new JSONResponse($r);
	}

	#[NoAdminRequired]
	public function read(int $id): JSONResponse {
		if (!$this->access->can('quality_mine')) return $this->deny();
		$this->quality->markRead($id, $this->access->uid());
		ClientNotify::clear($this->access->uid(), 'quality', (string)$id);
		return new JSONResponse(['ok' => true]);
	}

	#[NoAdminRequired]
	public function grid(): JSONResponse {
		if (!$this->access->can('quality') && !$this->access->can('quality_grid')) return $this->deny();
		return new JSONResponse($this->quality->grid($this->kind()));
	}

	/** Notes de la grille avec le commentaire de chaque critère : [i => ['value' => 2|'na', 'note' => '…']]. */
	private static function withNotes($values, $notes): array {
		if (!is_array($values)) return [];
		$notes = is_array($notes) ? $notes : [];
		$out = [];
		foreach ($values as $i => $v) $out[$i] = ['value' => is_scalar($v) ? $v : 0, 'note' => is_scalar($notes[$i] ?? '') ? (string)($notes[$i] ?? '') : ''];
		return $out;
	}
	private function kind(): string { return $this->request->getParam('kind', '') === 'wa' ? 'wa' : 'call'; }

	private function agents(): array {
		$agents = [];
		foreach ($this->groups->get(Access::groups()['commercial'])?->getUsers() ?? [] as $u) {
			if (TeamScope::canTarget($u->getUID())) $agents[] = ['uid' => $u->getUID(), 'name' => $u->getDisplayName()];
		}
		usort($agents, fn($a, $b) => strcmp($a['name'], $b['name']));
		return $agents;
	}

	/** Conversations WhatsApp à évaluer (ou tirage au hasard). */
	#[NoAdminRequired]
	public function waList(): JSONResponse {
		if (!$this->access->can('quality')) return $this->deny();
		$qualification = $this->qualification();
		if ($qualification === null) return new JSONResponse(['error' => 'Qualification inconnue.'], 400);
		$p = fn($k) => trim((string)$this->request->getParam($k, ''));
		$day = fn($k) => preg_match('/^\d{4}-\d{2}-\d{2}$/', $p($k)) ? $p($k) : '';
		$sample = (int)$p('sample');
		$r = $sample > 0 ? $this->quality->waSample($sample, time(), $qualification) : $this->quality->waItems(['agent' => $p('agent'), 'from' => $day('from'), 'to' => $day('to'),
			'qualification' => $qualification,
			'state' => in_array($p('state'), ['todo', 'done'], true) ? $p('state') : ''], max(0, (int)$p('offset')), time());
		foreach ($r['rows'] as &$row) {
			if (!TeamScope::canSee($row['dossier_owner'] ?? null)) { $row['prospect_id'] = null; unset($row['firstname'], $row['lastname']); }
			if ($this->access->can('mask')) $row['phone'] = '';
			if (!$this->access->can('quality_scope')) unset($row['score'], $row['eliminated'], $row['evaluator_uid'], $row['ack']);
			unset($row['dossier_owner']);
		}
		unset($row);
		$r['rows'] = $this->names($r['rows'], ['user_id' => 'agent_name', 'evaluator_uid' => 'evaluator_name']);
		return new JSONResponse($r + ['agents' => $this->agents(), 'grid' => $this->quality->grid('wa')]);
	}

	/** Messages d'une conversation sur la période, avec l'évaluation existante du commercial. */
	#[NoAdminRequired]
	public function waShow(int $conv): JSONResponse {
		if (!$this->access->can('quality')) return $this->deny();
		$agent = (string)$this->request->getParam('agent', ''); $from = (int)$this->request->getParam('from', 0); $to = (int)$this->request->getParam('to', 0);
		$c = $this->quality->waConversation($conv);
		if (!$c || $agent === '' || !TeamScope::canTarget($agent) || $from <= 0 || $to < $from) return $this->deny();
		$id = (int)$this->request->getParam('id', 0);
		$e = $id ? $this->quality->find($id) : $this->quality->waEvaluation($conv, $agent, $from);
		if ($e && (($e['kind'] ?? '') !== 'wa' || (int)$e['conv_id'] !== $conv)) $e = null;
		if ($e && !$this->access->can('quality_scope')) return $this->deny();
		if ($e) { $from = (int)$e['period_from']; $to = (int)$e['period_to']; }
		if (!TeamScope::canSee($c['dossier_owner'] ?? null)) { $c['prospect_id'] = null; unset($c['firstname'], $c['lastname']); }
		if ($this->access->can('mask')) $c['phone'] = '';
		unset($c['dossier_owner']);
		$messages = $this->names($this->quality->waMessages($conv, $from, $to), ['user_id' => 'author_name']);
		return new JSONResponse(['conversation' => $c, 'messages' => $messages, 'from' => $from, 'to' => $to, 'agent' => $agent,
			'agent_name' => $this->users->getDisplayName($agent) ?: $agent, 'evaluation' => $this->disclose($e, $this->access->can('quality_internal')), 'grid' => $this->quality->grid('wa')]);
	}

	#[NoAdminRequired]
	public function waEvaluate(int $conv): JSONResponse {
		if (!$this->access->can('quality')) return $this->deny();
		$agent = (string)$this->request->getParam('agent', '');
		if ($agent === '' || !TeamScope::canTarget($agent)) return $this->deny();
		$id = (int)$this->request->getParam('id', 0);
		if (($id || $this->quality->waEvaluation($conv, $agent, (int)$this->request->getParam('from', 0))) && !$this->access->can('quality_scope')) return $this->deny();
		$internal = $this->access->can('quality_internal') ? (string)$this->request->getParam('internal_comment', '') : null;
		$values = self::withNotes($this->request->getParam('values', []), $this->request->getParam('notes', []));
		try {
			$e = $this->quality->evaluateWa($conv, $agent, (int)$this->request->getParam('from', 0), (int)$this->request->getParam('to', 0), $this->access->uid(),
				is_array($values) ? $values : [], (string)$this->request->getParam('comment', ''), $internal, $id);
		} catch (\InvalidArgumentException $x) { return new JSONResponse(['error' => $x->getMessage()], 400); }
		ClientNotify::send((string)$e['agent_uid'], 'quality_eval', 'quality', (string)$e['id'], []);
		$this->store->audit($this->access->uid(), 'quality_eval', null, 'WhatsApp · conversation ' . $conv . ' · ' . $agent . ' · ' . (int)$e['score'] . '/100');
		return new JSONResponse(['evaluation' => $this->disclose($e, $this->access->can('quality_internal'))]);
	}

	/** Objectifs d'évaluation de la semaine (dimanche → samedi) : fait / à faire par commercial. */
	#[NoAdminRequired]
	public function targets(): JSONResponse {
		if (!$this->access->can('quality') && !$this->access->can('quality_scope')) return $this->deny();
		$zone = new \DateTimeZone('Africa/Algiers'); $today = new \DateTimeImmutable('today', $zone);
		$start = $today->modify('-' . (int)$today->format('w') . ' days');
		$targets = $this->quality->targets(); $done = $this->quality->doneSince($start->getTimestamp());
		$rows = array_map(fn($a) => $a + ['call' => $done[$a['uid']]['call'] ?? 0, 'wa' => $done[$a['uid']]['wa'] ?? 0], $this->agents());
		return new JSONResponse(['targets' => $targets, 'week_start' => $start->format('Y-m-d'), 'rows' => $rows, 'can_edit' => $this->access->can('quality_grid')]);
	}

	#[NoAdminRequired]
	public function saveTargets(): JSONResponse {
		if (!$this->access->can('quality_grid')) return $this->deny();
		$t = $this->quality->saveTargets((int)$this->request->getParam('call', 2), (int)$this->request->getParam('wa', 2));
		$this->store->audit($this->access->uid(), 'quality_targets', null, $t['call'] . ' appel(s) et ' . $t['wa'] . ' conversation(s) par commercial et par semaine');
		return new JSONResponse(['targets' => $t]);
	}

	/** Délais de réponse WhatsApp par commercial, clients en attente, appels manqués non rappelés. */
	#[NoAdminRequired]
	public function response(): JSONResponse {
		if (!$this->access->can('quality_scope')) return $this->deny();
		$now = time(); $r = \OCP\Server::get(WaResponse::class)->report($now);
		$missed = \OCP\Server::get(MissedCalls::class);
		$rows = [];
		foreach ($this->agents() as $a) {
			$m = $missed->stats($now - 7 * 86400, $a['uid']);
			$rows[] = $a + ($r['agents'][$a['uid']] ?? ['current' => ['replies' => 0], 'previous' => ['replies' => 0]])
				+ ['waiting' => count(array_filter($r['waiting'], fn($w) => $w['owner'] === $a['uid'])), 'missed' => $m['missed'], 'missed_open' => $m['open']];
		}
		$waiting = array_values(array_filter($r['waiting'], fn($w) => $w['owner'] === '' || TeamScope::canTarget($w['owner'])));
		if ($this->access->can('mask')) foreach ($waiting as &$w) $w['phone'] = '';
		unset($w);
		return new JSONResponse(['rows' => $rows, 'waiting' => $this->names($waiting, ['owner' => 'owner_name']), 'alert_after' => WaResponse::WAIT_ALERT]);
	}

	#[NoAdminRequired]
	public function saveGrid(): JSONResponse {
		if (!$this->access->can('quality_grid')) return $this->deny();
		try { $g = $this->quality->saveGrid(['criteria' => $this->request->getParam('criteria', [])], $this->kind()); }
		catch (\InvalidArgumentException $x) { return new JSONResponse(['error' => $x->getMessage()], 400); }
		$this->store->audit($this->access->uid(), 'quality_grid', null, ($this->kind() === 'wa' ? 'WhatsApp · ' : '') . count($g['criteria']) . ' critère(s)');
		return new JSONResponse($g);
	}

	/** Le commercial répond à son évaluation (compris / contesté) ; l'évaluateur est prévenu. */
	#[NoAdminRequired]
	public function ack(int $id): JSONResponse {
		if (!$this->access->can('quality_mine')) return $this->deny();
		try { $e = $this->quality->ack($id, $this->access->uid(), (int)$this->request->getParam('state', 0), (string)$this->request->getParam('comment', '')); }
		catch (\InvalidArgumentException $x) { return new JSONResponse(['error' => $x->getMessage()], 400); }
		if (!$e) return $this->deny();
		ClientNotify::clear($this->access->uid(), 'quality', (string)$id);
		$this->store->audit($this->access->uid(), 'quality_ack', null, 'évaluation ' . $id . ' · ' . ((int)$e['ack'] === 2 ? 'contestée' : 'comprise'));
		ClientNotify::send((string)$e['evaluator_uid'], 'quality_ack', 'quality_ack', (string)$e['recording_id'],
			['name' => $this->users->getDisplayName($this->access->uid()) ?: $this->access->uid(), 'state' => (int)$e['ack'], 'text' => mb_substr((string)$e['ack_comment'], 0, 200)]);
		return new JSONResponse(['evaluation' => $this->disclose($e)]);
	}

	#[NoAdminRequired]
	public function stats(): JSONResponse {
		$export = $this->request->getParam('export','')==='1';
		if (!$this->access->can('quality_scope') || ($export && !$this->access->can('quality_export'))) return $this->deny();
		$param = fn($key,$default='') => trim((string)$this->request->getParam($key,$default));
		$zone = new \DateTimeZone(Prefs::all()['tz']);
		$today = new \DateTimeImmutable('today',$zone);
		$parse = static function (string $day, \DateTimeImmutable $default) use ($zone): \DateTimeImmutable {
			if ($day==='') return $default;
			$date = \DateTimeImmutable::createFromFormat('!Y-m-d',$day,$zone);
			if (!$date || $date->format('Y-m-d')!==$day) throw new \InvalidArgumentException('Date invalide.');
			return $date;
		};

		$teams = Access::teams();
		$scope = TeamScope::users();
		if ($scope !== null) $teams = array_intersect_key($teams,array_flip(TeamScope::config()[$this->access->uid()] ?? []));
		$team = $param('team');
		if ($team!=='' && !array_key_exists($team,$teams)) return $this->deny();
		$agent = $param('agent');
		if ($agent!=='' && !TeamScope::canTarget($agent)) return $this->deny();
		$members = $team==='' ? null : array_map(fn($u)=>$u->getUID(),$this->groups->get($team)?->getUsers() ?? []);
		$internal = $this->access->can('quality_internal');
		try {
			$from = $parse($param('from'),$today->modify('-89 days'));
			$to = $parse($param('to'),$today);
			if ($from>$to) throw new \InvalidArgumentException('La date de début doit précéder la date de fin.');
			$rows = $this->quality->report($from->getTimestamp(),$to->modify('+1 day')->getTimestamp(),
				['agent'=>$agent,'evaluator'=>$param('evaluator'),'members'=>$members,'kind'=>$param('kind')],$internal);
		} catch (\InvalidArgumentException $error) {
			return new JSONResponse(['error'=>$error->getMessage()],400);
		}

		$stats = Quality::aggregate($rows);
		$stats['agents'] = $this->names($stats['agents'],['uid'=>'name']);
		foreach ($rows as &$row) {
			$scores = json_decode((string)$row['scores'],true) ?: [];
			$row['eliminatory_criteria'] = array_column(array_filter($scores,
				fn($criterion)=>!empty($criterion['eliminatory']) && !empty($criterion['value'])),'label');
			if (empty($row['prospect_id']) || !TeamScope::canSee($row['dossier_owner']??null) || !TeamScope::canTarget((string)($row['recording_agent']??''))) {
				$row['prospect_id'] = null;
				unset($row['firstname'],$row['lastname'],$row['wilaya'],$row['product']);
			}
			unset($row['scores'],$row['dossier_owner'],$row['recording_agent']);
			if ($export) $row['criteria_scores'] = $scores;
		}
		unset($row);
		$rows = $this->names($rows,['agent_uid'=>'agent_name','evaluator_uid'=>'evaluator_name']);
		$sort = $param('sort','updated_at');
		$numeric = ['updated_at','score','eliminated','ack'];
		if (!in_array($sort,array_merge($numeric,['agent_name','evaluator_name']),true)) $sort = 'updated_at';
		$direction = $param('dir')==='asc' ? 1 : -1;
		usort($rows,static function ($a,$b) use ($sort,$numeric,$direction): int {
			$order = in_array($sort,$numeric,true) ? ((int)$a[$sort] <=> (int)$b[$sort]) : strnatcasecmp($a[$sort],$b[$sort]);
			return $direction*$order ?: ((int)$b['id'] <=> (int)$a['id']);
		});
		$data = $stats + ['from'=>$from->format('Y-m-d'),'to'=>$to->format('Y-m-d'),'internal'=>$internal];
		if ($export) {
			$this->store->audit($this->access->uid(),'quality_export',null,count($rows).' évaluations · '.$data['from'].' → '.$data['to']);
			return new JSONResponse($data + ['rows'=>$rows]);
		}
		$options = $this->quality->reportUsers();
		$choices = [];
		foreach (['agents'=>'agent_uid','evaluators'=>'evaluator_uid'] as $key=>$column) {
			$ids = array_unique(array_filter(array_column($options,$column)));
			$choices[$key] = $this->names(array_map(fn($uid)=>['uid'=>$uid],$ids),['uid'=>'name']);
			usort($choices[$key],fn($a,$b)=>strnatcasecmp($a['name'],$b['name']));
		}
		$offset = min(max(0,(int)$param('offset','0')),intdiv(max(0,count($rows)-1),50)*50);
		return new JSONResponse($data + ['rows'=>array_slice($rows,$offset,50),'offset'=>$offset,
			'teams'=>array_map(fn($id,$name)=>['id'=>$id,'name'=>$name],array_keys($teams),array_values($teams)),
			'options'=>$choices]);
	}
}
