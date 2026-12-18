# Launch checklist: where each item stands

Status: **Done** (in the code, tested), **You** (a setting only the owner can change), **Partly** (code done, one step left).

| Item | Status | Where / what to do |
|---|---|---|
| Stripe webhooks | Done | `/api/webhooks/stripe` verifies the signature; handles checkout, `invoice.paid`, `invoice.payment_failed`, subscription created/updated/deleted. |
| Failed payments | Done | A failed renewal syncs the subscription to `past_due`; Billing shows "Your last payment did not go through" with an Update payment method button (Stripe portal). Stripe retries by itself. |
| Receipts | You | Stripe Dashboard, Settings, Customer emails: turn on "Successful payments" (and "Failed payments"). Receipts and invoices are also in the billing portal. |
| Refund policy | Partly | Draft added to the Terms ("Cancelling and refunds"). **Owner decision:** confirm the policy (current draft: cancel any time, no refund for a started period unless the law requires it or a charge went wrong) and have it reviewed (`docs/LEGAL-REVIEW.md`). |
| Password reset | Done by Clerk | Built into Clerk sign-in. Check it is on in the Clerk dashboard. |
| Verify emails | You | Clerk dashboard, User & Authentication, Email: require verification at sign-up. |
| Account deletion | Done | Settings, Danger zone (`src/actions/account.ts`), plus `/data-deletion`. |
| Track churn | Done | `/founder` shows "Churn (30 days)": subscriptions that ended in 30 days over (still paying + ended). |
| Analytics | Done | PostHog (`NEXT_PUBLIC_POSTHOG_KEY`), server events for subscription started/cancelled and payment failed. |
| Billing alerts | You | Stripe: Settings, Notifications: failed payments, disputes. Vercel: Settings, Billing, set a spend limit and email alerts. AI providers (APInex, OpenAI, Muapi): set a low-balance alert in each dashboard. Inside PBOS the shared AI budget and per-plan limits already cap spend. |
| Back up the database | Partly | `scripts/backup-db.sh` and the restore test are in `docs/OPERATIONS.md`. Run it weekly (or upgrade Supabase to a plan with daily backups) and do the restore test once. |
| Rate limiting | Done | Per-route limits on every public route and per-plan allowances; checked by `scripts/security-audit.mjs`. |
| Check auth properly | Done | Every route is authenticated, signed (webhooks) or on an explicit reviewed allow-list; row-level security and column grants in the database. |
| Terms of service | Done | `/terms` (price and refund sections now match the plans). Legal review still recommended. |
| Privacy policy | Done | `/privacy`, `/cookies`, `/data-deletion`. |
| Monitor uptime | Done | `/api/health` and `.github/workflows/uptime.yml`; add the `PBOS_URL` secret. |
| Track errors | Done, needs a DSN | Server and browser crashes are reported to any Sentry-compatible endpoint. Create a free Sentry project, copy its DSN into `SENTRY_DSN` in Vercel (Production), redeploy. Nothing is sent without it. Only the scrubbed error text, route path, release and environment are sent. |
| Support email | You | Set `NEXT_PUBLIC_CONTACT_EMAIL` in Vercel; it is shown in the legal pages and footer. |
| Test onboarding | Partly | `e2e/tests/smoke.spec.ts` covers the public flow. Do one real sign-up on a phone and tell me what is confusing. |
| Write the README | Done | `README.md` and `docs/`. |
