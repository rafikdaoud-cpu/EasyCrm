<?php
// Analyses personnalisées : validations (liste fermée, une source par graphique), agrégats, taux, totaux, séries.
namespace OCP { interface IConfig {} interface IDBConnection {} interface IGroupManager {} interface IUserManager { } }
namespace OCA\CallCrm\Service { class TeamScope { public static function users() { return null; } } }
namespace {
require __DIR__ . '/../callcrm/lib/Service/Analytics.php';
use OCA\CallCrm\Service\Analytics;
$fail = 0; $n = 0; function ok($c, $m) { global $fail, $n; $n++; if (!$c) { $fail++; echo "FAIL $m\n"; } }
function refused(array $in, string $part) { try { Analytics::validate($in, strtotime('2026-12-03 12:00')); return false; } catch (\InvalidArgumentException $e) { return str_contains($e->getMessage(), $part); } }
class Users implements \OCP\IUserManager { public function getDisplayName($u) { return 'Nom ' . $u; } }
class Fake extends Analytics { public array $data = []; public function rows(string $ds, int $from, int $to): array { return $this->data[$ds] ?? []; } }
$cat = Analytics::catalog();
ok(count($cat['charts']) === 9 && !array_filter($cat['measures'], fn($m) => $m['label'][0] === '_'), 'neuf graphiques, mesures internes cachées');
ok(refused([], 'au moins une mesure'), 'mesure obligatoire');
ok(refused(['measures' => ['calls_n', 'phone_out']], 'même source'), 'une seule source par graphique');
ok(refused(['measures' => ['in_received'], 'x' => 'user'], 'n’est pas disponible'), 'dimension hors source refusée');
ok(refused(['measures' => ['calls_n'], 'x' => 'user', 'series' => 'user'], 'deux dimensions différentes'), 'axe et couleur distincts');
ok(refused(['measures' => ['calls_n', 'calls_interested'], 'x' => 'user', 'series' => 'source'], 'une seule mesure'), 'couleur avec une seule mesure');
ok(refused(['measures' => ['calls_n'], 'from' => '2024-01-01', 'to' => '2026-01-01'], 'un an'), 'période limitée à un an');
ok(refused(['measures' => ['in_open']], 'au moins une mesure'), 'mesure interne refusée');
$v = Analytics::validate(['measures' => ['calls_n'], 'x' => 'day', 'from' => '2026-12-01', 'to' => '2026-12-02', 'filters' => ['source' => ['import'], 'outcome' => ['lost']]], strtotime('2026-12-03 12:00'));
ok($v[6] === ['source' => ['import']], 'filtres limités aux dimensions de la source');
$a = new Fake(new class implements \OCP\IDBConnection {}, new Users(), new class implements \OCP\IGroupManager {}, new class implements \OCP\IConfig {});
$t = strtotime('2026-12-01 10:00 Africa/Algiers');
$row = fn($u, $src, $res, $reach, $int, $day = 0) => ['at' => $t + $day * 86400, 'user' => $u, 'source' => $src, 'result' => $res, 'f' => ['reached' => $reach, 'interested' => $int, 'qualified' => false]];
$a->data['calls'] = [$row('ali', 'import', 'interesse', true, true), $row('ali', 'import', 'injoignable', false, false), $row('sara', 'appel', 'interesse', true, true, 1), $row('sara', 'import', 'pas_interesse', true, false, 1)];
$r = $a->query(['measures' => ['calls_n', 'calls_interested', 'calls_contact_rate'], 'x' => 'user', 'from' => '2026-12-01', 'to' => '2026-12-02'], strtotime('2026-12-03'));
ok($r['x'] === ['Nom ali', 'Nom sara'] && $r['series'][0]['data'] === [2, 2] && $r['series'][1]['data'] === [1, 1] && $r['series'][2]['data'] === [50.0, 100.0], 'agrégats par commercial et taux');
ok(array_column($r['totals'], 'value') === [4, 2, 75.0] && $r['rows'] === 4, 'totaux et taux global');
$r = $a->query(['measures' => ['calls_n'], 'x' => 'day', 'series' => 'source', 'from' => '2026-12-01', 'to' => '2026-12-02'], strtotime('2026-12-03'));
ok($r['x'] === ['01/12/2026', '02/12/2026'] && array_column($r['series'], 'label') === ['Import', 'Appel entrant'] && $r['series'][0]['data'] === [2, 1] && $r['series'][1]['data'] === [0, 1], 'axe chronologique et séries par source');
$r = $a->query(['measures' => ['calls_n'], 'x' => 'user', 'filters' => ['source' => ['appel']], 'from' => '2026-12-01', 'to' => '2026-12-02'], strtotime('2026-12-03'));
ok($r['x'] === ['Nom sara'] && $r['totals'][0]['value'] === 1, 'filtre appliqué');
$a->data['quality'] = [['at' => $t, 'user' => 'ali', 'score' => 90, 'f' => ['eliminated' => false]], ['at' => $t, 'user' => 'ali', 'score' => 0, 'f' => ['eliminated' => true]]];
$r = $a->query(['measures' => ['q_n', 'q_avg', 'q_elim'], 'from' => '2026-12-01', 'to' => '2026-12-02'], strtotime('2026-12-03'));
ok($r['x'] === ['Total'] && array_column($r['totals'], 'value') === [2, 45.0, 1], 'sans axe : un total, moyenne et éliminées');
class Cfg implements \OCP\IConfig { public array $u = [], $app = [];
 public function getUserValue($uid, $app, $k, $d = '') { return $this->u[$uid][$k] ?? $d; } public function setUserValue($uid, $app, $k, $v) { $this->u[$uid][$k] = $v; }
 public function getAppValue($app, $k, $d = '') { return $this->app[$k] ?? $d; } public function setAppValue($app, $k, $v) { $this->app[$k] = $v; } }
$cfg = new Cfg(); $s = new Analytics(new class implements \OCP\IDBConnection {}, new Users(), new class implements \OCP\IGroupManager {}, $cfg);
$conf = ['measures' => ['calls_n'], 'x' => 'user', 'chart' => 'bar', 'period' => 'month'];
$mine = $s->save('ali', ['name' => 'Appels', 'config' => $conf, 'shared' => true]);
$priv = $s->save('ali', ['name' => 'Privée', 'config' => $conf]);
ok(count($s->sharedFor('sara')) === 1 && $s->sharedFor('sara')[0]['owner_name'] === 'Nom ali' && $s->sharedFor('ali') === [], 'analyse partagée visible des autres seulement');
$copy = $s->save('sara', ['id' => $mine['id'], 'name' => 'Ma version', 'config' => $conf, 'shared' => true]);
ok($copy['id'] !== $mine['id'] && $s->sharedFor('ali')[0]['name'] === 'Ma version' && $s->sharedFor('bob')[0]['name'] !== null && count($s->sharedFor('bob')) === 2, 'modifier l’analyse d’un autre crée une copie');
$board = $s->saveBoard('sara', [['id' => $mine['id'], 'size' => 'full'], ['id' => $priv['id']], ['id' => $copy['id']], ['id' => $copy['id']]]);
ok(array_column($board, 'id') === [$mine['id'], $copy['id']] && $board[0]['size'] === 'full' && $board[1]['size'] === 'half', 'tableau de bord : analyses visibles, sans doublon, tailles');
$ov = $s->saveBoard('sara', [['id' => $copy['id'], 'period' => '30', 'from' => 'x', 'filters' => ['source' => ['import'], 'inconnue' => ['a']]], ['id' => $mine['id'], 'period' => 'jamais']]);
ok($ov[0]['period'] === '30' && !isset($ov[0]['from']) && (array)$ov[0]['filters'] === ['source' => ['import']] && !isset($ov[1]['period']), 'tableau de bord : période et filtres propres, valeurs invalides écartées');
$s->saveBoard('sara', [['id' => $mine['id'], 'size' => 'full'], ['id' => $copy['id']]]);
$s->delete('ali', $mine['id']);
ok(count($s->sharedFor('sara')) === 0 && array_column($s->board('sara'), 'id') === [$copy['id']], 'suppression : retirée du partage et des tableaux de bord');
$s->delete('sara', $priv['id']);
ok(count($s->saved('ali')) === 1, 'on ne supprime pas l’analyse d’un autre');
ok((function () use ($s) { try { $s->saveBoard('ali', array_fill(0, 25, ['id' => 'x'])); return false; } catch (\InvalidArgumentException $e) { return true; } })(), '24 graphiques au plus');
echo $fail ? "$fail échec(s) sur $n\n" : "callcrm: $n analytics checks passed\n";
exit($fail ? 1 : 0);
}
