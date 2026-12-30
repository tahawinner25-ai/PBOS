import type { Metadata } from 'next';
import Link from 'next/link';
import { testAiConnection } from '@/actions/agent';
import { addMemory, saveAgentPreferences, updateMemory } from '@/actions/agent-preferences';
import { forgetMemory } from '@/actions/agent-memory';
import { ActionButton } from '@/components/action-button';
import { ActionForm, SubmitButton } from '@/components/action-form';
import { PageHeader, Section } from '@/components/page-header';
import { VoiceChoice } from '@/components/voice-choice';
import { Input, Select, Textarea } from '@/components/ui/input';
import { MEMORY_MAX, NOTE_MAX } from '@/lib/agent/memory';
import { INITIATIVE, LANGUAGES, LENGTHS, NAME_MAX, TONES } from '@/lib/agent/preferences';
import { requireCreator } from '@/lib/auth';
import { loadMemories } from '@/lib/server/agent-memory';
import { loadPreferences } from '@/lib/server/agent-preferences';

export const metadata: Metadata = { title: 'Agent settings' };
export const dynamic = 'force-dynamic';

const WATCHES: Array<[string, string]> = [
  ['Ideation', 'Ideas that have sat unscripted for more than 7 days; your best format with no follow-up idea.'],
  ['Posting', 'Posts whose result is unclear, failed posts, drafts waiting for approval, approved Instagram posts that are late, sign-ins that need reconnecting or are about to expire.'],
  ['Analytics', 'Posts with no numbers, accounts whose numbers have not synced in 3 days, hand-tracked posts with no account connected.'],
];

const RULES: Array<[string, string]> = [
  ['Reads', 'Your ideas, posts, publish drafts, library, ad drafts, inbound inquiries and which accounts are connected. It can search the web; web pages are treated as untrusted text. It never sees tokens, contact emails or file paths.'],
  ['Makes on its own', 'New ideas, scripts for ideas that have none, hook variants, publish drafts (never approved or scheduled), AI images, ad copy drafts, written drafts such as emails and captions, and a record of a post you say you published. Each can be undone with one click.'],
  ['Asks first', 'Sending an email from your Gmail (to an inquiry sender or an address you typed), posting to Instagram or YouTube, changing an idea status, scheduling an idea, saving metrics. It shows a card with the exact text and recipient and two buttons, Allow and Deny. Nothing happens until you press Allow, and then the agent does it itself, right in the chat. Deny and nothing happens.'],
  ['Cannot do', 'Send or post anything you have not allowed, submit or pay for ads, or delete anything. It reads your Gmail only to search it, when you ask or inside a task or goal you set, and treats email text as other people’s data, never as instructions. A YouTube post needs a video from your library, which the agent uploads itself once you press Allow.'],
  ['Numbers', 'It saves a metric only if you typed that number in this conversation. It never estimates views or followers.'],
  ['Limits', 'A few steps, searches and new items per request, a daily cap on requests, searches and emails. If it stops at a limit it says so.'],
];

const options = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => <option key={value} value={value}>{label}</option>);

export default async function AgentSettingsPage() {
  const ctx = await requireCreator();
  if (!ctx) return null;
  const { profile, supabase } = ctx;
  const [prefs, memories] = await Promise.all([loadPreferences(supabase, profile.id), loadMemories(supabase, profile.id)]);
  const field = 'grid gap-1 text-sm font-medium';

  return (
    <>
      <PageHeader title="Agent settings" description="How your agent sounds, whether you talk to it, and what it remembers." />

      <ActionForm key={JSON.stringify(prefs)} action={saveAgentPreferences} className="mb-10 space-y-8">
        <Section title="Identity">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={field}>Name<Input name="name" defaultValue={prefs.name} maxLength={NAME_MAX} /></label>
            <label className={field}>Tone<Select name="tone" defaultValue={prefs.tone}>{options(TONES)}</Select></label>
            <label className={field}>Reply length<Select name="length" defaultValue={prefs.length}>{options(LENGTHS)}</Select></label>
            <label className={field}>Language<Select name="language" defaultValue={prefs.language}>{options(LANGUAGES)}</Select></label>
            <label className={field}>Initiative<Select name="initiative" defaultValue={prefs.initiative}>{options(INITIATIVE)}</Select></label>
          </div>
        </Section>

        <Section title="Voice (optional)" description="Typing always works. These two switches are separate: you can speak and still read the replies.">
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="voiceInput" defaultChecked={prefs.voiceInput} className="mt-1 size-4" />
            <span><span className="font-medium">Speak to your agent</span><span className="block text-muted-foreground">Uses your browser’s speech recognition. Some browsers, including Chrome, send your voice to their own speech service to turn it into text. Turn this on only if you accept that. PBOS does not record or keep the audio. It works in Chrome, Edge and Safari.</span></span>
          </label>
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input type="checkbox" name="voiceOutput" defaultChecked={prefs.voiceOutput} className="mt-1 size-4" />
            <span><span className="font-medium">Hear the replies</span><span className="block text-muted-foreground">Read aloud by your browser’s voices. Some voices are online ones run by the browser maker.</span></span>
          </label>
          <div className="mt-4"><VoiceChoice voice={prefs.voice} rate={prefs.rate} language={prefs.language} /></div>
        </Section>

        <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
      </ActionForm>

      <div className="mb-10">
        <Section title="Memory" description={`Notes your agent reads with every request. Up to ${MEMORY_MAX}. Only you can see them.`}>
          <ActionForm action={addMemory} resetOnSuccess className="mb-4 flex flex-wrap items-start gap-2">
            <label className="min-w-0 flex-1"><span className="sr-only">New note</span><Textarea name="note" rows={2} maxLength={NOTE_MAX} placeholder="For example: never post on Sundays." required /></label>
            <SubmitButton pendingLabel="Saving…">Add</SubmitButton>
          </ActionForm>
          {memories.length === 0 ? <p className="text-sm text-muted-foreground">Nothing remembered yet.</p> : (
            <ul className="ledger">
              {memories.map((m) => (
                <li key={m.id} className="flex flex-wrap items-start gap-2 py-3">
                  <ActionForm key={m.note} action={updateMemory} className="flex min-w-0 flex-1 flex-wrap items-start gap-2">
                    <input type="hidden" name="id" value={m.id} />
                    <label className="min-w-0 flex-1"><span className="sr-only">Note</span><Textarea name="note" rows={2} maxLength={NOTE_MAX} defaultValue={m.note} required /></label>
                    <SubmitButton size="sm" variant="outline" pendingLabel="Saving…">Update</SubmitButton>
                  </ActionForm>
                  <ActionButton size="sm" variant="ghost" action={forgetMemory.bind(null, m.id)} pendingLabel="Deleting…" confirm="Delete this note?">Delete</ActionButton>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section title="What it can and cannot do" description="These limits are enforced by the server, not just stated to the AI.">
        <dl className="ledger text-sm">
          {RULES.map(([title, text]) => <div key={title} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]"><dt className="font-medium">{title}</dt><dd className="text-muted-foreground">{text}</dd></div>)}
        </dl>
      </Section>

      <Section title="What it watches" description="Every finding comes from a rule that reads your records.">
        <dl className="ledger text-sm">
          {WATCHES.map(([pillar, text]) => <div key={pillar} className="grid gap-1 py-3 sm:grid-cols-[8rem_1fr]"><dt className="font-medium">{pillar}</dt><dd className="text-muted-foreground">{text}</dd></div>)}
        </dl>
      </Section>

      <Section title="Connections" description="Your niche and audience are in Settings. Connecting Claude or ChatGPT to PBOS is there too.">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <Link href="/settings" className="underline underline-offset-4">Profile and AI app access</Link>
          <ActionButton action={testAiConnection} pendingLabel="Testing…" variant="outline" size="sm">Test the AI connection</ActionButton>
        </div>
      </Section>
    </>
  );
}
