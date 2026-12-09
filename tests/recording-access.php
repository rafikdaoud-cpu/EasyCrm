<?php
// Écoute des enregistrements : qui peut écouter quoi (règle pure du contrôleur).
namespace OCP\AppFramework { class Controller { public function __construct(...$a) {} } }
namespace OCP\AppFramework\Http\Attribute { #[\Attribute] class NoAdminRequired {} #[\Attribute] class NoCSRFRequired {} }
namespace {
require __DIR__ . '/../callcrm/lib/Controller/YeastarRecordingController.php';
use OCA\CallCrm\Controller\YeastarRecordingController as C;
$ok = 0; $fail = 0;
function check(bool $c, string $m) { global $ok, $fail; if ($c) { $ok++; echo "PASS $m\n"; } else { $fail++; echo "FAIL $m\n"; } }
$mine = ['assigned_to' => 'mel']; $other = ['assigned_to' => 'rym'];
check(C::mayListen('commercial', 'mel', ['user_id' => 'mel', 'prospect_id' => 7], $other, false, false), 'own call on a colleague\'s client');
check(C::mayListen('commercial', 'mel', ['user_id' => 'mel', 'prospect_id' => null], null, false, false), 'own call without client file');
check(C::mayListen('commercial', 'mel', ['user_id' => 'rym', 'prospect_id' => 7], $mine, false, false), 'colleague call on my client');
check(C::mayListen('commercial', 'mel', ['user_id' => 'rym', 'prospect_id' => 7], $other, true, false), 'call on a client shared with me');
check(!C::mayListen('commercial', 'mel', ['user_id' => 'rym', 'prospect_id' => 7], $other, false, false), 'colleague call on a colleague\'s client is refused');
check(!C::mayListen('commercial', 'mel', ['user_id' => 'rym', 'prospect_id' => null], null, false, false), 'colleague call without client file is refused');
check(!C::mayListen('none', 'mel', ['user_id' => 'mel', 'prospect_id' => null], null, false, false), 'no CRM profile: refused even for own call');
check(C::mayListen('lecture', 'q', ['user_id' => 'rym', 'prospect_id' => 7], $other, false, true), 'quality service listens to everything');
check(C::mayListen('superviseur', 's', ['user_id' => 'rym', 'prospect_id' => null], null, false, false), 'supervisor listens to everything');
echo "$ok vérifications, $fail échec(s)\n"; exit($fail ? 1 : 0);
}
