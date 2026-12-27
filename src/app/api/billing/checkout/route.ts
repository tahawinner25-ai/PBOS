import { getCreatorContext } from '@/lib/auth';
import { priceIdForMax, priceIdForStep, stripe, stripeConfigured, StripeError } from '@/lib/server/stripe';
import { json, readJsonObject, sameOrigin } from '@/lib/server/http';
import { sharedRateLimit } from '@/lib/server/rate-limit';
import { isActiveStatus } from '@/lib/billing';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Starts a Stripe Checkout for PBOS Pro (first price) or PBOS Max ($50). Body: {"plan":"pro"|"max"}, default pro. Card details are typed on Stripe's page, never on ours. */
export async function POST(request: Request) {
  const ctx = await getCreatorContext();
  if (!ctx) return json({ error: 'unauthorized' }, 401);
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  if (!(await sharedRateLimit(`billing-checkout:${ctx.user.id}`, 6, 10 * 60_000)).allowed) return json({ error: 'rate_limited', message: 'Too many tries. Wait a few minutes.' }, 429);
  if (!stripeConfigured()) return json({ error: 'not_configured', message: 'Payments are not switched on for this deployment yet.' }, 503);

  const asked = await readJsonObject(request, 200).catch(() => null);
  const plan = asked && asked.plan === 'max' ? 'max' : 'pro';

  // Read with the server key: the signed-in role may not read stripe_customer_id, and a failed read here must never let a second subscription through.
  const admin = createAdminClient();
  if (!admin) return json({ error: 'not_configured', message: 'Billing storage is not set up yet.' }, 503);
  const existing = await admin.from('subscriptions').select('status, stripe_customer_id').eq('creator_id', ctx.profile.id).maybeSingle();
  if (existing.error) {
    console.error('[billing] checkout could not read the subscription:', existing.error.code);
    return json({ error: 'failed', message: 'Checkout could not be started. Nothing was charged. Try again in a moment.' }, 503);
  }
  const prior = existing.data as { status: string; stripe_customer_id: string | null } | null;
  if (prior && isActiveStatus(prior.status)) return json({ error: 'already_subscribed', message: 'You already have a PBOS plan. Use Manage billing to change it, or Upgrade to Max on this page.' }, 409);
  // A returning subscriber keeps the same Stripe customer, so their saved card and invoice history stay together.
  const customer = prior?.stripe_customer_id && /^cus_[A-Za-z0-9]+$/.test(prior.stripe_customer_id) ? prior.stripe_customer_id : null;

  const origin = new URL(request.url).origin;
  try {
    const price = plan === 'max' ? await priceIdForMax() : await priceIdForStep(0);
    const session = await stripe<{ url?: string }>('POST', '/checkout/sessions', {
      mode: 'subscription',
      line_items: [{ price, quantity: 1 }],
      ...(customer ? { customer } : {}),
      client_reference_id: ctx.profile.id,
      subscription_data: { metadata: { creator_id: ctx.profile.id, plan } },
      metadata: { creator_id: ctx.profile.id },
      allow_promotion_codes: false,
      success_url: `${origin}/billing?status=success`,
      cancel_url: `${origin}/billing?status=cancelled`,
      // Two quick presses (or two tabs) get the same Checkout page back, so one person cannot pay twice.
    }, `pbos-checkout-${ctx.profile.id}-${plan}-${customer ?? 'new'}-${Math.floor(Date.now() / 600_000)}`);
    if (!session.url) return json({ error: 'failed', message: 'Checkout could not be started. Try again.' }, 502);
    return json({ url: session.url });
  } catch (e) {
    console.error('[billing] checkout failed', e instanceof StripeError ? e.message : 'error');
    return json({ error: 'failed', message: 'Checkout could not be started. Nothing was charged.' }, 502);
  }
}
