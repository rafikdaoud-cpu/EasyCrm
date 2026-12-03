<?php
namespace OCP\Files {interface IAppData{} interface IRootFolder{} interface File{} class NotFoundException extends \Exception{}}
namespace OCP {interface ITempManager{}}
namespace OCP\Security {interface ICrypto{}}
namespace {
require __DIR__.'/client-activity.php';
if ($folder==='callcrm') {
	require __DIR__.'/fixtures/clamd.php';
	require $root.'/lib/Service/ClientNotify.php';
}
foreach(['DocumentPdf','Documents','DocumentMailbox']as $name)require $root.'/lib/Service/'.$name.'.php';
class Crypto implements \OCP\Security\ICrypto{public function encrypt($v){return 'cipher:'.base64_encode($v);}public function decrypt($v){return base64_decode(substr($v,7));}}
class MemoryFile implements \OCP\Files\File {public string $bytes='';public function putContent($v){$this->bytes=$v;}public function getContent(){return $this->bytes;}public function getSize(){return strlen($this->bytes);}public function delete(){$this->bytes='';}}
class MemoryFolder {public array $files=[];public function newFile($n){return $this->files[$n]=new MemoryFile();}public function getFile($n){if(!isset($this->files[$n]))throw new \OCP\Files\NotFoundException();return $this->files[$n];}public function get($n){return $this->getFile($n);}}
class MemoryData implements \OCP\Files\IAppData{public array $folders=[];public function getFolder($n){if(!isset($this->folders[$n]))throw new \OCP\Files\NotFoundException();return $this->folders[$n];}public function newFolder($n){return $this->folders[$n]=new MemoryFolder();}}
class RootFolder implements \OCP\Files\IRootFolder{public MemoryFolder $folder;public function __construct(){$this->folder=new MemoryFolder();}public function getUserFolder($uid){return $this->folder;}}
class Temp implements \OCP\ITempManager {public function getTemporaryFolder($prefix){$p=sys_get_temp_dir().'/'.$prefix.bin2hex(random_bytes(6));mkdir($p,0700);return $p;}}
$db->pdo->exec("CREATE TABLE {$app}_documents(id INTEGER PRIMARY KEY,prospect_id INTEGER,source TEXT,source_key TEXT UNIQUE,name TEXT,mime TEXT,original_file TEXT,pdf_file TEXT,state TEXT,error TEXT,sender TEXT,subject TEXT,source_ref TEXT,size INTEGER DEFAULT 0,created_at INTEGER,lease_until INTEGER DEFAULT 0);DROP TABLE IF EXISTS {$app}_wa_conv;DROP TABLE IF EXISTS {$app}_wa_msg;CREATE TABLE {$app}_wa_conv(id INTEGER PRIMARY KEY,prospect_id INTEGER,phone TEXT);CREATE TABLE {$app}_wa_msg(id INTEGER PRIMARY KEY,conv_id INTEGER,file_path TEXT,file_name TEXT,direction TEXT)");
$data=new MemoryData();$files=new RootFolder();$class='OCA\\'.$ns.'\\Service\\Documents';class_alias($class,'BaseDocuments');
class TestDocuments extends BaseDocuments {protected function convertFile(string $bytes,array $row):string{if(str_ends_with($row['name'],'.docx')){ $c=get_class($this);$helper=str_contains(get_parent_class($this),'EasyCrm')?'OCA\\EasyCrm\\Service\\DocumentPdf':'OCA\\CallCrm\\Service\\DocumentPdf';return $helper::convert($bytes,$row['name'],$row['mime'],sys_get_temp_dir(),'/definitely-missing/libreoffice');}return parent::convertFile($bytes,$row);}}
$documents=new TestDocuments($db,$data,$files,new Temp(),$config,new Crypto());$pdf='OCA\\'.$ns.'\\Service\\DocumentPdf';$mail='OCA\\'.$ns.'\\Service\\DocumentMailbox';
$s=$documents->settings();check(!$s['mail_enabled']&&!$s['has_password'],'mail collector disabled before setup');
$documents->configure(['mail_host'=>'mail.example.test','mail_user'=>'documents@example.test','password'=>'dummy-test-secret','mail_enabled'=>true]);$s=$documents->settings();check($s['has_password']&&!array_key_exists('password',$s)&&!str_contains(json_encode($s),'dummy-test-secret'),'mail settings never return password');check($config->values['doc_mail_password']!=='dummy-test-secret','mail password encrypted before persistence');
try{$documents->configure(['mail_host'=>'bad/novalidate-cert']);throw new LogicException('Expected bad host');}catch(InvalidArgumentException $e){}check($documents->settings()['mail_host']==='mail.example.test','IMAP flags cannot be injected through host');
$documents->configure(['password'=>'']);check($documents->settings()['has_password'],'blank password preserves saved credential');
$db->pdo->exec("UPDATE {$app}_prospects SET email='Client@Example.test' WHERE id=1");check($documents->resolveEmail('client@example.test')===1,'unique sender email resolves client case-insensitively');$db->pdo->exec("UPDATE {$app}_prospects SET email='client@example.test' WHERE id=2");check($documents->resolveEmail('client@example.test')===null,'duplicate sender match remains unassigned');
$jpeg=file_get_contents(__DIR__.'/fixtures/document.jpg');$id=$documents->receive(1,'email','mail:1:part:1','../../Photo.jpg',$jpeg,'client@example.test','Dossier client');check($documents->find($id)['name']==='Photo.jpg','received file name cannot contain directory traversal');check($documents->receive(1,'email','mail:1:part:1','Photo.jpg',$jpeg)===$id,'mail retry does not duplicate attachment');
$documents->processQueue();$r=$documents->find($id);check($r['state']==='ready'&&$documents->stream($r,false)===$jpeg,'conversion preserves original bytes');$bytes=$documents->stream($r,true);check(str_starts_with($bytes,'%PDF-1.4')&&str_contains($bytes,'/Subtype /Image')&&str_ends_with($bytes,"%%EOF\n"),'JPEG converted into a standalone PDF');
$id2=$documents->receive(null,'email','mail:2:part:1','client.pdf',$bytes,'unknown@example.test');check(count($documents->list(null)['rows'])===1,'unknown sender appears in attachment queue');$documents->attach($id2,1);check(count($documents->list(null)['rows'])===0&&count($documents->list(1)['rows'])===2,'manual association moves document into client dossier');
if ($folder==='callcrm') {
	foreach (['bad.jpg'=>'Not an image','file.docx'=>'Office sample'] as $name=>$contents) {
		try {$documents->receive(1,'email','rejected:'.$name,$name,$contents);throw new LogicException('Expected format refusal');}
		catch (InvalidArgumentException $e) {check(str_contains($e->getMessage(),'Format refusé'),'disguised or unsupported document refused');}
	}
} else {
	$id3=$documents->receive(1,'email','mail:3:part:1','bad.jpg','Not an image');$documents->processQueue();check($documents->find($id3)['state']==='original','non-convertible file remains downloadable in original form');
	$id4=$documents->receive(1,'email','mail:4:part:1','file.docx','Office sample');$documents->processQueue();check($documents->find($id4)['state']==='failed'&&$documents->find($id4)['original_file'],'missing office converter retains original and reports error');$documents->retry($id4);check($documents->find($id4)['state']==='queued','conversion failure can be retried');
}
$before=count($documents->list(1)['rows']);
try{$documents->receive(1,'manual','large','large.pdf',str_repeat('x',26214401));throw new LogicException('Expected large file refusal');}catch(InvalidArgumentException $e){}
check(count($documents->list(1)['rows'])===$before,'oversized file does not create partial document');
$parts=$mail::parts((object)['parts'=>[(object)['parts'=>[(object)['parameters'=>[(object)['attribute'=>'filename','value'=>'=?UTF-8?B?UGnDqGNlLnBkZg==?=']],'encoding'=>3,'bytes'=>100]]]]]);check($parts[0]['part']==='1.1'&&$parts[0]['name']==='Pièce.pdf','nested MIME filename and part number decoded');
$public=$documents->publicRow($r);check(!isset($public['original_file'],$public['pdf_file'],$public['source_ref']),'document responses hide internal storage paths');
require $root.'/lib/Controller/DocumentController.php';
class Download {public array $headers=[];public function __construct(public $bytes,public $name,public $mime){}public function addHeader($k,$v){$this->headers[$k]=$v;}}
class_alias(Download::class,'OCP\\AppFramework\\Http\\DataDownloadResponse');
class InlineDocument {public function __construct(public $bytes,public $status,public $headers){}}
class_alias(InlineDocument::class,'OCP\AppFramework\Http\DataDisplayResponse');
class DocumentStream {public function __construct(public $stream,public $status,public $headers){}}
class_alias(DocumentStream::class,'OCP\AppFramework\Http\StreamResponse');
$docController=function($uid)use($session,$groups,$request,$store,$documents,$ns,$mail){$session->uid=$uid;$a='OCA\\'.$ns.'\\Service\\Access';$c='OCA\\'.$ns.'\\Controller\\DocumentController';return new $c($request,new $a($session,$groups),$store,$documents,new $mail($documents));};
$request->params=[];check($docController('bob')->list(1)->status===404,'another commercial cannot list attachments');check($docController('bob')->download($id)->status===404,'another commercial cannot download original');
check($docController('alice')->download($id) instanceof Download,'assigned commercial may download original');$request->params=['format'=>'pdf'];$download=$docController('alice')->download($id);check($download instanceof Download&&str_starts_with($download->bytes,'%PDF-'),'assigned commercial may download generated PDF');
if ($folder==='callcrm') {
 $request->params=['preview'=>'1'];
 $preview=$docController('alice')->download($id);
 check($preview instanceof InlineDocument&&$preview->bytes===$jpeg&&$preview->headers['Content-Type']==='image/jpeg'&&$preview->headers['Cache-Control']==='private, no-store','assigned commercial can preview the original image without caching');
 check($docController('bob')->download($id)->status===404,'another commercial cannot preview attachment');
 $request->params=['preview'=>'1','format'=>'pdf'];
 $preview=$docController('alice')->download($id);
 check($preview instanceof InlineDocument&&$preview->headers['Content-Type']==='application/pdf'&&$preview->bytes===$bytes,'converted PDF opens inline');
 $request->params=['preview'=>'1'];
 $db->pdo->exec("UPDATE {$app}_documents SET mime='image/svg+xml' WHERE id=$id");
 check($docController('alice')->download($id)->status===415,'active or unsupported types cannot be served inline');
 $db->pdo->exec("UPDATE {$app}_documents SET mime='image/jpeg' WHERE id=$id");
}
if ($folder==='callcrm' && class_exists(ZipArchive::class)) {
 $archiveFixtures=[];
 for($i=0;$i<21;$i++)$archiveFixtures[]=$documents->receive(1,'manual','archive:'.$i,'Photo.jpg',$jpeg);
 check($docController('bob')->downloadAll(1)->status===404,'another commercial cannot download ZIP');
 check($docController('bob')->downloadAll(2)->status===404,'empty dossier returns no archive');
 $archive=$docController('alice')->downloadAll(1);
 check($archive instanceof DocumentStream&&$archive->headers['Content-Type']==='application/zip','ZIP served as an attachment');
 $testZip=tempnam(sys_get_temp_dir(),'crm-zip-test-');
 try{
  file_put_contents($testZip,stream_get_contents($archive->stream));fclose($archive->stream);
  $zip=new ZipArchive();
  check($zip->open($testZip)===true&&$zip->numFiles===23,'ZIP includes documents beyond the first page with distinct names');
  check($zip->getFromName($id.'-Photo.jpg')===$jpeg&&$zip->getFromName($id2.'-client.pdf')===$bytes,'ZIP preserves image and PDF originals');
  $zip->close();
 }finally{unlink($testZip);foreach($archiveFixtures as $fixture)$documents->remove($fixture);}
}
$request->params=[];check($docController('alice')->settings()->status===403,'commercial cannot read mailbox settings');check($docController('super')->configure()->status===403,'supervisor cannot change mailbox credentials');check($docController('alice')->inbox()->status===403,'unmatched queue restricted to management');
$request->params=['prospect_id'=>2];check($docController('alice')->attach($id,2)->status===403,'commercial cannot move attachment to another client');
$store->reassign([1],'bob','admin');$request->params=[];check($docController('alice')->download($id)->status===404&&$docController('bob')->download($id) instanceof Download,'download access follows client reassignment');
foreach(['configure','test','attach','retry','upload']as $method){$ref=new ReflectionMethod('OCA\\'.$ns.'\\Controller\\DocumentController',$method);check(!$ref->getAttributes('OCP\\AppFramework\\Http\\Attribute\\NoCSRFRequired'),'document writes retain CSRF protection');}
$config->setAppValue($app,'wa_files_user','service-account');$files->folder->newFile('WhatsApp/0550000000/photo.jpg')->putContent($jpeg);
$db->pdo->exec("INSERT INTO {$app}_wa_conv VALUES(1,1,'0550000000');INSERT INTO {$app}_wa_msg VALUES(1,1,'WhatsApp/0550000000/photo.jpg','photo.jpg','in')");
$documents->scanWhatsApp();$documents->scanWhatsApp();check($db->pdo->query("SELECT count(*) FROM {$app}_documents WHERE source='whatsapp'")->fetchColumn()==1,'automatic WhatsApp intake is idempotent');
$documents->processQueue();$wa=$db->pdo->query("SELECT * FROM {$app}_documents WHERE source='whatsapp'")->fetch();check((int)$wa['prospect_id']===1&&$wa['state']==='ready'&&$documents->stream($wa,false)===$jpeg,'WhatsApp media copied into client documents and converted');
$db->pdo->exec("UPDATE {$app}_prospects SET phone='0550000000' WHERE id=2;INSERT INTO {$app}_wa_msg VALUES(2,1,'WhatsApp/0550000000/photo.jpg','second.jpg','in')");$documents->scanWhatsApp();$ambiguous=$db->pdo->query("SELECT * FROM {$app}_documents WHERE source_key='".hash('sha256','whatsapp:2')."'")->fetch();check($ambiguous['prospect_id']===null,'duplicate phone leaves incoming WhatsApp attachment for manual association');
$db->pdo->exec("CREATE TABLE {$app}_recordings(id INTEGER,prospect_id INTEGER)");$store->delete(1);check($documents->find($id)['prospect_id']===null&&$documents->stream($documents->find($id),false)===$jpeg,'client deletion preserves original documents in management inbox');check($docController('bob')->download($id)->status===404&&$docController('admin')->download($id) instanceof Download,'detached documents remain restricted to management');
echo "$folder: document conversion and intake checks passed\n";
}
