<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

/** Trace des imports, sans contenu client, prix ni identifiant de feuille. */
final class ImportReport {
	public const ACTIONS = [
		'all'=>['import', 'import_google_sheet', 'products_import', 'products_replace'],
		'clients'=>['import'], 'google'=>['import_google_sheet'], 'catalogue'=>['products_import', 'products_replace'],
	];

	public static function filename(mixed $value): string {
		return is_string($value) ? mb_substr(trim(preg_replace('/[\x00-\x1f\x7f]/', '', basename(str_replace('\\', '/', $value))) ?? ''), 0, 120) : '';
	}

	public static function record(Store $store, ?string $actor, string $action, array $entry): void {
		// Le journal d’audit garde un texte lisible et le rapport exploite les mêmes données structurées.
		if (isset($entry['issues'])) {
			$entry['issues'] = array_map(static fn(array $issue) => [
				'line'=>(int)$issue['line'], 'reason'=>mb_substr((string)$issue['reason'], 0, 70),
			], array_slice($entry['issues'], 0, 15));
		}
		$store->audit($actor, $action, null, json_encode($entry, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE | JSON_THROW_ON_ERROR));
	}

	public static function type(string $action, ?string $actor): string {
		return match ($action) {
			'products_import', 'products_replace'=>'catalogue',
			'import_google_sheet'=>'google',
			default=>$actor === null ? 'google' : 'clients',
		};
	}

	public static function decode(array $row): array {
		$detail = (string)$row['detail'];
		$type = self::type((string)$row['action'], $row['user_id']);
		$entry = json_decode($detail, true);
		$legacy = !is_array($entry) || !isset($entry['status']);
		if ($legacy) {
			$counts = [];
			foreach (['created'=>'(?:importé|ajout)', 'duplicates'=>'doublon', 'updated'=>'(?:prix complété|produit\(s\) demandé\(s\) complété)',
				'invalid'=>'numéro\(s\) invalide', 'removed'=>'retrait', 'total'=>'produit\(s\) au catalogue'] as $key=>$pattern) {
				if (preg_match('/(\d+) ' . $pattern . '/u', $detail, $match)) $counts[$key] = (int)$match[1];
			}
			$entry = ['status'=>'ok', 'counts'=>$counts, 'message'=>$detail];
		}
		return ['id'=>(int)$row['id'], 'at'=>(int)$row['created_at'], 'type'=>$type, 'actor'=>$row['user_id'], 'legacy'=>$legacy] + $entry;
	}

	public static function report(Store $store, array $range, string $type, int $offset): array {
		$limit = 50;
		$entries = $store->importAuditList($range['start'], $range['end'], $type, $limit + 1, $offset);
		$more = count($entries) > $limit;
		$zone = new \DateTimeZone('Africa/Algiers');
		$types = ['google'=>'Google Sheets', 'clients'=>'Fichier prospects', 'catalogue'=>'Catalogue produits'];
		$labels = ['skipped'=>'Sans nom', 'before_cursor'=>'Déjà lues ou avant la date de départ', 'bad_date'=>'Date absente ou invalide',
			'empty'=>'Lignes vides', 'ignored'=>'Lignes écartées', 'unassigned'=>'Non attribuées', 'unrecognized'=>'Valeurs à vérifier',
			'removed'=>'Retirés du catalogue', 'total'=>'Total au catalogue', 'kept'=>'Produits conservés',
			'file_read'=>'Lignes lues dans le classeur', 'file_duplicates'=>'Doublons déjà retirés du classeur', 'file_empty'=>'Lignes vides déjà retirées'];
		$rows = [];
		$summary = '';
		foreach (array_slice($entries, 0, $limit) as $entry) {
			$entry = self::decode($entry);
			$counts = $entry['counts'] ?? [];
			if ($offset === 0 && $rows === [] && !$entry['legacy']) {
				$summary = self::diagnosis($entry, $counts);
			}
			$details = [];
			foreach ($labels as $key=>$label) {
				if (isset($counts[$key]) && $counts[$key] !== 0) $details[] = $label . ' · ' . $counts[$key];
			}
			if (!empty($entry['range'])) $details[] = 'Onglet/plage · ' . $entry['range'];
			if (!empty($entry['cursor'])) $details[] = 'Date de départ · ' . $entry['cursor'];
			foreach (($entry['issues'] ?? []) as $issue) $details[] = 'Ligne ' . $issue['line'] . ' · ' . $issue['reason'];
			if (!empty($entry['message'])) $details[] = $entry['message'];
			if ($entry['legacy']) $details[] = 'Détail ancien limité au journal disponible.';
			$rows[] = [
				(new \DateTimeImmutable('@' . $entry['at']))->setTimezone($zone)->format('d/m/Y H:i:s'), $types[$entry['type']],
				$entry['source'] ?? '—', $entry['actor'] ?? 'Automatique',
				match ($entry['status']) { 'failed'=>'Échec', 'skipped'=>'Ignoré', default=>'Terminé' },
				$counts['read'] ?? '—', $counts['created'] ?? '—', $counts['updated'] ?? '—', $counts['duplicates'] ?? '—',
				$counts['invalid'] ?? '—', implode("\n", $details),
			];
		}
		return ['title'=>'Rapport des imports', 'range'=>$range, 'columns'=>[
			'Date du passage', 'Type', 'Source ou fichier', 'Lancé par', 'Résultat', 'Lignes lues', 'Créés / ajoutés',
			'Complétés / modifiés', 'Doublons', 'Invalides', 'Détails',
		], 'rows'=>$rows, 'ids'=>[], 'has_more'=>$more, 'summary'=>$summary,
			'offset'=>$offset, 'next_offset'=>$offset + count($rows)];
	}

	private static function diagnosis(array $entry, array $counts): string {
		$label = !empty($entry['source']) ? ' (« ' . $entry['source'] . ' »)' : '';
		if ($entry['status'] !== 'ok') return 'Dernier passage' . $label . ' · ' . ($entry['message'] ?? 'Statut à vérifier.');
		if (!isset($counts['read'], $counts['created'])) return '';
		$text = 'Dernier passage' . $label . ' · ' . $counts['read'] . ' ligne(s) lue(s), ' . $counts['created'] . ' création(s).';
		if ($counts['created'] === 0 && $counts['read'] > 0 && ($counts['before_cursor'] ?? 0) === $counts['read']) {
			$text .= ' Toutes les lignes sont au niveau de la date de reprise ou avant. Consultez la date de départ de cette source.';
		}
		return $text;
	}
}
