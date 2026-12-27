# Phirse · Digital loyalty cards

Phirse lets a business issue a loyalty card by QR code. Customers collect stamps and redeem rewards without entering a phone number. The provider manages multiple businesses in HQ.

## Start locally

Install Node.js 24.x. Run these commands in the folder containing this README and `package.json`. Both parts of the app run through one Express server.

```sh
npm ci
npm run hq
npm start
```

Run `npm run hq` only once on a **new** installation. It creates your own provider password and recovery codes in `backend/data/provider/private.txt`. Scan `backend/data/provider/authenticator.png` with your authenticator app. Keep both files private. If the project already has provider access, just run `npm start`.

Open [Provider HQ](http://127.0.0.1:3000/hq) on a fresh installation. If you have a custom port, use the address in `backend/.env`. On Windows you can also double-click `Open-Phirse-HQ.cmd` after setup. On PowerShell, use `npm.cmd` if the shell blocks `npm`.

For a quick look without Node or an account, open [the offline demo](frontend/public/demo.html). Its stamps are simulated.

## Find the code

| Folder | What belongs here |
| --- | --- |
| [frontend](frontend/README.md) | Pages, design, browser interactions, offline demo and assets |
| [backend](backend/README.md) | Express routes, access control, loyalty rules, storage, Wallet integrations and tests |

Shared npm configuration, the Windows launcher and the Vercel entry point stay at the project root. Edit source files in the two folders. The root `public/` folder is generated only during a deployment build.

## Follow a customer visit

1. **Provider** opens [HQ](http://127.0.0.1:3000/hq), creates a business, selects a card design and publishes. This produces a permanent customer link, a scanner link and an owner invitation.
2. **Owner** claims the private invitation at [the owner studio](http://127.0.0.1:3000/admin). Each owner manages their own business.
3. **Customer** opens [the sample join page](http://127.0.0.1:3000/s/noor-cafe) and keeps their card. The URL segment `noor-cafe` identifies the business.
4. **Cashier** opens [the sample scanner](http://127.0.0.1:3000/staff/noor-cafe/scan). The seeded local demo PIN is `4321`. Scan the card or enter its checkout code.
5. **Server** checks the cashier, business and reward rules, records the stamp and updates the web card.

## Make a change

| Task | Start here |
| --- | --- |
| Change card layout or colours | [Card renderer](frontend/public/js/card.js), [theme](frontend/public/js/theme.js) and [styles](frontend/public/css/style.css) |
| Edit onboarding | [Studio page](frontend/views/admin.html), [browser logic](frontend/public/js/admin.js) and [save route](backend/src/routes/admin.js) |
| Change stamp or redemption behaviour | [Checkout route](backend/src/routes/api.js) and [program rules](backend/src/loyalty/program.js) |
| Change pricing defaults | [Plans](backend/src/loyalty/plans.js) |
| Inspect database tables | [Schema](backend/src/database/schema.js) |
| Test the changes | Run `npm run check` and `npm test`. With the app running, use `npm run smoke` in another terminal. |

## Share a clean copy

Run `npm run share` to package the source, lockfile and example settings in `Phirse-Source.zip`. Send that archive only. The working folder contains private configuration, provider access and customer data. Each recipient creates their own local database and provider credentials. A local QR points to your computer's loopback address. Use a public HTTPS origin for real phones.

For an existing installation using the old structure, stop the server and back up the database and secrets first. If they are still at the root, move the entire private `data/` folder to `backend/data/` and `.env` to `backend/.env` before starting. Never overwrite an existing installation.

See [operations](backend/docs/OPERATIONS.md), [deployment](backend/docs/DEPLOY.md) and [business handoff](backend/docs/SELLING.md).
