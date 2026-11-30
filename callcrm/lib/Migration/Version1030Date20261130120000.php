<?php
namespace OCA\CallCrm\Migration;

use Closure;
use OCP\DB\{ISchemaWrapper, Types};
use OCP\Migration\{IOutput, SimpleMigrationStep};

class Version1030Date20261130120000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('callcrm_quality');
		if (!$table->hasColumn('internal_comment')) {
			$table->addColumn('internal_comment', Types::TEXT, ['notnull' => false]);
		}
		return $schema;
	}
}
