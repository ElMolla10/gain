# Private edition rollout

The optional first-run name screen accepts a first name written in Arabic. Standard GAIN is always available via the skip button. Existing and new installs see the optional prompt once on the first launch after the feature becomes available. Skipping leaves standard GAIN unchanged; Settings → What’s your name? reopens the prompt without a reinstall or deleting data. An eligible device receives its personalized greeting, enters the normal onboarding flow, and draws the warm edition palette through the existing app and logger components. Its entitlement and acknowledgement are stored only in device-local secure storage; they are not synced or included in workout exports.

## Production activation

Deploy the Worker migration and code before inviting the recipient. Configure the Worker secret `PRIVATE_EDITION_CONFIG` (not a build variable or checked-in file), containing a JSON object with three strings: `acceptedName` (Arabic first name), `displayName` (the edition label), and `welcome` (exact greeting with newline characters). Use the approved private configuration from the owner, not personal details in this public repository.

```sh
cd apps/server
npx wrangler d1 migrations apply gain-sync --remote
npx wrangler secret put PRIVATE_EDITION_CONFIG
npx wrangler deploy
```

Use a private, authenticated terminal. Never paste the config into GitHub or logs. The server grants the singleton claim atomically, checks the device key hash for retries, and does not retain the submitted name. Keep the secret unset until coordinating the recipient's first launch. An Arabic first name is **not authentication**; another person who happens to enter the same name first could redeem it. If stronger recipient verification is needed, use an invitation credential rather than a name-only activation.

The private credential is stored in the OS keychain/keystore, not a backup; an OS wipe or Android uninstall may remove it. A second device cannot claim automatically. Do not delete a production claim to troubleshoot a retry. Review the situation with the owner before any manual reset.

## QA before release

- Verify exact Arabic greeting, no trailing period; entering the incorrect final Arabic letter must not grant the edition.
- Test a fresh standard install, an upgrade with existing workout data, skip and Settings retry, successful eligible claim, offline retry, app restart, onboarding and a second device.
- On iOS/Android inspect Arabic input, Dynamic Type, RTL, Today, Plan, Progress, Cabinet, workout logger, finish, the sport and athlete details, and stack utility screens.
- Capture all three 1080×1920 Story formats with real workout data; ensure the top and bottom text is in the safe area.
- The visual master is a concept, not a new data schema: preserve current calculations, catalog, import CSV and privacy behavior.
