<?php
namespace OCA\CallCrm\Controller;
use OCA\CallCrm\AppInfo\Application;
use OCA\CallCrm\Service\Access;
use OCA\CallCrm\Service\ClientActivity;
use OCA\CallCrm\Service\Store;
use OCA\CallCrm\Service\WaChatbot;
use OCP\Server;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
class ActivityController extends Controller {
 public function __construct(IRequest $request, private Access $access, private ClientActivity $activity, private Store $store) { parent::__construct(Application::APP_ID,$request); }
 private function error(string $message,int $status): JSONResponse { return new JSONResponse(['error'=>$message],$status); }
 private function scope(): ?string { return $this->access->can('all')?null:$this->access->uid(); }
 private function visible(int $id): bool { $p=$this->store->get($id);return $p && (($this->scope()===null && \OCA\CallCrm\Service\TeamScope::canSee($p['assigned_to'])) || $p['assigned_to']===$this->scope()); }
 #[NoAdminRequired]
 public function priorities(): JSONResponse {
  if ($this->access->role()!=='commercial' || $this->access->can('mask')) return $this->error('Accès refusé',403);
  return new JSONResponse(['rows'=>array_merge($this->activity->priorities($this->access->uid(),time()),
   Server::get(\OCA\CallCrm\Service\Wa::class)->priorityHandoffs($this->access->uid()))]);
 }
 #[NoAdminRequired]
 public function agenda(): JSONResponse {
  if (!$this->access->can('view')) return $this->error('Accès refusé',403);
  foreach (['period','type','assigned','q'] as $key) if (!is_string($this->request->getParam($key,''))) return $this->error('Filtre invalide',400);
  try { $result=$this->activity->agenda($this->scope(),$this->request->getParam('period','today'),$this->request->getParam('type','all'),$this->request->getParam('assigned',''),$this->request->getParam('q',''),(int)$this->request->getParam('offset',0),(int)$this->request->getParam('limit',20)); }
  catch (\InvalidArgumentException $e) { return $this->error($e->getMessage(),400); }
  if ($this->access->can('mask')) foreach ($result['rows'] as &$r) { $r['phone']='';$r['notes']=''; } unset($r);
  return new JSONResponse($result);
 }
 #[NoAdminRequired]
 public function timeline(int $id): JSONResponse {
  if (!$this->access->can('view')) return $this->error('Accès refusé',403);
  if (!$this->visible($id) && !($this->access->role()==='commercial' && $this->store->get($id) && $this->store->hasSharedAccess($id, $this->access->uid()))) return $this->error('Dossier introuvable',404);
  if ($this->access->can('mask')) return new JSONResponse(['rows'=>[],'has_more'=>false,'cursor'=>'']);
  $kind=$this->request->getParam('kind','all');$cursor=$this->request->getParam('cursor','');
  if (!is_string($kind)||!is_string($cursor)||strlen($cursor)>256) return $this->error('Page invalide',400);
  try {
   $timeline = $this->activity->timeline($id,$kind,$cursor);
   // Produits ajoutés (onglet Produits et chronologie complète) : disponibilité, lien et « Moyenne 60 mois » du jour,
   // calculée comme dans la page Produits (moyenne des banques, prix moins l’apport minimal) ; les mensualités du classeur sont retirées.
   if (in_array($kind, ['product', 'product_history', 'all'], true) && array_filter($timeline['rows'], fn($e) => ($e['kind'] ?? '') === 'product')) {
    $products = [];
    foreach (Server::get(WaChatbot::class)->get()['listing'] as $row) {
     $products[WaChatbot::productId($row)] = $row;
    }
    foreach ($timeline['rows'] as &$event) {
     if (($event['kind'] ?? '') !== 'product') continue;
     $live = $products[WaChatbot::productId($event['body'])] ?? [];
     $event['body']['product_url'] = $live['product_url'] ?? '';
     $event['body']['availability'] = WaChatbot::productAvailability($live);
     unset($event['body']['stock_location'], $event['body']['stock_quantity'], $event['body']['purchase_ht'], $event['body']['sale_ttc']);
     $price = (float)($live['sale_ttc'] ?? 0);
     $event['body']['avg60'] = $price > 0 ? \OCA\CallCrm\Service\BankLoan::average60($price) : null;
     unset($event['body']['m60'], $event['body']['m12'], $event['body']['m24'], $event['body']['m36'], $event['body']['m48']);
    }
    unset($event);
   }
   return new JSONResponse($timeline);
  }
  catch (\InvalidArgumentException $e) { return $this->error($e->getMessage(),400); }
 }
 #[NoAdminRequired]
 public function addProduct(int $id): JSONResponse {
  if (!$this->access->can('view') || $this->access->can('mask') ||
      (!$this->access->can('call') && !$this->access->can('assign'))) return $this->error('Accès refusé',403);
  $shared = $this->access->role()==='commercial' && $this->store->get($id)
   && $this->store->hasSharedAccess($id,$this->access->uid());
  if (!$this->visible($id) && !$shared) return $this->error('Dossier introuvable',404);
  $key = $this->request->getParam('key');
  if (!is_string($key) || !preg_match('/^[a-f0-9]{64}$/D',$key)) return $this->error('Produit invalide.',400);
  $product = Server::get(WaChatbot::class)->findProduct($key);
  if (!$product) return $this->error('Le catalogue a changé. Relancez la recherche du produit.',409);
  unset($product['availability']);
  $this->activity->addProduct($id,$this->access->uid(),$product);
  return new JSONResponse(['ok'=>true]);
 }
 #[NoAdminRequired]
 public function appointments(int $id): JSONResponse {
  if (!$this->access->can('view')) return $this->error('Accès refusé',403);
  if (!$this->visible($id)) return $this->error('Dossier introuvable',404);
  return new JSONResponse(['rows'=>$this->activity->appointments($id),'timezone'=>\OCA\CallCrm\Service\Prefs::all()['tz']]);
 }
 #[NoAdminRequired]
 public function saveAppointment(int $id): JSONResponse {
  if (!$this->access->can('call') && !$this->access->can('assign')) return $this->error('Accès refusé',403);
  if (!$this->visible($id)) return $this->error('Dossier introuvable',404);
  $in=[];foreach (['id','date','title','notes','state','revision'] as $key) { $v=$this->request->getParam($key);if ($v!==null) $in[$key]=$v; }
  try { return new JSONResponse($this->activity->saveAppointment($id,$this->scope(),$this->access->uid(),$in)); }
  catch (\InvalidArgumentException $e) { return $this->error($e->getMessage(),400); }
  catch (\OutOfBoundsException $e) { return $this->error($e->getMessage(),404); }
  catch (\DomainException $e) { return $this->error($e->getMessage(),409); }
 }
 #[NoAdminRequired]
 public function search(): JSONResponse {
  if(!$this->access->can('view'))return $this->error('Accès refusé',403);
  $q=$this->request->getParam('q','');if(!is_string($q))return $this->error('Recherche invalide',400);
  $r=$this->activity->globalSearch($this->scope(),$q,(int)$this->request->getParam('offset',0),$this->access->role()==='commercial');
  if($this->access->can('mask'))foreach($r['rows'] as &$row)$row['phone']='';unset($row);return new JSONResponse($r);
 }
 #[NoAdminRequired]
 public function neglected(): JSONResponse {
  if(!$this->access->can('view'))return $this->error('Accès refusé',403);
  $type=$this->request->getParam('type','idle');if(!is_string($type))return $this->error('Filtre invalide',400);
  $f=[];foreach(['assigned','product','changed','source','status','q','sort','dir'] as $k){$v=$this->request->getParam($k,'');if(!is_string($v))return $this->error('Filtre invalide',400);$f[$k]=mb_substr($v,0,120);}
  $uids=$this->request->getParam('uids','');if(!is_string($uids))return $this->error('Filtre invalide',400);$f['uids']=array_slice(array_filter(explode('|',$uids)),0,200);
  if($this->scope()!==null){$f['assigned']='';$f['uids']=[];}  // un commercial ne voit que ses dossiers : filtres d'équipe ignorés
  try{$r=$this->activity->neglected($this->scope(),$type,(int)$this->request->getParam('days',7),(int)$this->request->getParam('offset',0),$f);}catch(\InvalidArgumentException $e){return $this->error($e->getMessage(),400);}
  if($this->access->can('mask'))foreach($r['rows'] as &$row)$row['phone']='';unset($row);return new JSONResponse($r);
 }
}
