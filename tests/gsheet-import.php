<?php
// Import Google Sheets : date du formulaire (mois/jour/année), numéros algériens.
require __DIR__.'/../callcrm/lib/Service/GoogleSheetImport.php';
use OCA\CallCrm\Service\GoogleSheetImport as G;
$fail=0;$n=0;
function ok($c,$m){global $fail,$n;$n++;if(!$c){$fail++;echo "FAIL $m\n";}}
ok(G::stamp('12/4/2026 10:52:27')==='2026-12-04 10:52:27', 'date du formulaire : mois/jour/année');
ok(G::stamp('8/25/2026 19:43:27')==='2026-08-25 19:43:27' && G::stamp('8/25/2026 19:43:27') < '2026-12-01 00:00:00', 'réponse d’août avant le 1er décembre');
ok(G::stamp('2026/10/28 9:10:48 PM GMT+1')==='2026-10-28 21:10:48', 'date du nouveau formulaire');
ok(G::stamp('2026/10/29 12:00:00 AM GMT+1')==='2026-10-29 00:00:00', 'minuit en format 12 h');
ok(G::stamp('2026/10/29 11:45:00 PM GMT+0')==='2026-10-30 00:45:00', 'décalage normalisé à Alger');
ok(G::stamp('2026/02/30 9:10:48 PM GMT+1')==='', 'date impossible ignorée');
ok(G::stamp('hier')==='', 'date illisible ignorée');
ok(G::phone('0540902943')==='0540902943' && G::phone('+213 540 90 29 43')==='0540902943' && G::phone('540902943')==='0540902943', 'mobiles algériens');
ok(G::phone('021 23 45 67')==='021234567' && G::phone('12345')===null && G::phone('0140902943')===null, 'fixe, numéros invalides');
echo $fail?"$fail échec(s)\n":"callcrm: $n google sheet import checks passed\n";
exit($fail?1:0);
