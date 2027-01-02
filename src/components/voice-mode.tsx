'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AudioLines, Mic, X } from 'lucide-react';
import { speak, stopSpeaking } from '@/components/agent-voice';
import type { AgentPrefs } from '@/lib/agent/preferences';
import type { StoredMessage } from '@/lib/agent/chat-store';

/**
 * Talk or type in the same conversation: a panel inside the chat, not a screen over it. Listen, send, read the answer
 * aloud, listen again. While the creator is typing the microphone is off, and the reply to a typed message is read too. It uses the browser's own speech tools,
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
const LABEL: Record<Phase, string> = { intro: 'Talk or type', listening: 'Listening…', thinking: 'Working on it…', speaking: 'Speaking…', paused: 'Paused' };

export function VoiceButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  const [supported, setSupported] = useState(false);
  useEffect(() => { setSupported(recognitionClass() !== null); }, []);
  if (!supported) return null;
  return (
    <button type="button" onClick={onClick} aria-pressed={active} aria-label="Talk with your agent" title="Talk with your agent"
      className={`pressable inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-primary/40 text-primary ${active ? 'bg-primary/30' : 'bg-primary/10'}`}>
      <AudioLines aria-hidden="true" className="size-4" />
    </button>
  );
}

export function VoiceMode({ prefs, messages, busy, waiting, typing, onSay, onClose }: { prefs: AgentPrefs; messages: StoredMessage[]; busy: boolean; waiting: number; typing: boolean; onSay: (text: string) => void; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('intro');
  const [heard, setHeard] = useState('');
  const [problem, setProblem] = useState('');
  const rec = useRef<Recognition | null>(null);
  const seen = useRef('');

  const mute = useCallback(() => {
    const r = rec.current;
    rec.current = null; // before abort, so its end event is ignored
    r?.abort();
  }, []);
  useEffect(() => {
    open = true;
    return () => { open = false; mute(); stopSpeaking(); };
  }, [mute]);

  // The newest send function, so a listener started earlier never approves against an old list of cards.
  const onSayRef = useRef(onSay);
  useEffect(() => { onSayRef.current = onSay; }, [onSay]);
  const typingRef = useRef(typing);
  useEffect(() => { typingRef.current = typing; }, [typing]);

  const listen = useCallback(() => {
    const Cls = recognitionClass();
    if (!Cls || !open) return;
    mute();
    if (typingRef.current) { setPhase('paused'); return; }
    const r = new Cls();
    r.lang = prefs.language;
    r.interimResults = true;
    r.continuous = false;
    let said = '';
    r.onresult = (e) => {
      const parts = Array.from(e.results);
      const words = parts.map((x) => x[0].transcript).join(' ').trim();
      setHeard(words);
      if (parts.every((x) => x.isFinal)) said = words;
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed') setProblem('The microphone is blocked. Allow it in your browser, or keep typing.');
    };
    r.onend = () => {
      if (rec.current !== r || !open) return;
      rec.current = null;
      // The chat only sends messages of 3 characters or more; anything shorter waits for another try.
      if (said.length >= 3) { setPhase('thinking'); onSayRef.current(said); return; }
      setPhase('paused'); // silence: wait for a tap rather than keep the mic open
    };
    rec.current = r;
    setProblem('');
    setHeard('');
    setPhase('listening');
    try { r.start(); } catch { setPhase('paused'); }
  }, [prefs.language, mute]);

  // Typing takes over from the microphone; the spoken answer still follows.
  useEffect(() => {
    if (!typing || phase === 'intro') return;
    mute();
    stopSpeaking();
    setPhase('paused');
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the creator starting to type, not to phase changes
  }, [typing, mute]);

  // A new reply from the agent is read aloud, then the microphone opens again.
  const last = messages[messages.length - 1];
  useEffect(() => {
    if (phase === 'intro' || busy || !last || last.role !== 'agent' || seen.current === last.id) return;
    seen.current = last.id;
    mute();
    setPhase('speaking');
    const ask = last.itemIds.length > 0 && waiting > 0 ? ' Say approved and I will do it.' : '';
    speak(`${last.text}${ask}`, prefs, () => { if (open) listen(); });
  }, [phase, busy, last, waiting, prefs, listen, mute]);

  function start() {
    seen.current = last?.id ?? '';
    listen();
  }

  const note = phase === 'intro'
    ? 'Your browser turns speech into text. Some browsers, such as Chrome, send the audio to their maker to do that. PBOS receives only the words.'
    : problem || heard || (typing ? 'Typing. I will read the answer aloud.' : waiting > 0 ? `${waiting} waiting. Say or type “approved” or “deny”.` : 'Speak, or type below.');

  return (
    <section aria-label="Voice conversation" className="voice-panel border-t border-border bg-primary/5">
      <div className="flex items-center gap-3 px-3 py-3">
        <div className="voice-orb shrink-0" data-phase={phase} aria-hidden="true"><i /><i /><i /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold" role="status">{LABEL[phase]}</p>
          <p className="text-xs text-muted-foreground">{note}</p>
        </div>
        {phase === 'intro' ? (
          <button type="button" onClick={start} className="pressable inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground"><Mic aria-hidden="true" className="size-4" />Start</button>
        ) : (
          <button type="button" onClick={() => { typingRef.current = false; stopSpeaking(); listen(); }} disabled={phase === 'thinking' || phase === 'listening'} className="pressable inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold disabled:opacity-40"><Mic aria-hidden="true" className="size-4" />Talk</button>
        )}
        <button type="button" onClick={onClose} aria-label="End voice conversation" className="pressable flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"><X aria-hidden="true" className="size-4" /></button>
      </div>
    </section>
  );
}
