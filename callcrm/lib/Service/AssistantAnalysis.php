<?php
declare(strict_types=1);
namespace OCA\CallCrm\Service;

/** Interprète les compteurs CRM et propose des actions de suivi. */
final class AssistantAnalysis {
	private const COMPARABLE = ['activity', 'sources', 'statuses', 'agents', 'reasons', 'custom'];

	public static function previousRange(string $report, ?array $range, int $now): ?array {
		if ($range === null || !in_array($report, self::COMPARABLE, true)) return null;
		$duration = $range['end'] - $range['start'];
		$elapsed = min($now, $range['end']) - $range['start'];
		if ($duration <= 0 || $elapsed <= 0) return null;
		// Recul en semaines entières : un vendredi fermé n’est jamais comparé à un jour ouvert.
		$start = $range['start'] - (int)ceil($duration / 604800) * 604800;
		$end = $start + $elapsed;
		$zone = new \DateTimeZone('Africa/Algiers');
		$format = static fn(int $time) => (new \DateTimeImmutable('@' . $time))->setTimezone($zone)->format($report === 'custom' ? 'Y-m-d' : 'd/m/Y H:i');
		return ['start'=>$start, 'end'=>$end, 'from'=>$format($start), 'to'=>$format($report === 'custom' ? $end - 1 : $end)];
	}

	private static function comparison(string $label, int $current, int $previous): string {
		$difference = $current - $previous;
		$text = $label . ' · ' . $current . ' contre ' . $previous . ' (' . sprintf('%+d', $difference) . ').';
		if ($previous > 0) {
			$rate = number_format(abs(100 * $difference / $previous), 1, ',', ' ');
			$text .= ' Variation · ' . ($difference < 0 ? '−' : ($difference > 0 ? '+' : '')) . $rate . ' %.';
		}
		return $text;
	}

	public static function build(string $report, array $result, ?array $previous = null, ?array $reference = null): ?array {
		$rows = $result['rows'];
		$facts = $actions = [];
		$referenceLabel = $reference ? 'Comparaison avec le créneau du ' . $reference['from'] . ' au ' . $reference['to'] .
			', mêmes jours de la semaine et même durée écoulée.' : '';
		switch ($report) {
			case 'activity':
				$created = (int)$rows[0][1];
				$calls = (int)$rows[2][1];
				$facts[] = $created . ' prospect(s) actif(s) créé(s) et ' . $calls . ' appel(s) saisi(s).';
				if ($previous !== null) {
					$facts[] = self::comparison('Prospects créés', $created, (int)$previous['rows'][0][1]);
					$facts[] = self::comparison('Appels saisis', $calls, (int)$previous['rows'][2][1]);
				}
				if ($previous !== null && $calls < (int)$previous['rows'][2][1] && $created >= (int)$previous['rows'][0][1] && $created > 0) {
					$actions[] = 'Vérifiez en premier les nouveaux dossiers sans premier appel. Repérez ceux à attribuer ou à relancer.';
				} elseif ($previous !== null && $created < (int)$previous['rows'][0][1]) {
					$actions[] = 'Ouvrez Prospects par source sur la même période pour identifier les canaux qui apportent moins de dossiers.';
				} else {
					$actions[] = 'Ouvrez Rappels en retard et Intéressés sans rappel pour repérer les prochaines actions commerciales.';
				}
				break;
			case 'sources':
			case 'statuses':
			case 'agents':
			case 'reasons':
				$total = (int)array_sum(array_column($rows, 1));
				if ($total === 0) {
					$facts[] = 'Aucun résultat enregistré dans le périmètre et la période sélectionnés.';
				} else {
					$amounts = static fn(array $data): array => array_column($data['rows'], 1, 0);
					$facts = array_values(array_filter([AssistantCustom::shares($amounts($result)), $previous ? AssistantCustom::movers($amounts($result), $amounts($previous)) : '']));
				}
				if ($previous !== null) {
					$label = match ($report) { 'agents'=>'Appels saisis', 'reasons'=>'Motifs de refus saisis', default=>'Dossiers actifs créés' };
					$facts[] = self::comparison($label, $total, (int)array_sum(array_column($previous['rows'], 1)));
				}
				if ($total === 0) {
					$actions[] = 'Vérifiez la période et le périmètre avant de tirer une conclusion.';
					break;
				}
				$actions[] = match ($report) {
					'sources'=>'Comparez chaque source à son historique, puis vérifiez le dernier import des sources en baisse.',
					'statuses'=>'Ouvrez les dossiers du statut le plus fréquent et vérifiez lesquels attendent une action ou un rappel.',
					'agents'=>'Croisez le volume d’appels avec les suites données aux dossiers de chaque commercial, puis vérifiez la répartition des leads.',
					'reasons'=>'Relisez quelques dossiers associés au motif le plus fréquent avant d’ajuster le guide d’appel ou les règles de qualification.',
				};
				break;
			case 'agenda':
			case 'whatsapp':
				$pending = (int)$rows[$report === 'agenda' ? 2 : 0][1];
				$facts[] = $pending . ($report === 'agenda' ? ' rappel(s) ou rendez-vous en retard.' : ' message(s) WhatsApp non lu(s).');
				if ($pending > 0) {
					$actions[] = $report === 'agenda' ? 'Traitez les retards avant les nouveaux créneaux et replanifiez ce qui doit être repris.' :
						'Ouvrez les conversations non lues et commencez par les relances qui attendent le plus longtemps.';
				}
				if ($report === 'whatsapp' && isset($rows[2]) && (int)$rows[2][1] > 0) {
					$facts[] = (int)$rows[2][1] . ' conversation(s) ouverte(s) sans titulaire.';
					$actions[] = 'Si votre profil autorise l’attribution, répartissez la file d’attente entre les commerciaux disponibles.';
				}
				break;
			case 'callbacks':
			case 'late_callbacks':
			case 'interested':
				$total = (int)$result['total'];
				$facts[] = $total . match ($report) {
					'callbacks'=>' dossier(s) avec rappel prévu.', 'late_callbacks'=>' dossier(s) avec rappel en retard.',
					default=>' dossier(s) intéressé(s) sans rappel programmé.',
				};
				if ($total > 0) $actions[] = match ($report) {
					'callbacks'=>'Préparez les rappels les plus proches et notez la prochaine étape dans chaque dossier.',
					'late_callbacks'=>'Reprenez d’abord les rappels les plus anciens puis ajustez le créneau si le client est indisponible.',
					default=>'Fixez une prochaine action ou un rappel pour les dossiers intéressés sans date.',
				};
				break;
			case 'imports':
				$failed = count(array_filter($rows, static fn(array $row) => ($row[4] ?? '') === 'Échec'));
				$facts[] = count($rows) . ' passage(s) sur la page, dont ' . $failed . ' en échec.';
				if ($failed > 0) {
					$actions[] = 'Ouvrez le détail des passages en échec et corrigez le motif affiché avant de relancer la source.';
				} elseif ($rows) {
					$actions[] = 'Pour un passage sans création, vérifiez les doublons, les lignes avant la date de reprise et les dates ou numéros invalides.';
				}
				break;
			default:
				return null;
		}
		return ['facts'=>$facts, 'actions'=>$actions, 'reference'=>$referenceLabel];
	}
}
