<?php
// Grille qualité : « NA » retiré du calcul, commentaire par critère, critère éliminatoire.
require __DIR__ . '/../callcrm/lib/Service/Quality.php';
use OCA\CallCrm\Service\Quality;
$ok = 0; $fail = 0;
function check(bool $c, string $m) { global $ok, $fail; if ($c) { $ok++; echo "PASS $m\n"; } else { $fail++; echo "FAIL $m\n"; } }
$grid = [['label' => 'Accueil', 'max' => 2, 'eliminatory' => false], ['label' => 'Découverte', 'max' => 4, 'eliminatory' => false],
         ['label' => 'Impoli', 'max' => 0, 'eliminatory' => true]];
[$s, $score, $elim] = Quality::score($grid, [2, 2, 0]);
check($score === 67 && !$elim, 'plain score 4/6');
[$s, $score] = Quality::score($grid, [['value' => 2, 'note' => 'Bon accueil'], ['value' => 'na', 'note' => 'Client pressé'], ['value' => 0]]);
check($score === 100, 'NA criterion is left out of the calculation');
check(!empty($s[1]['na']) && $s[1]['value'] === null && $s[1]['note'] === 'Client pressé' && $s[0]['note'] === 'Bon accueil', 'NA and comments are kept per criterion');
[$s, $score, $elim] = Quality::score($grid, [['value' => 'na'], ['value' => 'NA'], ['value' => 1, 'note' => 'Ton agressif']]);
check($score === 0 && $elim && $s[2]['note'] === 'Ton agressif' && empty($s[2]['na']), 'eliminatory still applies; NA is not offered for it');
[$s] = Quality::score($grid, [['value' => 1, 'note' => str_repeat('x', 900)]]);
check(mb_strlen($s[0]['note']) === 500, 'comment capped at 500 characters');
echo "$ok vérifications, $fail échec(s)\n"; exit($fail ? 1 : 0);
