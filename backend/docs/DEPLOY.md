# Phirse deployment and acceptance

## Public contact links

Set these optional environment variables on the intended deployment and redeploy. Both are public by design. Use business contacts that the operator has agreed to publish.

- `BUSINESS_EMAIL` accepts a simple address such as `hello@example.org`. The footer links to this address. The pricing button also uses email when no phone is configured.
- `WHATSAPP_NUMBER` accepts 8–15 digits including country code, with an optional leading plus and no spaces. A valid number takes priority for the pricing button. Customers still choose whether to send the prefilled enquiry.
- With neither value, the button shares the home page. No account is created, no login identity changes and no email or message is sent by the server.

Run `node --test backend/tests/launch.test.js` and `npm test`. Check the production home page in a private window. Verify the recipient in the WhatsApp link and the email composer. Check `/health` and confirm `/demo.html` is blocked. To remove a public contact, unset that variable and redeploy.

Check `GET /join/<café-id>/matrix` against the URL encoded in a printed proof. It must equal the public HTTPS origin followed by `/s/<café-id>`. Avoid opening a real join URL during automated checks because it can issue a card. Retest printed signs on two phones before handover. Keep prior join and card URLs reachable when changing hosts.

## Connecting the private Supabase pilot

The Mumbai pilot uses the private `phirse` schema. Its restricted `phirse_app` login can read the schema version and operate the loyalty service. It cannot run migrations or delete shops or cards. Firebase handles Google sign-in independently of this database connection. No browser key has direct access to the loyalty tables.

1. Stop writes to SQLite before switching. Keep the original signing secret, database and backup. This setup compares all persistent records and stops if any have changed since the initial copy. Sessions, short-lived codes and throttle counters do not move.
2. This pilot stores the direct connection and verified Mumbai transaction pooler hostname privately in `backend/data/supabase.env`. Keep this file and `backend/.env` out of Git and deployment bundles. The setup uses `SUPABASE_POOLER_HOST` on port 6543 when present. On a network with direct IPv6 access, append `-- --direct` to either setup command to test or select the direct address before activation.
3. For a read-only check, run `npm.cmd run db:check`. To check and activate in one step, use the commands below. The setup requires verified TLS, the expected login, the current schema version and a matching snapshot. A network denial (EACCES on connect) happens before login. Run setup on a machine allowed to reach the database. If records differ, reconcile the copies before attempting activation again.

```powershell
# Run from the folder containing package.json
npm.cmd run db:connect
```

4. Only a successful verification fills the empty `DATABASE_URL` in the local `backend/.env`. Start Phirse with `npm.cmd start` and confirm `/health` returns `database: postgres` and `mode: live`. Reopen the saved pilot card and verify its balance. Once activated, the check uses the selected connection and skips the old snapshot. Do not switch back to an older SQLite snapshot after accepting new purchases.
5. Before public deployment, change the demo PIN, keep the QR signing secret stable and transfer the verified database URL privately into the hosting environment. Use a transaction pooler for serverless hosting. Apply future schema changes as a database administrator. Never grant the application role schema ownership or disable TLS verification. `node backend/scripts/supabase-schema.js` prints initial SQL for an empty installation only.

## Local setup

Use Node 24 and a clean extracted directory. From PowerShell run the following commands.

```powershell
npm.cmd ci
npm.cmd audit --audit-level=high
npm.cmd run check
npm.cmd test
npm.cmd run hq
npm.cmd start
```

Open http://localhost:3000 on a fresh extraction. The original working folder uses http://127.0.0.1:5173 from its private backend/.env. Run npm.cmd run smoke in another terminal. The demo café is /s/noor-cafe. The shared **local-only** PIN starts as 4321. Never put demo data on a public production database.

The HQ setup command writes backend/data/provider once. In private, store the generated recovery codes from private.txt in a password manager. Scan authenticator.png in your authenticator app. The server reads hq.env locally. Follow [Firebase setup](Security.md), then visit /hq with the approved Google account and a fresh six-digit code. Each code works once. Save recovery codes separately from the authenticator. Keep the setup folder inaccessible to other users. Production should use a different setup generated in its own clean directory. To rotate emergency access, provision new settings, invalidate provider sessions in the database and redeploy.

## Vercel

1. Import the extracted project directory as a private repository with package.json at the root. Use Express, Node 24.x, the default install/build commands and no output override. The configured build copies frontend/public/ into the generated public/ directory. The root server.js exposes the Express application in backend/src/server.js. Use a commercial plan for any sales demonstration, pilot or paid use. Confirm current [Vercel terms](https://vercel.com/legal/terms).
2. A deployment without DATABASE_URL serves the Phirse homepage and /demo.html for practice. /health must say demo. Staff and owner operations require live mode. Live mode means database-backed functionality, including for a staging installation.
3. Provision separate managed PostgreSQL databases for test and production. Choose a pooled TLS connection URL close to the functions, with schema creation and migration privileges. Restore a backup to a separate database before any upgrade. The migrations retain existing noor_migrations records and add the new schema up to version 6. New databases have no demo merchant. Existing merchants without plans stay active until assigned terms.
4. Use backend/vercel.env.example as the list of keys. For a **new installation** run npm run secrets and npm run hq in a private local directory. Import backend/data/vercel.env and backend/data/provider/hq.env into the Vercel environment variable settings. Paste values as raw secrets. Keep the bcrypt hash intact. Add DATABASE_URL, the stable PUBLIC_URL (HTTPS origin only), WHATSAPP_NUMBER (international digits) and ALERT_WEBHOOK_URL (an HTTPS endpoint accepting JSON with a text field). Without the contact number the homepage offers WhatsApp sharing only. Leave DEMO_ONLY false. Keep automatic Vercel system variables enabled.
5. **Existing deployments** must reuse the current signing secret, credentials, issuer IDs, pass type, team, database and printed origin. Rotating QR_SIGNING_SECRET invalidates signed links and other credentials. ADMIN_KEY remains a compatibility setting and cannot sign you in. HQ requires the approved Google account and an authenticator or recovery code.
6. Run npm run preflight -- backend/data/staging.env against your combined private staging settings. The check validates local release package versions and essential configuration. Test endpoints and issuer permissions separately. Never upload backend/.env, backend/data/, backups, payment notes or private credentials to Git or frontend/public/. Do not make a static site from the whole source directory.
7. Redeploy after changing variables. Expect /health to show live and postgres. Run npm run smoke -- https://your-staging-origin.example with your actual host. Open /hq to add two test cafés. Follow SELLING.md for invitations and separate cashier access.
8. Configure DNS and HTTPS after checking the brand and domain. Open the pages on cellular data and verify the final public origin before distributing any poster. Use an NFC writer to store the public /s/cafe-id URL as a URI record. Test an unlocked tag on both platforms. Lock only after final approval of the domain and path.

## Backups, restore and monitoring

Enable managed backups and point-in-time recovery. Keep the original signing key in a separate secret manager. To rehearse a logical restore, use compatible PostgreSQL client tools and two private libpq services with direct TLS connections. Use a disposable empty target on an isolated network. Set SOURCE_SERVICE and RESTORE_SERVICE to their service names. Keep passwords in the native password store. Quiesce writes, then run npm run restore-check locally. It saves a private custom-format dump under backend/data/backups, restores without cleaning the destination, and compares five counts. Encrypt backups at rest. Reopen a known test card, check its balance and test one stamp on the isolated restore with outgoing Wallet jobs disabled before accepting it. Do not point the public site at the rehearsal database.

Schedule external HTTPS monitoring for /health and verify alerts by triggering a controlled staging outage. ALERT_WEBHOOK_URL receives category-only messages for initialization failures, request errors and failed Wallet retries. The production cron at /api/cron/wallet requires CRON_SECRET and runs daily at 03:15 UTC by default. For a live Wallet pilot choose a plan that permits minute-level cron and adjust vercel.json. Confirm delivery and queue recovery before promising update times. Do not log card URLs, session headers, auth request bodies or invites.

## Acceptance before sales

- Check the domain, Instagram handle and Indian trademark register. Keep the NFC tags writable until clearance.
- Use two Android phones and one iPhone. Sign into two separate cafés. Check wrong-café access rejection, staff disablement, stamp cooldown, undo, reward redemption, pause, grace expiry and paid renewal. Recheck the same card after a redeploy.
- Start with web cards. Follow [the operations guide](OPERATIONS.md) for Google test accounts, publishing approval and Apple signing credentials. Verify both Wallet saves, real push updates, deletion and re-addition with the same identifier. Confirm Apple endpoints can be reached without a Vercel login.
- Review the privacy and terms text with the operator and add the relevant business details before accepting customer data. Never publish staging QR codes.

[Express hosting](https://vercel.com/docs/frameworks/backend/express) · [Cron jobs](https://vercel.com/docs/cron-jobs) · [PostgreSQL backup](https://www.postgresql.org/docs/current/backup-dump.html)


## Provider HQ schema 8

SQLite and databases managed by the application migrate during startup. Back up the database before upgrading. For an existing **private Supabase schema at version 7**, take a recoverable snapshot and coordinate the release with a schema owner running `backend/migrations/supabase-upgrade-8.sql`. The restricted application role cannot run DDL. The server requires the matching schema version on cold start, so switch the application and schema together during maintenance. For a new private installation, generate the full schema with `node backend/scripts/supabase-schema.js` instead. Keep the version 7 code and database snapshot together for rollback.

After upgrading, verify provider and owner login, publish a test draft, inspect directory visibility and test stamp and redemption on the same saved card. Verify the public origin before printing a QR. Check Wallet credentials and cron separately. The scheduled reconciliation processes up to 100 expired balances per run. Increase run frequency for higher volume. Settlement is recorded manually. Selecting a yearly plan makes the fee apply to the year. Enter the paid-through date when recording payments.
