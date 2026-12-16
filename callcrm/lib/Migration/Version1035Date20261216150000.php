<?php
namespace OCA\CallCrm\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\Migration\{IOutput, SimpleMigrationStep};

/** Appels entrants : recherche par utilisateur et par date, interrogée toutes les 3 secondes par chaque poste. */
class Version1035Date20261216150000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('callcrm_pbx_events');
		if (!$table->hasIndex('ccrm_pbx_user_time')) { $table->addIndex(['user_id', 'created_at'], 'ccrm_pbx_user_time'); }
		return $schema;
	}
}
