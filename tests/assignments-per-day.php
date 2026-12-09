<?php
// Pilotage : prospects affectés à chaque commercial par jour (fiche comptée une fois par jour et par commercial, jour civil local).
namespace OCP\AppFramework { class Controller { public function __construct(...$a) {} } class Http { } }
namespace OCP\AppFramework\Http { class JSONResponse { public function __construct(...$a) {} } }
namespace OCP\AppFramework\Http\Attribute { #[\Attribute] class NoAdminRequired {} }
namespace {
require __DIR__ . '/../callcrm/lib/Controller/DashboardController.php';
use OCA\CallCrm\Controller\DashboardController as D;
$ok = 0; $fail = 0;
function check(bool $c, string $m) { global $ok, $fail; if ($c) { $ok++; echo "PASS $m\n"; } else { $fail++; echo "FAIL $m\n"; } }
$z = new DateTimeZone('Africa/Algiers');
$at = fn(string $s) => (new DateTimeImmutable($s, $z))->getTimestamp();
$ev = fn(int $p, string $to, string $when) => ['prospect_id' => $p, 'body' => json_encode(['from' => null, 'to' => $to]), 'created_at' => $at($when)];
$r = D::assignmentsByDay([
  $ev(1, 'amina', '2026-12-08 09:00'), $ev(2, 'amina', '2026-12-08 10:00'), $ev(1, 'amina', '2026-12-08 15:00'),  // même fiche deux fois : 1
  $ev(3, 'amina', '2026-12-09 00:30'),                                                                          // minuit à Alger : le 9
  $ev(4, 'karim', '2026-12-09 11:00'), $ev(5, 'hors-equipe', '2026-12-09 11:00'),
  ['prospect_id' => 6, 'body' => json_encode(['from' => 'karim', 'to' => null]), 'created_at' => $at('2026-12-09 12:00')],  // retrait : ignoré
], ['amina', 'karim'], $z, '2026-12-08', '2026-12-09');
check($r['days'] === ['2026-12-08', '2026-12-09'], 'every day of the period is listed');
check(($r['agents']['amina']['days'] ?? []) === ['2026-12-08' => 2, '2026-12-09' => 1] && $r['agents']['amina']['total'] === 3, 'per day, deduplicated, local day');
check(($r['agents']['karim']['total'] ?? 0) === 1 && !isset($r['agents']['hors-equipe']), 'only the selected commercials; removals ignored');
echo "$ok vérifications, $fail échec(s)\n"; exit($fail ? 1 : 0);
}
