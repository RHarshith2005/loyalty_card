# Frontend

The frontend uses HTML, CSS and browser JavaScript modules. Express renders the pages in [views](views) and serves files from [public](public) at the site root. For example, `public/js/card.js` is requested as `/js/card.js`.

## Pages and interactions

| Screen | HTML template | JavaScript |
| --- | --- | --- |
| Homepage | [home](views/home.html) | [home](public/js/home.js) |
| Owner and provider sign-in | [Google sign-in](views/firebase.html) | [Firebase client](public/js/firebase-login.js) |
| Provider HQ and owner workspace | [admin](views/admin.html) | [admin](public/js/admin.js), [studio](public/js/studio.js) |
| Public business list | [directory](views/businesses.html), [listing](views/business.html) | Rendered on the server |
| Customer join and active card | [landing](views/landing.html), [card](views/card.html) | [customer](public/js/customer.js), [renderer](public/js/card.js) |
| Cashier PIN and scanner | [staff](views/staff.html), [scanner](views/scanner.html) | [unlock](public/js/unlock.js), [staff](public/js/staff.js) |
| Privacy, terms and link previews | [privacy](views/privacy.html), [terms](views/terms.html), [preview](views/preview.html) | Rendered on the server |

## Dashboard modules

- [Business reports](public/js/dashboard/business-reports.js) renders the HQ portfolio, analytics, subscriptions and customer rows.
- [Billing](public/js/billing.js) shows plans and payment history. [Payment receipts](public/js/dashboard/payment-receipts.js) downloads a PDF using the signed-in portal.
- [Review dashboard](public/js/reviews/review-dashboard.js) manages links and counters. [Review poster](public/js/reviews/review-poster.js) draws printable artwork. [Card review](public/js/reviews/card-review.js) provides the optional customer prompt. The browser and server use the same [direct link validator](public/js/reviews/review-link.js).

## Design and assets

- [CSS](public/css) contains the shared card styles and separate home, admin and staff styles.
- [Theme helpers](public/js/theme.js) supply the same colours and stamp symbols to the browser and backend Wallet renderer. Keep this module free of browser-only and server-only imports.
- [Localization](public/js/localize.js), [motion](public/js/motion.js) and [offline QR](public/js/offline.js) handle customer preferences. [The service worker](public/qr-worker.js) stays at the web root for its URL scope.
- [Scripts](scripts) contain the offline preview generator, Wallet button check and static asset build. Run `npm run preview` at the project root to regenerate the offline demo.

Only public files belong in `public/`. Templates can contain placeholders that the [backend routes](../backend/src/routes) fill at request time. Never put credentials or database files in this folder.
