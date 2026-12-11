<?php
// Rapport d'activité : analyse rédigée, durées, HTML autonome (échappement), réglages des destinataires.
namespace OCP { interface IConfig {} interface IDBConnection {} interface IUserManager {} }
namespace OCA\CallCrm\Service { class Store {} class WaSurvey {} class Quality {} }
namespace {
require __DIR__.'/../callcrm/lib/Service/DailyReport.php';
require __DIR__.'/../callcrm/lib/Service/Statuses.php';
use OCA\CallCrm\Service\DailyReport;
$fail=0;$n=0;function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
$fig=fn(array $o=[])=>array_replace(['calls'=>100,'contacts'=>30,'interested'=>9,'qualified'=>2,'created'=>12,'results'=>['interesse'=>9,'injoignable'=>70],'hours'=>array_fill(0,24,0),
 'sources'=>['import'=>['created'=>10,'interested'=>8],'formulaire'=>['created'=>2,'qualified'=>2]],'wa'=>['in'=>40,'agent'=>25,'bot'=>10,'conversations'=>12,'avg_delay'=>5400],'missed'=>['total'=>6,'open'=>2],
 'sms'=>['total'=>12,'manual'=>3,'bulk'=>5,'auto'=>4],'satisfaction'=>['avg'=>4.2,'answered'=>5,'sent'=>9],'quality'=>['count'=>3,'avg'=>81],
 'agents'=>['ali'=>['calls'=>60,'contacts'=>20,'interested'=>7,'qualified'=>1,'wa_replies'=>10,'wa_avg'=>600],'sara'=>['calls'=>0,'contacts'=>0,'interested'=>0,'qualified'=>0,'wa_replies'=>0,'missed_open'=>2],
  '<b>x</b>'=>['calls'=>40,'contacts'=>10,'interested'=>2,'qualified'=>1,'wa_replies'=>0]]],$o);
$name=fn($u)=>['ali'=>'Ali','sara'=>'Sara'][$u]??$u;
$a=DailyReport::analysis($fig(),$fig(['calls'=>80]),3,$name);
$all=implode("\n",$a);
ok(str_contains($all,'100 appels passés (+25 %') && str_contains($all,'taux de contact 30 %'),'tendance et taux de contact');
ok(str_contains($all,'Taux de contact faible'),'alerte taux de contact < 40 %');
ok(str_contains($all,'🏆 Ali') && str_contains($all,'Sara') && str_contains($all,'3 client(s) WhatsApp') && str_contains($all,'2 appel(s) manqué(s)'),'meilleur commercial, inactif, attentes, manqués');
ok(str_contains($all,'1 h 30') && str_contains($all,'4,2 / 5') && str_contains($all,'81 / 100'),'délai, satisfaction, qualité');
ok(str_contains($all,'12 SMS envoyés (stable) : 3 par les commerciaux, 5 en envoi groupé, 4 automatiques.'),'SMS envoyés');
ok(DailyReport::analysis($fig(['calls'=>0,'wa'=>['in'=>0,'agent'=>0,'bot'=>0,'conversations'=>0,'avg_delay'=>null]]),$fig(),0,$name)===['Aucune activité enregistrée sur la période.'],'journée vide');
ok(DailyReport::duration(59)==='1 min' && DailyReport::duration(3700)==='1 h 01' && DailyReport::duration(null)==='—','durées');
$html=DailyReport::html(['from'=>1764716400,'to'=>1764775800,'current'=>$fig(),'previous'=>$fig(['calls'=>80]),'waiting'=>3,'analysis'=>$a],$name,['interesse'=>'Intéressé','injoignable'=>'Ne répond pas']);
ok(str_contains($html,'Rapport d’activité') && str_contains($html,'Résultats des appels') && str_contains($html,'Par commercial') && str_contains($html,'Formulaire du site') && str_contains($html,'Intéressé'),'sections du rapport');
ok(str_contains($html,'SMS envoyés'),'chiffre clé SMS');
$hr=DailyReport::html(['from'=>1764716400,'to'=>1764775800,'current'=>$fig(['robot'=>['classified'=>4,'validated'=>['ali'=>3],'pending'=>1]]),'previous'=>$fig(),'waiting'=>0,'analysis'=>$a],$name,['non_eligible_robot'=>'Non éligible (robot)']);
ok(str_contains($hr,'Classements du robot WhatsApp') && str_contains($hr,'<b>4</b>') && str_contains($hr,'à valider par un conseiller : <b>1</b>') && str_contains($hr,'Validé ou reclassé par '.$name('ali')),'classements du robot et validations par conseiller');
ok(!str_contains($html,'Classements du robot'),'section absente sans activité du robot');
$tmp=tempnam(sys_get_temp_dir(),'mk');
file_put_contents($tmp,json_encode(['du'=>null,'au'=>null,'periodes'=>['aujourdhui'=>['du'=>'2025-12-03','au'=>'2025-12-03','generated_at'=>'x','total'=>['vues'=>323,'visiteurs'=>237,'whatsapp'=>17,'contacts'=>8],
 'catalogues'=>[['catalogue'=>'electronique','vues'=>4,'visiteurs'=>4,'whatsapp'=>0],['catalogue'=>'motos','vues'=>200,'visiteurs'=>150,'whatsapp'=>12]],'sources'=>[['source'=>'Facebook','vues'=>268]],
 'prospects'=>['visiteurs'=>112,'commences'=>53,'envoyes'=>22,'abandons'=>33,'demandes'=>38,'par_source'=>[['nom'=>'Facebook','visites'=>99,'demandes'=>9]]]]]]));
$mk=DailyReport::marketing(1764716400,1764775800,$tmp); unlink($tmp);
ok($mk && $mk['total']['visiteurs']===237 && $mk['form']['demandes']===38,'marketing : période du jour retrouvée');
ok(DailyReport::marketing(1764716400-86400*3,1764775800,'/nonexistent')===null,'marketing : fichier absent');
$hm=DailyReport::html(['from'=>1764716400,'to'=>1764775800,'current'=>$fig(['marketing'=>$mk,'sources'=>['gsheet'=>['created'=>12],'formulaire'=>['created'=>5,'interested'=>2]]]),'previous'=>$fig(),'waiting'=>0,'analysis'=>$a],$name,[]);
ok(str_contains($hm,'Marketing') && str_contains($hm,'Google Sheets : <b>12</b>') && str_contains($hm,'Motos &amp; quads') && strpos($hm,'Motos &amp; quads')<strpos($hm,'TV &amp; informatique')
 && str_contains($hm,'Formulaire de demande') && str_contains($hm,'>38<'),'section marketing');
ok(str_contains($hm,'Nouveaux dossiers par source') && str_contains($hm,'WhatsApp') && str_contains($hm,'Appel entrant') && str_contains($hm,'Saisie manuelle') && preg_match('/Total<\/td><td[^>]*>17</',$hm),'toutes les sources, même à zéro, et total');
$rows=[['kind'=>'call','score'=>90,'eliminated'=>0,'ack'=>0,'evaluator_uid'=>'q1','agent_uid'=>'ali','updated_at'=>1,'scores'=>json_encode([['label'=>'Accueil','value'=>1,'max'=>2],['label'=>'Faux renseignement','value'=>0,'max'=>1,'eliminatory'=>true]])],
 ['kind'=>'wa','score'=>70,'eliminated'=>1,'ack'=>2,'evaluator_uid'=>'q1','agent_uid'=>'sara','updated_at'=>2,'scores'=>json_encode([['label'=>'Accueil','value'=>2,'max'=>2],['label'=>'Faux renseignement','value'=>1,'max'=>1,'eliminatory'=>true]])]];
$qd=\OCA\CallCrm\Service\DailyReport::qualityDetail($rows,['criteria'=>[['label'=>'Accueil','eliminatory'=>false,'n'=>2,'got'=>3,'max'=>4,'pct'=>75],['label'=>'Faux renseignement','eliminatory'=>true,'n'=>2,'got'=>1,'max'=>2,'pct'=>50]],'agents'=>[['uid'=>'sara','count'=>1,'avg'=>0,'eliminated'=>1],['uid'=>'ali','count'=>1,'avg'=>90,'eliminated'=>0]]]);
ok($qd['kinds']['call']==['count'=>1,'avg'=>90] && $qd['kinds']['wa']==['count'=>1,'avg'=>0] && $qd['eliminated']===1 && $qd['contested']===1 && $qd['evaluators']===['q1'=>2]
 && $qd['weak'][0]['label']==='Accueil' && $qd['raised'][0]['label']==='Faux renseignement' && $qd['by_agent'][0]['uid']==='sara','détail qualité');
$r2=['from'=>1764716400,'to'=>1764775800,'current'=>$fig(),'previous'=>$fig(),'waiting'=>0,'analysis'=>[]];
$r2['current']['quality']=['count'=>2,'avg'=>45]+$qd;
$h2=\OCA\CallCrm\Service\DailyReport::html($r2,fn($u)=>$u,[]);
ok(str_contains($h2,'Critères les moins réussis') && str_contains($h2,'Éliminatoires relevés') && str_contains($h2,'Évaluations par évaluateur'),'section qualité');
$an=implode("\n",\OCA\CallCrm\Service\DailyReport::analysis($r2['current'],$fig(),0,fn($u)=>$u));
ok(str_contains($an,'Point faible le plus fréquent : « Accueil »') && str_contains($an,'sara a la note qualité la plus basse'),'analyse qualité');
ok(\OCA\CallCrm\Service\DailyReport::sendTime('18:05')==='18:05' && \OCA\CallCrm\Service\DailyReport::sendTime('25:00')==='16:30' && \OCA\CallCrm\Service\DailyReport::sendTime('x')==='16:30','heure d’envoi');
$in = \OCA\CallCrm\Service\DailyReport::inbound([
 ['call_id'=>'a','at'=>strtotime('2026-12-06 10:00 Africa/Algiers'),'to_number'=>'6200','disposition'=>'ANSWERED'],['call_id'=>'a','at'=>strtotime('2026-12-06 10:00:10 Africa/Algiers'),'to_number'=>'1004','disposition'=>'ANSWERED'],
 ['call_id'=>'b','at'=>strtotime('2026-12-06 10:20 Africa/Algiers'),'to_number'=>'6400','disposition'=>'NO ANSWER'],
 ['call_id'=>'c','at'=>strtotime('2026-12-06 18:05 Africa/Algiers'),'to_number'=>'6201','disposition'=>'ANSWERED'],
 ['call_id'=>'d','at'=>strtotime('2026-12-04 11:00 Africa/Algiers'),'to_number'=>'6201','disposition'=>'ANSWERED']]);
ok([$in['received'],$in['answered'],$in['lost'],$in['closed']]===[4,1,1,2] && $in['hours'][10]['answered']===1 && $in['hours'][18]['closed']===1,'appels entrants par heure');
ok(!str_contains($html,'<b>x</b>') && str_contains($html,'&lt;b&gt;x&lt;/b&gt;'),'noms échappés');
class Config implements \OCP\IConfig {public array $v=[];public function getAppValue($a,$k,$d=''){return $this->v[$k]??$d;}public function setAppValue($a,$k,$x){$this->v[$k]=$x;}}
$users=new class implements \OCP\IUserManager{public function userExists($u){return $u==='ali';}};
$r=new DailyReport(new class implements \OCP\IDBConnection{},$cfg=new Config,new \OCA\CallCrm\Service\Store,$users,new \OCA\CallCrm\Service\WaSurvey,new \OCA\CallCrm\Service\Quality);
ok($r->settings()['enabled']===true && $r->settings()['recipients']===[],'activé par défaut, sans destinataire');
$s=$r->saveSettings(true,['ali','fantome'],['dg@exemple.dz','','dg@exemple.dz']);
ok($s['recipients']===['ali'] && $s['emails']===['dg@exemple.dz'],'destinataires existants, adresses sans doublon');
try{$r->saveSettings(true,[],['pas-une-adresse']);ok(false,'adresse invalide acceptée');}catch(\InvalidArgumentException $e){ok(true,'');}
$r->markSent('2026-12-03');ok($r->settings()['last_sent']==='2026-12-03' && $r->settings()['recipients']===['ali'],'jour d’envoi mémorisé sans perdre les réglages');
echo $fail?"$fail/$n report checks FAILED\n":"callcrm: $n report checks passed\n";exit($fail?1:0);
}
