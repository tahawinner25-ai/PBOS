# Stripe: live setup

PBOS talks to Stripe with plain REST calls (no SDK). Plans: Free, Pro (price steps down every 3 paid months) and Max (fixed price). PBOS creates its own product and prices by lookup key the first time someone checks out, so you do not create them by hand.

## What is configured in the live account
- **Webhook** `https://pbos-app-green.vercel.app/api/webhooks/stripe`, events: `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`. The route checks the signature on the raw body, so a wrong `STRIPE_WEBHOOK_SECRET` makes every delivery fail with 400.
- **Customer portal** (default configuration): update payment method, invoice history, update name and email, cancel at the end of the period (with a reason). Plan switching inside the portal is off on purpose: upgrades go through PBOS Billing so the price steps stay right.

## Vercel variables (Production)
| Variable | Value |
|---|---|
| `STRIPE_SECRET_KEY` (or `STRIPE_SECRET`) | the **live** secret key `sk_live_…` (or a restricted key: Customers, Checkout Sessions, Customer portal, Products, Prices, Subscriptions, Invoices: write) |
| `STRIPE_WEBHOOK_SECRET` | the signing secret of the live webhook: Stripe, Developers, Webhooks, the endpoint, Signing secret, Reveal |

Change both together, then redeploy. If only one is live, checkout or syncing will fail.

## Test the live flow
1. Subscribe once on `/billing` with a real card (you can refund and cancel yourself in Stripe right after), or use Stripe's test mode with test keys and a test webhook instead.
2. In Stripe, the webhook's Event deliveries should show `200`. In PBOS, Billing shows your plan within a minute.
3. Cancel from "Manage billing or cancel": Billing shows "Cancelled. It stays active until …". `/founder` counts it in churn after the period ends.
4. A failed renewal (decline the card in the portal) shows "Your last payment did not go through" with an Update payment method button.

## Also in the Stripe dashboard
- Settings, Customer emails: successful and failed payment emails on, so receipts go out.
- Settings, Billing, Subscriptions and emails: smart retries on; "cancel the subscription if all retries fail".
- Settings, Business: public business name, support email and links to `/terms` and `/privacy` (shown at checkout and in the portal).
