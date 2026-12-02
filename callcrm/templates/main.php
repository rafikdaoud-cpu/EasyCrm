<?php
\OCP\Util::addScript('callcrm', 'xlsx');
\OCP\Util::addScript('callcrm', 'amount-input');
\OCP\Util::addScript('callcrm', 'app');
\OCP\Util::addStyle('callcrm', 'style');
?>
<div id="app-content"><div id="callcrm" data-api="<?php p($_['api']); ?>">Chargement…</div></div>
