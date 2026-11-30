<?php
namespace OCA\CallCrm\Migration;

use Closure;
use OCP\DB\{ISchemaWrapper, Types};
use OCP\Migration\{IOutput, SimpleMigrationStep};

class Version1031Date20261201090000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('callcrm_prospects');
		if (!$table->hasColumn('archived_at')) {
			$table->addColumn('archived_at', Types::BIGINT, ['notnull' => false]);
		}
		return $schema;
	}
}
