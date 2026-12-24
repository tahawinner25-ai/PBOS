'use client';

import { useMemo, useState } from 'react';
import { CopyButton } from '@/components/copy-button';
import { Section } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { resolveSource } from '@/lib/agent/sources';
import type { AgentData } from '@/lib/agent/types';
import { DEAL_STAGES, type DealStage } from '@/lib/constants';
import { sandboxApply, sandboxView, type SandboxAction } from '@/lib/demo-sandbox';
import { formatMoney } from '@/lib/format';
import { daysOverdue, effectiveStatus } from '@/lib/revenue';

/** Change the sample records and watch the findings update. Kept in the browser only. */
export function DemoSandbox({ initial, nowISO }: { initial: AgentData; nowISO: string }) {
  const now = useMemo(() => new Date(nowISO), [nowISO]);
  const [data, setData] = useState(initial);
  const [ignored, setIgnored] = useState<ReadonlySet<string>>(new Set());
  const [hook, setHook] = useState('');
  const [views, setViews] = useState<Record<string, string>>({});
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [said, setSaid] = useState('');
  const view = useMemo(() => sandboxView(data, ignored, now), [data, ignored, now]);

  const run = (action: SandboxAction, message: string) => {
    const next = sandboxApply(data, action, now);
    setData(next);
    const left = sandboxView(next, ignored, now).flags.length;
    setSaid(`${message} PBOS checked again: ${left} ${left === 1 ? 'finding' : 'findings'}.`);
  };
  const reset = () => { setData(initial); setIgnored(new Set()); setEdited({}); setViews({}); setSaid('Sample records reset.'); };

  const unpaid = data.revenue.filter((e) => e.status !== 'paid');
  const openDeals = data.deals.filter((d) => d.stage !== 'paid');
  const unmeasured = data.posts.filter((p) => p.views === null);
  const rough = data.ideas.filter((i) => i.status === 'idea' || i.status === 'scheduled');
  const dealName = (id: string | null) => data.deals.find((d) => d.id === id)?.brand ?? 'No linked deal';
  const draftText = view.draft ? edited[view.draft.key] ?? view.draft.body : '';
  const row = 'flex flex-wrap items-center gap-3 py-3 text-sm';

  return (
    <>
      <Section title="What PBOS found" description="Change a record below and this list updates. These are the same rules a real workspace uses.">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm text-muted-foreground">{said || `${view.flags.length} findings right now.`}</p>
          <Button size="sm" variant="ghost" onClick={reset}>Reset sample</Button>
        </div>
        {view.flags.length === 0 ? <p className="text-sm">All clear. Nothing needs you in the sample records.</p> : (
          <ul className="ledger" aria-label="Findings">
            {view.flags.map((f) => <li key={f.key} className="flex flex-wrap items-start gap-3 py-3 text-sm"><Badge variant="outline">{f.pillar}</Badge><span className="min-w-0 flex-1 leading-relaxed">{f.message}</span></li>)}
          </ul>
        )}
        {view.top.length > 0 ? (
          <>
            <h3 className="mb-1 mt-8 text-base">Do next</h3>
            <ol className="ledger">
              {view.top.map((c) => (
                <li key={c.key} className="space-y-2 py-4">
                  <p className="font-serif text-lg leading-snug">{c.action}</p>
                  <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Why: </span>{c.reason}</p>
                  <p className="text-xs text-muted-foreground">From: {c.source_record_ids.map((id) => resolveSource(id, data).label).join(' · ')}</p>
                  <Button size="sm" variant="ghost" onClick={() => setIgnored(new Set(ignored).add(c.key))}>Ignore this</Button>
                </li>
              ))}
            </ol>
          </>
        ) : null}
      </Section>

      <Section title="Try it: change the records" description="Everything here stays in this tab and disappears when you leave the page.">
        <h3 className="text-base">Invoices</h3>
        <ul className="ledger mb-6">
          {unpaid.length === 0 ? <li className={row}>Every sample invoice is paid.</li> : unpaid.map((e) => (
            <li key={e.id} className={row}>
              <span className="min-w-0 flex-1">{dealName(e.deal_id)} · {formatMoney(Number(e.amount), e.currency)}{effectiveStatus(e, now) === 'overdue' ? ` · ${daysOverdue(e, now)} days late` : ''}</span>
              <Button size="sm" onClick={() => run({ type: 'mark_paid', id: e.id }, `Marked ${dealName(e.deal_id)} paid.`)}>Mark paid</Button>
            </li>
          ))}
        </ul>

        <h3 className="text-base">Deals</h3>
        <ul className="ledger mb-6">
          {openDeals.map((d) => (
            <li key={d.id} className={row}>
              <span className="min-w-0 flex-1">{d.brand}</span>
              <label className="flex items-center gap-2"><span className="sr-only">Stage for {d.brand}</span>
                <Select value={d.stage} onChange={(e) => run({ type: 'move_deal', id: d.id, stage: e.target.value as DealStage }, `Moved ${d.brand}.`)}>
                  {DEAL_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </Select>
              </label>
            </li>
          ))}
        </ul>

        <h3 className="text-base">Posts without numbers</h3>
        <ul className="ledger mb-6">
          {unmeasured.length === 0 ? <li className={row}>Every sample post has numbers.</li> : unmeasured.map((p) => (
            <li key={p.id} className={row}>
              <form className="flex w-full flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); const n = Number(views[p.id]); if (views[p.id]?.trim()) run({ type: 'log_views', id: p.id, views: n }, 'Views saved.'); }}>
                <label htmlFor={`views-${p.id}`} className="min-w-0 flex-1">{p.platform} {p.format}: views</label>
                <Input id={`views-${p.id}`} className="w-32" type="number" min={0} step={1} inputMode="numeric" value={views[p.id] ?? ''} onChange={(e) => setViews({ ...views, [p.id]: e.target.value })} required />
                <Button size="sm" type="submit">Save</Button>
              </form>
            </li>
          ))}
        </ul>

        <h3 className="text-base">Ideas</h3>
        <form className="my-2 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (!hook.trim()) return; run({ type: 'add_idea', hook }, 'Idea added.'); setHook(''); }}>
          <label htmlFor="demo-idea" className="sr-only">New idea</label>
          <Input id="demo-idea" className="min-w-0 flex-1" maxLength={140} placeholder="Type an idea of your own" value={hook} onChange={(e) => setHook(e.target.value)} />
          <Button size="sm" type="submit">Add idea</Button>
        </form>
        <ul className="ledger">
          {rough.map((i) => (
            <li key={i.id} className={row}>
              <span className="min-w-0 flex-1">{i.hook}</span>
              <Badge variant="secondary">{i.status}</Badge>
              <Button size="sm" variant="ghost" onClick={() => run({ type: 'script_idea', id: i.id }, 'Idea moved to scripted.')}>Mark scripted</Button>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Drafted for you" description="Built from a template here. Edit it, copy it, send it yourself: PBOS never sends it.">
        {view.draft ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">{view.draft.subject}</p>
            <label htmlFor="demo-draft" className="sr-only">Draft message</label>
            <Textarea id="demo-draft" rows={9} value={draftText} onChange={(e) => setEdited({ ...edited, [view.draft!.key]: e.target.value })} />
            <CopyButton text={`Subject: ${view.draft.subject ?? ''}\n\n${draftText}`} label="Copy draft" />
          </div>
        ) : <p className="text-sm text-muted-foreground">No draft is needed for the records as they are now.</p>}
      </Section>
    </>
  );
}
