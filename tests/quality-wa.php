<?php
// Qualité WhatsApp : heures ouvrées, délais de réponse des conseillers, clients en attente, notation commune.
namespace OCP { interface IConfig {} interface IDBConnection {} }
namespace OCP\DB\QueryBuilder { interface IQueryBuilder { const PARAM_INT=1,PARAM_STR=2,PARAM_INT_ARRAY=101,PARAM_STR_ARRAY=102; } }
namespace {
require __DIR__.'/../callcrm/lib/Service/WaInsights.php';require __DIR__.'/../callcrm/lib/Service/WaResponse.php';
require __DIR__.'/../callcrm/lib/Service/Wa.php';
require_once __DIR__.'/../callcrm/lib/Service/TeamScope.php';require __DIR__.'/../callcrm/lib/Service/Quality.php';
use OCA\CallCrm\Service\{Quality,Wa,WaResponse};
$fail=0;$n=0;function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
$t=fn(string $s)=>(new DateTimeImmutable($s,new DateTimeZone('Africa/Algiers')))->getTimestamp();
// 2026-12-06 = dimanche ; 2026-12-04 = vendredi ; 2026-12-05 = samedi.
ok(WaResponse::businessSeconds($t('2026-12-06 09:00'),$t('2026-12-06 10:30'))===5400,'1 h 30 un dimanche matin');
ok(WaResponse::businessSeconds($t('2026-12-06 07:00'),$t('2026-12-06 09:00'))===1800,'avant l’ouverture : compte à partir de 8 h 30');
ok(WaResponse::businessSeconds($t('2026-12-03 16:00'),$t('2026-12-05 09:00'))===1800+1800,'jeudi soir → samedi matin : vendredi fermé');
ok(WaResponse::businessSeconds($t('2026-12-06 18:00'),$t('2026-12-07 08:00'))===0,'nuit : rien');
ok(WaResponse::businessSeconds($t('2026-12-06 10:00'),$t('2026-12-06 09:00'))===0,'intervalle inversé');
$m=fn($c,$d,$u,$b,$at)=>['conv_id'=>$c,'direction'=>$d,'user_id'=>$u,'body'=>$b,'created_at'=>$at];
$rows=[
 $m(1,'in',null,'salam',$t('2026-12-06 09:00')),$m(1,'in',null,'ch7al cuxi',$t('2026-12-06 09:05')),$m(1,'out','auto','سيتابع أحد مستشارينا طلبكم هنا.',$t('2026-12-06 09:06')),
 $m(1,'out','ali','Bonjour, la CUXI II…',$t('2026-12-06 09:45')),
 $m(2,'in',null,'kayen frigo ?',$t('2026-12-06 10:00')),$m(2,'out','auto','إيه، عندنا الثلاجات…',$t('2026-12-06 10:00')),
 $m(3,'in',null,'allo ?',$t('2026-12-06 11:00')),$m(3,'out','auto','Merci de nous avoir contactés. Comment puis-je vous aider ?',$t('2026-12-06 11:10')),
 $m(4,'in',null,'livraison ?',$t('2026-12-06 11:00')),$m(4,'out','auto','Message automatique. La livraison est gratuite.',$t('2026-12-06 11:35')) + ['type'=>'bot_resume'],
];
$a=WaResponse::analyse($rows,$t('2026-12-06 14:00'));
ok(count($a['delays'])===1 && $a['delays'][0]['agent']==='ali' && $a['delays'][0]['delay']===2700,'délai depuis le premier message, malgré le passage de main du robot');
ok(count($a['waiting'])===1 && $a['waiting'][0]['conv_id']===3 && $a['waiting'][0]['wait']===3*3600,'relance automatique : le client attend toujours ; réponse du robot : plus d’attente');
$w=WaResponse::weekly([['agent'=>'ali','at'=>1000,'delay'=>600],['agent'=>'ali','at'=>1000,'delay'=>5400],['agent'=>'ali','at'=>1000-8*86400,'delay'=>300]],1000+60);
ok($w['ali']['current']===['replies'=>2,'avg'=>3000,'median'=>5400,'within_hour'=>50] && $w['ali']['previous']['avg']===300,'semaine en cours et précédente');
[$scores,$score,$elim]=Quality::score(Quality::defaultGridWa()['criteria'],[2,2,1,2,2,1,2,0,0,0]);
ok($score===92 && !$elim && count($scores)===10,"notation WhatsApp : 12 / 13 points = 92");
ok(Quality::score(Quality::defaultGridWa()['criteria'],[2,2,2,2,2,1,2,1])[1]===0,'critère éliminatoire : 0');
$db = new PDO('sqlite::memory:');
$db->exec('CREATE TABLE callcrm_wa_msg (id INTEGER PRIMARY KEY, conv_id INTEGER, direction TEXT, type TEXT, user_id TEXT, created_at INTEGER)');
$connection = new class($db) implements \OCP\IDBConnection {
	public function __construct(private PDO $db) {}
	public function executeQuery(string $sql, array $args): PDOStatement {
		$statement = $this->db->prepare(str_replace('*PREFIX*', '', $sql));
		$statement->execute($args);
		return $statement;
	}
};
$config = new class implements \OCP\IConfig {};
$wa = new Wa($connection, $config);
$add = $db->prepare('INSERT INTO callcrm_wa_msg (conv_id, direction, type, user_id, created_at) VALUES (?, ?, ?, ?, ?)');
$add->execute([1, 'out', 'text', 'ali', 900]);
$add->execute([1, 'in', 'text', null, 1000]);
$add->execute([1, 'out', 'text', 'auto', 1500]);
ok($wa->chatbotControl(1, 1000, true)['human_reply'], 'le premier message démarre l’attente');
ok(!$wa->chatbotControl(1, 2799, true)['bot_resume'], 'pas de reprise avant 30 min');
ok($wa->chatbotControl(1, 2800, true) === ['human_reply'=>false, 'bot_resume'=>true, 'waiting_minutes'=>30, 'after_hours_handoff'=>false],
	'relance à 30 min malgré un accusé automatique');
ok(!$wa->chatbotControl(1, 2900, false)['bot_resume'], 'message périmé ou non textuel : pas de reprise');
$add->execute([1, 'in', 'text', null, 2800]);
$msg = (int)$db->lastInsertId();
ok($wa->resumePending(1, $msg, 2801), 'la relance est encore le dernier message client');
$add->execute([1, 'out', 'text', 'ali', 2800]);
ok(!$wa->resumePending(1, $msg, 2801) && $wa->chatbotControl(1, 2800, true)['human_reply'],
	'la réponse commerciale à la même seconde annule l’envoi');
$add->execute([1, 'in', 'text', null, 2800]);
ok($wa->chatbotControl(1, 4600, true)['bot_resume'], 'un message après la réponse à la même seconde démarre une nouvelle attente');
$add->execute([2, 'out', 'bot_handoff', 'auto', 1000]);
ok($wa->chatbotControl(2, 2799, true)['human_reply'] && $wa->chatbotControl(2, 2800, true)['bot_resume'],
	'le passage au conseiller établit aussi une attente');
$add->execute([2, 'in', 'text', null, 2800]);
$previous = (int)$db->lastInsertId();
$add->execute([2, 'in', 'text', null, 2800]);
ok(!$wa->resumePending(2, $previous, 2801), 'un message plus récent à la même seconde annule l’envoi');
$add->execute([2, 'out', 'bot_resume', 'auto', 2801]);
ok($wa->chatbotControl(2, 2802, true) === ['human_reply'=>false, 'bot_resume'=>false, 'waiting_minutes'=>0, 'after_hours_handoff'=>false],
	'pas de deuxième reprise après une réponse du robot');
$closing = $t('2026-12-06 16:30:00');
$add->execute([3, 'out', 'bot_handoff', 'auto', $closing - 180]);
$add->execute([3, 'in', 'text', null, $closing - 1]);
$evening = (int)$db->lastInsertId();
ok(!$wa->resumePending(3, $evening, $closing - 1, true), 'aucune reprise spéciale avant la fermeture');
ok($wa->resumePending(3, $evening, $closing, true) && !$wa->resumePending(3, $evening, $closing),
	'la fermeture permet une réponse immédiate sans attendre 30 min');
$add->execute([3, 'out', 'bot_after_hours', 'auto', $closing]);
ok($wa->chatbotControl(3, $closing, true, $closing)['human_reply'], 'la réponse nocturne ne retire pas le transfert au commercial');
$add->execute([3, 'in', 'interactive', null, $closing]);
$button = (int)$db->lastInsertId();
ok($wa->resumePending(3, $button, $closing, true) && !$wa->resumePending(3, $button, $closing),
	'les choix du robot restent utilisables la nuit');
$add->execute([3, 'out', 'text', 'ali', $closing]);
ok(!$wa->resumePending(3, $button, $closing, true), 'une réponse humaine annule la reprise nocturne');
$db->exec("CREATE TABLE callcrm_wa_conv (id INTEGER PRIMARY KEY, name TEXT, phone TEXT, prospect_id INTEGER);
	CREATE TABLE callcrm_prospects (id INTEGER PRIMARY KEY, firstname TEXT, lastname TEXT, assigned_to TEXT, status TEXT);
	CREATE TABLE callcrm_quality (id INTEGER PRIMARY KEY, kind TEXT, conv_id INTEGER, agent_uid TEXT, period_to INTEGER);
	INSERT INTO callcrm_prospects VALUES (101, 'Client', '', 'ali', 'interesse'), (102, 'Autre', '', 'rym', 'interesse'), (103, 'Nouveau', '', NULL, 'nouveau');
	INSERT INTO callcrm_wa_conv VALUES (101, '', '', 101), (102, '', '', 102), (103, '', '', 103), (104, '', '', NULL);");
foreach ([101, 102, 103, 104] as $conv) $add->execute([$conv, 'out', 'text', 'ali', 3000]);
$quality = new Quality($connection, $config);
$ids = static fn (array $result): array => array_map('intval', array_column($result['rows'], 'conv_id'));
\OCA\CallCrm\Service\TeamScope::force(['ali']);
ok($ids($quality->waItems(['qualification'=>'interesse'], 0, 3100)) === [101], 'le filtre ne révèle pas la qualification des dossiers hors périmètre');
ok($ids($quality->waItems(['qualification'=>'nouveau'], 0, 3100)) === [103], 'Nouveau sélectionne les fiches non qualifiées, y compris non attribuées');
ok($ids($quality->waSample(5, 3100, 'interesse')) === [101], 'le tirage respecte la qualification sélectionnée');
ok(in_array(104, $ids($quality->waItems([], 0, 3100)), true), 'sans filtre, une conversation non rattachée reste disponible');
\OCA\CallCrm\Service\TeamScope::reset();
echo $fail?"$fail/$n quality wa checks FAILED\n":"callcrm: $n quality wa checks passed\n";exit($fail?1:0);
}
