<?php
namespace OCA\CallCrm\Migration;

use Closure;
use OCP\DB\{ISchemaWrapper, Types};
use OCP\Migration\{IOutput, SimpleMigrationStep};

/** Transcriptions des enregistrements d'appels (Whisper sur le serveur de bureau, via /api/transcribe). */
class Version1032Date20261203090000 extends SimpleMigrationStep {
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		$schema = $schemaClosure();
		if (!$schema->hasTable('callcrm_transcripts')) {
			$t = $schema->createTable('callcrm_transcripts');
			$t->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true]);
			$t->addColumn('recording_id', Types::BIGINT, ['notnull' => true]);
			foreach (['state' => 16, 'model' => 80, 'language' => 16, 'error' => 255] as $key => $length) {
				$t->addColumn($key, Types::STRING, ['length' => $length, 'notnull' => false]);
			}
			$t->addColumn('text', Types::TEXT, ['notnull' => false]);
			$t->addColumn('segments', Types::TEXT, ['notnull' => false]);
			foreach (['attempts', 'lease_until', 'created_at', 'updated_at'] as $key) {
				$t->addColumn($key, Types::BIGINT, ['notnull' => true, 'default' => 0]);
			}
			$t->setPrimaryKey(['id']);
			$t->addUniqueIndex(['recording_id'], 'ccrm_transcript_rec');
			$t->addIndex(['state', 'lease_until'], 'ccrm_transcript_queue');
		}
		return $schema;
	}
}
