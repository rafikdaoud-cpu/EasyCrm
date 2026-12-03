<?php
// Banques du simulateur bancaire : liste par défaut, enregistrement par l'administrateur, contrôle des valeurs.
namespace OCP { interface IConfig {} class Server { public static $c; public static function get($k) { return self::$c; } } }
namespace {
require __DIR__.'/../callcrm/lib/Service/BankLoan.php';
require_once __DIR__.'/../callcrm/lib/Service/WaChatbot.php';
use OCA\CallCrm\Service\BankLoan;
$fail=0;$n=0;
function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
function throws(callable $f,string $needle,string $m){try{$f();ok(false,$m.' (pas d’erreur)');}catch(\InvalidArgumentException $e){ok(str_contains($e->getMessage(),$needle),$m.' : '.$e->getMessage());}}
class Config implements \OCP\IConfig {public array $v=[];public function getAppValue($a,$k,$d=''){return $this->v[$k]??$d;}public function setAppValue($a,$k,$val){$this->v[$k]=$val;}}
\OCP\Server::$c = new Config;

$def = BankLoan::all();
ok(count($def)===8 && $def[0]['name']==='Al Baraka (BAB)' && $def[0]['rate']==8.5, 'liste par défaut, Al Baraka 8,5 %');
ok(\OCA\CallCrm\Service\BankLoan::monthly($def[5],300000,60)===6151.92 && \OCA\CallCrm\Service\BankLoan::monthly($def[5],300000,72)===null && \OCA\CallCrm\Service\BankLoan::monthly($def[5],4500000,60)===null && $def[5]['minDown']==30.0,'CNEP : véhicule neuf 8 %, 60 mois, 4 000 000 DA, 30 % d’apport');
ok(\OCA\CallCrm\Service\BankLoan::monthly($def[6],398000,60)===8795.47&&$def[6]['grace']===2&&$def[6]['advance']===1,'Al Salam : formule du simulateur public (différé 2 mois, début de mois)');
ok(\OCA\CallCrm\Service\BankLoan::monthly($def[7],360000,24)===17069.94&&\OCA\CallCrm\Service\BankLoan::monthly($def[7],250000,24)===null&&\OCA\CallCrm\Service\BankLoan::monthly($def[7],360000,36)===null,'Trust Bank Daradjati : 10,70 % HT + TVA, 12 à 24 mois, 300 000 DA minimum');
$b60 = \OCA\CallCrm\Service\BankLoan::banks60(400000, $def);
ok(count($b60)===count($def) && $b60['trustbank']===null && $b60['cnep']===\OCA\CallCrm\Service\BankLoan::monthly($def[5]['id']==='cnep'?$def[5]:array_values(array_filter($def,fn($b)=>$b['id']==='cnep'))[0], 280000, 60), 'mensualités 60 mois par banque sur le montant financé (CNEP : 30 % d’apport ; Trust Bank : pas de 60 mois)');
ok($def[2]['fileMin']==3570 && $def[2]['insurance']==0.027 && $def[1]['fees']==0, 'champs complets (0 si absent)');
$saved = BankLoan::save([['name'=>'Ma Banque é', 'rate'=>'9', 'ttc'=>1.19, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>48, 'insurance'=>'0.05'], ['name'=>'  '], ['name'=>'Ma Banque é', 'rate'=>7, 'ttc'=>1, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>60]]);
ok(count($saved)===2 && $saved[0]['id']==='ma-banque-e' && $saved[1]['id']==='ma-banque-e-2', 'identifiants uniques, ligne sans nom ignorée');
ok($saved[0]['rate']==9.0 && $saved[0]['maxMonths']===48 && $saved[0]['insurance']==0.05, 'valeurs enregistrées');
ok(BankLoan::all()==$saved, 'relue depuis la configuration');
throws(fn()=>BankLoan::save([['name'=>'X', 'rate'=>150, 'ttc'=>1, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>60]]), 'rate', 'taux > 100 refusé');
throws(fn()=>BankLoan::save([['name'=>'X', 'rate'=>'abc', 'ttc'=>1, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>60]]), 'rate', 'taux non numérique refusé');
throws(fn()=>BankLoan::save([['name'=>'X', 'rate'=>8, 'ttc'=>1, 'debt'=>30, 'minMonths'=>48, 'maxMonths'=>12]]), 'durée', 'durées inversées refusées');
throws(fn()=>BankLoan::save([['name'=>'X', 'rate'=>8, 'ttc'=>1, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>60, 'fileMin'=>5000, 'fileMax'=>1000]]), 'dossier', 'plafond de dossier < minimum refusé');
throws(fn()=>BankLoan::save('x'), 'invalide', 'liste invalide refusée');
ok(BankLoan::all()==$saved, 'une erreur ne modifie pas la liste');
$bea = ['rate'=>7.5,'ttc'=>1.19,'minMonths'=>12,'maxMonths'=>60,'insurance'=>0,'accountYearly'=>0];
ok(BankLoan::monthly($bea, 300000, 36)==9529.45, 'BEA 300 000 DA / 36 mois = 9 529,45 DA (simulateur BEA)');
ok(BankLoan::monthly(array_replace($bea, ['maxMonths'=>36]), 300000, 60)===null, 'durée hors conditions : pas de mensualité');
ok(BankLoan::monthly(['rate'=>9.8,'ttc'=>1.19,'minMonths'=>12,'maxMonths'=>60,'insurance'=>0.027,'accountYearly'=>1200], 300000, 36)==round(9915.93+81+100,2), 'assurance et tenue de compte ajoutées');
ok(BankLoan::monthly($bea, 0, 60)===null, 'prix absent : pas de mensualité');
ok($def[0]['minAge']===19 && $def[0]['maxAge']===70 && $def[0]['maxAmount']==0 && $def[0]['other']==='', 'conditions par défaut : 19 à 70 ans, sans plafond');
$c = BankLoan::save([['name'=>'Cond', 'rate'=>8, 'ttc'=>1, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>60, 'minAge'=>21, 'maxAge'=>65, 'minAmount'=>50000, 'maxAmount'=>1000000, 'minDown'=>10, 'seniority'=>6, 'other'=>"CDI\r\nDomiciliation"]])[0];
ok($c['minAge']===21 && $c['maxAge']===65 && $c['seniority']===6 && $c['minDown']==10.0 && $c['other']==="CDI\nDomiciliation", 'conditions enregistrées');
ok(BankLoan::monthly($c, 2000000, 60)===null && BankLoan::monthly($c, 20000, 60)===null && BankLoan::monthly($c, 300000, 60)!==null, 'montant hors limites : pas de mensualité');
throws(fn()=>BankLoan::save([['name'=>'X', 'rate'=>8, 'ttc'=>1, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>60, 'minAge'=>70, 'maxAge'=>65]]), 'âge', 'âges inversés refusés');
throws(fn()=>BankLoan::save([['name'=>'X', 'rate'=>8, 'ttc'=>1, 'debt'=>30, 'minMonths'=>12, 'maxMonths'=>60, 'minAmount'=>500000, 'maxAmount'=>1000]]), 'montant', 'montants inversés refusés');
// Robot WhatsApp : mensualité Al Baraka (8,5 % × 1,19 + tenue de compte 1 190 DA/an), comme le simulateur bancaire.
\OCP\Server::$c = new Config;
$bab = \OCA\CallCrm\Service\WaChatbot::babBank();
ok($bab && $bab['id']==='albaraka' && abs(BankLoan::monthly($bab, 636400, 60) - 13656.82) < 0.05, 'robot : banque Al Baraka et mensualité 60 mois');
echo $fail ? "$fail échec(s) sur $n\n" : "callcrm: $n bank loan checks passed\n";
exit($fail ? 1 : 0);
}
