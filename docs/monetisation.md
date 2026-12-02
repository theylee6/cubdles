# Monetisation (switched off for launch)

Cubdles launches completely free. The payment code is kept, isolated and tested, so it can be switched on later without a rewrite.

## What "off" means today

- `NEXT_PUBLIC_MONETISATION_ENABLED` is unset (or anything other than `true`).
- `isMonetisationEnabled()` (`src/lib/monetisation.ts`) returns false, so:
  - `/pricing` shows the free-launch page, `/app/upgrade` redirects to Discover, `startCheckoutAction` refuses.
  - No upgrade buttons, prices or "premium" prompts render anywhere. The Membership card in Settings only appears for an existing Plus member.
  - `/refunds` stays reachable (legal page) but is not linked from the footer or listed in the sitemap.
- The free plan's entitlements (database table `entitlements`) are set to launch values: 100 likes a day, 3 super likes a week, and see-likes, advanced filters, undo, incognito and notes with likes unlimited. Boosts are 0 (not built).

## Switching payments on later

1. **Business decision:** set the free and Plus limits you want. The paid-era values used in tests are in `tests/db/_helpers.sql` (`tests.paywall(true)`).
2. **Entitlements:** write a migration that updates `public.entitlements` for the `free` plan. No code change is needed; features read limits from the database.
3. **Prices:** check `public.plan_prices` rows (amount in paise, currency, interval) and the Razorpay plan ids.
4. **Razorpay (account must be live):** set in Vercel `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (sensitive), `RAZORPAY_WEBHOOK_SECRET` (sensitive), and add the webhook `https://<site>/api/webhooks/razorpay` for subscription and payment events.
5. **Flag:** set `NEXT_PUBLIC_MONETISATION_ENABLED=true` in Vercel and redeploy.
6. **Legal:** have the terms and refunds policy reviewed for paid features; show the GST and business details on the pricing page.
7. **Test:** run `tests/db/11_payments.sql`, the payments unit tests, and a test-mode purchase end to end before taking live money.
