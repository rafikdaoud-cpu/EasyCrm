<?php
// Qualité WhatsApp : heures ouvrées, délais de réponse des conseillers, clients en attente, notation commune.
namespace OCP { interface IConfig {} interface IDBConnection {} }
namespace OCP\DB\QueryBuilder { interface IQueryBuilder { const PARAM_INT=1,PARAM_STR=2,PARAM_INT_ARRAY=101,PARAM_STR_ARRAY=102; } }
namespace {
require __DIR__.'/../callcrm/lib/Service/WaInsights.php';require __DIR__.'/../callcrm/lib/Service/WaResponse.php';
require_once __DIR__.'/../callcrm/lib/Service/TeamScope.php';require __DIR__.'/../callcrm/lib/Service/Quality.php';
use OCA\CallCrm\Service\{Quality,WaResponse};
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
];
$a=WaResponse::analyse($rows,$t('2026-12-06 14:00'));
ok(count($a['delays'])===1 && $a['delays'][0]['agent']==='ali' && $a['delays'][0]['delay']===2700,'délai depuis le premier message, malgré le passage de main du robot');
ok(count($a['waiting'])===1 && $a['waiting'][0]['conv_id']===3 && $a['waiting'][0]['wait']===3*3600,'relance automatique : le client attend toujours ; réponse du robot : plus d’attente');
$w=WaResponse::weekly([['agent'=>'ali','at'=>1000,'delay'=>600],['agent'=>'ali','at'=>1000,'delay'=>5400],['agent'=>'ali','at'=>1000-8*86400,'delay'=>300]],1000+60);
ok($w['ali']['current']===['replies'=>2,'avg'=>3000,'median'=>5400,'within_hour'=>50] && $w['ali']['previous']['avg']===300,'semaine en cours et précédente');
[$scores,$score,$elim]=Quality::score(Quality::defaultGridWa()['criteria'],[2,2,1,2,2,1,2,0,0,0]);
ok($score===92 && !$elim && count($scores)===10,"notation WhatsApp : 12 / 13 points = 92");
ok(Quality::score(Quality::defaultGridWa()['criteria'],[2,2,2,2,2,1,2,1])[1]===0,'critère éliminatoire : 0');
echo $fail?"$fail/$n quality wa checks FAILED\n":"callcrm: $n quality wa checks passed\n";exit($fail?1:0);
}
