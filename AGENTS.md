# Instructions for future agents

This repository has independent Nextcloud applications and Odoo editions. Read [docs/AI_HANDOFF.md](docs/AI_HANDOFF.md) before continuing the announcements/presence/statistics work. User requests take precedence.

- `callcrm/`: internal CSM edition, app ID `callcrm`, namespace `OCA\CallCrm`.
- `nextcloud/`: EasyCrm Nextcloud edition, app ID `easycrm`, namespace `OCA\EasyCrm`.
- Preserve edition-specific telephony, WhatsApp, languages and configuration. Never copy a whole application over the other. Keep corresponding new services/controllers behaviorally aligned, while converting IDs, table prefixes, group prefixes and migration/index names.
- Application versions: Call CRM 0.36.4 and EasyCrm 1.9.0. Increment versions for subsequent shipped changes; do not rewrite migrations that may already have run.
- Use the existing checkout; cloud tasks are isolated. Do not create worktrees unless requested.
- Run `tools/test-nextcloud.sh`; prerequisites and limitations are in the handoff. Keep tests meaningful and preserve command failures.
- Preserve server-side role checks, CSRF protection, user isolation, transactionality and single-account time accounting. Do not use client-provided user IDs or time counters as authority.
- Update the handoff and deployment notes with new behavior and tests. Distinguish local tests from live Nextcloud validation and Git publication from deployment.
- After every completed modification, update the relevant documentation, commit the change and its documentation, push to GitHub, and verify the remote commit before reporting completion. Report any publication blocker explicitly. Keep private imports and secrets out of Git.
- Never commit SSH private keys, tokens, backups, node_modules or local runtime files. No VPS access is established by this repository. Do not claim or perform remote changes without the actual connection and user authorization.

- Final lunch rules override older chat descriptions: separate lunch totals, once per civil day, ordinary pause red above 10 min, lunch tolerance above 60 min and red above 70 min. Do not reset deadlines on reload or heartbeat gaps; enforce quota server-side.
- The user approved and now receives the sidebar / My day theme. Preserve per-commercial outcome details on the same row. See `docs/UI_THEME.md`.

- Document reception: preserve originals, never expose storage tokens or mailbox credentials. Respect current client assignment on every download. Mailbox credentials use Nextcloud ICrypto; collection is disabled by default. Read docs/DOCUMENTS.md for IMAP, WhatsApp and conversion requirements.

- Client document links (Call CRM only, `callcrm/COLLECTE.md`): public token pages must keep hashed tokens, brute-force protection, content checks and owner-folder delivery. The EasyCrm edition does not have this feature yet; port it deliberately if requested.

- VPS CSM Taksit : déployer Call CRM et wa-nextcloud uniquement avec `tools/deploy-vps.sh` (commande `crm-deploy` sur le VPS) depuis `main` ; ne jamais modifier les fichiers en ligne à la main. Voir docs/DEPLOY_NEXTCLOUD.md.

- Call CRM popups must always support dragging and persist their position through the shared popup manager. Use a native dialog or dialog role inside the CRM. For floating panels outside the app root, set a stable data-crm-popup identifier to opt in to the same behavior.
