# Phirse pilot build

## What shipped

The project is an incremental upgrade of the existing Express application. The public site, signed customer cards, staff launcher, provider and café studio share one codebase. Six Git phase branches are preserved in the separate history bundle. The main working directory contains the same source files. No external repository was pushed.

- Public pages use /, /demo.html, /privacy and /terms. Set pricing in backend/src/loyalty/plans.js and the contact number in the deployment environment.
- Provider access at /hq uses an approved Google account and an authenticator or one-use recovery code. There are owner invite resets, plan settings, manual receipts, due reminders, pauses and a provider activity log. The portal displays reminders while open. It does not send automated collection messages.
- Owners at /admin can export recent activity and period summaries, manage named cashiers, disable the shared PIN and print public QR signs. Existing links, signing keys and Wallet identifiers remain in use.
- Cashier access at /staff/cafe-id includes Home Screen setup, optional sound, a torch control when supported, online-only checkout and a 60-second undo. A customer code expires in 90 seconds and is single use. A full reward survives a program pause.
- The customer interface supports English, Kannada and Hindi for main actions. Café-written reward text, decorative card lettering, operational screens and some messages remain in their original language. Offline access requires selecting Save QR offline on a compatible device. It displays only the saved QR.

## Historical verification before the folder split

Node 24.22.3 on Windows. The original release installed from the offline cache and passed 22 tests. The upgraded code passed syntax checks, 33 automated tests and smoke checks with the locally available runtime packages. The suite checks cross-café reads and writes, provider and owner isolation, code replay and expiry, session expiry, legacy owner migration, disabled cashiers, anonymous previews, subscription boundaries, cooldowns, duplicate redemption, checkout codes, undo, Wallet fixtures and CSV escaping.

An original SQLite database fixture was upgraded twice. Its signed four-stamp card remained readable. A simulated Chromium camera registered one stamp, reopened the scanner and locked after sign-out. A separate browser walkthrough verified offline QR display, manual checkout, undo, new café setup, owner invitation and the six owner views. The screenshot gallery contains 21 earlier captures and 87 current captures covering 360, 768 and 1440 pixel viewports. It is a visual sample, not proof of compatibility with every device.

## Release gates

1. The lock targets Sharp 0.35.6 and node-forge 1.4.5. adm-zip is removed. Windows and Linux npm install dry runs passed. Registry DNS failed during a real reinstall and online audit. Tests used the previous Sharp 0.34.5 and node-forge 1.4.0. Recreate and review the lock against the registry before shipping, including missing integrity metadata for node-forge and optional non-target packages. Run npm install --package-lock-only, npm ci, npm audit --audit-level=high, npm run check and npm test on a networked Node 24 runner. Do not use old cached dependencies for live customers.
2. Confirm real Vercel routing, managed PostgreSQL migration and recovery, separate secrets, HTTPS, alert delivery and approved Google and Apple Wallet accounts per DEPLOY.md. These integrations were not exercised against external services. No physical device or NFC tests were performed.
3. Both phirse.com and phirse.in showed existing resale services during the review. Instagram ownership and Indian trademark clearance are unresolved. Do not print the name or lock an NFC tag before confirming the brand, final domain and business contact.
4. The local checks are functional regression tests. A separate independent security assessment is still due before production.
