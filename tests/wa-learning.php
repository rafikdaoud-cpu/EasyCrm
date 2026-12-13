<?php
// Apprentissage du robot : réponses des conseillers → suggestions, bilan de la semaine, réponses types validées (sans prix).
namespace OCP { interface IConfig {} interface IDBConnection {} }
namespace {
require __DIR__.'/../callcrm/lib/Service/WaInsights.php';require __DIR__.'/../callcrm/lib/Service/WaLearning.php';
use OCA\CallCrm\Service\{WaInsights,WaLearning};
$fail=0;$n=0;function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
class Config implements \OCP\IConfig {public array $v=[];public function getAppValue($a,$k,$d=''){return $this->v[$k]??$d;}public function setAppValue($a,$k,$x){$this->v[$k]=$x;}
 public function deleteAppValue($a,$k){unset($this->v[$k]);}public function getAppKeys($a){return array_keys($this->v);}}
$now=2_000_000_000;$m=fn($c,$d,$u,$b,$t,$ty='text')=>['conv_id'=>$c,'direction'=>$d,'user_id'=>$u,'body'=>$b,'created_at'=>$now-$t,'type'=>$ty];
$rows=[
 $m(1,'in',null,'wach kayen garantie ?',5000), $m(1,'out','auto','سيتابع أحد مستشارينا طلبكم هنا. شكراً لكم.',4990), $m(1,'out','agent1','Oui, garantie 2 ans sur toutes les motos.',4000),
 $m(2,'in',null,'ch7al cuxi',3000), $m(2,'out','auto','Pour le CUXI II, la mensualité est d’environ…',2990), $m(2,'out','agent2','Bonjour',2900),
 $m(3,'in',null,'salam',100000), $m(3,'out','agent1','Bonjour, comment puis-je vous aider ?',100000-13*3600),
 $m(4,'in',null,'واش كاين التوصيل للبليدة',800), $m(4,'out','agent2','نعم التوصيل مجاني',700),
];
$p=WaInsights::pairsFrom($rows,[]);
ok(count($p)===2 && $p[0]['question']==='واش كاين التوصيل للبليدة' && $p[1]['answer']==='Oui, garantie 2 ans sur toutes les motos.','couples : conseiller après passage de main, pas après une vraie réponse du robot, pas après 12 h');
ok(count(WaInsights::pairsFrom($rows,[$p[0]['hash']]))===1,'couple déjà traité : retiré');
$s=WaInsights::statsFrom(array_merge($rows,[$m(5,'in',null,'x',8*86400),$m(5,'out','auto','Un conseiller reprendra votre demande ici.',8*86400)]),$now);
ok($s['current']['conversations']===4 && $s['current']['bot']===2 && $s['current']['handoffs']===1 && $s['current']['handoff_rate']==50.0,'bilan semaine en cours');
ok($s['previous']['conversations']===1 && $s['previous']['handoffs']===1,'bilan semaine précédente');
$cfg=new Config;$l=new WaLearning($cfg);
ok($l->collection() === null, 'le réglage historique du relais est utilisé par défaut');
$l->setCollection(true);
ok($l->collection() === true, 'la collecte peut être activée depuis le CRM');
$l->setCollection(false);
ok($l->collection() === false, 'la désactivation explicite est conservée');
$message = fn($dir, $user, $body, $type = 'text', $status = 'sent') =>
	['dir'=>$dir, 'user'=>$user, 'body'=>$body, 'type'=>$type, 'status'=>$status];
$dialogue = [
	$message('in', null, 'Combien pour CUXI II ?'),
	$message('out', 'auto', 'Pour le CUXI II, la mensualité est d’environ 9 868 DA.'),
	$message('in', null, 'Je veux un conseiller pour la garantie.'),
	$message('out', 'auto', 'Un conseiller reprendra votre demande ici.', 'bot_handoff'),
];
$summary = WaInsights::handoffSummary($dialogue);
ok($summary['model'] === 'CUXI II' && $summary['pending'] === ['Je veux un conseiller pour la garantie.']
	&& count($summary['answers']) === 1, 'résumé de transfert : référence réelle, demande et réponse du robot');
ok(WaInsights::handoffSummary([...$dialogue, $message('out', 'ali', 'Bonjour, je reprends.')]) === null,
	'le panneau disparaît après la réponse du commercial');
$a=$l->saveAnswer(["Wach kayen garantie ?","", "garantie"],'Oui, nos motos sont garanties. Un conseiller vous précisera la durée.','نعم، الدراجات مضمونة.','sup1');
ok(count($l->answers())===1 && $a['phrases']===['wach kayen garantie ?','garantie'] && $l->botAnswers()[0]['fr']!=='','réponse type enregistrée');
foreach ([['prix'],'La mensualité est de 9 868 DA.',''] as $_) {}
try{$l->saveAnswer(['prix moto'],'La mensualité est de 9 868 DA.','', 'sup1');ok(false,'prix accepté');}catch(\InvalidArgumentException $e){ok(str_contains($e->getMessage(),'prix'),'prix refusé');}
try{$l->saveAnswer(['ok'],'Texte','', 'sup1');ok(false,'formulation trop courte acceptée');}catch(\InvalidArgumentException $e){ok(true,'');}
try{$l->saveAnswer(['mon numéro 0555123456'],'Texte','', 'sup1');ok(false,'numéro accepté');}catch(\InvalidArgumentException $e){ok(true,'');}
ok(str_contains($l->saveAnswer(['showroom blida'],'Appelez le 0553 553 553.','', 'sup1')['fr'],'0553'),'numéro de téléphone accepté dans la réponse');
$l->saveAnswer(['garantie moto'],'Modifié','', 'sup2',$a['id']);ok(count($l->answers())===2 && $l->answers()[0]['phrases']===['garantie moto'],'modification');
$l->deleteAnswer($a['id']);ok(count($l->answers())===1,'suppression');
$l->markPair($p[0]['hash']);ok($l->pairsDone()===[$p[0]['hash']],'suggestion marquée traitée');
ok(in_array('showroom',WaLearning::INTENTS,true)&&in_array('callback',WaLearning::INTENTS,true),'nouveaux thèmes');
echo $fail?"$fail/$n learning checks FAILED\n":"callcrm: $n learning checks passed\n";exit($fail?1:0);
}
