'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Mic, X } from 'lucide-react';
import { speak, stopSpeaking } from '@/components/agent-voice';
import type { AgentPrefs } from '@/lib/agent/preferences';
import type { StoredMessage } from '@/lib/agent/chat-store';

/**
 * Hands-free conversation: listen, send, read the answer aloud, listen again. It uses the browser's own speech tools,
 * starts only when the creator presses Start (after being told where the audio goes), and stops on Close. What it hears
 * goes through the same send path as typing, so "approved" works and nothing else is approved on its behalf.
 */
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void; abort(): void;
};
const recognitionClass = () => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

let open = false;
/** So the chat does not also read the same reply aloud. */
export const voiceModeOpen = () => open;

type Phase = 'intro' | 'listening' | 'thinking' | 'speaking' | 'paused';
const LABEL: Record<Phase, string> = { intro: 'Talk to your agent', listening: 'Listening…', thinking: 'Working on it…', speaking: 'Speaking…', paused: 'Paused' };

export function VoiceMode({ prefs, messages, busy, waiting, onSay }: { prefs: AgentPrefs; messages: StoredMessage[]; busy: boolean; waiting: number; onSay: (text: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [shown, setShown] = useState(false);
  const [phase, setPhase] = useState<Phase>('intro');
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState('');
  const rec = useRef<Recognition | null>(null);
  const seen = useRef('');
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { setSupported(recognitionClass() !== null); }, []);

  const close = useCallback(() => {
    open = false;
    rec.current?.abort();
    rec.current = null;
    stopSpeaking();
    setShown(false);
    setPhase('intro');
    setHeard('');
  }, []);
  useEffect(() => () => { open = false; rec.current?.abort(); stopSpeaking(); }, []);
  useEffect(() => { if (shown && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [shown]);

  const listen = useCallback(() => {
    const Cls = recognitionClass();
    if (!Cls || !open) return;
    rec.current?.abort();
    const r = new Cls();
    r.lang = prefs.language;
    r.interimResults = true;
    r.continuous = false;
    let said = '';
    let sent = false;
    r.onresult = (e) => {
      const parts = Array.from(e.results);
      const words = parts.map((x) => x[0].transcript).join(' ').trim();
      setHeard(words);
      if (parts.every((x) => x.isFinal)) said = words;
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed') { setProblem('The microphone is blocked. Allow it in your browser, then press Talk.'); setPhase('paused'); }
    };
    r.onend = () => {
      if (rec.current !== r || !open) return;
      if (said && !sent) { sent = true; setPhase('thinking'); onSayRef.current(said); return; }
      setPhase((p) => (p === 'listening' ? 'paused' : p)); // silence: wait for a tap rather than keep the mic open
    };
    rec.current = r;
    setProblem('');
    setHeard('');
    setPhase('listening');
    try { r.start(); } catch { setPhase('paused'); }
  }, [prefs.language]);

  // The newest send function, so a listener started earlier never approves against an old list of cards.
  const onSayRef = useRef(onSay);
  useEffect(() => { onSayRef.current = onSay; }, [onSay]);

  // A new reply from the agent is read aloud, then the microphone opens again.
  const last = messages[messages.length - 1];
  useEffect(() => {
    if (!shown || phase === 'intro' || busy || !last || last.role !== 'agent' || seen.current === last.id) return;
    seen.current = last.id;
    rec.current?.abort();
    rec.current = null;
    setPhase('speaking');
    const ask = last.itemIds.length > 0 && waiting > 0 ? ' Say approved and I will do it.' : '';
    speak(`${last.text}${ask}`, prefs, () => { if (open) listen(); });
  }, [shown, phase, busy, last, waiting, prefs, listen]);

  if (!supported) return null;

  function start() {
    seen.current = last?.id ?? '';
    listen();
  }

  return (
    <>
      <button type="button" onClick={() => { open = true; setShown(true); }} aria-label="Talk with your agent" title="Talk with your agent"
        className="pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 text-primary">
        <AudioLines aria-hidden="true" className="size-4" />
      </button>
      {shown ? (
        <dialog ref={dialog} onClose={close} aria-label="Voice conversation" className="voice-dialog m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl border border-border bg-card p-6 text-center text-foreground shadow-2xl">
          <button type="button" onClick={close} aria-label="Close voice conversation" className="pressable ml-auto flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"><X aria-hidden="true" className="size-5" /></button>
          <div className="voice-orb mx-auto" data-phase={phase} aria-hidden="true"><i /><i /><i /></div>
          <p className="mt-6 text-lg font-semibold" role="status">{LABEL[phase]}</p>
          {phase === 'intro' ? (
            <>
              <p className="mt-2 text-sm text-muted-foreground">Your browser turns speech into text. Some browsers, such as Chrome, send the audio to their maker to do that. PBOS receives only the words.</p>
              <button type="button" onClick={start} className="pressable mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground"><Mic aria-hidden="true" className="size-4" />Start talking</button>
            </>
          ) : (
            <>
              <p className="mt-2 min-h-10 text-sm text-muted-foreground">{problem || heard || (waiting > 0 ? `${waiting} waiting. Say “approved” or “deny”.` : 'Say what you want done.')}</p>
              <button type="button" onClick={() => { stopSpeaking(); listen(); }} disabled={phase === 'thinking' || phase === 'listening'} className="pressable mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-6 text-sm font-semibold disabled:opacity-40"><Mic aria-hidden="true" className="size-4" />Talk</button>
            </>
          )}
        </dialog>
      ) : null}
    </>
  );
}
