# Backend

Start with [server.js](src/server.js). It creates the Express app and connects the route modules. [config.js](src/config.js) loads environment settings. [paths.js](src/paths.js) locates the frontend and private data independently of the working directory.

## Source map

| Folder | Responsibility |
| --- | --- |
| [src/routes](src/routes) | HTTP endpoints, including HQ, business setup, card enrollment, scanning and Wallet downloads |
| [src/auth](src/auth) | Provider, owner and staff access, sessions, signed tokens, Firebase Google sign-in and request limits |
| [src/loyalty](src/loyalty) | Plans, billing periods, invitations, deadlines and expired balances |
| [src/reviews](src/reviews) | Review settings, public redirects and counters for each business |
| [src/billing](src/billing) | Subscription dates, revenue totals and PDF receipts |
| [src/database](src/database) | SQLite and PostgreSQL connections, schema upgrades and Supabase cutover checks |
| [src/wallet](src/wallet) | Google Wallet, Apple passes, push updates and artwork |
| [migrations](migrations) | SQL for existing private Supabase installations |
| [scripts](scripts) | Setup, diagnostics, local launch, packaging and deployment checks |
| [tests](tests) | HTTP, database, authentication, checkout, Wallet and deployment regression tests |
| [docs](docs) | Operations, release notes, deployment and business handoff |

## Trace a stamp

The cashier's [scanner](../frontend/public/js/staff.js) sends a card token to `POST /api/stamp`. [checkout-and-stamps.js](src/routes/checkout-and-stamps.js) validates the staff session and loads the card under a transaction. The transition checks the business, reward state, minimum purchase and cooldown. The transaction updates the card and stamp log and queues Wallet work. [customer-cards.js](src/routes/customer-cards.js) provides the balance shown by the [web card](../frontend/public/js/customer.js).

## Configuration

Run commands from the **project root**. A new developer can use SQLite and web cards with no hosted credentials. To override defaults, copy [.env.example](.env.example) to `.env` inside this backend folder. Keep `.env` and the generated `data/` directory private. The latter contains the database, local signing keys, provider setup and backups.

Use [the deployment guide](docs/DEPLOY.md) before enabling production settings. A new database and an existing private Supabase installation use different setup procedures.
