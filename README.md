# Phirse · Digital loyalty cards and Google Reviews

Phirse lets one provider run loyalty programs for many businesses. Each café, salon or shop gets its own branded card, reward rules, customer link and staff scanner. A customer scans a QR code, collects stamps and redeems a reward without entering a phone number or installing an app.

**Start here** · [Firebase and security checklist](backend/docs/Security.md) · [Page map](#page-map) · [Local setup](#local-setup) · [Try a checkout](#try-a-checkout) · [Code map](#code-map)

**Just want a preview?** Open [frontend/public/demo.html](frontend/public/demo.html) in a browser from the downloaded folder. Select **Add a stamp** eight times, redeem the reward, then try **Reset**. This practice card runs offline and saves no visits.

## Set up Google Reviews

1. In the correct location’s Google Business Profile, select **Read reviews → Get more reviews → Copy link**. Keep the Maps directions field separate.
2. Open a business in **HQ → Google Reviews**, or choose services in the first step of **Add business**. Existing cafés start with loyalty only. Choose **Loyalty + Google Reviews** to keep stamping, or **Google Reviews only** to stop new cards and stamps. Existing cards and earned rewards remain accessible.
3. Paste the link, check the Google listing, and save. An invited owner can then update their own link in **Google Reviews**. HQ controls the service selection. Billing terms remain separate.
4. Download the poster or the QR alone. For contactless stands, write the **NFC link** as a URL on a physical tag. Test it before enabling “Tap or scan” on the printed poster. Always keep the QR visible.
5. Test a scan and a tap without posting a review. Refresh the dashboard to see all-time opens. Repeat visits count. Phirse receives no submitted reviews, star ratings or proof of completion.

The physical links use `/review/<café>/qr` and `/review/<café>/nfc`. The web card uses `/review/<café>/card`. They follow the saved Google destination. Do not print the private card or staff QR. Manual holds disable review redirects. Changing a review link does not reissue passes or award stamps.

## Café pilot

**Phirse · Give regulars a reason to come back.** Keep the café name and reward prominent on its customer card. Use the [return-loop symbol](frontend/public/phirse.svg) and [wordmark](frontend/public/wordmark.svg) on provider materials.

1. Open the [offline practice card](frontend/public/demo.html) in a browser. Select **Jump to 7 of 8 stamps**, **Add a stamp**, **Redeem reward** and **Reset**. The Wallet preview is simulated. The live site intentionally blocks the demo route.
2. Agree on a reward, rules and dates with the café. Check the [current offer](backend/src/loyalty/plans.js) before quoting. Set [public contact links](backend/docs/DEPLOY.md#public-contact-links) separately from sign-in.
3. Follow the [owner and cashier handoff](backend/docs/SELLING.md). Print the café's public join code only. Noor Cafe is the example tenant. Give a new business its own permanent ID.
4. Count a pilot as started only after the owner has accepted the invite, staff have signed in, and an approved first purchase has been verified.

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
npm run hq  # First installation only
npm run firebase:setup  # First Firebase setup only
npm start
```

Run `npm run hq` **once on a new installation** for the authenticator and recovery codes. Scan `backend/data/provider/authenticator.png`, store the codes from `private.txt` securely and keep the entire folder private. Keep an existing authenticator setup intact.

On later runs, use `npm start` or double-click `Open-Phirse-HQ.cmd` on Windows. If PowerShell blocks `npm`, use `npm.cmd`. The links below use the default port **3000**. If your terminal reports a different port, use that port consistently in both tabs. Settings live in [backend/.env.example](backend/.env.example) and can be overridden in `backend/.env`.

## Google sign-in with Firebase

Firebase Google sign-in is the only login for `/hq` and `/admin`. Both portals stay locked if Firebase is missing. Supabase hosts PostgreSQL. Customers can join anonymously and cashiers use a PIN. Start with `npm run firebase:setup` and follow the [setup and release checklist](backend/docs/Security.md). The provider needs an approved Google account and a second factor.

## Try a checkout

Use two tabs on the same computer with the server running and a fresh local SQLite database. The sample café offers **free bun maska after 8 stamps**.

1. **Customer** · Open [Noor Cafe’s web card](http://localhost:3000/s/noor-cafe?web=1). A new card shows **0 / 8**.
2. **Cashier** · In another tab, open the [Noor Cafe scanner](http://localhost:3000/staff/noor-cafe/scan). Enter `4321` and select the arrow. This PIN works only for the seeded local sample.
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

For a practice run, visit [the Noor Cafe studio](http://localhost:3000/qr-studio) on your development server's port. To make a standalone editor, run `node frontend/scripts/qr-offline.js` from the project root and open `Phirse-Visual-Studio.html`. The offline sample uses example.com. Choose **Custom link** and enter the actual destination before sharing a code.

## Code map

| To work on… | Start with |
| --- | --- |
| Pages and browser interactions | [Frontend overview](frontend/README.md) · [HTML templates](frontend/views) · [CSS](frontend/public/css) · [JavaScript](frontend/public/js) |
| Google Reviews | [Dashboard and poster](frontend/public/js/reviews) · [Settings and redirects](backend/src/reviews) · [Poster styles](frontend/public/css/google-reviews.css) |
| Subscriptions | [Billing dashboard](frontend/public/js/billing.js) · [Billing periods and receipts](backend/src/billing) |
| Card appearance | [Card renderer](frontend/public/js/card.js) · [Shared themes](frontend/public/js/theme.js) · [Styles](frontend/public/css/style.css) |
| Business setup and pricing | [Studio template](frontend/views/admin.html) · [Wizard](frontend/public/js/admin.js) · [Save route](backend/src/routes/business-dashboard.js) · [Plans](backend/src/loyalty/plans.js) |
| Access, data and Wallet passes | [Backend overview](backend/README.md) · [Express entry point](backend/src/server.js) · [Authentication](backend/src/auth) · [Schema](backend/src/database/schema.js) · [Wallet](backend/src/wallet) |

**Trace a stamp.** The [scanner](frontend/public/js/staff.js) calls `POST /api/stamp`. The [checkout route](backend/src/routes/checkout-and-stamps.js) verifies the staff session, business and [reward rules](backend/src/loyalty/program.js), then updates the card and visit log together. The [customer page](frontend/public/js/customer.js) refreshes the balance through the [card routes](backend/src/routes/customer-cards.js).

The root holds shared npm files, the Windows launcher and Vercel entry points. The deployment build generates the root `public/` folder. Edit the originals under `frontend/`.

## Check and share

- **Verify changes.** Run `npm run check` and `npm test`. With the server running, use `npm run smoke` in a second terminal.
- **Share the project.** Run `npm run share` to create `Phirse-Source.zip`. It includes both folders, this README, the lockfile and example settings. The illustrated guide is included only if `backend/docs/Phirse-Guide.pdf` is present locally. Review its screenshots before sharing. Keep `backend/.env` and `backend/data/` private. Your friend should create their own local access.
- **Upgrade an older copy.** Stop the server and back up data and secrets. If they remain at the root, move `data/` to `backend/data/` and `.env` to `backend/.env`. Never overwrite an existing installation.

See [Deployment](backend/docs/DEPLOY.md) for PostgreSQL and hosted configuration, [Operations](backend/docs/OPERATIONS.md) for maintenance and [Business handoff](backend/docs/SELLING.md) for launching a customer program.
