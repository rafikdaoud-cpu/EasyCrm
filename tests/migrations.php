<?php
/** Executes the actual migration callbacks against a schema API double. */
namespace OCP\DB {
 interface ISchemaWrapper {}
 class Types { const BIGINT='bigint', INTEGER='integer', STRING='string', TEXT='text', SMALLINT='smallint'; }
}
namespace OCP\Migration { interface IOutput {} class SimpleMigrationStep {} }
namespace {
 class Schema implements \OCP\DB\ISchemaWrapper {
  public array $tables = ['existing_table'=>['untouched'=>true]];
  public function hasTable($name) { return isset($this->tables[$name]); }
  public function getTable($name) { return $this->tables[$name]; }
  public function createTable($name) { return $this->tables[$name] = new Table(); }
 }
 class Table {
  public array $columns = [], $indexes = [], $primary = [];
  public function addUniqueIndex($columns,$name) { $this->indexes[$name]=[$columns,true]; }
  public function hasColumn($name) { return isset($this->columns[$name]); }
  public function addColumn($name,$type,$options) {
   // Nextcloud rejects explicit empty/null defaults on NOT NULL fields.
   if (($options['notnull'] ?? false) && array_key_exists('default',$options) && ($options['default'] === '' || $options['default'] === null)) {
    throw new \RuntimeException('NotNull column with empty/null default: '.$name);
   }
   $this->columns[$name] = [$type,$options];
  }
  public function hasIndex($name) { return isset($this->indexes[$name]); }
  public function setPrimaryKey($columns) { $this->primary = $columns; }
  public function addIndex($columns,$name) { $this->indexes[$name] = $columns; }
 }
 $allIndexes = [];
 foreach ([['callcrm','CallCrm','Version1009Date20261102090000','Version1010Date20261102120000','Version1011Date20261102150000','Version1012Date20261102160000'],['nextcloud','EasyCrm','Version1005Date20261102090000','Version1006Date20261102120000','Version1007Date20261102150000','Version1008Date20261102160000']] as [$folder,$ns,$ann,$presence,$lunch,$policy]) {
  $schema = new Schema(); $output = new class implements \OCP\Migration\IOutput {};
  if ($folder==='callcrm') {
   // La migration 1030 part de la table qualité déjà installée.
   $schema->createTable('callcrm_quality')->addColumn('id',\OCP\DB\Types::BIGINT,[]);
   $schema->getTable('callcrm_quality')->addColumn('comment',\OCP\DB\Types::TEXT,[]);
  }
  foreach ([$ann,$presence,$lunch,$policy,$folder==='callcrm'?'Version1013Date20261103120000':'Version1009Date20261103120000',$folder==='callcrm'?'Version1014Date20261104120000':'Version1010Date20261104120000',...($folder==='callcrm'?['Version1000Date20261012100000','Version1007Date20261021200000','Version1015Date20261105100000','Version1016Date20261110090000','Version1023Date20261123100000','Version1024Date20261123145000','Version1025Date20261123160000','Version1026Date20261123180000','Version1029Date20261128090000','Version1030Date20261130120000','Version1031Date20261201090000']:['Version1000Date20261016000000','Version1012Date20261124100000'])] as $version) {
   require __DIR__.'/../'.$folder.'/lib/Migration/'.$version.'.php';
   $class = 'OCA\\'.$ns.'\\Migration\\'.$version; $migration = new $class();
   $migration->changeSchema($output,fn()=>$schema,[]); $first = serialize($schema);
   $migration->changeSchema($output,fn()=>$schema,[]);
   if (serialize($schema) !== $first) throw new \RuntimeException('Migration not repeatable: '.$class);
  }
  $id = $folder === 'callcrm' ? 'callcrm' : 'easycrm';
  foreach (['documents'=>['id','prospect_id','source','source_key','name','mime','original_file','pdf_file','state','error','sender','subject','source_ref','size','created_at','lease_until'],'client_events'=>['id','prospect_id','user_id','kind','body','created_at'],'appointments'=>['id','prospect_id','starts_at','title','notes','state','revision','created_by','updated_at'],'announcements'=>['id','sender_id','sender_name','recipient_id','body','created_at','dismissed_at'], 'presence'=>['user_id','paused','segment_start','last_seen','revision','pause_kind','pause_started_at','lunch_day'], 'presence_log'=>['id','user_id','paused','started_at','ended_at','pause_kind']] as $table=>$columns) {
   $t = $schema->tables[$id.'_'.$table] ?? null;
   if (!$t || array_diff($columns,array_keys($t->columns))) throw new \RuntimeException('Missing migration fields: '.$table);
   foreach ($t->indexes as $name=>$index) {
    if (isset($allIndexes[$name])) throw new \RuntimeException('Index collision: '.$name);
    $allIndexes[$name] = true;
   }
  }
  if ($folder === 'callcrm') foreach (['prospects'=>['id','archived_at'],'quality'=>['id','comment','internal_comment','ack'],'calls'=>['id','call_direction'],'wa_conv'=>['id','assigned_to','routed_to'],'shared_clients'=>['prospect_id','grantee'],'collect_links'=>['id','prospect_id','token_hash','created_by','owner','state','folder_path','documents','created_at','expires_at','submitted_at'],'collect_files'=>['id','link_id','doc_index','file_token','name','mime','size','created_at']] as $table=>$columns) {
   $t = $schema->tables['callcrm_'.$table] ?? null;
   if (!$t || array_diff($columns,array_keys($t->columns))) throw new \RuntimeException('Missing migration fields: '.$table);
   foreach ($t->indexes as $name=>$index) { if (isset($allIndexes[$name]) || strlen($name) > 30) throw new \RuntimeException('Index collision or name too long: '.$name); $allIndexes[$name] = true; }
  }
  if (!$schema->tables[$id.'_calls']->hasColumn('call_direction')) throw new \RuntimeException('Missing direction column: '.$id);
  $lunch = $schema->tables[$id.'_presence']->columns['lunch_day'][1];
  if (($lunch['notnull'] ?? true) !== false || $lunch['default'] !== null) throw new \RuntimeException('lunch_day must allow NULL before first lunch');
  if ($schema->tables['existing_table'] !== ['untouched'=>true]) throw new \RuntimeException('Existing schema modified');
  echo "PASS $folder migration callbacks, repeatability, columns and isolated index names\n";
 }
}
