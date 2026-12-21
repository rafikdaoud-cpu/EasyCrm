<?php
namespace OCA\CallCrm\Service;

use OCP\IDBConnection;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\DB\QueryBuilder\IQueryBuilder;

/** Durable, private audio copies. Only controllers decide who can read them. */
class YeastarRecordings {
    public const MAX_SIZE = 67108864;
    /** En dessous, un appel qui n'est passé par aucun poste de commercial n'a pas d'audio utile (SVI, file, raccroché). */
    public const SHORT_SECONDS = 30;
    public function __construct(private IDBConnection $db, private IAppData $data,
        private YeastarClient $client, private YeastarSettings $settings) {}

    public static function parse(array $event): ?array {
        if ((int)($event['type'] ?? 0) !== 30012) return null;
        if (isset($event['sn']) && !is_scalar($event['sn'])) throw new \InvalidArgumentException('CDR invalide.');
        $m = $event['msg'] ?? [];
        if (is_string($m)) $m = json_decode($m, true, 32, JSON_THROW_ON_ERROR);
        if (!is_array($m)) throw new \InvalidArgumentException('CDR invalide.');
        foreach (['call_id','call_from','call_to','type','recording','time_start','status','uid'] as $key) {
            if (isset($m[$key]) && !is_scalar($m[$key])) throw new \InvalidArgumentException('CDR invalide.');
        }
        $direction = strtolower((string)($m['type'] ?? ''));
        if (!in_array($direction, ['inbound','outbound'], true)) return null;
        $call = (string)($m['call_id'] ?? '');
        $file = (string)($m['recording'] ?? '');
        if ($call === '' || strlen($call) > 128 || strlen($file) > 255) throw new \InvalidArgumentException('CDR invalide.');
        if ($file !== '' && !self::validFilename($file)) throw new \InvalidArgumentException('Nom audio invalide.');
        $phone = YeastarEvents::number((string)($m[$direction === 'inbound' ? 'call_from' : 'call_to'] ?? ''));
        $extension = (string)($m[$direction === 'inbound' ? 'call_to' : 'call_from'] ?? '');
        if (!preg_match('/^\+?\d{3,20}$/D', $phone) || strlen($extension) > 32) throw new \InvalidArgumentException('Numéro CDR invalide.');
        $duration = filter_var($m['talk_duration'] ?? 0, FILTER_VALIDATE_INT);
        if ($duration === false || $duration < 0 || $duration > 604800) throw new \InvalidArgumentException('Durée CDR invalide.');
        $total = $m['call_duration'] ?? $m['duration'] ?? null;
        $total = $total === null || $total === '' ? null : filter_var($total, FILTER_VALIDATE_INT);
        if ($total === false || ($total !== null && ($total < 0 || $total > 604800))) $total = null;
        return ['source_key'=>hash('sha256', json_encode([(string)($event['sn'] ?? ''), $call, (string)($m['uid'] ?? ''), $file])),
            'call_id'=>$call, 'phone'=>$phone, 'extension'=>$extension, 'direction'=>$direction,
            'call_status'=>substr((string)($m['status'] ?? ''),0,32), 'started_at'=>substr((string)($m['time_start'] ?? ''),0,32),
            'talk_duration'=>$duration, 'call_duration'=>$total, 'recording'=>$file];
    }

    /** Appel court (moins de 30 s au total) qui n'a touché aucun poste de commercial : audio non récupéré. */
    public static function shortWithoutAgent(array $row, array $agentExtensions): bool {
        $agents = array_map('strval', $agentExtensions);
        if (in_array((string)$row['extension'], $agents, true)) return false;
        // Appel passé par une file : le détail ne porte que le numéro de la file ; le poste qui a décroché figure dans le nom de l'audio.
        $answeredBy = self::answeredBy((string)($row['recording'] ?? ''));
        if ($answeredBy !== '' && (in_array($answeredBy, $agents, true)
            || (($row['call_status'] ?? '') === 'ANSWERED' && $answeredBy !== (string)$row['extension']))) return false;
        return (int)($row['call_duration'] ?? $row['talk_duration'] ?? 0) < self::SHORT_SECONDS;
    }

    /** Poste qui a pris l'appel, lu dans le nom de l'audio Yeastar (« …-<numéro>-<poste>-Inbound.wav »), sinon ''. */
    public static function answeredBy(string $file): string {
        return preg_match('/-(\d{1,10})-Inbound\.(?:wav|mp3)$/iD', $file, $m) ? $m[1] : '';
    }

    public static function validFilename(string $name): bool {
        return strlen($name) <= 255 && preg_match('/^[A-Za-z0-9][A-Za-z0-9_.+ -]*\.(wav|mp3)$/iD', $name)
            && !str_contains($name, '..');
    }

    public function find(int $id): ?array {
        $q=$this->db->getQueryBuilder();
        return $q->select('*')->from('callcrm_pbx_recordings')->where($q->expr()->eq('id',$q->createNamedParameter($id)))->executeQuery()->fetch() ?: null;
    }
    private function update(int $id, array $values): void {
        $q=$this->db->getQueryBuilder();$q->update('callcrm_pbx_recordings');
        foreach($values as $key=>$value) $q->set($key,$q->createNamedParameter($value));
        $q->where($q->expr()->eq('id',$q->createNamedParameter($id)))->executeStatement();
    }
    public function attachUnlinkedForProspect(array $prospect): void {
        $phone = YeastarEvents::number((string)$prospect['phone']);
        if ($phone === '') return;
        $variants = YeastarEvents::phoneVariants($phone);
        $q = $this->db->getQueryBuilder();
        $ids = $q->select('id')->from('callcrm_prospects')
            ->where($q->expr()->in('phone',$q->createNamedParameter($variants,IQueryBuilder::PARAM_STR_ARRAY)))
            ->setMaxResults(2)->executeQuery()->fetchAll();
        $pid = (int)$prospect['id'];
        if (count($ids) !== 1 || (int)$ids[0]['id'] !== $pid) return;

        $q = $this->db->getQueryBuilder();
        // Tout l'historique d'appels du numéro est rattaché (plus de fenêtre de 24 h) : le garde-fou ci-dessus
        // (un seul prospect porte ce numéro) évite les mauvais rattachements, et l'ancien backlog se résorbe.
        $q->update('callcrm_pbx_recordings')->set('prospect_id',$q->createNamedParameter($pid,IQueryBuilder::PARAM_INT))
            ->where($q->expr()->isNull('prospect_id'))
            ->andWhere($q->expr()->in('phone',$q->createNamedParameter($variants,IQueryBuilder::PARAM_STR_ARRAY)))
            ->executeStatement();
    }

    public function list(?int $pid, int $offset=0): array {
        $q=$this->db->getQueryBuilder();$q->select('*')->from('callcrm_pbx_recordings');
        $q->where($pid===null ? $q->expr()->isNull('prospect_id') : $q->expr()->eq('prospect_id',$q->createNamedParameter($pid)));
        // À rattacher : seulement les appels dont l'enregistrement audio est disponible (sans audio, rien à écouter ni à classer).
        if($pid===null)$q->andWhere($q->expr()->eq('state',$q->createNamedParameter('ready')));
        $rows=$q->orderBy('id','DESC')->setFirstResult(max(0,$offset))->setMaxResults(51)->executeQuery()->fetchAll();
        return ['rows'=>array_map(fn($r)=>array_intersect_key($r,array_flip(['id','phone','extension','user_id','direction','call_status','started_at','talk_duration','state','error','size','created_at','call_duration'])),array_slice($rows,0,50)), 'has_more'=>count($rows)>50];
    }
    /** Filtres communs à la liste détaillée et à la liste groupée par numéro. */
    private function filters(IQueryBuilder $q, array $f): void {
        if (($f['q'] ?? '') !== '') { $like = '%' . $this->db->escapeLikeParameter($f['q']) . '%'; $q->andWhere($q->expr()->orX($q->expr()->iLike('r.phone', $q->createNamedParameter($like)), $q->expr()->iLike('p.lastname', $q->createNamedParameter($like)), $q->expr()->iLike('p.firstname', $q->createNamedParameter($like)), $q->expr()->iLike('r.extension', $q->createNamedParameter($like)))); }
        if (($f['phone'] ?? '') !== '') $q->andWhere($q->expr()->eq('r.phone', $q->createNamedParameter($f['phone'])));
        if (($f['direction'] ?? '') !== '') $q->andWhere($q->expr()->eq('r.direction', $q->createNamedParameter($f['direction'])));
        if (($f['user'] ?? '') !== '') $q->andWhere($q->expr()->eq('r.user_id', $q->createNamedParameter($f['user'])));
        if (($f['from'] ?? '') !== '') $q->andWhere($q->expr()->gte('r.started_at', $q->createNamedParameter($f['from'] . ' 00:00:00')));
        if (($f['to'] ?? '') !== '') $q->andWhere($q->expr()->lte('r.started_at', $q->createNamedParameter($f['to'] . ' 23:59:59')));
        if (!empty($f['audio'])) $q->andWhere($q->expr()->eq('r.state', $q->createNamedParameter('ready')));
        if (($f['link'] ?? '') === 'linked') $q->andWhere($q->expr()->isNotNull('r.prospect_id'));
        if (($f['link'] ?? '') === 'unlinked') $q->andWhere($q->expr()->isNull('r.prospect_id'));
    }
    /** Liste filtrée de tous les appels (50 par page), avec le nom du client rattaché. */
    public function search(array $f, int $offset=0): array {
        $q=$this->db->getQueryBuilder();
        $q->select('r.id','r.phone','r.extension','r.user_id','r.direction','r.call_status','r.started_at','r.talk_duration','r.state','r.error','r.size','r.created_at','r.prospect_id','p.lastname','p.firstname')
          ->from('callcrm_pbx_recordings','r')->leftJoin('r','callcrm_prospects','p',$q->expr()->eq('p.id','r.prospect_id'));
        $this->filters($q, $f);
        $rows=$q->orderBy('r.id','DESC')->setFirstResult(max(0,$offset))->setMaxResults(51)->executeQuery()->fetchAll();
        return ['rows'=>array_map(function($r){$r['client']=$r['prospect_id']?trim(($r['lastname']??'').' '.($r['firstname']??'')):'';unset($r['lastname'],$r['firstname']);return $r;},array_slice($rows,0,50)),'has_more'=>count($rows)>50];
    }
    /** One page of CDRs, including calls without an audio file. */
    public function callHistory(?string $uid, array $filters, int $offset, array $agentNames = [], int $limit = 50): array {
        $q = $this->db->getQueryBuilder();
        $q->select('r.id', 'r.phone', 'r.user_id', 'r.direction', 'r.call_status', 'r.started_at', 'r.created_at',
            'r.talk_duration', 'p.lastname', 'p.firstname', 'p.c2')->selectAlias('p.id', 'prospect_id')->from('callcrm_pbx_recordings', 'r');
        // Yeastar also sends ANSWERED when the inbound call was picked up by the IVR.
        $closed = InboundOutcome::closedDestinations();
        $historyStatus = function () use ($q,$closed) {
            $destinations = array_map(fn($value)=>$q->createNamedParameter($value),$closed);
            $closedCase = $destinations ? "WHEN r.direction = 'inbound' AND COALESCE(r.user_id, '') = ''
                AND r.extension IN (".implode(',',$destinations).") THEN 'CLOSED_IVR' " : '';
            return $q->createFunction("CASE ".$closedCase."WHEN r.direction = 'inbound' AND r.call_status = 'ANSWERED'
                AND COALESCE(r.user_id, '') = '' THEN 'SYSTEM_ANSWER' ELSE r.call_status END");
        };
        $status = $historyStatus();
        $q->selectAlias($status, 'history_status');
        $client = $q->expr()->eq('p.id', 'r.prospect_id');
        if ($uid !== null) {
            $filters['user'] = $uid;
            $q->leftJoin('r', 'callcrm_shared_clients', 'shared',
                $q->expr()->andX($q->expr()->eq('shared.prospect_id', 'r.prospect_id'),
                    $q->expr()->eq('shared.grantee', $q->createNamedParameter($uid))));
            $client = $q->expr()->andX($client, $q->expr()->orX(
                $q->expr()->eq('p.assigned_to', $q->createNamedParameter($uid)),
                $q->expr()->isNotNull('shared.grantee')));
            $q->andWhere($q->expr()->orX($q->expr()->eq('r.direction', $q->createNamedParameter('outbound')),
                $q->expr()->eq('r.call_status', $q->createNamedParameter('ANSWERED'))));
        }
        $q->leftJoin($uid === null ? 'r' : 'shared', 'callcrm_prospects', 'p', $client);
        $this->filters($q, $filters);
        if ($filters['status'] !== '') $q->andWhere($q->expr()->eq($historyStatus(), $q->createNamedParameter($filters['status'])));
        if ($filters['client'] !== '') {
            // Match either name regardless of the order in which the user enters it.
            foreach (preg_split('/\s+/u', trim($filters['client'])) as $part) {
                $term = '%' . $this->db->escapeLikeParameter($part) . '%';
                $q->andWhere($q->expr()->orX($q->expr()->iLike('p.lastname', $q->createNamedParameter($term)),
                    $q->expr()->iLike('p.firstname', $q->createNamedParameter($term))));
            }
        }
        if ($filters['number'] !== '') {
            $number = $this->db->escapeLikeParameter($filters['number']);
            $q->andWhere($q->expr()->like('r.phone', $q->createNamedParameter('%' . $number . '%')));
        }
        $columns = ['date'=>'r.started_at', 'agent'=>'r.user_id', 'client'=>'p.lastname', 'phone'=>'r.phone',
            'direction'=>'r.direction', 'status'=>'history_status', 'duration'=>'r.talk_duration', 'category'=>'p.c2'];
        $order = $columns[$filters['sort']] ?? 'r.started_at';
        if ($order === 'r.user_id' && $agentNames) {
            $cases = [];
            foreach ($agentNames as $agent => $name) {
                $key = $q->createNamedParameter((string)$agent);
                $label = $q->createNamedParameter($name);
                $cases[] = 'WHEN ' . $key . ' THEN ' . $label;
            }
            $q->selectAlias($q->createFunction('CASE r.user_id ' . implode(' ', $cases) . ' ELSE r.user_id END'), 'agent_sort');
            $order = 'agent_sort';
        }
        $q->orderBy($order, $filters['dir'] === 'asc' ? 'ASC' : 'DESC')
            ->addOrderBy('r.id', 'DESC')->setFirstResult(max(0, $offset))->setMaxResults($limit+1);
        $rows = $q->executeQuery()->fetchAll();
        foreach ($rows as &$row) unset($row['agent_sort']);
        unset($row);
        return ['rows'=>array_slice($rows, 0, $limit), 'has_more'=>count($rows) > $limit];
    }
    /**
     * Détail par appel (03/12/2026) : qualification et note saisies par le commercial pour ce client juste après l'appel
     * (même compte, même fiche, de 30 min avant à 2 h après la fin de l'appel, chaque classement compté une fois),
     * note qualité de l'appel (grille « appel ») et son évaluateur.
     */
    public function enrichHistory(array $rows, bool $byPhone = false, bool $withQuality = true): array {
        if (!$rows) return $rows;
        // Appel non rattaché à une fiche (souvent un entrant) : la fiche est cherchée par le numéro (nom, type de demande, qualification).
        $local = fn($p) => preg_match('/^(?:0|(?:00|\+)?213)(\d{9})$/D', preg_replace('/[^0-9+]/', '', (string)$p), $m) ? '0' . $m[1] : '';
        // Réservé aux responsables : un commercial ne voit que ses clients et ceux partagés avec lui (règle de l'historique).
        $phones = !$byPhone ? [] : array_values(array_unique(array_filter(array_map(fn($r) => empty($r['prospect_id']) ? $local($r['phone'] ?? '') : '', $rows))));
        $byPhone = [];
        foreach (array_chunk($phones, 500) as $chunk) {
            $q = $this->db->getQueryBuilder();
            foreach ($q->select('id', 'phone', 'lastname', 'firstname', 'c2')->from('callcrm_prospects')
                ->where($q->expr()->in('phone', $q->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)))
                ->andWhere($q->expr()->isNull('archived_at'))->orderBy('id', 'ASC')->executeQuery()->fetchAll() as $p) {
                $byPhone[$p['phone']] ??= $p;  // la plus ancienne fiche active du numéro
            }
        }
        foreach ($rows as &$r) {
            if (empty($r['prospect_id']) && ($p = $byPhone[$local($r['phone'] ?? '')] ?? null)) {
                $r['prospect_id'] = (int)$p['id']; $r['lastname'] = $p['lastname']; $r['firstname'] = $p['firstname']; $r['c2'] = $p['c2'];
            }
        }
        unset($r);
        $pids = array_values(array_unique(array_filter(array_map(fn($r) => (int)($r['prospect_id'] ?? 0), $rows))));
        $times = array_map(static fn($r) => (int)($r['created_at'] ?? 0), $rows);
        $from = min($times) - 1800;
        $until = max($times) + 7200;
        $calls = [];
        foreach (array_chunk($pids, 500) as $chunk) {
            $q = $this->db->getQueryBuilder();
            foreach ($q->select('id', 'prospect_id', 'user_id', 'result', 'reason', 'note', 'created_at')->from('callcrm_calls')
                ->where($q->expr()->in('prospect_id', $q->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
                ->andWhere($q->expr()->gte('created_at', $q->createNamedParameter($from, IQueryBuilder::PARAM_INT)))
                ->andWhere($q->expr()->lte('created_at', $q->createNamedParameter($until, IQueryBuilder::PARAM_INT)))
                ->orderBy('created_at', 'ASC')->executeQuery()->fetchAll() as $c) {
                $calls[(int)$c['prospect_id'] . '|' . $c['user_id']][] = $c;
            }
        }
        $quality = [];
        foreach (array_chunk($withQuality ? array_map(fn($r) => (int)$r['id'], $rows) : [], 500) as $chunk) {
            $q = $this->db->getQueryBuilder();
            foreach ($q->select('recording_id', 'score', 'eliminated', 'evaluator_uid')->from('callcrm_quality')
                ->where($q->expr()->in('recording_id', $q->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
                ->andWhere($q->expr()->eq('kind', $q->createNamedParameter('call')))->executeQuery()->fetchAll() as $e) {
                $quality[(int)$e['recording_id']] = $e;
            }
        }
        $users = $quality ? \OCP\Server::get(\OCP\IUserManager::class) : null;
        $used = [];
        $order = array_keys($rows);  // le plus ancien appel prend son classement en premier ; l'ordre d'affichage reste celui demandé
        usort($order, fn($x, $y) => (int)$rows[$x]['created_at'] <=> (int)$rows[$y]['created_at']);
        foreach ($order as $i) {
            $r = &$rows[$i];
            $r['result'] = $r['reason'] = $r['note'] = ''; $r['quality'] = null;
            $end = (int)($r['created_at'] ?? 0); $best = null;
            foreach ($calls[(int)($r['prospect_id'] ?? 0) . '|' . $r['user_id']] ?? [] as $c) {
                $t = (int)$c['created_at'];
                if (isset($used[$c['id']]) || $t < $end - 1800 || $t > $end + 7200) continue;
                if ($best === null || abs($t - $end) < abs((int)$best['created_at'] - $end)) $best = $c;
            }
            if ($best) { $used[$best['id']] = true; $r['result'] = $best['result']; $r['reason'] = (string)$best['reason']; $r['note'] = (string)$best['note']; }
            if ($e = $quality[(int)$r['id']] ?? null) {
                $r['quality'] = ['score' => $e['score'] === null ? null : (float)$e['score'], 'eliminated' => (bool)$e['eliminated'],
                    'evaluator' => $users->getDisplayName((string)$e['evaluator_uid']) ?: (string)$e['evaluator_uid']];
            }
            unset($r);
        }
        return $rows;
    }

    /** Résumé par commercial des appels filtrés : entrants répondus / non répondus, sortants aboutis / non aboutis, temps parlé, qualifiés, qualité. */
    public static function historySummary(array $rows): array {
        $out = [];
        foreach ($rows as $r) {
            $u = (string)($r['user_id'] ?? ''); if ($u === '') continue;
            $a = &$out[$u]; $a ??= ['in_answered' => 0, 'in_missed' => 0, 'out_answered' => 0, 'out_failed' => 0, 'talk' => 0, 'qualified' => 0, 'quality' => [], 'results' => []];
            $ok = ($r['call_status'] ?? '') === 'ANSWERED';
            $a[($r['direction'] === 'inbound' ? 'in_' : 'out_') . ($ok ? 'answered' : ($r['direction'] === 'inbound' ? 'missed' : 'failed'))]++;
            $a['talk'] += (int)($r['talk_duration'] ?? 0);
            if (($r['result'] ?? '') !== '') { $a['qualified']++; $a['results'][$r['result']] = ($a['results'][$r['result']] ?? 0) + 1; }
            if (!empty($r['quality']) && $r['quality']['score'] !== null) $a['quality'][] = $r['quality']['eliminated'] ? 0.0 : $r['quality']['score'];
            unset($a);
        }
        foreach ($out as &$a) {
            $answered = $a['in_answered'] + $a['out_answered'];
            $a['talk_avg'] = $answered ? (int)round($a['talk'] / $answered) : 0;
            $a['quality_count'] = count($a['quality']); $a['quality_avg'] = $a['quality'] ? round(array_sum($a['quality']) / count($a['quality']), 1) : null;
            unset($a['quality']);
        }
        unset($a);
        return $out;
    }

    public function callHistoryAgentIds(): array {
        $q = $this->db->getQueryBuilder();
        $q->select('user_id')->from('callcrm_pbx_recordings')
            ->where($q->expr()->neq('user_id', $q->createNamedParameter('')))->groupBy('user_id');
        return array_column($q->executeQuery()->fetchAll(), 'user_id');
    }
    /**
     * Même sélection, regroupée par numéro (50 numéros par page) : appels distincts (identifiant PBX), entrants,
     * sortants, appels répondus par une personne (poste d'un commercial ou conversation ≥ $minTalk s), audios, dernier appel.
     */
    public function searchGrouped(array $f, int $minTalk, int $offset=0): array {
        $q=$this->db->getQueryBuilder();$t=max(0,$minTalk);
        $q->select('r.phone')
          ->selectAlias($q->createFunction('COUNT(DISTINCT r.call_id)'),'calls')
          ->selectAlias($q->createFunction("COUNT(DISTINCT CASE WHEN r.direction = 'inbound' THEN r.call_id END)"),'inbound')
          ->selectAlias($q->createFunction("COUNT(DISTINCT CASE WHEN r.direction = 'outbound' THEN r.call_id END)"),'outbound')
          ->selectAlias($q->createFunction("COUNT(DISTINCT CASE WHEN r.call_status = 'ANSWERED' AND (r.direction = 'outbound' OR r.user_id <> '' OR r.talk_duration >= $t) THEN r.call_id END)"),'answered')
          ->selectAlias($q->createFunction("SUM(CASE WHEN r.state = 'ready' THEN 1 ELSE 0 END)"),'audios')
          ->selectAlias($q->createFunction('MAX(r.created_at)'),'last_at')
          ->selectAlias($q->createFunction('MIN(r.created_at)'),'first_at')
          ->selectAlias($q->createFunction('MAX(r.prospect_id)'),'prospect_id')
          ->from('callcrm_pbx_recordings','r')->leftJoin('r','callcrm_prospects','p',$q->expr()->eq('p.id','r.prospect_id'));
        $this->filters($q, $f);
        $rows=$q->groupBy('r.phone')->orderBy($q->createFunction('MAX(r.created_at)'),'DESC')->setFirstResult(max(0,$offset))->setMaxResults(51)->executeQuery()->fetchAll();
        $rows=array_slice($rows,0,50);$names=[];
        $ids=array_values(array_unique(array_filter(array_map(fn($r)=>(int)$r['prospect_id'],$rows))));
        if ($ids) { $q=$this->db->getQueryBuilder(); foreach ($q->select('id','lastname','firstname')->from('callcrm_prospects')->where($q->expr()->in('id',$q->createNamedParameter($ids,IQueryBuilder::PARAM_INT_ARRAY)))->executeQuery()->fetchAll() as $p) $names[(int)$p['id']]=trim(($p['lastname']??'').' '.($p['firstname']??'')); }
        return ['rows'=>array_map(fn($r)=>['phone'=>$r['phone'],'calls'=>(int)$r['calls'],'inbound'=>(int)$r['inbound'],'outbound'=>(int)$r['outbound'],'answered'=>(int)$r['answered'],
            'audios'=>(int)$r['audios'],'last_at'=>(int)$r['last_at'],'first_at'=>(int)$r['first_at'],'prospect_id'=>$r['prospect_id']?(int)$r['prospect_id']:null,'client'=>$names[(int)$r['prospect_id']]??''],$rows),
            'has_more'=>count($rows)===50 && $this->moreGroups($f,$offset)];
    }
    private function moreGroups(array $f, int $offset): bool {
        $q=$this->db->getQueryBuilder();$q->select('r.phone')->from('callcrm_pbx_recordings','r')->leftJoin('r','callcrm_prospects','p',$q->expr()->eq('p.id','r.prospect_id'));
        $this->filters($q,$f);
        return (bool)$q->groupBy('r.phone')->setFirstResult($offset+50)->setMaxResults(1)->executeQuery()->fetchOne();
    }
    public function attach(int $id, int $pid): void { $this->update($id,['prospect_id'=>$pid]); }
    public function retry(int $id): void {
        $r=$this->find($id);
        if (!$r || $r['state']!=='failed') throw new \InvalidArgumentException('Seul un téléchargement en échec peut être relancé.');
        $q=$this->db->getQueryBuilder();$q->update('callcrm_pbx_recordings');
        foreach(['state'=>'queued','attempts'=>0,'next_attempt'=>0,'lease_until'=>0,'error'=>''] as $k=>$v)$q->set($k,$q->createNamedParameter($v));
        $q->where($q->expr()->eq('id',$q->createNamedParameter($id)))->andWhere($q->expr()->eq('state',$q->createNamedParameter('failed')))->executeStatement();
    }
    private function folder(string $name) {
        if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/D',$name)) throw new \RuntimeException('Dossier audio invalide.');
        try { return $this->data->getFolder($name); }
        catch (NotFoundException $e) { return $this->data->newFolder($name); }
    }
    public function bytes(array $row): string {
        if ($row['state']!=='ready') throw new \RuntimeException('Audio indisponible.');
        return $this->folder($row['storage_folder'])->getFile($row['source_key'])->getContent();
    }
    public function processQueue(): void {
        $config=$this->settings->settings();
        if (!$config['enabled'] || !$config['recordings_enabled']) return;
        $q=$this->db->getQueryBuilder();
        $rows=$q->select('*')->from('callcrm_pbx_recordings')
            ->where($q->expr()->in('state',$q->createNamedParameter(['queued','processing'],IQueryBuilder::PARAM_STR_ARRAY)))
            ->andWhere($q->expr()->lt('next_attempt',$q->createNamedParameter(time())))
            ->andWhere($q->expr()->lt('lease_until',$q->createNamedParameter(time())))
            ->orderBy('id','ASC')->setMaxResults(50)->executeQuery()->fetchAll();
        $deadline=microtime(true)+180;
        foreach ($rows as $row) {
            if(microtime(true)>=$deadline)break;
            // Atomic lease prevents overlapping cron workers from downloading twice.
            $claim=$this->db->getQueryBuilder();$claim->update('callcrm_pbx_recordings')
                ->set('state',$claim->createNamedParameter('processing'))
                ->set('lease_until',$claim->createNamedParameter(time()+600))
                ->where($claim->expr()->eq('id',$claim->createNamedParameter($row['id'])))
                ->andWhere($claim->expr()->eq('state',$claim->createNamedParameter($row['state'])))
                ->andWhere($claim->expr()->eq('lease_until',$claim->createNamedParameter($row['lease_until'])));
            if ($claim->executeStatement()!==1) continue;
            $error='L’adresse Yeastar a changé depuis cet appel : vérifier le serveur source.';
            try {
                if($row['pbx_url']!==$config['url'])throw new \RuntimeException('Adresse PBX modifiée.');
                $error='Audio indisponible : vérifier le fichier Yeastar, les droits API, le réseau et la taille maximale configurée.';
                $audio=$this->client->downloadRecording($row['recording']);
                $error='Écriture impossible : vérifier l’espace et les droits du stockage Nextcloud.';
                $folder=$this->folder($row['storage_folder']);
                try { $file=$folder->getFile($row['source_key']); }
                catch(NotFoundException $e) { $file=$folder->newFile($row['source_key']); }
                // A deterministic private name makes retry after a worker crash safe.
                $file->putContent($audio['bytes']);
                $this->update((int)$row['id'],['state'=>'ready','mime'=>$audio['mime'],'size'=>strlen($audio['bytes']),'lease_until'=>0,'error'=>'']);
            } catch (\Throwable $e) {
                $attempt=(int)$row['attempts']+1;
                $this->update((int)$row['id'],['state'=>$attempt>=12?'failed':'queued','attempts'=>$attempt,
                    'next_attempt'=>time()+min(3600,60*(2**min($attempt,6))),'lease_until'=>0,
                    'error'=>$error]);
            }
        }
    }
}
