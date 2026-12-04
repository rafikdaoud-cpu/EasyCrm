<?php
// Historique des appels : résumé par commercial (entrants répondus / non répondus, sortants aboutis / non aboutis, temps parlé, qualifiés, qualité).
namespace {
require __DIR__.'/../callcrm/lib/Service/YeastarRecordings.php';
use OCA\CallCrm\Service\YeastarRecordings;
$fail=0;$n=0;
function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
$rows=[
 ['user_id'=>'ali','direction'=>'inbound','call_status'=>'ANSWERED','talk_duration'=>120,'result'=>'interesse','quality'=>['score'=>80.0,'eliminated'=>false]],
 ['user_id'=>'ali','direction'=>'inbound','call_status'=>'NO ANSWER','talk_duration'=>0,'result'=>'','quality'=>null],
 ['user_id'=>'ali','direction'=>'outbound','call_status'=>'ANSWERED','talk_duration'=>60,'result'=>'rappel','quality'=>['score'=>90.0,'eliminated'=>true]],
 ['user_id'=>'ali','direction'=>'outbound','call_status'=>'FAILED','talk_duration'=>0,'result'=>'','quality'=>null],
 ['user_id'=>'ali','direction'=>'outbound','call_status'=>'BUSY','talk_duration'=>0,'result'=>'injoignable','quality'=>null],
 ['user_id'=>'','direction'=>'inbound','call_status'=>'ANSWERED','talk_duration'=>15,'result'=>'','quality'=>null],
];
$s=YeastarRecordings::historySummary($rows);
ok(array_keys($s)===['ali'], 'standard (sans commercial) exclu');
$a=$s['ali'];
ok([$a['in_answered'],$a['in_missed'],$a['out_answered'],$a['out_failed']]===[1,1,1,2], 'entrants répondus / non répondus, sortants aboutis / non aboutis');
ok($a['talk']===180 && $a['talk_avg']===90, 'temps parlé total et moyen (appels aboutis)');
ok($a['qualified']===3 && $a['results']===['interesse'=>1,'rappel'=>1,'injoignable'=>1], 'appels qualifiés');
ok($a['quality_count']===2 && $a['quality_avg']===40.0, 'qualité : éliminatoire compté 0');
echo $fail?"$fail échec(s)\n":"callcrm: $n call detail checks passed\n";
exit($fail?1:0);
}
