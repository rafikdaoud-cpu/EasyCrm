<?php
namespace OCA\CallCrm\Migration;

use Closure;
use OCP\DB\{ISchemaWrapper, Types};
use OCP\Migration\{IOutput, SimpleMigrationStep};

/** Enquêtes de satisfaction WhatsApp envoyées après un échange avec un commercial (une ligne par enquête). */
class Version1034Date20261203180000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if (!$schema->hasTable('callcrm_wa_survey')) {
			$t = $schema->createTable('callcrm_wa_survey');
			$t->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('conv_id', Types::BIGINT, ['notnull' => true]);
			$t->addColumn('agent_uid', Types::STRING, ['length' => 64, 'notnull' => true]);
			$t->addColumn('lang', Types::STRING, ['length' => 4, 'notnull' => true]);
			$t->addColumn('questions', Types::INTEGER, ['notnull' => true, 'default' => 1]);
			$t->addColumn('step', Types::INTEGER, ['notnull' => true, 'default' => 0]);
			$t->addColumn('answers', Types::TEXT, ['notnull' => false]);
			$t->addColumn('score', Types::INTEGER, ['notnull' => true, 'default' => 0]);   // moyenne × 100, 0 = sans réponse
			$t->addColumn('state', Types::STRING, ['length' => 12, 'notnull' => true]);       // pending, done, abandoned
			foreach (['sent_at', 'updated_at'] as $k) $t->addColumn($k, Types::BIGINT, ['notnull' => true, 'default' => 0]);
			$t->setPrimaryKey(['id']);
			$t->addIndex(['conv_id', 'sent_at'], 'ccrm_survey_conv');
			$t->addIndex(['agent_uid', 'sent_at'], 'ccrm_survey_agent');
		}
		return $schema;
	}
}
