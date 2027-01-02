'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { addAgentMessage, addUserMessage, openChat, sendMessage, setDraft, useChat } from '@/components/agent-chat-store';
import { decisionMessage } from '@/lib/agent/chat-store';
import { Send } from 'lucide-react';
import { ActionButton } from '@/components/action-button';
import { MicButton, speak, SpeakButton, stopSpeaking } from '@/components/agent-voice';
import { DEFAULT_PREFS, type AgentPrefs } from '@/lib/agent/preferences';
import { CopyButton } from '@/components/copy-button';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { approveAgentAction, dismissAgentAction, undoAgentAction } from '@/actions/agent-actions';
import type { FeedItem } from '@/lib/agent/activity';
import { MESSAGE_MAX } from '@/lib/agent/request';
import type { StoredMessage } from '@/lib/agent/chat-store';
import type { Opening } from '@/lib/agent/opening';
import { cardsFor, spokenVerdict } from '@/lib/agent/spoken-approval';
import { VoiceButton, VoiceMode, voiceModeOpen } from '@/components/voice-mode';

const EXAMPLES = [
  'Give me my daily brief: what should I do today?',
  'What is working in my posts, and what should I make more of?',
  'Plan my next week of content from my ideas.',
  'Write a script for my newest idea that has none.',
  'Make a private Instagram draft from my best idea and queue it for approval.',
  'Plan a 30-second vertical video about my newest idea.',
  'Plan an edit of my latest imported video with a caption at the start.',
  'Search the web for what changed in YouTube Shorts rules this year.',
];

const STATUS: Record<FeedItem['status'], { label: string; variant: 'default' | 'success' | 'warning' | 'destructive' | 'outline' }> = {
  done: { label: 'Made', variant: 'success' },
  pending: { label: 'Waiting for your decision', variant: 'warning' },
  approved: { label: 'Allowed and done', variant: 'success' },
  dismissed: { label: 'Denied, nothing changed', variant: 'outline' },
  failed: { label: 'Not applied', variant: 'destructive' },
  undone: { label: 'Undone', variant: 'outline' },
};


const GREETING: StoredMessage = {
  id: 'greeting',
  role: 'agent',
  text: 'Hi, I’m your agent. Tell me what to do and I’ll read your workspace and get it done. Drafts, ideas, images and ad copy I make myself. For videos I plan the scenes or the edit and hand it to the Video page or the Studio, where your browser makes it. Anything that sends an email, posts, or changes something that already exists comes back here as a card with Allow and Deny. Press Allow and I do it right here, myself; press Deny and nothing happens.',
  itemIds: [],
};

/** One thing the agent made or proposed, with Allow, Deny and Undo as the creator's own buttons. */
function ActionCard({ item, highlight, settle }: { item: FeedItem; highlight?: boolean; settle: (id: string, status: FeedItem['status'], summary: string, message?: string) => void }) {
  return (
    <div className={`rounded-lg border bg-background p-3 ${highlight ? 'border-primary/50' : 'border-border'}`}>
      <div className="flex flex-wrap items-start gap-2">
        <Badge variant={STATUS[item.status].variant}>{STATUS[item.status].label}</Badge>
        <p className="min-w-0 flex-1 text-sm font-medium leading-snug">{item.summary}</p>
      </div>
      {item.error ? <p className="mt-2 text-sm text-destructive">{item.error}</p> : null}
      {item.note ? <p className="mt-2 text-sm text-muted-foreground">{item.note}</p> : null}
      {item.status === 'pending' ? <p className="mt-2 text-xs text-muted-foreground">{item.tool === 'send_email' || item.tool === 'publish_post' || item.tool === 'issue_stripe_invoice' ? 'Nothing has been sent or posted yet. If you press Allow, I do it myself right away. If you press Deny, nothing happens.' : 'Nothing has changed yet. If you press Allow, I make the change myself. If you press Deny, nothing changes.'}</p> : null}
      {item.verified ? <p className="mt-2 text-xs text-muted-foreground">{item.tier === 'change' ? 'Checked: the change was read back from your workspace and matches what you approved.' : 'Checked: this was found in your workspace after it was made.'}</p> : null}
      {item.draft ? (
        <div className="mt-3 rounded-md border border-border bg-card p-3">
          <p className="text-xs font-medium text-muted-foreground">{item.tool === 'send_email' ? `Email · ${item.draft.title}` : item.draft.kind === 'edit' ? item.draft.title : `${item.draft.kind[0].toUpperCase()}${item.draft.kind.slice(1)} draft · ${item.draft.title}`}</p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{item.draft.body}</p>
          {item.tool === 'send_email' ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {item.status === 'pending' ? 'AI-written. This exact text is sent from your Gmail when you press Allow. Press Deny to send nothing.' : item.status === 'approved' ? 'This was sent from your Gmail.' : 'This was not sent.'}
            </p>
          ) : item.tool === 'update_idea' || item.tool === 'update_deal' ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {item.status === 'pending' ? 'AI-written. It replaces the current text when you press Allow. Press Deny to keep what you have.' : item.status === 'approved' ? 'This replaced the previous text.' : 'This was not applied.'}
            </p>
          ) : (
            <p className="mt-2 text-xs text-muted-foreground">AI-written. Read and edit it before you use it. PBOS never sends it.</p>
          )}
          <div className="mt-2"><CopyButton text={item.draft.body} label="Copy text" aria-label={`Copy the ${item.draft.kind} draft: ${item.draft.title}`} /></div>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {item.canApprove ? (
          <>
            <ActionButton size="sm" action={approveAgentAction.bind(null, item.id)} pendingLabel="Doing it…" aria-label={`Allow: ${item.summary}`} onSuccess={(message) => settle(item.id, 'approved', item.summary, message)}>Allow</ActionButton>
            <ActionButton size="sm" variant="outline" action={dismissAgentAction.bind(null, item.id)} pendingLabel="Denying…" aria-label={`Deny: ${item.summary}`} onSuccess={() => settle(item.id, 'dismissed', item.summary)}>Deny</ActionButton>
          </>
        ) : null}
        {item.canUndo ? (
          <ActionButton size="sm" variant="outline" action={undoAgentAction.bind(null, item.id)} pendingLabel="Undoing…" confirm="Undo this? The item the agent made will be removed." aria-label={`Undo: ${item.summary}`} onSuccess={() => settle(item.id, 'undone', item.summary)}>Undo</ActionButton>
        ) : null}
        {item.status !== 'undone' && item.status !== 'dismissed' && !item.id.startsWith('local-') ? (
          <Link href={item.record?.href ?? item.href} className="text-sm underline underline-offset-2">{item.tool === 'plan_video' ? 'Open in Video' : item.tool === 'plan_edit' ? 'Open in Studio' : item.tool === 'plan_clip' ? 'Open the AI clip in Video' : item.tool === 'queue_studio_order' ? 'Open the work order in Studio' : `Open ${(item.record?.href ?? item.href).split('?')[0].replace('/', '') || 'page'}`}</Link>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The agent as a chat. You write what you want; the agent answers in the thread, and anything it made or needs your
 * approval for appears as a card inside its reply. Approve, Dismiss and Undo are the creator's own buttons: they call
 * server actions that act on the stored row, not on anything this component holds.
 */
export function AgentWorkspace({ owner, aiReady, initialFeed, initialAsk = '', opening, prefs = DEFAULT_PREFS }: { owner: string; aiReady: boolean; initialFeed: FeedItem[]; initialAsk?: string; opening?: Opening; prefs?: AgentPrefs }) {
  const waitingAtOpen = initialFeed.filter((x) => x.canApprove).map((x) => x.id);
  // Opening the page restores the saved conversation (or starts one). Switching tabs keeps it: it lives in the chat store.
  const chat = useChat();
  useEffect(() => {
    const greeting: StoredMessage = opening ? { ...GREETING, text: opening.text } : GREETING;
    openChat(owner, (waiting) => (waiting.length > 0 ? { ...greeting, text: `${greeting.text}\n\n${waiting.length === 1 ? 'One request is' : `${waiting.length} requests are`} still waiting for your decision from earlier:`, itemIds: waiting } : greeting), waitingAtOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opened once per page load for this creator
  }, [owner]);
  const { messages, pending, progress, latestRun, draft: text } = chat;
  const [speaking, setSpeaking] = useState<string | null>(null);
  // With spoken replies on, only an answer that arrives while this screen is open is read aloud, never old history.
  const heard = useRef<string | null>(null);
  const last = messages[messages.length - 1];
  useEffect(() => {
    if (!last) return;
    const first = heard.current === null;
    if (heard.current === last.id) return;
    heard.current = last.id;
    if (first || !prefs.voiceOutput || voiceModeOpen() || last.role !== 'agent') return;
    setSpeaking(last.id);
    speak(last.text, prefs, () => setSpeaking(null));
  }, [last, prefs]);
  useEffect(() => stopSpeaking, []);
  function toggleSpeak(id: string, words: string) {
    if (speaking === id) { stopSpeaking(); setSpeaking(null); return; }
    setSpeaking(id);
    speak(words, prefs, () => setSpeaking((now) => (now === id ? null : now)));
  }
  // A note handed over from the Studio is only placed in the message box. The creator reads it and presses send.
  useEffect(() => {
    if (initialAsk) setDraft(initialAsk);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- applied once per page load
  }, [initialAsk]);
  const [overrides, setOverrides] = useState<Record<string, FeedItem['status']>>({});
  const scroller = useRef<HTMLDivElement>(null);
  const deciding = useRef(false);
  const [talking, setTalking] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  // Cards made in this session, then the stored ones; a card's status is whatever the creator last decided on this page.
  const base = [...chat.made.filter((m) => !initialFeed.some((x) => x.id === m.id)), ...initialFeed];
  const feed: FeedItem[] = base.map((x) => (overrides[x.id] ? { ...x, status: overrides[x.id], canApprove: false, canUndo: false } : x));

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const still = document.documentElement.dataset.motion === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: still ? 'auto' : 'smooth' });
  }, [messages, pending, progress]);
  // The box grows while typing; once the message is sent it goes back to one line.
  useEffect(() => { if (text === '' && field.current) field.current.style.height = 'auto'; }, [text]);

  function send(raw: string) {
    stopSpeaking();
    setSpeaking(null);
    const verdict = spokenVerdict(raw);
    const covered = verdict ? cardsFor(verdict, feed.filter((x) => x.canApprove).map((x) => x.id), messages) : [];
    // "approved" with something waiting runs exactly what the buttons run. With nothing waiting it is an ordinary message.
    if (verdict && covered.length > 0 && !pending && !deciding.current) { void decide(verdict.kind, covered, raw.trim()); return; }
    void sendMessage(raw).then(() => field.current?.focus());
  }

  /** One card after another, each through the same server action as its button; a failure is said and does not stop the rest. */
  async function decide(kind: 'approve' | 'deny', ids: string[], words: string) {
    deciding.current = true;
    addUserMessage(words);
    try {
      for (const id of ids) {
        const summary = feed.find((x) => x.id === id)?.summary ?? 'that';
        const r = await (kind === 'approve' ? approveAgentAction(id) : dismissAgentAction(id)).catch(() => ({ ok: false as const, error: 'I could not reach the server.' }));
        if (r.ok) settle(id, kind === 'approve' ? 'approved' : 'dismissed', summary, r.message);
        else addAgentMessage(`I could not ${kind === 'approve' ? 'do' : 'dismiss'} “${summary}”: ${r.error ?? 'try again.'}`, [], true);
      }
    } finally { deciding.current = false; }
  }

  /** Records the decision, and has the agent say in the chat what it did. */
  function settle(id: string, status: FeedItem['status'], summary: string, message?: string) {
    setOverrides((o) => ({ ...o, [id]: status }));
    if (status === 'approved') addAgentMessage(decisionMessage('allowed', summary, message));
    else if (status === 'dismissed') addAgentMessage(decisionMessage('denied', summary, undefined));
  }

  const shownIds = new Set(messages.flatMap((m) => m.itemIds));
  const earlier = feed.filter((x) => !shownIds.has(x.id));
  const waitingNow = feed.filter((x) => x.canApprove).length;
  const fresh = messages.length <= 1;

  return (
    <div className="flex flex-col gap-3">
      {!aiReady ? <Alert variant="info" title="The agent needs the AI key">This deployment has no AI key yet (set AI_API_KEY; a free Google Gemini key works). The daily review on the dashboard still works from rules.</Alert> : null}

      <div className="flex h-[70vh] min-h-[28rem] flex-col overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <p className="text-sm font-medium">Chat with {prefs.name === DEFAULT_PREFS.name ? 'your agent' : prefs.name}</p>
          {waitingNow > 0 ? <Badge variant="warning">{waitingNow} waiting for your decision</Badge> : <span className="text-xs text-muted-foreground">Nothing waiting for your decision</span>}
        </div>

        <div ref={scroller} className="flex-1 space-y-4 overflow-y-auto px-4 py-4" role="log" aria-live="polite" aria-label="Conversation with the agent">
          {earlier.length > 0 ? (
            <details className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <summary className="cursor-pointer text-muted-foreground">Earlier activity ({earlier.length})</summary>
              <div className="mt-3 space-y-3">
                {earlier.map((item) => <ActionCard key={item.id} item={item} settle={settle} />)}
              </div>
            </details>
          ) : null}

          {messages.map((m) => {
            const items = m.itemIds.map((id) => feed.find((x) => x.id === id)).filter((x): x is FeedItem => Boolean(x));
            return m.role === 'user' ? (
              <div key={m.id} className="msg-in flex justify-end">
                <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm leading-relaxed text-primary-foreground">{m.text}</p>
              </div>
            ) : (
              <div key={m.id} className="msg-in flex max-w-[92%] flex-col gap-2">
                <p className="text-xs font-medium text-muted-foreground">{prefs.name}</p>
                <div className={`space-y-3 rounded-2xl rounded-bl-md border px-4 py-3 ${m.error ? 'border-destructive/50 bg-destructive/10' : 'border-border bg-secondary'}`}>
                  <p className="whitespace-pre-line text-sm leading-relaxed">{m.text}</p>
                  {m.notice ? <p className="text-xs text-muted-foreground">{m.notice}</p> : null}
                  {items.map((item) => <ActionCard key={item.id} item={item} highlight={item.runId === latestRun} settle={settle} />)}
                </div>
                {prefs.voiceOutput ? <div><SpeakButton speaking={speaking === m.id} onClick={() => toggleSpeak(m.id, m.text)} /></div> : null}
              </div>
            );
          })}

          {pending ? (
            <div className="msg-in flex max-w-[92%] flex-col gap-2" role="status">
              <p className="text-xs font-medium text-muted-foreground">{prefs.name}</p>
              <div className="w-fit rounded-2xl rounded-bl-md border border-border bg-secondary px-4 py-3 text-sm text-muted-foreground">
                {progress.length === 0 ? <p className="flex items-center gap-2"><span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>Thinking…</p> : (
                  <ul className="space-y-1">
                    {progress.map((label, i) => <li key={`${i}-${label}`} className={i === progress.length - 1 ? 'text-foreground' : undefined}>{label}</li>)}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {talking ? <VoiceMode prefs={prefs} messages={messages} busy={pending} waiting={waitingNow} typing={text.trim().length > 0} onSay={send} onClose={() => setTalking(false)} /> : null}

        <div className="border-t border-border p-3">
          {opening && opening.suggestions.length > 0 && !pending ? (
            <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Suggested next steps">
              {opening.suggestions.map((x) => (
                <button key={x.label} type="button" className="rounded-full border border-primary/40 bg-primary/5 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-primary/10" onClick={() => send(x.message)}>{x.label}</button>
              ))}
            </div>
          ) : null}
          {fresh && !pending ? (
            <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Example requests">
              {EXAMPLES.map((x) => (
                <button key={x} type="button" className="shrink-0 rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent/50 hover:text-foreground" onClick={() => { setDraft(x); field.current?.focus(); }}>{x}</button>
              ))}
            </div>
          ) : null}
          <form onSubmit={(e) => { e.preventDefault(); send(text); }} className="flex items-end gap-2">
            <label htmlFor="agent-input" className="sr-only">Message the agent</label>
            <textarea
              ref={field}
              id="agent-input"
              rows={1}
              maxLength={MESSAGE_MAX}
              value={text}
              onChange={(e) => { setDraft(e.target.value); e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 160)}px`; }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }}
              placeholder={aiReady ? 'Tell the agent what to do…' : 'The agent needs the AI key first'}
              disabled={!aiReady}
              className="max-h-40 min-h-[2.75rem] flex-1 resize-none rounded-xl border border-input bg-background px-4 py-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            />
            <VoiceButton active={talking} onClick={() => setTalking((on) => !on)} />
            {prefs.voiceInput ? <MicButton language={prefs.language} base={text} onText={setDraft} /> : null}
            <button
              type="submit"
              disabled={!aiReady || pending || text.trim().length < 3}
              aria-label={pending ? 'Working' : 'Send'}
              aria-busy={pending}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              <Send aria-hidden="true" className="size-4" />
            </button>
          </form>
          <p className="mt-2 text-[0.7rem] text-muted-foreground">Type or talk. Enter to send, Shift + Enter for a new line. Nothing is sent, posted or changed until you press Allow or say “approved”. Your chat stays here when you switch tabs.</p>
        </div>
      </div>
    </div>
  );
}
