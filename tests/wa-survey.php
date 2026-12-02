<?php
// Enquête de satisfaction WhatsApp : lecture des notes, langue du client, réglages validés, résultats par commercial.
namespace OCP { interface IConfig {} interface IDBConnection {} interface IUserManager {} }
namespace OCP\Http\Client { interface IClientService {} }
namespace OCA\CallCrm\Service { class Wa {} }
namespace {
require __DIR__.'/../callcrm/lib/Service/WaSurvey.php';
use OCA\CallCrm\Service\WaSurvey;
$fail=0;$n=0;function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
class Config implements \OCP\IConfig {public array $v=[];public function getAppValue($a,$k,$d=''){return $this->v[$k]??$d;}public function setAppValue($a,$k,$x){$this->v[$k]=$x;}}
foreach (['4'=>4,' 5 '=>5,'٤'=>4,'4/5'=>4,"4\u{FE0F}\u{20E3}"=>4,'⭐⭐⭐'=>3,'3!'=>3,'1'=>1] as $in=>$want) ok(WaSurvey::rating((string)$in)===$want,"note « $in »");
foreach (['6','0','merci','4 étoiles mais le livreur était en retard','12','oui'] as $in) ok(WaSurvey::rating($in)===null,"pas une note : « $in »");
ok(WaSurvey::lang('السلام عليكم')==='ar' && WaSurvey::lang('wach kayen')==='ar' && WaSurvey::lang('ch7al la moto')==='ar' && WaSurvey::lang('Bonjour, merci')==='fr','langue du client');
ok(WaSurvey::fill('Merci pour votre échange avec {conseiller}.','fr')==='Merci pour votre échange avec notre conseiller.' && WaSurvey::fill('{conseiller}','ar')==='مستشارنا','jamais le nom du commercial');
ok(!str_contains(json_encode(WaSurvey::defaults(),JSON_UNESCAPED_UNICODE),'{conseiller}'),'textes par défaut sans nom');
$cfg=new Config;$s=new WaSurvey(new class implements \OCP\IDBConnection{},$cfg,new \OCA\CallCrm\Service\Wa,new class implements \OCP\Http\Client\IClientService{});
ok($s->settings()['enabled']===false && $s->settings()['delay']===30,'désactivée par défaut, 30 min après la fin de l’échange');
$v=$s->save(['enabled'=>true,'delay'=>5,'cooldown'=>999,'questions'=>[['fr'=>'Q1','ar'=>'س1'],['fr'=>'','ar'=>''],['fr'=>'Q2','ar'=>'س2'],['fr'=>'Q3','ar'=>'س3'],['fr'=>'Q4','ar'=>'س4']],'thanks'=>['fr'=>'Merci','ar'=>'شكرا']]);
ok($v['enabled'] && $v['delay']===15 && $v['cooldown']===365 && count($v['questions'])===2,'bornes et 3 questions au plus (lignes vides ignorées)');
try{$s->save(['questions'=>[['fr'=>'Q','ar'=>'']],'thanks'=>['fr'=>'a','ar'=>'b']]);ok(false,'question sans arabe acceptée');}catch(\InvalidArgumentException $e){ok(true,'');}
try{$s->save(['questions'=>[['fr'=>'Q','ar'=>'س']],'thanks'=>['fr'=>'','ar'=>'b']]);ok(false,'remerciement incomplet accepté');}catch(\InvalidArgumentException $e){ok(true,'');}
$r=WaSurvey::aggregate([['agent_uid'=>'ali','answers'=>'[5,4]','conv_id'=>1,'name'=>'A','updated_at'=>1],['agent_uid'=>'ali','answers'=>'[]','conv_id'=>2,'name'=>'B','updated_at'=>2],
 ['agent_uid'=>'sara','answers'=>'[2]','conv_id'=>3,'name'=>'C','updated_at'=>3]]);
ok($r['sent']===3 && $r['answered']===2 && $r['avg']===3.67 && $r['questions']===[3.5,4.0],'totaux et moyenne par question');
ok($r['agents'][0]['uid']==='ali' && $r['agents'][0]['avg']===4.5 && $r['agents'][0]['rate']===50 && $r['agents'][1]['avg']===2.0,'par commercial, meilleure note d’abord');
echo $fail?"$fail/$n survey checks FAILED\n":"callcrm: $n survey checks passed\n";exit($fail?1:0);
}
