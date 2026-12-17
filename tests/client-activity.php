<?php
namespace OCP { interface IDBConnection {} interface IConfig {} interface IUserManager {} interface IUserSession {} interface IGroupManager {} interface IRequest {} if (!interface_exists(ITempManager::class)) { interface ITempManager {} } class Server { public static $config;public static $services=[];public static function get($class){return self::$services[$class]??self::$config;} } }
namespace OCP\DB\QueryBuilder { interface IQueryBuilder { const PARAM_INT=1,PARAM_STR=2,PARAM_NULL=0,PARAM_STR_ARRAY=102,PARAM_INT_ARRAY=101; } }
namespace OCP\AppFramework\Bootstrap { interface IBootstrap {} interface IRegistrationContext {} interface IBootContext {} }
namespace OCP\AppFramework { class App {} class Controller { protected $request;public function __construct($name,$request){$this->request=$request;} } class Http {const STATUS_BAD_REQUEST=400,STATUS_FORBIDDEN=403,STATUS_NOT_FOUND=404,STATUS_CONFLICT=409;} }
namespace OCP\AppFramework\Http { class JSONResponse {public function __construct(public $data,public $status=200){} } if (realpath($_SERVER['SCRIPT_FILENAME']) === __FILE__) { class DataDownloadResponse {public array $headers=[];public function __construct(public string $data,public string $name,public string $mime){}public function addHeader($key,$value){$this->headers[$key]=$value;}} } }
namespace {
 $folder=$argv[1]??'callcrm';$app=$folder==='callcrm'?'callcrm':'easycrm';$ns=$folder==='callcrm'?'CallCrm':'EasyCrm';$root=__DIR__.'/../'.$folder;
 foreach(['Access','TeamScope','Prefs','Statuses','Store','ClientActivity','Lookup','YeastarEvents'] as $file)if(is_file($root.'/lib/Service/'.$file.'.php'))require $root.'/lib/Service/'.$file.'.php';
 require $root.'/lib/AppInfo/Application.php';require $root.'/lib/Controller/ActivityController.php';require $root.'/lib/Controller/ApiController.php';
 class Config implements \OCP\IConfig {public array $values=[];public function getAppValue($app,$key,$default=''){return $this->values[$key]??$default;}public function setAppValue($app,$key,$value){$this->values[$key]=$value;}}
 class User {public function __construct(private string $uid){}public function getUID(){return $this->uid;}public function getDisplayName(){return 'Nom '.$this->uid;}}
 class Users implements \OCP\IUserManager {public function search($q,$limit=30,$offset=0){return str_contains($q,'alice')?[new User('alice')]:[];}public function get($uid){return $uid==='deleted'?null:new User($uid);}public function getDisplayName($uid){return $this->get($uid)?->getDisplayName();}}
 class Session implements \OCP\IUserSession {public string $uid='admin';public function getUser(){return new User($this->uid);}}
 class Groups implements \OCP\IGroupManager {public function isAdmin($uid){return $uid==='admin';}public function isInGroup($uid,$gid){return str_ends_with($gid,'_commercial')&&in_array($uid,['alice','bob'],true)||str_ends_with($gid,'_superviseur')&&$uid==='super'||str_ends_with($gid,'_lecture')&&$uid==='reader';}}
 class Request implements \OCP\IRequest {public array $params=[];public function getParam($key,$default=null){return $this->params[$key]??$default;}}
 class Expression {public function __construct(private string $glue,private array $parts=[]){}public function add($part){$this->parts[]=(string)$part;return $this;}public function __toString(){return '('.implode(' '.$this->glue.' ',$this->parts).')';}}
 class DB implements \OCP\IDBConnection {
  public PDO $pdo;public bool $failEvents=false;public string $prefix;
  public function __construct($prefix){$this->prefix=$prefix;$this->pdo=new PDO('sqlite::memory:');$this->pdo->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);$this->pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE,PDO::FETCH_ASSOC);
   $this->pdo->exec("CREATE TABLE {$prefix}_wa_conv(id INTEGER PRIMARY KEY,prospect_id INTEGER)");$this->pdo->exec("CREATE TABLE {$prefix}_wa_msg(id INTEGER PRIMARY KEY,conv_id INTEGER,direction TEXT,type TEXT,body TEXT,file_name TEXT,user_id TEXT,status TEXT,created_at INTEGER)");
   $this->pdo->exec("CREATE TABLE {$prefix}_shared_clients(prospect_id INTEGER, grantee TEXT, PRIMARY KEY(prospect_id,grantee))");
   $this->pdo->exec("CREATE TABLE {$prefix}_pbx_recordings(id INTEGER PRIMARY KEY,prospect_id INTEGER,created_at INTEGER DEFAULT 0,talk_duration INTEGER DEFAULT 0,direction TEXT DEFAULT 'inbound',state TEXT DEFAULT 'queued')");
   $this->pdo->exec("CREATE TABLE {$prefix}_prospects(id INTEGER PRIMARY KEY,archived_at INTEGER,lastname TEXT,firstname TEXT,phone TEXT,email TEXT,c5 TEXT,status TEXT,assigned_to TEXT,callback_at INTEGER,last_note TEXT,remarque TEXT,last_call_at INTEGER,reset_at INTEGER);CREATE TABLE {$prefix}_calls(id INTEGER PRIMARY KEY,prospect_id INTEGER,user_id TEXT,result TEXT,reason TEXT,note TEXT,callback_at INTEGER,created_at INTEGER);CREATE TABLE {$prefix}_client_events(id INTEGER PRIMARY KEY,prospect_id INTEGER,user_id TEXT,kind TEXT,body TEXT,created_at INTEGER);CREATE TABLE {$prefix}_appointments(id INTEGER PRIMARY KEY,prospect_id INTEGER,starts_at INTEGER,title TEXT,notes TEXT,state TEXT,revision INTEGER,created_by TEXT,updated_at INTEGER);CREATE TABLE {$prefix}_audit(id INTEGER PRIMARY KEY,prospect_id INTEGER,user_id TEXT,action TEXT,detail TEXT,created_at INTEGER)");
  }
  public function getQueryBuilder(){return new Query($this);}public function escapeLikeParameter($s){return strtr($s,['%'=>'\\%','_'=>'\\_']);}public function beginTransaction(){$this->pdo->beginTransaction();}public function commit(){$this->pdo->commit();}public function rollBack(){$this->pdo->rollBack();}
 }
 class Result {public function __construct(private PDOStatement $s){}public function fetch(){return $this->s->fetch();}public function fetchAll(){return $this->s->fetchAll();}public function fetchOne(){return $this->s->fetchColumn();}public function closeCursor(){$this->s->closeCursor();}}
 class Query implements \OCP\DB\QueryBuilder\IQueryBuilder {
  private string $kind='SELECT',$table='',$columns='*',$alias='';private array $params=[],$where=[],$values=[],$joins=[],$order=[];private int $limit=0,$offset=0;private array $group=[];private string $having='';
  public function __construct(private DB $db){}public function expr(){return $this;}public function func(){return $this;}public function lower($column){return 'LOWER('.$column.')';}public function count($column,$alias){return "COUNT($column) AS $alias";}
  public function setParameter($key,$value,$type=null){$this->params[':'.$key]=$value;return $this;}
  public function createNamedParameter($value,$type=null){if(is_array($value))return '('.implode(',',array_map(fn($v)=>$this->createNamedParameter($v),$value)).')';$key=':p'.count($this->params);$this->params[$key]=$value;return $key;}
  public function eq($a,$b){return "$a = $b";}public function neq($a,$b){return "$a <> $b";}public function gt($a,$b){if(str_starts_with($b,':')&&!array_key_exists($b,$this->params))throw new RuntimeException('Unbound placeholder treated as a column: '.$b);return "$a > $b";}public function lte($a,$b){return "$a <= $b";}public function isNotNull($a){return "$a IS NOT NULL";}public function lt($a,$b){return "$a < $b";}public function gte($a,$b){return "$a >= $b";}public function in($a,$b){return "$a IN $b";}public function isNull($a){return "$a IS NULL";}public function like($a,$b){return "$a LIKE $b ESCAPE '\\'";}public function iLike($a,$b){return "LOWER($a) LIKE LOWER($b) ESCAPE '\\'";}
  public function andX(...$parts){return new Expression('AND',$parts);}public function orX(...$parts){return new Expression('OR',$parts);}
  public function select(...$columns){$this->kind='SELECT';$this->columns=implode(',',$columns);return $this;}public function from($table,$alias=''){$this->table=$table;$this->alias=$alias;return $this;}
  public function leftJoin($base,$table,$alias,$on){$this->joins[]="LEFT JOIN $table $alias ON $on";return $this;}
  public function innerJoin($base,$table,$alias,$on){$this->joins[]="INNER JOIN $table $alias ON $on";return $this;}public function where($condition){$this->where=[(string)$condition];return $this;}public function andWhere($condition){$this->where[]=(string)$condition;return $this;}
  public function having($expression){$this->having=(string)$expression;return $this;}public function groupBy(...$columns){$this->group=$columns;return $this;}public function orderBy($key,$dir){$this->order=["$key $dir"];return $this;}public function addOrderBy($key,$dir){$this->order[]="$key $dir";return $this;}public function setMaxResults($n){$this->limit=$n;return $this;}public function setFirstResult($n){$this->offset=$n;return $this;}
  public function delete($table){$this->kind='DELETE';$this->table=$table;return $this;}public function insert($table){$this->kind='INSERT';$this->table=$table;return $this;}public function setValue($key,$v){$this->values[$key]=$v;return $this;}public function update($table){$this->kind='UPDATE';$this->table=$table;return $this;}public function set($key,$v){return $this->setValue($key,$v);}
  private function run(){if($this->kind==='INSERT'&&str_ends_with($this->table,'_client_events')&&$this->db->failEvents)throw new \PDOException('event failure');
   $sql=match($this->kind){'DELETE'=>'DELETE FROM '.$this->table,'INSERT'=>'INSERT INTO '.$this->table.'('.implode(',',array_keys($this->values)).') VALUES('.implode(',',$this->values).')','UPDATE'=>'UPDATE '.$this->table.' SET '.implode(',',array_map(fn($k,$v)=>"$k=$v",array_keys($this->values),$this->values)),default=>'SELECT '.$this->columns.' FROM '.$this->table.($this->alias?' '.$this->alias:'').' '.implode(' ',$this->joins)};
   if($this->where)$sql.=' WHERE '.implode(' AND ',$this->where);if($this->group)$sql.=' GROUP BY '.implode(',',$this->group);if($this->having)$sql.=' HAVING '.$this->having;if($this->order)$sql.=' ORDER BY '.implode(',',$this->order);if($this->limit)$sql.=' LIMIT '.$this->limit.' OFFSET '.$this->offset;
   $statement=$this->db->pdo->prepare($sql);foreach($this->params as $key=>$value)$statement->bindValue($key,$value,is_int($value)?PDO::PARAM_INT:($value===null?PDO::PARAM_NULL:PDO::PARAM_STR));$statement->execute();return $statement;}
  public function executeQuery(){return new Result($this->run());}public function executeStatement(){return $this->run()->rowCount();}public function getLastInsertId(){return $this->db->pdo->lastInsertId();}
 }
 $config=new Config();\OCP\Server::$config=$config;$db=new DB($app);$session=new Session();$groups=new Groups();$users=new Users();$request=new Request();
 $class='OCA\\'.$ns.'\\Service\\Store';$store=new $class($db);$class='OCA\\'.$ns.'\\Service\\ClientActivity';$activity=new $class($db,$users);$activityClass=$class;
 $controller=function($uid)use($session,$groups,$request,$activity,$store,$ns){$session->uid=$uid;$accessClass='OCA\\'.$ns.'\\Service\\Access';$controllerClass='OCA\\'.$ns.'\\Controller\\ActivityController';return new $controllerClass($request,new $accessClass($session,$groups),$activity,$store);};
 $count=0;function check($ok,$label){global $count;if(!$ok)throw new RuntimeException($label);$count++;echo "PASS $label\n";}
 $zone=new DateTimeZone('Africa/Algiers');$now=(new DateTimeImmutable('2026-11-03 09:35',$zone))->getTimestamp();$today=(new DateTimeImmutable('2026-11-03 09:00',$zone))->getTimestamp();$tomorrow=(new DateTimeImmutable('2026-11-04 10:00',$zone))->getTimestamp();
 $db->pdo->exec("INSERT INTO {$app}_prospects(id,lastname,firstname,phone,status,assigned_to,callback_at,last_note,remarque) VALUES(1,'Nadia','Exemple','0550000000','rappel','alice',$today,'Rappeler après RDV','Note initiale'),(2,'Karim','Exemple','0550000001','rappel','bob',$tomorrow,'Autre client',''),(3,'Sans','Rappel','0550000002','interesse','alice',$today,'Ne doit pas apparaître','')");
 $r=$activity->agenda('alice','today','all','bob','',0,20,$now);check(count($r['rows'])===1&&$r['rows'][0]['prospect_id']===1,'commercial scope overrides another selected user');check($r['counts']===['today'=>1,'tomorrow'=>0,'late'=>1],'agenda counts respect current callbacks and civil day');
 check(count($activity->agenda(null,'tomorrow','all','','',0,20,$now)['rows'])===1,'manager sees tomorrow callback');check($controller('outsider')->agenda()->status===403,'outsider denied agenda');check($controller('bob')->timeline(1)->status===404,'another commercial cannot read client chronology');check($controller('alice')->appointments(2)->status===404,'another client appointments hidden');
 $request->params=['date'=>'2028-02-30T10:00','title'=>'Mesures'];check($controller('alice')->saveAppointment(1)->status===400,'invalid calendar date rejected');$request->params=['date'=>'2028-02-29T10:00','title'=>'Mesures','notes'=>'Adresse test'];
 check($controller('reader')->saveAppointment(1)->status===403,'read-only cannot create appointment');check($controller('bob')->saveAppointment(1)->status===404,'commercial cannot create on someone else client');
 $saved=$controller('alice')->saveAppointment(1);check($saved->status===200&&$saved->data['id']>0,'own appointment saved');$id=$saved->data['id'];check($db->pdo->query("SELECT count(*) FROM {$app}_client_events")->fetchColumn()==1,'appointment creates chronology event');
 $request->params+=['id'=>$id,'revision'=>1,'state'=>'done'];check($controller('super')->saveAppointment(1)->status===200,'supervisor may complete appointment');check($controller('alice')->saveAppointment(1)->status===409,'stale appointment revision rejected');
 $db->failEvents=true;$request->params=['date'=>'2028-03-01T10:00','title'=>'Rollback'];try{$controller('alice')->saveAppointment(1);throw new LogicException('Expected failure');}catch(PDOException $e){}check($db->pdo->query("SELECT count(*) FROM {$app}_appointments")->fetchColumn()==1,'event failure rolls back new appointment');
 try{$store->update(1,['remarque'=>'Perte interdite'],'alice');throw new LogicException('Expected failure');}catch(PDOException $e){}check($store->get(1)['remarque']==='Note initiale','event failure rolls back comment edit');$db->failEvents=false;
 $store->update(1,['remarque'=>'Note enrichie'],'alice');check($store->get(1)['remarque']==='Note enrichie','comment update stored');$store->reassign([1],null,'admin');$rows=$activity->timeline(1,'assign')['rows'];check($rows[0]['body']===['from'=>'Nom alice','to'=>'Non assigné'],'assignment resolves human names and unassigned destination');
 $request->params=[];check($controller('alice')->timeline(1)->status===404,'reassigned client no longer visible to original commercial');$store->reassign([1],'alice','admin');
 $timestamp=1793690000;for($i=0;$i<65;$i++)$store->insert($app.'_calls',['prospect_id'=>1,'user_id'=>'alice','result'=>'interesse','reason'=>'Demande de devis','note'=>'Appel '.$i,'created_at'=>$timestamp]);for($i=0;$i<65;$i++)$store->insert($app.'_client_events',['prospect_id'=>1,'user_id'=>'deleted','kind'=>'note','body'=>json_encode(['note'=>'Note '.$i]),'created_at'=>$timestamp]);
 $cursor='';$all=[];do{$page=$activity->timeline(1,'all',$cursor,17);foreach($page['rows'] as $event){check(!isset($all[$event['id']]),'cursor does not duplicate tied events');$all[$event['id']]=$event;} $cursor=$page['cursor'];}while($cursor!=='');check(count($all)===135,'cursor retains all same-second calls and events');
if($folder==='callcrm'){$db->pdo->exec("INSERT INTO {$db->prefix}_wa_conv(id,prospect_id) VALUES(7,1),(8,2)");$db->pdo->exec("INSERT INTO {$db->prefix}_wa_msg(conv_id,direction,type,body,user_id,status,created_at) VALUES(7,'in','text','Salam, ch7al ?',NULL,'',4000000000),(7,'out','text','Bonjour','auto','sent',4000000001),(7,'out','image','','alice','sent',4000000002),(8,'in','text','autre client',NULL,'',4000000003)");
$wa=$activity->timeline(1,'whatsapp')['rows'];check(count($wa)===3&&$wa[0]['kind']==='whatsapp'&&$wa[0]['author']==='Nom alice'&&$wa[1]['author']==='Robot WhatsApp'&&$wa[2]['author']==='Client'&&$wa[2]['body']['text']==='Salam, ch7al ?','WhatsApp messages of the client only, with authors');
check(array_column($activity->timeline(1,'all','',3)['rows'],'kind')===['whatsapp','whatsapp','whatsapp'],'WhatsApp messages appear in the full chronology');check(!array_filter($activity->timeline(1,'call')['rows'],fn($e)=>$e['kind']==='whatsapp'),'call filter excludes WhatsApp');}check(count(array_filter($all,fn($e)=>$e['author']==='Ancien utilisateur'))===65,'deleted authors have a readable fallback without GUID');
 if ($folder === 'callcrm') {
  require $root.'/lib/Service/WaChatbot.php';
  $catalogue = new \OCA\CallCrm\Service\WaChatbot($config);
  \OCP\Server::$services[\OCA\CallCrm\Service\WaChatbot::class]=$catalogue;  // chronologie : catalogue du jour pour les produits ajoutés
  $product = ['reference'=>'A','designation'=>'Produit A','m60'=>'1000','product_url'=>'https://csmtaksit.dz/a'];
  $activity->addProduct(1,'alice',$product);
  $activity->addProduct(2,'bob',$product);
  $preview = $activity->clearProducts($catalogue,'');
  check($preview['removed'] === 0 && $preview['detached'] === 2,'preview counts products still attached to clients even with empty catalogue');
  check(count($activity->timeline(1,'product')['rows']) === 1,'preview keeps product active');
  $cleared = $activity->clearProducts($catalogue,$preview['confirmation']);
  check($cleared['detached'] === 2 && !$activity->timeline(1,'product')['rows'] && !$activity->timeline(2,'product')['rows'],'clear detaches products from every client');
  $old = $activity->timeline(1,'product_history')['rows'][0];
  check($old['kind'] === 'product_archived' && $old['author'] === 'Nom alice' &&
   $old['body'] === ['reference'=>'A','designation'=>'Produit A'],'chronology retains product identity and author without financial data or links');
  $activity->addProduct(1,'alice',$product);
  check(count($activity->timeline(1,'product')['rows']) === 1 && count($activity->timeline(1,'product_history')['rows']) === 2,'same product can be added again after import');
 }
 $spring=$activityClass::dayRanges((new DateTimeImmutable('2026-03-29 12:00',new DateTimeZone('Europe/Paris')))->getTimestamp(),'Europe/Paris');check($spring['today'][1]-$spring['today'][0]===23*3600,'civil day handles DST without fixed 86400 seconds');
 $statuses='OCA\\'.$ns.'\\Service\\Statuses';$all=$statuses::all();$by=array_column($all,null,'key');check(in_array('Prix trop élevé',$by['pas_interesse']['reason_options'],true)&&!in_array('Prix trop élevé',$by['injoignable']['reason_options'],true),'motifs are specific to each outcome');
 $by['interesse']['reason_options']=['Projet cuisine','Projet cuisine','Autre'];$statuses::save(array_values($by),[]);check($statuses::get('interesse')['reason_options']===['Projet cuisine','Autre'],'administrator can customize and deduplicate outcome motifs');
 $apiClass='OCA\\'.$ns.'\\Controller\\ApiController';$accessClass='OCA\\'.$ns.'\\Service\\Access';$session->uid='alice';$api=(new ReflectionClass($apiClass))->newInstanceWithoutConstructor();foreach(['request'=>$request,'a'=>new $accessClass($session,$groups),'s'=>$store] as $key=>$value){$property=new ReflectionProperty($apiClass,$key);$property->setValue($api,$value);}
 $request->params=['result'=>'interesse','reason'=>'Prix trop élevé','note'=>'x'];check($api->call(1)->status===400,'server rejects a reason from another outcome');$request->params['reason']='Projet cuisine';if($folder==='callcrm'){$db->pdo->exec("CREATE TABLE IF NOT EXISTS {$app}_pbx_events(id INTEGER PRIMARY KEY,event_hash TEXT,call_id TEXT,user_id TEXT,phone TEXT,direction TEXT,state TEXT,prospect_id INTEGER,created_at INTEGER)");$db->pdo->exec("INSERT INTO {$app}_pbx_events(call_id,user_id,phone,direction,state,prospect_id,created_at) VALUES('c1','alice','','outbound','REQUESTED',1,".(time()-60).")");}check($api->call(1)->status===200,'server accepts configured optional reason and stores it');check($db->pdo->query("SELECT reason FROM {$app}_calls ORDER BY id DESC LIMIT 1")->fetchColumn()==='Projet cuisine','accepted reason is persisted for reporting');if($folder==='callcrm'){$rows=(int)$db->pdo->query("SELECT COUNT(*) FROM {$app}_calls WHERE prospect_id=1")->fetchColumn();$request->params=['result'=>'pas_interesse','reason'=>'Prix trop élevé','note'=>'erreur de bouton'];check($api->call(1)->status===200&&(int)$db->pdo->query("SELECT COUNT(*) FROM {$app}_calls WHERE prospect_id=1")->fetchColumn()===$rows+1&&$db->pdo->query("SELECT result FROM {$app}_calls WHERE prospect_id=1 ORDER BY id DESC")->fetchColumn()==='pas_interesse','classification without a call is accepted again (rule withdrawn on 05/12/2026) and recorded as a new row');}
 foreach(['saveAppointment'] as $method){$reflection=new ReflectionMethod('OCA\\'.$ns.'\\Controller\\ActivityController',$method);check(!$reflection->getAttributes('OCP\\AppFramework\\Http\\Attribute\\NoCSRFRequired'),'new write endpoint keeps Nextcloud CSRF protection');}
 $db->pdo->exec("ALTER TABLE {$app}_prospects ADD COLUMN created_at INTEGER;UPDATE {$app}_prospects SET created_at=".(time()-20*86400));
 $db->pdo->exec("ALTER TABLE {$app}_prospects ADD COLUMN c2 TEXT");$db->pdo->exec("ALTER TABLE {$app}_prospects ADD COLUMN c1 TEXT");$db->pdo->exec("ALTER TABLE {$app}_prospects ADD COLUMN source TEXT");
 if($folder==='callcrm'){
  foreach (['admin'=>true,'super'=>true,'alice'=>false,'reader'=>false] as $uid=>$allowed) {
   $session->uid=$uid;
   $access=new $accessClass($session,$groups);
   check($access->canManageDuplicates()===$allowed,'duplicate permission for '.$uid);
   if ($uid==='super') check(!$access->can('delete'),'supervisor can treat duplicates without general deletion');
  }
 }
 if($folder==='callcrm'){
  $db->pdo->exec("UPDATE {$app}_prospects SET status='rappel',callback_at=$today WHERE id=1");
  $priority=$activity->priorities('alice',$now);
  check(in_array(1,array_column(array_filter($priority,fn($r)=>$r['kind']==='callback'),'prospect_id')),'priorities include the commercial’s overdue callback');
  check(!in_array(2,array_column($priority,'prospect_id')),'priorities exclude another commercial’s dossiers');
  $db->pdo->exec("UPDATE {$app}_prospects SET status='interesse',callback_at=NULL WHERE id=1");
 }
 check(count($activity->globalSearch('alice','Note enrichie')['rows'])===1,'global search finds client comment in own scope');
 check(count($activity->globalSearch('bob','Note enrichie')['rows'])===0,'global search does not disclose another commercial comment');
 check(count($activity->globalSearch(null,'alice')['rows'])>=1,'manager search resolves a commercial display name');
 check(count($activity->globalSearch('alice','NOTE ENRICHIE')['rows'])===1&&count($activity->globalSearch('alice','note enrichie')['rows'])===1,'search ignores upper/lower case');
 check(count($activity->neglected('alice','callback')['rows'])===0,'closed callback does not appear as overdue');
 $rows=$activity->neglected('alice','idle',7)['rows'];check(count($rows)>=1,'idle client appears in follow-up list');
 $db->pdo->exec("UPDATE {$app}_prospects SET last_call_at=0 WHERE id=1");
 $store->insert($app.'_audit',['prospect_id'=>1,'action'=>'sim','created_at'=>time()-10*86400]);$store->insert($app.'_audit',['prospect_id'=>1,'action'=>'sim','created_at'=>time()-86400]);
 check(count($activity->neglected('alice','estimate',7)['rows'])===0,'recent estimate is not flagged because an older estimate exists');
 $db->pdo->exec("DELETE FROM {$app}_audit WHERE created_at>".(time()-2*86400));check(count($activity->neglected('alice','estimate',7)['rows'])===1,'latest old estimate without follow-up is flagged');
 $db->pdo->exec("UPDATE {$app}_prospects SET last_call_at=".time()." WHERE id=1");check(count($activity->neglected('alice','estimate',7)['rows'])===0,'call after estimate clears missing follow-up alert');
 // À relancer : dernier commercial ayant appelé, changement de commercial, filtres et tri sur toute la liste.
 if($folder==='callcrm'){
 $db->pdo->exec("UPDATE {$app}_prospects SET last_call_at=".(time()-30*86400).", status='interesse', c2='Motos', assigned_to='alice' WHERE id=1");
 $store->insert($app.'_prospects',['lastname'=>'Zeta','firstname'=>'Client','phone'=>'0550000002','status'=>'nouveau','assigned_to'=>'bob','c2'=>'Cuisine équipée','created_at'=>time()-40*86400,'last_call_at'=>time()-9*86400]);
 $zeta=(int)$db->pdo->query("SELECT MAX(id) FROM {$app}_prospects")->fetchColumn();
 $db->pdo->exec("DELETE FROM {$app}_calls");
 $store->insert($app.'_calls',['prospect_id'=>1,'user_id'=>'bob','result'=>'injoignable','created_at'=>time()-31*86400]);
 $store->insert($app.'_calls',['prospect_id'=>1,'user_id'=>'carol','result'=>'injoignable','created_at'=>time()-30*86400]);
 $store->insert($app.'_calls',['prospect_id'=>$zeta,'user_id'=>'bob','result'=>'injoignable','created_at'=>time()-9*86400]);
 $all=$activity->neglected(null,'idle',7,0,['sort'=>'days','dir'=>'desc']);$byId=array_column($all['rows'],null,'id');
 check(isset($byId[1],$byId[$zeta])&&$all['total']===count($all['rows']),'follow-up list returns total and rows for managers');
 check($byId[1]['last_caller']==='carol'&&$byId[1]['changed']===true&&$byId[1]['owner']==='Nom alice','latest caller differs from current commercial: flagged as changed');
 check($byId[$zeta]['last_caller']==='bob'&&$byId[$zeta]['changed']===false,'same commercial as last call is not flagged');
 check($byId[1]['days_idle']===30&&$byId[1]['c2']==='Motos','days without follow-up and requested product are returned');
 check(array_column($activity->neglected(null,'idle',7,0,['changed'=>'yes'])['rows'],'id')===[1],'filter keeps only clients whose commercial changed');
 check(array_column($activity->neglected(null,'idle',7,0,['changed'=>'no'])['rows'],'id')===[$zeta],'filter keeps only clients with the same commercial');
 $statusRows=$activity->neglected(null,'idle',7,0,['status'=>'interesse'])['rows'];
 check($statusRows && array_unique(array_column($statusRows,'status'))===['interesse'],'filter by current prospect status');
 check(array_column($activity->neglected(null,'idle',7,0,['product'=>'Cuisine équipée'])['rows'],'id')===[$zeta],'filter by requested product');
 $rows=$activity->neglected(null,'idle',7,0,['assigned'=>'bob'])['rows'];check(in_array($zeta,array_column($rows,'id'))&&!array_diff(array_unique(array_column($rows,'assigned_to')),['bob']),'filter by current commercial');
 $rows=$activity->neglected(null,'idle',7,0,['uids'=>['alice','nobody']])['rows'];check(in_array(1,array_column($rows,'id'))&&!in_array($zeta,array_column($rows,'id'))&&!array_diff(array_unique(array_column($rows,'assigned_to')),['alice','nobody']),'filter by group of commercials');
 $ids=array_column($activity->neglected(null,'idle',15,0)['rows'],'id');check(in_array(1,$ids)&&!in_array($zeta,$ids),'number of days filters out recently called clients');
 $names=array_map(fn($r)=>mb_strtolower(trim($r['lastname'].' '.$r['firstname'])),$activity->neglected(null,'idle',7,0,['sort'=>'name','dir'=>'desc'])['rows']);$expected=$names;rsort($expected);check($names===$expected,'sort by client name descending');
 $d=array_map(fn($r)=>(int)($r['days_idle']??-1),$activity->neglected(null,'idle',7,0,['sort'=>'days','dir'=>'asc'])['rows']);$e=$d;sort($e);check($d===$e,'sort by days without follow-up, ascending');
 $rows=$activity->neglected('alice','idle',7,0,['assigned'=>'bob'])['rows'];check(in_array(1,array_column($rows,'id'))&&!array_diff(array_unique(array_column($rows,'assigned_to')),['alice']),'a commercial only sees own clients whatever the filters');
 // Source du prospect : enregistrée, ou reconnue pour le formulaire public ; filtre et tri.
 $db->pdo->exec("UPDATE {$app}_prospects SET source='import' WHERE id=$zeta");$db->pdo->exec("UPDATE {$app}_prospects SET source=NULL, c1='Facebook /prospects' WHERE id=1");
 $byId=array_column($activity->neglected(null,'idle',7,0)['rows'],null,'id');
 check($byId[1]['source']==='formulaire'&&!array_key_exists('c1',$byId[1]),'public form prospect is recognised as such without a stored source');
 check($byId[$zeta]['source']==='import','stored source is returned');
 check(array_column($activity->neglected(null,'idle',7,0,['source'=>'formulaire'])['rows'],'id')===[1],'filter by source');
 $s=array_column($activity->neglected(null,'idle',7,0,['sort'=>'source','dir'=>'asc'])['rows'],'source');$e=$s;sort($e);check($s===$e,'sort by source');
 try{$activity->neglected(null,'idle',7,0,['source'=>'pirate']);check(false,'unknown source is rejected');}catch(\InvalidArgumentException $e){check(true,'unknown source is rejected');}
 try{$activity->neglected(null,'idle',7,0,['sort'=>'p.id;DROP']);check(false,'unknown sort key is rejected');}catch(\InvalidArgumentException $e){check(true,'unknown sort key is rejected');}
 }

 if ($folder==='callcrm') {
  $db->failEvents=true;
  try {$store->grantSharedAccess(1,'bob','crm-call');throw new LogicException('Expected failure');} catch (PDOException $e) {}
  check(!$store->hasSharedAccess(1,'bob'),'failed audit rolls back shared access');
  $db->failEvents=false;
  $store->grantSharedAccess(1,'bob','crm-call');
  $store->grantSharedAccess(1,'bob','crm-call');
  check($store->get(1)['assigned_to']==='alice' && $store->hasSharedAccess(1,'bob'),'shared access leaves owner assigned');
  $shares=$activity->timeline(1,'share')['rows'];
  check(count($shares)===1 && $shares[0]['author']==='Nom bob' && $shares[0]['body']['call_id']==='crm-call','duplicate delivery has one attributed grant event');
  $request->params=[];
  check($controller('bob')->timeline(1)->status===200,'collaborator can read the timeline');
  check($controller('carol')->timeline(1)->status===403,'outsider cannot read a shared timeline');
  check(array_column($activity->globalSearch('bob','Nadia',0,true)['rows'],'id')===[1],'collaborator can find the shared client');
  $session->uid='bob';
  $request->params=['note'=>'Test note from another commercial'];
  check($api->addNote(1)->status===200,'collaborator can append a note');
  check($activity->timeline(1,'note')['rows'][0]['author']==='Nom bob','new note records its author');
  $before=$store->get(1);
  $store->update(1,['firstname'=>'Nouvelle valeur'],'bob',$before);
  $event=$activity->timeline(1,'edit')['rows'][0];
  check($event['author']==='Nom bob' && $event['body']['changes']['firstname']===['from'=>$before['firstname'],'to'=>'Nouvelle valeur'],'field edit records actor and both values');
  try {$store->update(1,['firstname'=>'Stale edit'],'alice',$before);throw new LogicException('Expected conflict');}
  catch (DomainException $e) {check($store->get(1)['firstname']==='Nouvelle valeur','stale edit preserves the more recent value');}
  $request->params=['ids'=>[1,2],'archived'=>true];
  check($api->archiveProspects()->status===403,'commercial cannot archive a selection');
  $session->uid='super';
  (new ReflectionProperty($apiClass,'a'))->setValue($api,new $accessClass($session,$groups));
  \OCA\CallCrm\Service\TeamScope::force(['alice']);
  $batch=$api->archiveProspects();
  check($batch->data===['changed'=>1,'ignored'=>1] && $store->get(2)['archived_at']===null,
   'supervisor archives only the dossiers in their scope');
  check($store->get(1)['status']===$before['status'] && $store->get(1)['assigned_to']==='alice','archive preserves status and assignment');
  check($store->count('alice',['archived'=>true])===1 && $activity->globalSearch('alice','Nadia')['rows']===[],
   'archived dossier is listed separately and excluded from active search');
  check($api->archiveProspects()->data['changed']===0,'retry does not duplicate archival');
  $request->params=['ids'=>[1],'archived'=>false];
  check($api->archiveProspects()->data['changed']===1 && $store->get(1)['archived_at']===null,'supervisor restores the dossier');
  $archiveEvents=$activity->timeline(1,'archive')['rows'];
  check(count($archiveEvents)===2 && $archiveEvents[0]['body']['archived']===false && $archiveEvents[1]['body']['archived']===true,
   'archive and restore are recorded in chronology');
  \OCA\CallCrm\Service\TeamScope::force(null);
 }
 if ($folder === 'callcrm' && realpath($_SERVER['SCRIPT_FILENAME']) === __FILE__) {
  foreach (['PresenceRange','ProspectJourneyRows','ProspectJourney','YeastarRecordings'] as $file) require $root.'/lib/Service/'.$file.'.php';
  $db->pdo->exec("ALTER TABLE callcrm_pbx_recordings ADD COLUMN call_id TEXT;
    ALTER TABLE callcrm_pbx_recordings ADD COLUMN user_id TEXT;
    ALTER TABLE callcrm_pbx_recordings ADD COLUMN call_status TEXT;
    ALTER TABLE callcrm_pbx_recordings ADD COLUMN started_at TEXT;
    ALTER TABLE callcrm_pbx_recordings ADD COLUMN phone TEXT;
    UPDATE callcrm_prospects SET status='rappel',callback_at=$today WHERE id=1;
    UPDATE callcrm_prospects SET email='prive@example.test',archived_at=$now,created_at=$today WHERE id=3;");
  $reportTime = $today + 120;
  $before = $today - 60;
  $after = (new DateTimeImmutable('2026-11-04 00:00', $zone))->getTimestamp();
  $db->pdo->exec("INSERT INTO callcrm_calls (id,prospect_id,user_id,result,reason,note,created_at,callback_at) VALUES
      (601,1,'alice','rappel','Occupé','Écrire à prive@example.test',$reportTime,$today),
      (602,1,'alice','rappel','Occupé','',$before,$today),
      (603,2,'alice','rappel','','Dossier hors équipe',$reportTime,$today),
      (604,1,'alice','rappel','','Hors période',$after,$today);
    INSERT INTO callcrm_pbx_recordings (id,prospect_id,user_id,direction,call_status,started_at,created_at,talk_duration,phone) VALUES
      (501,1,'alice','outbound','ANSWERED','2026-11-03 09:02:00',$reportTime,30,'0550000000'),
      (502,2,'alice','outbound','ANSWERED','2026-11-03 09:02:00',$reportTime,30,'0550000001'),
      (503,NULL,'alice','inbound','NO ANSWER','2026-11-03 09:03:00',$reportTime,0,'0550000003'),
      (504,NULL,'bob','inbound','NO ANSWER','2026-11-03 09:03:00',$reportTime,0,'0550000004'),
      (505,1,'alice','outbound','ANSWERED','2026-11-04 00:00:00',$after,100,'0550000000');");
  $store->insert('callcrm_client_events', ['prospect_id'=>1, 'user_id'=>'alice', 'kind'=>'edit', 'created_at'=>$reportTime,
    'body'=>json_encode(['changes'=>['status'=>['from'=>'nouveau','to'=>'rappel'],'callback_at'=>['from'=>null,'to'=>$today]]])]);
  $yeastar = (new ReflectionClass(\OCA\CallCrm\Service\YeastarRecordings::class))->newInstanceWithoutConstructor();
  (new ReflectionProperty($yeastar,'db'))->setValue($yeastar,$db);
  $journey = new \OCA\CallCrm\Service\ProspectJourney($db,$users,$yeastar);
  $period = \OCA\CallCrm\Service\PresenceRange::resolve(['period'=>'custom','from'=>'2026-11-03','to'=>'2026-11-03'],$zone,$now);
  \OCA\CallCrm\Service\TeamScope::force(['alice']);
  $session->uid='super';
  $access=new $accessClass($session,$groups);
  $config->values['role_rights']=json_encode(['mask'=>['superviseur']]);
  $report = $journey->sheets($access,$period,$zone,$now,false);
  check(array_column(array_slice($report['Fiches clients'],1),0)===[1],'export scopes snapshots and excludes archives by default');
  check(array_column(array_slice($report['Tentatives d’appel'],1),0)===[501,503],'export keeps visible calls, including unlinked calls from allowed agents');
  check($report['Tentatives d’appel'][1][8]!=='' && $report['Tentatives d’appel'][2][1]==='','export matches a CRM result and keeps an unknown client unlinked');
  $history = array_column($report['Chronologie et rappels'],4,1);
  check(in_array('Changement de qualification',$history,true) && in_array('Rappel planifié',$history,true)
    && isset($history['CRM-601']) && !isset($history['CRM-603']) && !isset($history['CRM-604']),'export includes scoped qualification and reminder events');
  $encoded = json_encode($report);
  check(!str_contains($encoded,'prive@example.test') && !str_contains($encoded,'0550000000'),'masked export excludes coordinates and note content');
  check(end($report['Synthèse'])===['Nom alice',2,1,2,1,1],'summary counts calls, results, distinct prospects, and overdue reminders independently');
  $config->values['role_rights']='';
  $report = $journey->sheets($access,$period,$zone,$now,true);
  check(in_array(3,array_column($report['Fiches clients'],0),true),'authorized export includes archives when requested');
  $db->pdo->exec("INSERT INTO callcrm_pbx_recordings(id,prospect_id,user_id,direction,call_status,started_at,created_at,talk_duration,phone)
    VALUES(901,1,'alice','inbound','ANSWERED','2026-10-02 09:00:00',1790931600,25,'0550000000'),
          (902,1,NULL,'inbound','ANSWERED','2026-10-02 10:00:00',1790935200,12,'0550000000'),
          (903,1,'alice','inbound','ANSWERED','2026-10-02 09:00:01',1790931601,24,'0550000000');
    UPDATE callcrm_pbx_recordings SET call_id='call-transfer' WHERE id IN (901,903);
    INSERT INTO callcrm_prospects(id,firstname,lastname,assigned_to,created_at) VALUES(800,'Ancienne','Inactive','alice',1000000000);");
  $store->insert('callcrm_client_events',['prospect_id'=>1,'user_id'=>'super','kind'=>'assign','created_at'=>time()+1,'body'=>'{"from":null,"to":"alice"}']);
  $fullPeriod=['period'=>'all','from'=>'Depuis le premier jour','to'=>'2026-11-04'];
  $fullReport=$journey->sheets($access,$fullPeriod,$zone,$now,true);
  check(in_array(800,array_column($fullReport['Fiches clients'],0),true),'lifetime includes a client without a call, event or scheduled callback');
  $client=array_combine($fullReport['Fiches clients'][0],$fullReport['Fiches clients'][1]);
  check($client['Nombre d’appels entrants']===2 && $client['Nombre d’appels sortants']>=2 && $client['Agents ayant répondu aux appels entrants']==='Nom alice','lifetime call counts include earlier days and exclude IVR from responders');
  check($client['Affecté par (dernière affectation documentée)']==='Nom super' && $client['Changement de statut observé']==='Oui','lifetime client includes assignment author and qualification change');
  $allCalls=array_column(array_slice($fullReport['Tentatives d’appel'],1),null,0);
  $headers=$fullReport['Tentatives d’appel'][0];
  check(end($allCalls[902])==='Standard / agent non confirmé' && $allCalls[501][array_search('Commentaire CRM rapproché',$headers,true)]==='Écrire à prive@example.test','lifetime calls include matched note and distinguish switchboard answers');
  $history=array_column($fullReport['Chronologie et rappels'],4,1);
  check(isset($history['PBX-901'],$history['CRM-602']) && !isset($history['PBX-502']),'lifetime timeline includes older calls and results within team scope');
  if (class_exists(ZipArchive::class)) {
   $temp = new class implements \OCP\ITempManager {
    private array $files = [];
    public function getTemporaryFile($suffix) { return $this->files[] = tempnam(sys_get_temp_dir(), 'journey-'); }
    public function __destruct() { foreach ($this->files as $file) unlink($file); }
   };
   (new ReflectionProperty($apiClass,'tm'))->setValue($api,$temp);
   (new ReflectionProperty($apiClass,'a'))->setValue($api,$access);
   \OCP\Server::$services[\OCA\CallCrm\Service\ProspectJourney::class]=$journey;
   $request->params=['from'=>'2026-11-03','to'=>'2026-11-03'];
   // One export over seventeen days, with more events than the previous shared limit.
   $request->params=['from'=>'2026-11-03','to'=>'2026-11-19'];
   $db->pdo->exec("WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<16001)
     INSERT INTO callcrm_client_events(id, prospect_id,user_id,kind,created_at,body)
     SELECT 100000+n,1,'alice','sms',$reportTime + (n % 17)*86400,'{}' FROM seq");
   $response=$api->exportProspectJourney();
   check($response->name==='callcrm_parcours_prospects.xlsx' && $response->headers['Cache-Control']==='private, no-store','export sends a private workbook download');
   $filename=$temp->getTemporaryFile('.xlsx');
   file_put_contents($filename,$response->data);
   $book=new ZipArchive();
   check($book->open($filename)===true && str_contains($book->getFromName('xl/workbook.xml'),'Chronologie et rappels')
     && str_contains($book->getFromName('xl/worksheets/sheet2.xml'),'t="n"><v>1</v>'),'download contains the workbook sheets and a numeric prospect reference');
   $timelineXml=$book->getFromName('xl/worksheets/sheet4.xml');
   preg_match_all('/>SMS-(1[0-9]{5})</',$timelineXml,$matches);
   $ids=array_map('intval',$matches[1]);
   sort($ids,SORT_NUMERIC);
   check($ids===range(100001,116001),'17-day workbook includes every one of 16001 fixture events exactly once');
   $book->close();
   if (getenv('CALLCRM_LARGE_EXPORT') === '1') {
    $db->pdo->exec("WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<300000)
      INSERT INTO callcrm_client_events(id,prospect_id,user_id,kind,created_at,body)
      SELECT 200000+n,1,'alice','sms',$reportTime + (n % 17)*86400,'{}' FROM seq");
   }
   $request->params=['full'=>'1','archived'=>'1'];
   $lifetime=$api->exportProspectJourney();
   file_put_contents($filename,$lifetime->data);
   check($book->open($filename)===true && str_contains($book->getFromName('xl/worksheets/sheet1.xml'),'Depuis le premier jour'),'lifetime endpoint delivers the workbook');
   $sheet=$book->getStream('xl/worksheets/sheet4.xml');
   $tail='';
   $rows=0;
   $hasEarlyCall=false;
   while (!feof($sheet)) {
    $data=$tail.fread($sheet,65536);
    $boundary=strrpos($data,'</row>');
    if ($boundary === false) { $tail=$data; continue; }
    $part=substr($data,0,$boundary+6);
    $rows+=substr_count($part,'</row>');
    $hasEarlyCall=$hasEarlyCall || str_contains($part,'PBX-901');
    $tail=substr($data,$boundary+6);
   }
   fclose($sheet);
   check($hasEarlyCall && str_contains($tail,'<autoFilter'),'lifetime worksheet has earlier calls and Excel filters');
   if (getenv('CALLCRM_LARGE_EXPORT') === '1') {
    check($rows>316001 && str_contains($tail,'A1:J'.$rows),'large lifetime worksheet includes all rows');
   }
   $book->close();
  }
  $session->uid='alice';
  (new ReflectionProperty($apiClass,'a'))->setValue($api,new $accessClass($session,$groups));
  check($api->exportProspectJourney()->status===403,'commercial cannot access direct prospect journey export');
  \OCA\CallCrm\Service\TeamScope::force(null);
 }
 echo "$folder: $count activity checks passed\n";
}
