import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/legal';
import { PublicShell } from '@/components/public-shell';
import { contactEmail } from '@/lib/env';

export const metadata: Metadata = {
  title: 'Refunds and cancelling',
  description: 'How to cancel a PBOS paid plan and when a payment is refunded.',
  alternates: { canonical: '/refunds' },
};

// The same promise as "Cancelling and refunds" in the terms. Change both together.
export default function RefundsPage() {
  const email = contactEmail();
  return (
    <PublicShell>
      <LegalPage title="Refunds and cancelling">
        <section>
          <h2>Cancelling</h2>
          <p>You can cancel at any time from the billing portal on the Billing page. You keep your paid plan until the end of the period you have already paid for, and you are not charged again.</p>
        </section>
        <section>
          <h2>Refunds</h2>
          <p>Fees for a period that has started are not refunded, except where the law requires it or where we agree to it.</p>
          <p>If something went wrong with a charge, for example a duplicate payment or a charge after you cancelled, {email ? <>write to <a href={`mailto:${email}`}>{email}</a></> : 'contact us'} and we will put it right.</p>
        </section>
        <section>
          <h2>Receipts</h2>
          <p>Receipts and invoices are in the billing portal. The full conditions are in the <Link href="/terms">terms</Link>.</p>
        </section>
      </LegalPage>
    </PublicShell>
  );
}
