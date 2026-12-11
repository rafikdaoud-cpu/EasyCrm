<?php
// Statuts : option « Onglet dans Dossiers clients » (par défaut, les statuts sans date de rappel ont leur onglet).
namespace OCP { interface IConfig {} class Server { public static $c; public static function get($k) { return self::$c; } } }
namespace {
require __DIR__.'/../callcrm/lib/Service/Statuses.php';
use OCA\CallCrm\Service\Statuses;
$fail=0;$n=0;function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
class Config implements \OCP\IConfig {public array $v=[];public function getAppValue($a,$k,$d=''){return $this->v[$k]??$d;}public function setAppValue($a,$k,$x){$this->v[$k]=$x;}}
\OCP\Server::$c = $cfg = new Config;
$by = fn() => array_column(Statuses::all(), null, 'key');
$s = $by();
ok($s['rappel']['callback'] && !$s['rappel']['tab'] && $s['pas_interesse']['tab'], 'par défaut : onglet si pas de date de rappel');
$r = $s[Statuses::ROBOT];
ok($r['label']==='Non éligible (robot)' && !$r['result'] && !$r['reason'] && $r['active'] && $r['tab'] && !in_array(Statuses::ROBOT, Statuses::results(), true), 'classement du robot : visible, jamais proposé à l’appel');
$cfg->v['statuses_cfg'] = json_encode([['key'=>'interesse','label'=>'Intéressé','callback'=>true,'active'=>true,'tab'=>true],['key'=>'s2a0d20','label'=>'Qualifié','active'=>true]]);
$s = $by();
ok($s['interesse']['tab'] && $s['interesse']['callback'], 'Intéressé : onglet tout en gardant la date de rappel');
ok($s['s2a0d20']['tab'] && $s['s2a0d20']['label'] === 'Qualifié', 'statut créé sans date de rappel : onglet');
$saved = array_column(Statuses::save([['key'=>'interesse','label'=>'Intéressé','callback'=>true,'active'=>true,'tab'=>true],['key'=>'rappel','label'=>'À rappeler','callback'=>true,'active'=>true],
  ['key'=>'s2a0d20','label'=>'Qualifié','active'=>true,'tab'=>false]], []), null, 'key');
ok($saved['interesse']['tab'] && !$saved['rappel']['tab'] && !$saved['s2a0d20']['tab'], 'enregistrement : choix conservé, défaut selon la date de rappel');
echo $fail?"$fail/$n status tab checks FAILED\n":"callcrm: $n status tab checks passed\n";exit($fail?1:0);
}
