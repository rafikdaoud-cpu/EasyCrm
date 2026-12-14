<?php
// Transcription des appels : jeton du service (empreinte seule, comparaison stricte), validation du résultat envoyé.
namespace OCP { interface IConfig {} interface IDBConnection {} }
namespace {
require __DIR__.'/../callcrm/lib/Service/Transcripts.php';
use OCA\CallCrm\Service\Transcripts;
$fail=0;$n=0;function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
class Config implements \OCP\IConfig {public array $v=[];public function getAppValue($a,$k,$d=''){return $this->v[$k]??$d;}public function setAppValue($a,$k,$x){$this->v[$k]=$x;}public function deleteAppValue($a,$k){unset($this->v[$k]);}}
$cfg=new Config;$t=new Transcripts(new class implements \OCP\IDBConnection{},$cfg);
ok(!$t->enabled()&&!$t->checkToken('Bearer '.str_repeat('a',64)),'sans jeton : service refusé');
$tok=$t->newToken();
ok($t->enabled()&&strlen($tok)===64&&!in_array($tok,$cfg->v,true),'jeton créé, seule son empreinte est gardée');
ok($t->checkToken('Bearer '.$tok)&&!$t->checkToken($tok)&&!$t->checkToken('Bearer '.strrev($tok))&&!$t->checkToken('Bearer '.$tok.'x'),'jeton exact exigé');
$old=$tok;$tok=$t->newToken();ok(!$t->checkToken('Bearer '.$old)&&$t->checkToken('Bearer '.$tok),'nouveau jeton : l’ancien ne marche plus');
$t->disable();ok(!$t->enabled()&&!$t->checkToken('Bearer '.$tok),'arrêt : jeton supprimé');
$c=Transcripts::clean(['segments'=>[['ch'=>0,'start'=>0,'end'=>2.345,'text'=>' Allô, CSM Taksit '],['ch'=>7,'start'=>'2.5','end'=>4,'text'=>'نعم']],'model'=>'large-v3','language'=>'ar']);
ok($c['segments'][0]===['ch'=>0,'start'=>0.0,'end'=>2.35,'text'=>'Allô, CSM Taksit']&&$c['segments'][1]['ch']===null,'segments nettoyés (piste inconnue → null)');
ok($c['text']==='Allô, CSM Taksit نعم'&&$c['model']==='large-v3','texte reconstitué depuis les segments');
try{Transcripts::clean(['segments'=>[['start'=>'x','end'=>1]]]);ok(false,'segment invalide accepté');}catch(\InvalidArgumentException $e){ok(true,'');}
ok(count(Transcripts::clean(['segments'=>array_fill(0,6000,['start'=>0,'end'=>1,'text'=>'a'])])['segments'])===5000,'5 000 segments au plus');
ok(Transcripts::isOwner('Admin.csm.nextcloud')&&!Transcripts::isOwner('admin')&&!Transcripts::isOwner('admin.csm.nextcloud2'),'seul admin.csm.nextcloud gère le service');
$routes = (require __DIR__.'/../callcrm/appinfo/routes.php')['routes'];
$byName = array_column($routes, null, 'name');
$routeNames = array_keys($byName);
$result = $byName['transcribe#result'];
ok(array_search('transcribe#token', $routeNames, true) < array_search('transcribe#result', $routeNames, true),
	'la création du jeton est déclarée avant la réception de résultats');
ok(preg_match('~^(?:'.($result['requirements']['id'] ?? '[^/]+').')$~D', '17') === 1
	&& preg_match('~^(?:'.($result['requirements']['id'] ?? '[^/]+').')$~D', 'token') === 0,
	'la route de résultat accepte un identifiant numérique et exclut le chemin token');
ok($byName['yeastar_recording#requestTranscript']['verb'] === 'POST'
	&& $byName['transcribe#claimRequested']['url'] === '/api/transcribe/claim-requested',
	'la demande utilisateur et la file du pilote ont leurs propres routes');
$db = new class implements \OCP\IDBConnection {
	public \PDO $pdo;
	public function __construct() {
		$this->pdo = new \PDO('sqlite::memory:');
		$this->pdo->exec("CREATE TABLE callcrm_pbx_recordings (id, mime, direction, started_at, talk_duration, size, state);
			CREATE TABLE callcrm_transcripts (id, recording_id, state, lease_until, updated_at);
			INSERT INTO callcrm_pbx_recordings VALUES (17, 'audio/wav', 'inbound', '', 60, 100, 'ready'), (18, 'audio/wav', 'outbound', '', 60, 100, 'ready');
			INSERT INTO callcrm_transcripts VALUES (1, 17, 'requested', 9999, 100);");
	}
	public function executeQuery(string $sql, array $params): \PDOStatement {
		$query = $this->pdo->prepare(str_replace('*PREFIX*', '', $sql));
		foreach ($params as $index => $param) $query->bindValue($index + 1, $param, \PDO::PARAM_INT);
		$query->execute();
		return $query;
	}
};
ok((new Transcripts($db, $cfg))->claim(1, 1000, true) === [],
	'le pilote ignore les enregistrements sans demande et les demandes déjà réservées');
echo $fail?"$fail/$n transcript checks FAILED\n":"callcrm: $n transcript checks passed\n";exit($fail?1:0);
}
