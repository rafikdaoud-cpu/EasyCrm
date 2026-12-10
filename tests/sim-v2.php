<?php
// Simulateur de cuisine v2 : exemple du classeur « simulateur_final » (cuisine en U), recalculé à la main.
namespace OCP { class Server { public static function get($c) { return new class implements IConfig { public function getAppValue() { return ''; } }; } } interface IConfig {} }
namespace {
require __DIR__ . '/../callcrm/lib/Service/Sim.php';
use OCA\CallCrm\Service\Sim;
$c = Sim::all();
$in = ['shape'=>'U','w'=>3.27,'l'=>1.84,'u'=>0.52,'hl'=>true,'col'=>true,'eq'=>[],'model'=>'Classique','extras'=>[],'wilaya'=>'Alger','transport'=>true];
$r = Sim::compute($c, $in);
$ok = 0; $check = function ($name, $got, $want) use (&$ok) { if (abs($got - $want) > 0.01) { fwrite(STDERR, "ÉCHEC $name : $got au lieu de $want\n"); exit(1); } $ok++; };
$check('bas', $r['low'], 3.83); $check('hauts', $r['high'], 4.33);
$check('meubles', $r['kitchen'], (3.83 * 37000 + 4.33 * 37000 + 48000) * 1.05);
$check('plan', $r['worktop'], (4.43 * 0.65 * 17000 + 20000) * 1.3);
$check('livraison', $r['delivery'], 10000);
$check('total', $r['total'], 467052.95);
$check('TTC', $r['ttc'], 467052.95 * 1.02 * 1.19);
$check('60 mois', $r['loans'][0]['monthly'], $r['ttc'] * (8.5/1200) / (1 - (1 + 8.5/1200) ** -60));
// en L, cuisinière : retirée des bas seulement ; évier ajouté après le coefficient
$r2 = Sim::compute($c, ['shape'=>'L','w'=>3.5,'l'=>2.5,'hl'=>true,'eq'=>['Cuisinière'=>true],'model'=>'Classique','extras'=>['Casserolier'=>1],'sink'=>true]);
$check('L bas', $r2['low'], 4.8); $check('L hauts', $r2['high'], 5.65); $check('L plan', $r2['worktop'], (5.4 * 0.65 * 17000 + 20000) * 1.3 + 15000);
$check('L sans livraison', $r2['delivery'], 0);
echo "$ok vérifications OK\n";
}
