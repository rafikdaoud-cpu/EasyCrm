#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
PHP_BIN="${PHP_BIN:-php}"
"$PHP_BIN" -r 'foreach (["mbstring", "pdo_sqlite", "fileinfo"] as $ext) { if (!extension_loaded($ext)) { fwrite(STDERR, "Missing PHP extension: $ext\n"); exit(1); } }'
node -e 'require("jsdom")'
for edition in callcrm nextcloud; do
  while IFS= read -r -d '' file; do "$PHP_BIN" -l "$file" > /dev/null; done < <(find "$edition" -name '*.php' -print0)
  node --check "$edition/js/app.js"
  [ -f "$edition/js/wall.js" ] && node --check "$edition/js/wall.js"
  "$PHP_BIN" "$edition/tests/presence.php"
  node "$edition/tests/announcements-ui.cjs"
done
node tests/shared-counters.cjs
node tests/transfers-ui.cjs
node tests/bank-compare-ui.cjs
node tests/amount-input.cjs
node tests/transcript-ui.cjs
node tests/statuses-right-ui.cjs
node tests/source-stats-ui.cjs
"${WA_PYTHON:-python3}" tests/wa-bot.py
"$PHP_BIN" tests/wa-learning.php
"$PHP_BIN" tests/quality-wa.php
"$PHP_BIN" tests/wa-survey.php
"$PHP_BIN" tests/statuses-tab.php
"$PHP_BIN" tests/daily-report.php
"$PHP_BIN" tests/assistant.php
"$PHP_BIN" tests/transcripts.php
node tests/admin-panels-ui.cjs
node tests/catalogue-stats-ui.cjs
"${WA_PYTHON:-python3}" tests/catalogue-stats.py
node tests/callcrm-wall-ui.cjs
node tests/yeastar-settings-ui.cjs
node tests/callcrm-calls-ui.cjs
node tests/callcrm-whatsapp-ui.cjs
node tests/callcrm-missed-ui.cjs
node tests/callcrm-neglected-ui.cjs
node --test tests/callcrm-analytics-ui.cjs
"$PHP_BIN" tests/client-activity.php callcrm
"$PHP_BIN" tests/sms.php
"$PHP_BIN" tests/sms-bulk.php
"$PHP_BIN" tests/yeastar-routing.php
"$PHP_BIN" tests/short-calls.php
"$PHP_BIN" tests/recording-access.php
"$PHP_BIN" tests/quality-score.php
"$PHP_BIN" tests/assignments-per-day.php
"$PHP_BIN" tests/pilotage-access.php
"$PHP_BIN" tests/yeastar-cdr.php
"$PHP_BIN" tests/yeastar-teams.php
"$PHP_BIN" tests/call-dashboard-selection.php
"$PHP_BIN" tests/inactive-owners.php
"$PHP_BIN" tests/team-move.php
"$PHP_BIN" tests/notifier.php
"$PHP_BIN" tests/whatsapp-number.php
node tests/callcrm-sms-ui.cjs
node tests/callcrm-chat-ui.cjs
"$PHP_BIN" tests/yeastar-settings.php
"$PHP_BIN" tests/yeastar-telephony.php
node tests/simulator-history-ui.cjs
"$PHP_BIN" callcrm/tests/simulator.php
"$PHP_BIN" tests/bank-loan.php
"$PHP_BIN" tests/catalogue-replacement.php
"$PHP_BIN" tests/call-detail.php
"$PHP_BIN" tests/gsheet-import.php
"$PHP_BIN" tests/analytics.php
"$PHP_BIN" tests/documents.php callcrm
"$PHP_BIN" tests/documents.php nextcloud
"$PHP_BIN" tests/collect.php
"$PHP_BIN" tests/collect-preview.php
node --check callcrm/js/collect.js
node --check callcrm/js/docscan.js
node --check callcrm/js/docscan-worker.js
node --check callcrm/js/scanpdf.js
"$PHP_BIN" tests/quality-duplicates.php
"$PHP_BIN" tests/work-week.php
"$PHP_BIN" tests/migrations.php
git diff --check
