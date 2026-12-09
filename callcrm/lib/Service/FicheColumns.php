<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

/** Colonnes « fiche client » ajoutables aux listes des rapports (menu « Colonnes » de chaque tableau). */
final class FicheColumns {
    public const KEYS = ['p_phone','p_email','p_wilaya','p_source','p_product','p_status','p_employment','p_salary','p_owner','p_team',
        'p_created_at','p_assigned_by','p_assigned_at','p_last_call_at','p_callback_at'];
    public const DATES = ['p_created_at','p_assigned_at','p_last_call_at','p_callback_at'];

    /** Champs de la fiche client de chaque ligne (colonnes ajoutables dans « Colonnes ») ; prospect_id est déjà filtré selon le périmètre. */
    public static function add(array $rows): array {
        $db = \OCP\Server::get(\OCP\IDBConnection::class);
        $gm = \OCP\Server::get(\OCP\IGroupManager::class);
        $ids = array_values(array_unique(array_map('intval',array_filter(array_column($rows,'prospect_id')))));
        $fiches = [];
        if ($ids) {
            $q = $db->getQueryBuilder();
            foreach ($q->select('id','phone','email','wilaya','source','product_category','status','employment_type','salary','assigned_to','created_at','last_call_at','callback_at')
                ->from('callcrm_prospects')->where($q->expr()->in('id',$q->createNamedParameter($ids,\OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT_ARRAY)))
                ->executeQuery()->fetchAll() as $f) $fiches[(int)$f['id']] = $f;
            $q = $db->getQueryBuilder();
            foreach ($q->select('prospect_id','user_id','created_at')->from('callcrm_client_events')
                ->where($q->expr()->eq('kind',$q->createNamedParameter('assign')))
                ->andWhere($q->expr()->in('prospect_id',$q->createNamedParameter($ids,\OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT_ARRAY)))
                ->orderBy('created_at')->addOrderBy('id')->executeQuery()->fetchAll() as $e) {
                $fiches[(int)$e['prospect_id']]['assigned_by'] = (string)$e['user_id'];
                $fiches[(int)$e['prospect_id']]['assigned_at'] = (int)$e['created_at'];
            }
        }
        $teamOf = [];
        foreach (Access::teams() as $gid=>$label) foreach ($gm->get($gid)?->getUsers() ?? [] as $u) $teamOf[$u->getUID()] ??= $label;
        $um = \OCP\Server::get(\OCP\IUserManager::class);
        $names = [];
        $name = function (string $uid) use (&$names,$um): string {
            if ($uid==='') return '';
            if ($uid==='chatbot') return 'Robot WhatsApp';
            if (in_array($uid,['system','auto'],true)) return 'Automatique';
            return $names[$uid] ??= ($um->getDisplayName($uid) ?: $uid);
        };
        $date = fn($v)=>$v ? (int)$v : null;
        foreach ($rows as &$row) {
            $f = $fiches[(int)($row['prospect_id'] ?? 0)] ?? [];
            $owner = (string)($f['assigned_to'] ?? '');
            $row += ['p_phone'=>(string)($f['phone'] ?? ''),'p_email'=>(string)($f['email'] ?? ''),'p_wilaya'=>(string)($f['wilaya'] ?? ''),
                'p_source'=>(string)($f['source'] ?? ''),'p_product'=>(string)($f['product_category'] ?? ''),'p_status'=>(string)($f['status'] ?? ''),
                'p_employment'=>(string)($f['employment_type'] ?? ''),'p_salary'=>(string)($f['salary'] ?? ''),'p_owner'=>$name($owner),'p_team'=>$teamOf[$owner] ?? '',
                'p_assigned_by'=>$name((string)($f['assigned_by'] ?? '')),'p_created_at'=>$date($f['created_at'] ?? null),'p_assigned_at'=>$date($f['assigned_at'] ?? null),
                'p_last_call_at'=>$date($f['last_call_at'] ?? null),'p_callback_at'=>$date($f['callback_at'] ?? null)];
        }
        unset($row);
        return $rows;
    }

    private function sortPilotage(array &$rows, string $key, string $direction): void {
        $numeric = in_array($key,array_merge(['at','created_at','ring_seconds','total_seconds','called_back_at'],self::FICHE_DATES),true);
        $labels = match ($key) {
            'outcome' => ['answered'=>'Décroché','missed'=>'Manqué','lost'=>'Perdu','menu'=>'Abandon au menu d’accueil','unknown'=>'Indéterminé','closed'=>'Hors horaires',
                'outgoing_answered'=>'Abouti','outgoing_no_answer'=>'Sans réponse','outgoing_other'=>'Occupé ou échec'],
            'callback_state' => ['open'=>'À rappeler','attempted'=>'Rappel tenté','done'=>'Traité'],
            'reason' => ['before_ring'=>'Raccroché avant la sonnerie','short_ring'=>'Sonnerie de moins de 4 s'],
            'result' => array_column(\OCA\CallCrm\Service\Statuses::all(),'label','key'),
            default => [],
        };
        $factor = $direction==='asc' ? 1 : -1;
        usort($rows,static function ($a,$b) use ($key,$numeric,$labels,$factor): int {
            $left = $a[$key] ?? '';
            $right = $b[$key] ?? '';
            if ($left==='' || $right==='') return ($left==='') <=> ($right==='');
            return $factor * ($numeric ? ((int)$left <=> (int)$right)
                : strnatcasecmp($labels[$left] ?? (string)$left,$labels[$right] ?? (string)$right));
        });
    }
}
