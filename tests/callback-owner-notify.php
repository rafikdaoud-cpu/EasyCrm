<?php
// Rappel programmé par un collègue : seul le commercial de la fiche est prévenu.
namespace { ini_set('zend.assertions', '1'); ini_set('assert.exception', '1'); }
namespace OCP { class Server { public static array $s=[]; static function get($c){ return self::$s[$c]; } } interface IURLGenerator{} interface IConfig{} interface IGroupManager{} interface IRequest{} interface IUserManager{} interface ITempManager{} interface IUserSession{} }
namespace OCP\Notification { interface IManager{} interface INotification{} interface INotifier{} class UnknownNotificationException extends \Exception{} }
namespace OCP\AppFramework { class Controller{} class Http{const STATUS_NOT_FOUND=404;const STATUS_FORBIDDEN=403;const STATUS_CONFLICT=409;const STATUS_BAD_REQUEST=400;} }
namespace OCA\CallCrm\Service { class Lookup{const EMPLOIS=[];const CATEGORIES=[];const WILAYAS=[];} class Fields{} class Sim{} }
namespace OCA\CallCrm\Service { class Prefs{ static function all(){return ['tz'=>'Africa/Algiers'];} } }
namespace {
$R=__DIR__.'/../callcrm/lib/'; require $R.'Service/ClientNotify.php'; require $R.'Notification/Notifier.php'; require $R.'Service/Access.php'; require $R.'Controller/ApiController.php';
class N implements \OCP\Notification\INotification { public $d=[]; function __call($m,$a){ if(str_starts_with($m,'set')){$this->d[substr($m,3)]=$a;return $this;} $v=$this->d[substr($m,3)]??[null]; return $m==='getSubjectParameters'?$this->d['Subject'][1]:$v[0]; } }
$m=new class{public $seen=[];function createNotification(){return new N;}function markProcessed($n){}function notify($n){$this->seen[]=$n;}}; \OCP\Server::$s[\OCP\Notification\IManager::class]=$m;
class A extends \OCA\CallCrm\Service\Access{function __construct(public string $u){}function uid():string{return $this->u;}}
class UM implements \OCP\IUserManager{function getDisplayName($u){return ucfirst($u);}} class U implements \OCP\IURLGenerator{function __call($a,$b){return '';}}
$call=function($uid,$cb,$owner='sara')use($m){$r=new ReflectionClass(\OCA\CallCrm\Controller\ApiController::class);$c=$r->newInstanceWithoutConstructor();$r->getProperty('a')->setValue($c,new A($uid));$r->getProperty('um')->setValue($c,new UM);$r->getMethod('notifyCallback')->invoke($c,['id'=>5,'assigned_to'=>$owner,'lastname'=>'Client','firstname'=>'Test','phone'=>'0'],$cb);return count($m->seen);};
$t=strtotime('2026-12-17 08:30 UTC');
assert($call('sara',$t)===0 && $call('ali',null)===0 && $call('ali',$t,null)===0); assert($call('ali',$t)===1 && $m->seen[0]->getUser()==='sara');
echo (new \OCA\CallCrm\Notification\Notifier(new U))->prepare($m->seen[0],'fr')->getParsedSubject(),"\nok\n";
}
