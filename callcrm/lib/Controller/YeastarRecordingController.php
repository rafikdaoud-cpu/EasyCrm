<?php
namespace OCA\CallCrm\Controller;

use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\{Access,Store,TeamScope,Transcripts,YeastarRecordings};
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\{JSONResponse,DataDownloadResponse,DataDisplayResponse};
use OCP\AppFramework\Http\Attribute\{NoAdminRequired,NoCSRFRequired};
use OCP\IRequest;

class YeastarRecordingController extends Controller {
    public function __construct(IRequest $request, private Access $access, private Store $store, private YeastarRecordings $recordings, private \OCP\IConfig $config) {
        parent::__construct(Application::APP_ID,$request);
    }
    private function manager(): bool { return in_array($this->access->role(),['admin','superviseur'],true); }
    private function visible(int $pid): bool {
        $p=$this->store->get($pid);
        return $p && self::mayListen($this->access->role(),$this->access->uid(),['prospect_id'=>$pid,'user_id'=>''],$p,$this->store->hasSharedAccess($pid,$this->access->uid()),false);
    }
    private function allowed(array $r): bool {
        $p=$r['prospect_id'] ? $this->store->get((int)$r['prospect_id']) : null;
        $shared=$p ? $this->store->hasSharedAccess((int)$r['prospect_id'],$this->access->uid()) : false;
        return self::mayListen($this->access->role(),$this->access->uid(),$r,$p,$shared,$this->access->can('quality'));
    }
    /** Écoute d'un enregistrement : service qualité (tout), responsables (tout), chacun ses propres appels (évaluations comprises, même
     *  sur la fiche d'un collègue ou sans fiche), commercial les appels de ses clients et des clients partagés avec lui. */
    public static function mayListen(string $role, string $uid, array $r, ?array $p, bool $shared, bool $quality): bool {
        if ($role==='none') return false;
        if ($quality || in_array($role,['admin','superviseur'],true)) return true;
        if ((string)($r['user_id'] ?? '')!=='' && $r['user_id']===$uid) return true;
        return $role==='commercial' && $p!==null && ($p['assigned_to']===$uid || $shared);
    }
    private function recordingList(?int $pid, bool $qualityOnly = false): JSONResponse {
        $result = $this->recordings->list($pid,max(0,(int)$this->request->getParam('offset',0)));
        $users = \OCP\Server::get(\OCP\IUserManager::class);
        if ($qualityOnly) {
            $result['rows'] = array_values(array_filter($result['rows'],static fn(array $row): bool =>
                $row['state']==='ready' && $row['user_id']!=='' && TeamScope::canTarget((string)$row['user_id'])));
        }
        $names = [];
        $canEvaluate = $pid!==null && $this->access->can('quality');
        foreach ($result['rows'] as &$row) {
            $uid = (string)$row['user_id'];
            $row['user_name'] = $uid === '' ? '' : ($names[$uid] ??= ($users->getDisplayName($uid) ?: ''));
            if ($row['user_name'] === $uid) $row['user_name'] = '';
            $row['can_evaluate'] = $canEvaluate && $row['state']==='ready' && $uid!=='' && TeamScope::canTarget($uid);
            unset($row['user_id']);
        }
        unset($row);
        return new JSONResponse($result);
    }
    #[NoAdminRequired]
    public function list(int $id): JSONResponse {
        if($this->visible($id))return $this->recordingList($id);
        $p = $this->access->can('quality') && $this->access->can('view') && $this->access->can('all') ? $this->store->get($id) : null;
        if(!$p || !TeamScope::canSee($p['assigned_to']))return new JSONResponse(['error'=>'Dossier introuvable'],404);
        return $this->recordingList($id,true);
    }
    #[NoAdminRequired]
    public function reconcile(int $id): JSONResponse {
        if (!$this->visible($id)) return new JSONResponse(['error'=>'Dossier introuvable'],404);
        $prospect = $this->store->get($id);
        if ($prospect) $this->recordings->attachUnlinkedForProspect($prospect);
        return new JSONResponse(['ok'=>true]);
    }
    #[NoAdminRequired]
    public function inbox(): JSONResponse {
        if(!$this->manager())return new JSONResponse(['error'=>'Accès refusé'],403);
        return $this->recordingList(null);
    }
    #[NoAdminRequired]
    public function callHistory(): JSONResponse {
        $role = $this->access->role();
        $export = $this->request->getParam('export','')==='1';
        if (!$this->access->canReadCallHistory() || ($export && !$this->access->can('export'))) {
            return new JSONResponse(['error'=>'Accès refusé'],403);
        }
        $filters = [];
        foreach (['from','to','user','client','number','status','direction','sort','dir'] as $key) {
            $value = $this->request->getParam($key, '');
            if (!is_string($value)) return new JSONResponse(['error'=>'Filtre invalide'],400);
            $filters[$key] = mb_substr(trim($value), 0, 120);
        }
        foreach (['from','to'] as $key) {
            $value = $filters[$key];
            if ($value === '') continue;
            $date = \DateTimeImmutable::createFromFormat('!Y-m-d', $value);
            if (!$date || $date->format('Y-m-d') !== $value) return new JSONResponse(['error'=>'Date invalide'],400);
        }
        if ($filters['from'] !== '' && $filters['to'] !== '' && $filters['from'] > $filters['to']) {
            return new JSONResponse(['error'=>'La date de fin précède la date de début.'],400);
        }
        $filters['number'] = preg_replace('/[^0-9+]/', '', $filters['number']);
        if (preg_match('/^(?:0|(?:00|\+)?213)(\d{9})$/D', $filters['number'], $match)) $filters['number'] = $match[1];
        $mask = $this->access->can('mask');
        if ($mask) $filters['number'] = '';  // ne pas deviner un numéro masqué par la recherche
        $uid = $role === 'commercial' ? $this->access->uid() : null;
        $includeAgents = !$export && $uid === null && $this->request->getParam('agents', '') === '1';
        $names = [];
        $users = $uid === null ? \OCP\Server::get(\OCP\IUserManager::class) : null;
        if ($includeAgents || ($uid === null && $filters['sort'] === 'agent')) {
            foreach ($this->recordings->callHistoryAgentIds() as $agent) {
                $names[$agent] = $users->getDisplayName($agent) ?: $agent;
            }
        }
        $offset = $export ? 0 : max(0, (int)$this->request->getParam('offset', 0));
        $fiche = \OCA\CallCrm\Service\FicheColumns::class;
        $derivedSort = in_array($filters['sort'], ['result','note','quality','evaluator',...$fiche::KEYS], true);
        $result = $this->recordings->callHistory($uid, $filters, $derivedSort ? 0 : $offset, $names, $export || $derivedSort ? 20000 : 50);
        if (($export || $derivedSort) && $result['has_more']) {
            return new JSONResponse(['error'=>'Plus de 20 000 appels correspondent. Choisissez une période plus courte.'],400);
        }
        $result['rows'] = $fiche::add($this->recordings->enrichHistory($result['rows'], $uid === null));
        $summaryRows = null;
        if ($derivedSort) {
            $column = $filters['sort'];
            $direction = $filters['dir'] === 'asc' ? 1 : -1;
            $labels = \OCA\CallCrm\Service\Statuses::labels();
            $value = static fn(array $row) => match ($column) {
                'quality' => $row['quality']['score'] ?? null,
                'evaluator' => ($row['quality']['evaluator'] ?? '') ?: null,
                'note' => $row['note'] ?: null,
                'result' => $row['result'] === '' ? null : ($labels[$row['result']] ?? $row['result']) . ' ' . $row['reason'],
                default => ($row[$column] ?? '') === '' ? null : $row[$column],
            };
            usort($result['rows'], static function(array $a, array $b) use ($value, $direction, $column, $fiche): int {
                $left = $value($a);
                $right = $value($b);
                $missing = ($left === null) <=> ($right === null);
                return $missing ?: ($left === null ? 0 : ($column === 'quality' || in_array($column, $fiche::DATES, true) ? $left <=> $right : strnatcasecmp((string)$left, (string)$right)) * $direction)
                    ?: ((int)$b['id'] <=> (int)$a['id']);
            });
            if (!$export) {
                if ($this->request->getParam('summary', '') === '1') $summaryRows = $result['rows'];
                $result['has_more'] = count($result['rows']) > $offset + 50;
                $result['rows'] = array_slice($result['rows'], $offset, 50);
            }
        }
        // Résumé par commercial sur toute la sélection (pas seulement la page affichée), à la demande (nouveau filtre).
        if (!$export && $this->request->getParam('summary', '') === '1') {
            $all = $summaryRows === null ? $this->recordings->callHistory($uid, $filters, 0, [], 20000) : null;
            if (!empty($all['has_more'])) {
                $result['summary_error'] = 'Plus de 20 000 appels : choisissez une période plus courte pour le résumé.';
            } else {
                $result['summary'] = [];
                $um = \OCP\Server::get(\OCP\IUserManager::class);
                foreach (\OCA\CallCrm\Service\YeastarRecordings::historySummary($summaryRows ?? $this->recordings->enrichHistory($all['rows'], true)) as $agent => $s) {
                    $result['summary'][] = ['uid' => (string)$agent, 'name' => $um->getDisplayName((string)$agent) ?: (string)$agent] + $s;
                }
                usort($result['summary'], fn($a, $b) => strnatcasecmp($a['name'], $b['name']));
            }
        }
        if ($users) {
            foreach ($result['rows'] as &$row) {
                $agent = $row['user_id'];
                $row['user_name'] = $agent === '' ? '' : ($names[$agent] ??= $users->getDisplayName($agent) ?: $agent);
            }
            unset($row);
        }
        if ($includeAgents) {
            asort($names, SORT_NATURAL | SORT_FLAG_CASE);
            $result['agents'] = [];
            foreach ($names as $agent => $name) $result['agents'][] = ['uid'=>(string)$agent,'name'=>$name];
        }
        if ($export) {
            $withPhone = !$mask && $this->access->can('export_phone');
            if (!$withPhone) {
                foreach ($result['rows'] as &$row) unset($row['phone'], $row['p_phone'], $row['p_email']);
                unset($row);
            }
            $result['export_phone'] = $withPhone;
            $this->store->audit($this->access->uid(),'export',null,count($result['rows']).' appel(s) de l’historique'
                .($withPhone?' avec téléphone':' sans téléphone'));
        } elseif ($mask) {
            foreach ($result['rows'] as &$row) {
                foreach (['phone','p_phone'] as $key) $row[$key] = Access::hidePhone((string)($row[$key] ?? ''));
                $row['p_email'] = '';
            }
            unset($row);
        }
        return new JSONResponse($result);
    }
    /** Onglet « Enregistrements » : tous les appels, réservé à l'administrateur et aux superviseurs. */
    #[NoAdminRequired]
    public function all(): JSONResponse {
        if(!$this->manager())return new JSONResponse(['error'=>'Accès refusé'],403);
        $p=fn($k)=>trim((string)$this->request->getParam($k,''));
        foreach(['from','to'] as $k)if($p($k)!==''&&!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$p($k)))return new JSONResponse(['error'=>'Date invalide'],400);
        $phone=preg_replace('/[^0-9+]/','',$p('phone'));
        $f=['q'=>mb_substr($p('q'),0,80),'direction'=>in_array($p('direction'),['inbound','outbound'],true)?$p('direction'):'',
            'user'=>mb_substr($p('user'),0,64),'from'=>$p('from'),'to'=>$p('to'),'audio'=>$p('audio')==='1',
            'link'=>in_array($p('link'),['linked','unlinked'],true)?$p('link'):'','phone'=>mb_substr($phone,0,40)];
        $offset=max(0,(int)$this->request->getParam('offset',0));
        if ($p('group')==='1') return new JSONResponse($this->recordings->searchGrouped($f,max(0,min(600,(int)$this->config->getAppValue('callcrm','missed_min_talk','25'))),$offset));
        return new JSONResponse($this->recordings->search($f,$offset));
    }
    #[NoAdminRequired]
    public function attach(int $id): JSONResponse {
        if(!$this->manager())return new JSONResponse(['error'=>'Accès refusé'],403);
        $pid=(int)$this->request->getParam('prospect_id',0);$r=$this->recordings->find($id);
        if(!$r || !$this->visible($pid))return new JSONResponse(['error'=>'Dossier ou audio introuvable'],404);
        $this->recordings->attach($id,$pid);return new JSONResponse(['ok'=>true]);
    }
    #[NoAdminRequired]
    public function retry(int $id): JSONResponse {
        if(!$this->manager())return new JSONResponse(['error'=>'Accès refusé'],403);
        try{$this->recordings->retry($id);return new JSONResponse(['ok'=>true]);}
        catch(\InvalidArgumentException $e){return new JSONResponse(['error'=>$e->getMessage()],400);}
    }
    /** Transcription d'un appel : mêmes personnes que l'écoute. */
    #[NoAdminRequired]
    public function transcript(int $id): JSONResponse {
        $r=$this->recordings->find($id);
        if(!$r || !$this->allowed($r))return new JSONResponse(['error'=>'Appel introuvable'],404);
        $transcripts=\OCP\Server::get(Transcripts::class);
        return new JSONResponse([
            'transcript'=>$transcripts->get($id), 'direction'=>$r['direction'], 'state'=>$transcripts->state($id,time()),
        ]);
    }
    #[NoAdminRequired]
    public function requestTranscript(int $id): JSONResponse {
        if(!Transcripts::isOwner($this->access->uid()))return new JSONResponse(['error'=>'Accès refusé'],403);
        $r=$this->recordings->find($id);
        if(!$r || !$this->allowed($r) || $r['state']!=='ready')return new JSONResponse(['error'=>'Enregistrement indisponible'],404);
        $transcripts=\OCP\Server::get(Transcripts::class);
        if(!$transcripts->enabled())return new JSONResponse(['error'=>'Autorisez le service de transcription dans Administration.'],409);
        $transcripts->enqueue($id,time());
        return new JSONResponse(['ok'=>true]);
    }
    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function audio(int $id): DataDownloadResponse|DataDisplayResponse|JSONResponse {
        $r=$this->recordings->find($id);
        if(!$r || !$this->allowed($r))return new JSONResponse(['error'=>'Audio introuvable'],404);
        $download=$this->request->getParam('download','0')==='1';
        if($download && $this->access->role()!=='admin')return new JSONResponse(['error'=>'Téléchargement des enregistrements réservé à l’administrateur.'],403);
        try{$bytes=$this->recordings->bytes($r);}catch(\Throwable $e){return new JSONResponse(['error'=>'Audio indisponible'],404);}
        $name='appel-'.$id.($r['mime']==='audio/wav'?'.wav':'.mp3');
        $response=$download ? new DataDownloadResponse($bytes,$name,$r['mime']) : new DataDisplayResponse($bytes,200,['Content-Type'=>$r['mime']]);
        $response->addHeader('Cache-Control','private, no-store');
        $response->addHeader('X-Content-Type-Options','nosniff');
        return $response;
    }
}
