# Selling Phirse to cafés

**Come again. It's on us.**

## Show the owner one visit

“Your regular scans once to join. After each purchase your cashier scans their card. You decide how many visits earn a treat. Customers can keep their card without giving you a phone number. Would you try it at one counter for two weeks?”

Use /demo.html for the demonstration. It simulates Wallet, stamps and redemption. Only offer native passes after the café has tested them with live credentials.

## Agree on the offer

The editable starting proposal in backend/src/loyalty/plans.js is ₹999 setup, ₹499 per café per month, 14 days of trial including the signup day and five days of grace. Confirm hosting, staff support and reward costs before quoting. For example, a ₹24 snack given after eight paid visits costs at most ₹3 per qualifying visit if every card completes and redeems. The example prices are unvalidated. Customers join free.

## Handoff

1. At /hq sign in with your provider password and authenticator code. Select **Add café**. Set a permanent link ID such as noor-cafe, add the logo and check both sides of the card. Agree on reward, cooldown and stamp goal. Choose a private six-digit counter PIN, plan and dates. Save.
2. Copy the invitation once and hand it directly to the owner. It expires in 24 hours. Reissuing it terminates existing owner access. The owner sets a password and saves the café ID for future logins at /admin. Existing owners can exchange a legacy key once using **Use my existing owner key**.
3. At **Staff**, create a name and unique six-digit PIN for each cashier. Set up the phone before disabling the shared counter PIN. Disable individual accounts when a cashier leaves.
4. At **Counter setup**, open **Set up the staff phone** and scan the private QR. Add the scanner to the Home Screen, reopen the icon, enter a PIN and allow the camera. Staff get a 12-hour session. Use Sign out at handover. A browser bookmark also works.
5. Print an A6 counter stand or A4 poster with the public join code after domain and name clearance. Customers see /s/cafe-id. Staff use /staff/cafe-id/scan. The permanent link can also go on a URL-compatible NFC tag. Never expose customer QR codes, invite links or PINs on signs.
6. After payment, scan the customer card once. Remove the QR from view. If the camera fails, the customer taps **Get checkout code**. Staff select **Enter code** within 90 seconds. Correct the last stamp within 60 seconds using Undo. Hand over a reward before confirming redemption. An offline QR is usable if previously saved and the cashier has internet.

## Run the trial

Review the 7-day and 30-day summaries with the owner. Repeat cards have at least two valid stamps in that period. Card counts measure browser records, so use receipts to check actual repeat visits. Export CSV for the owner. The activity section shows recent events only.

HQ flags approaching deadlines within three days. Contact the owner directly. Collect UPI or cash outside Phirse, then record the amount, method, paid-through date and a short receipt reference. Do not enter account numbers, payment credentials or card details. A payment leaves a manual pause or archive in place. Use **Use dates** to resume automatic status. Already-earned rewards stay redeemable throughout a pause. There is no automated debit or invoice generation.
