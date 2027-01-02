import type { Metadata } from 'next';
import Link from 'next/link';
import { CalendarPlus, Mail } from 'lucide-react';
import { createDeal, createDealFromInquiry, deleteDeal, moveDeal, setInquiryStatus } from '@/actions/deals';
import { ActionButton } from '@/components/action-button';
import { ActionForm } from '@/components/action-form';
import { EmptyState } from '@/components/empty-state';
import { PageHeader, Section } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { requireCreator } from '@/lib/auth';
import { DEAL_STAGES, DEFAULT_CURRENCY, type DealStage } from '@/lib/constants';
import { formatDate } from '@/lib/format';
import type { Deal, Inquiry } from '@/lib/types';

export const metadata: Metadata = { title: 'Sponsors' };

const STAGE_LABEL: Record<DealStage, string> = { prospecting: 'To pitch', negotiating: 'Talking', contracted: 'Agreed', delivery: 'Making it', paid: 'Done' };

/** A note for the agent's message box. The creator reads it and presses send; nothing goes out from here. */
const ask = (text: string) => `/agent?ask=${encodeURIComponent(text)}`;
const pitch = (d: Deal) => ask(d.stage === 'prospecting'
  ? `Write a short sponsor pitch email to ${d.brand} (sponsor record ${d.id}) based on my profile and what works in my posts, and queue it for my approval.`
  : `Write a short, friendly follow-up email to ${d.brand} (sponsor record ${d.id}) and queue it for my approval.`);
const remind = (d: Deal) => ask(`Add the deadline for ${d.brand} (sponsor record ${d.id}) to my Google Calendar${d.expected_close_date ? ` on ${d.expected_close_date}` : ''}. Queue it for my approval.`);

export default async function SponsorsPage() {
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { supabase, profile } = ctx;
  const [dealsRes, inquiriesRes] = await Promise.all([
    supabase.from('deals').select('*').eq('creator_id', profile.id).order('created_at', { ascending: false }).limit(200),
    supabase.from('inquiries').select('*').eq('creator_id', profile.id).in('status', ['new', 'read']).order('created_at', { ascending: false }).limit(20),
  ]);
  if (dealsRes.error) throw new Error(`sponsors: ${dealsRes.error.message}`);
  if (inquiriesRes.error) throw new Error(`sponsor inquiries: ${inquiriesRes.error.message}`);
  const deals = (dealsRes.data ?? []) as Deal[];
  const inquiries = (inquiriesRes.data ?? []) as Inquiry[];
  const currency = profile.rate_card?.[0]?.currency || DEFAULT_CURRENCY;

  return (
    <>
      <PageHeader
        title="Sponsors"
        description="Every brand you are talking to, and the next step for each. Your agent drafts the emails and calendar entries; nothing goes out until you approve it."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href={ask('Find 5 brands that sponsor creators in my niche, using a web search, and add the best ones to my sponsors as “to pitch”.')}>Find sponsors with the agent</Link></Button>
            <Button asChild variant="outline"><Link href="/preview/media-kit">Your media kit</Link></Button>
          </div>
        }
      />

      {deals.length === 0 ? (
        <EmptyState title="No sponsors yet">Add a brand below, or let the agent look for brands that sponsor creators like you.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {DEAL_STAGES.map((stage, i) => {
            const mine = deals.filter((d) => d.stage === stage);
            const next = DEAL_STAGES[i + 1];
            return (
              <section key={stage} aria-label={STAGE_LABEL[stage]} className="rounded-xl border border-border bg-card/50 p-2.5">
                <h2 className="flex items-center justify-between px-1 text-sm font-semibold">{STAGE_LABEL[stage]}<Badge variant="outline">{mine.length}</Badge></h2>
                <ul className="mt-2 space-y-2">
                  {mine.map((d) => (
                    <li key={d.id} className="lift rounded-lg border border-border bg-card p-3">
                      <p className="break-words font-medium">{d.brand}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {[d.contact_name, d.value !== null ? `${d.value} ${currency}` : null, d.expected_close_date ? `due ${formatDate(d.expected_close_date)}` : null].filter(Boolean).join(' · ') || 'No details yet'}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Button asChild size="sm" variant="outline"><Link href={pitch(d)}><Mail aria-hidden="true" />{d.stage === 'prospecting' ? 'Pitch' : 'Follow up'}</Link></Button>
                        <Button asChild size="sm" variant="ghost"><Link href={remind(d)} aria-label={`Add ${d.brand} deadline to calendar`}><CalendarPlus aria-hidden="true" />Remind</Link></Button>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {next ? <ActionButton size="sm" variant="ghost" action={moveDeal.bind(null, d.id, next)} pendingLabel="Moving…">Move to {STAGE_LABEL[next]}</ActionButton> : null}
                        <ActionButton size="sm" variant="ghost" className="text-destructive" action={deleteDeal.bind(null, d.id)} confirm={`Delete ${d.brand}?`} pendingLabel="Deleting…">Delete</ActionButton>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <Section id="add" title="Add a sponsor" className="mt-10">
        <ActionForm action={createDeal} resetOnSuccess className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input type="hidden" name="stage" value="prospecting" />
          <div><Label htmlFor="s-brand">Brand</Label><Input id="s-brand" name="brand" required maxLength={120} /></div>
          <div><Label htmlFor="s-email">Contact email</Label><Input id="s-email" name="contact_email" type="email" maxLength={200} /></div>
          <div><Label htmlFor="s-value">Fee ({currency})</Label><Input id="s-value" name="value" type="number" min={0} step="any" /></div>
          <div><Label htmlFor="s-date">Deadline</Label><Input id="s-date" name="expected_close_date" type="date" /></div>
          <div className="flex items-end"><Button type="submit" className="w-full">Add</Button></div>
        </ActionForm>
      </Section>

      {inquiries.length > 0 ? (
        <Section id="inquiries" title="Brands that wrote to you" className="mt-10">
          <ul className="ledger">
            {inquiries.map((q) => (
              <li key={q.id} className="space-y-2 py-4">
                <p className="font-medium">{q.company || q.name} <span className="text-sm font-normal text-muted-foreground">{q.email} · {formatDate(q.created_at)}</span></p>
                <p className="max-w-2xl whitespace-pre-wrap break-words text-sm text-muted-foreground">{q.message}</p>
                <div className="flex flex-wrap gap-2">
                  <ActionButton size="sm" action={createDealFromInquiry.bind(null, q.id)} pendingLabel="Adding…">Add as sponsor</ActionButton>
                  <ActionButton size="sm" variant="ghost" action={setInquiryStatus.bind(null, q.id, 'archived')} pendingLabel="Archiving…">Archive</ActionButton>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
