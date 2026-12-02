<?php
namespace OCA\CallCrm\Migration;

use Closure;
use OCP\DB\{ISchemaWrapper, Types};
use OCP\Migration\{IOutput, SimpleMigrationStep};

/**
 * Qualité des conversations WhatsApp : une évaluation porte sur un appel (kind « call », recording_id) ou sur les messages
 * d'un commercial dans une conversation pendant une période (kind « wa », conv_id, period_from / period_to, recording_id = 0).
 * L'unicité « une évaluation par appel » reste contrôlée par le service ; l'index unique devient un index simple.
 */
class Version1033Date20261203120000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		$t = $schema->getTable('callcrm_quality');
		if (!$t->hasColumn('kind')) $t->addColumn('kind', Types::STRING, ['length' => 8, 'notnull' => true, 'default' => 'call']);
		if (!$t->hasColumn('conv_id')) $t->addColumn('conv_id', Types::BIGINT, ['notnull' => false]);
		if (!$t->hasColumn('period_from')) $t->addColumn('period_from', Types::BIGINT, ['notnull' => true, 'default' => 0]);
		if (!$t->hasColumn('period_to')) $t->addColumn('period_to', Types::BIGINT, ['notnull' => true, 'default' => 0]);
		if ($t->hasIndex('callcrm_quality_rec')) $t->dropIndex('callcrm_quality_rec');
		if (!$t->hasIndex('callcrm_quality_recid')) $t->addIndex(['recording_id'], 'callcrm_quality_recid');
		if (!$t->hasIndex('callcrm_quality_conv')) $t->addIndex(['conv_id', 'agent_uid'], 'callcrm_quality_conv');
		return $schema;
	}
}
