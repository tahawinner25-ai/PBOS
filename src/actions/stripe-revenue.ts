'use server';

import { revalidatePath } from 'next/cache';
import { fail, ok, withCreator } from '@/lib/action-helpers';
import { disconnectStripe } from '@/lib/server/stripe-revenue';
import { rateLimit } from '@/lib/server/rate-limit';
import type { ActionResult } from '@/lib/types';

const touch = () => ['/connections', '/dashboard'].forEach((p) => revalidatePath(p));

export async function disconnectStripeAction(): Promise<ActionResult> {
  return withCreator(async ({ user, profile }) => {
    if (!rateLimit(`stripe-disconnect:${user.id}`, 10, 60 * 60_000).allowed) return fail('Too many attempts. Try again later.');
    const r = await disconnectStripe(profile.id);
    if (!r.ok) return fail(r.error ?? 'Could not disconnect.');
    touch();
    return ok('Stripe disconnected. The key was deleted and the imported payments were removed. Your manual invoices were not touched.');
  });
}
