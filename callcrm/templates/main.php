<?php
\OCP\Util::addScript('callcrm', 'xlsx');
\OCP\Util::addScript('callcrm', 'amount-input');
\OCP\Util::addScript('callcrm', 'app');
\OCP\Util::addStyle('callcrm', 'style');
?>
<div id="app-content"><div id="callcrm"<?php if (!empty($_['whatsapp_only'])) { ?> data-whatsapp-only="1"<?php } ?> data-api="<?php p($_['api']); ?>">Chargement…</div></div>
