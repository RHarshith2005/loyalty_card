# Phirse · Digital loyalty cards

Phirse lets one provider run loyalty programs for many businesses. Each café, salon or shop gets its own branded card, reward rules, customer link and staff scanner. A customer scans a QR code, collects stamps and redeems a reward without entering a phone number or installing an app.

**Start here** · [Firebase and security checklist](backend/docs/Security.md) · [Page map](#page-map) · [Local setup](#local-setup) · [Try a checkout](#try-a-checkout) · [Code map](#code-map)

**Just want a preview?** Open [frontend/public/demo.html](frontend/public/demo.html) in a browser from the downloaded folder. Select **Add a stamp** eight times, redeem the reward, then try **Reset**. This practice card runs offline and saves no visits.

## Page map

All businesses use the same page templates. The `slug` is the business ID in a link, such as `noor-cafe`. Publishing another business creates its links automatically. You do not need to build another website.

| Page | Path | Who uses it and why |
| --- | --- | --- |
| Home | `/` | Visitors see how the program works, review pricing or go to café sign-in. |
| Business directory | `/businesses` | Visitors see the name, address and offer of each eligible business that opts in. **Join** opens its customer page. |
| Practice card | `/demo.html` | Local and preview builds only. Anyone can try stamps, redemption and card themes with simulated data. |
| Provider HQ | `/hq` | The provider adds businesses, searches by name or status, checks analytics and renewals, and records UPI or cash payments. |
| Owner studio | `/admin` | An invited owner manages one business, including card design, rewards, staff, counter setup and billing. **Home** shows 7-day and 30-day results and a CSV export. |
| Staff sign-in | `/staff` or `/staff/:slug/pin` | A cashier enters the café ID at the general entry page or uses a direct staff link, then unlocks the scanner with a PIN. |
| Scanner | `/staff/:slug/scan` | Staff scan a customer QR or enter a checkout code. The scanner adds a stamp and offers redemption when a reward is ready. |
| Customer join | `/s/:slug` | The public counter QR opens this link. The browser can reuse an existing card or issue a new one. Wallet options depend on device and configuration. |
| Personal card | `/c/:token` | A customer sees their balance, reward and checkout QR. They can request a code, save the QR offline or switch between English, Kannada and Hindi. Keep this link private. |
| Policies | `/privacy` and `/terms` | Visitors can read the data practices and terms of use. |

**Which QR goes where?** Display the **join QR** on the counter. Give the **staff setup QR** to cashiers to open the PIN screen. The **personal card QR** stays with the customer and is shown at checkout.

## Local setup

Install **Node.js 24.x**. In a terminal, open the project folder containing `package.json`. One Express server runs both folders. A fresh install uses SQLite and supports web cards without a hosted database or Wallet credentials.

```sh
npm ci
npm run hq
npm start
```

For local passwords, run `npm run hq` **once on a new installation**. It creates a provider password and single-use recovery codes in `backend/data/provider/private.txt`. Scan `backend/data/provider/authenticator.png` with your authenticator app. Keep the entire folder private. Sign in at [Provider HQ](http://127.0.0.1:3000/hq) with the password and a current authenticator code or one recovery code. Skip this command when using Clerk.

On later runs, use `npm start` or double-click `Open-Phirse-HQ.cmd` on Windows. If PowerShell blocks `npm`, use `npm.cmd`. The links below use the default port **3000**. If your terminal reports a different port, use that port consistently in both tabs. Settings live in [backend/.env.example](backend/.env.example) and can be overridden in `backend/.env`.

## Google sign-in with Firebase

This project uses Firebase for Google sign-in at `/hq` and `/admin` when enabled. Supabase hosts PostgreSQL. Customers can join anonymously and cashiers use a PIN. Start with `npm run firebase:setup` and follow the [setup and release checklist](backend/docs/Security.md). The provider needs an approved Google account and a second factor.

## Clerk sign-in (alternative)

Clerk is optional for **Provider HQ** and **Café studio**. Staff still use their PIN, and shoppers can still open a loyalty card without an account. Switching sign-in providers leaves the PostgreSQL connection unchanged.

1. Create a **Consumer** application in [Clerk](https://dashboard.clerk.com/). Enable two-step verification and enroll your provider account. Copy its user ID from **Users** and the publishable key from **API keys**.
2. For development, put these values in `backend/.env.clerk.local`. Both `npm start` and the Windows HQ launcher load this optional file before `backend/.env`. Keep the local file out of Git. The server verifies signed Clerk session tokens using the instance's public signing keys. No secret key is needed.

   ```dotenv
   CLERK_ENABLED=true
   CLERK_PUBLISHABLE_KEY=pk_test_REPLACE_ME
   CLERK_HQ_USER_ID=
   SUPABASE_AUTH_ENABLED=false
   PORT=5180
   PUBLIC_URL=http://localhost:5180
   ```

3. Replace the publishable key placeholder. Restart the server and open the exact origin in `PUBLIC_URL`, including the port. During local setup, sign in at `/hq` and select **Copy user ID**. Confirm that this is the intended provider account, set `CLERK_HQ_USER_ID` to that ID and restart. HQ stays locked until the ID is set. Enroll in two-step verification from the account menu, then sign out and sign back in.
4. Send each owner their private invite from HQ. They sign in or create a Clerk account, confirm the link, and use the café ID at `/admin` on later visits. A new account alone grants no access. Reissuing an invite clears the existing link and revokes that café's owner sessions.
5. For production, configure the Clerk production domain and set the live publishable key, production provider user ID and exact HTTPS origin on Vercel. Test HQ, owner access, sign-out and staff checkout before distributing invitations. Development keys are rejected in production.

Changing provider modes invalidates access to sessions from the other mode. Existing password or Supabase owners must receive new invites to link Clerk. Keep the previous configuration for rollback. Disable `CLERK_ENABLED` to restore that mode and reissue invitations for accounts already relinked. Never put an invite or a secret key in Git.

## Try a checkout

Use two tabs on the same computer with the server running and a fresh local SQLite database. The sample café offers **free bun maska after 8 stamps**.

1. **Customer** · Open [Noor Cafe’s web card](http://127.0.0.1:3000/s/noor-cafe?web=1). A new card shows **0 / 8**.
2. **Cashier** · In another tab, open the [Noor Cafe scanner](http://127.0.0.1:3000/staff/noor-cafe/scan). Enter `4321` and select the arrow. This PIN works only for the seeded local sample.
3. **Customer** · Choose **Get checkout code**. The eight digits are single-use and expire in 90 seconds.
4. **Cashier** · Select **Enter code**, type the digits and choose **Confirm purchase**. The scanner should say **1 of 8**. The customer card updates to **1 / 8**.

A cashier can undo the latest eligible stamp within 60 seconds. A cooldown may prevent another stamp straight away. Use the offline demo for an immediate eight-stamp walkthrough. For real phones, configure a public HTTPS address before printing a join QR. A loopback address only works on the device running the server.

## Add a business

In **Provider HQ**, select **Add business**. You can save a draft and resume later. Enter the staff PIN again when resuming.

| Step | What to decide |
| --- | --- |
| 1. Business | Enter the name, link ID, address, owner contact and branches. Choose whether the offer appears in the public directory. |
| 2. Card design | Start with a preset, add a logo, choose colours, type and stamp artwork, then check the live preview. |
| 3. Rewards | Choose 3 to 12 stamps and a reward. Set any minimum spend, welcome stamps, cooldown, expiry and repeat rules. |
| 4. Access | Set a six-digit staff PIN and decide whether staff can change the card theme. |
| 5. Subscription | Choose the plan, billing cycle, fees, trial dates and grace period. |
| 6. Review | Check the details and select **Publish business**. Copy the private owner invitation immediately. |

Send the invitation privately to the owner. It expires in **24 hours** and opens the owner studio. The owner can download the counter QR, set up staff phones and check visits and redemptions. A design change keeps the existing join QR usable.

## Design a customer QR

Open **HQ → Manage → Counter setup** or **Owner studio → Counter setup**.

1. Keep **Join link** for loyalty cards. **Custom link** lets you print a separate menu or website QR without changing the café's join address. Confirm the address and poster name first.
2. Choose a preset in **Explore designs**, use existing shop artwork, or drop a PNG, JPG, WebP or SVG onto the image picker. Adjust the crop, brightness, contrast, saturation and opacity.
3. Open **Subject** and drag the ellipse or rectangle over your focal point. Adjust its size and soft edge, then set separate dot strengths for the subject and background. The outline never appears in exports.
4. Choose **Card** or **Stamp** and an export size from 512 to 4096 pixels. Phirse reads the PNG design at full resolution, 640 pixels and 240 pixels before unlocking download and A6 or A4 printing. Test a printed copy with two phones before a large print run. Use a public HTTPS URL for customers.
5. **Save on this device** stores one design per business in this browser. Uploaded images stay local. For privacy, custom destinations are not saved. The original join code remains available below the studio.

For a practice run, visit [the Noor Cafe studio](http://127.0.0.1:3000/qr-studio) on your development server's port. To make a standalone editor, run `node frontend/scripts/qr-offline.js` from the project root and open `Phirse-Visual-Studio.html`. The offline sample uses example.com. Choose **Custom link** and enter the actual destination before sharing a code.

## Code map

| To work on… | Start with |
| --- | --- |
| Pages and browser interactions | [Frontend overview](frontend/README.md) · [HTML templates](frontend/views) · [CSS](frontend/public/css) · [JavaScript](frontend/public/js) |
| Card appearance | [Card renderer](frontend/public/js/card.js) · [Shared themes](frontend/public/js/theme.js) · [Styles](frontend/public/css/style.css) |
| Business setup and pricing | [Studio template](frontend/views/admin.html) · [Wizard](frontend/public/js/admin.js) · [Save route](backend/src/routes/admin.js) · [Plans](backend/src/loyalty/plans.js) |
| Access, data and Wallet passes | [Backend overview](backend/README.md) · [Express entry point](backend/src/server.js) · [Authentication](backend/src/auth) · [Schema](backend/src/database/schema.js) · [Wallet](backend/src/wallet) |

**Trace a stamp.** The [scanner](frontend/public/js/staff.js) calls `POST /api/stamp`. The [checkout route](backend/src/routes/api.js) verifies the staff session, business and [reward rules](backend/src/loyalty/program.js), then updates the card and visit log together. The [customer page](frontend/public/js/customer.js) refreshes the balance through the [card routes](backend/src/routes/customer.js).

The root holds shared npm files, the Windows launcher and Vercel entry points. The deployment build generates the root `public/` folder. Edit the originals under `frontend/`.

## Check and share

- **Verify changes.** Run `npm run check` and `npm test`. With the server running, use `npm run smoke` in a second terminal.
- **Share the project.** Run `npm run share` to create `Phirse-Source.zip`. It includes both folders, this README, the lockfile and example settings. The illustrated guide is included only if `backend/docs/Phirse-Guide.pdf` is present locally. Review its screenshots before sharing. Keep `backend/.env` and `backend/data/` private. Your friend should create their own local access.
- **Upgrade an older copy.** Stop the server and back up data and secrets. If they remain at the root, move `data/` to `backend/data/` and `.env` to `backend/.env`. Never overwrite an existing installation.

See [Deployment](backend/docs/DEPLOY.md) for PostgreSQL and hosted configuration, [Operations](backend/docs/OPERATIONS.md) for maintenance and [Business handoff](backend/docs/SELLING.md) for launching a customer program.
