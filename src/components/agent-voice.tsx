'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2 } from 'lucide-react';
import type { AgentPrefs } from '@/lib/agent/preferences';
import { speakable } from '@/lib/agent/voice';

/** The parts of the browser speech recognition API used here (not in TypeScript's DOM types). */
type Recognition = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void; stop(): void; abort(): void;
};
const recognitionClass = () => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
}

/** Reads a reply aloud with the browser's own voices. */
export function speak(text: string, prefs: AgentPrefs, onEnd: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return onEnd();
  window.speechSynthesis.cancel();
  const say = new SpeechSynthesisUtterance(speakable(text));
  say.lang = prefs.language;
  say.rate = prefs.rate;
  const voice = window.speechSynthesis.getVoices().find((v) => v.name === prefs.voice);
  if (voice) say.voice = voice;
  say.onend = onEnd;
  say.onerror = onEnd;
  window.speechSynthesis.speak(say);
}

/**
 * Microphone button. Only shown when the creator switched voice input on (the settings page says where the audio goes)
 * and the browser can do it. Words are put in the message box; the creator reads them and presses Send.
 */
export function MicButton({ language, base, onText }: { language: string; base: string; onText: (text: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState('');
  const rec = useRef<Recognition | null>(null);
  useEffect(() => {
    setSupported(recognitionClass() !== null);
    return () => rec.current?.abort();
  }, []);
  if (!supported) return null;

  function toggle() {
    if (listening) return rec.current?.stop();
    const Cls = recognitionClass();
    if (!Cls) return;
    stopSpeaking();
    const r = new Cls();
    const before = base.trim();
    r.lang = language;
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      const heard = Array.from(e.results, (x) => x[0].transcript).join(' ').trim();
      onText(before ? `${before} ${heard}` : heard);
    };
    r.onerror = (e) => setProblem(e.error === 'not-allowed' ? 'The microphone is blocked. Allow it in your browser, or type instead.' : 'Voice did not work this time. You can type instead.');
    r.onend = () => setListening(false);
    rec.current = r;
    setProblem('');
    setListening(true);
    try { r.start(); } catch { setListening(false); }
  }

  return (
    <>
      <button type="button" onClick={toggle} aria-pressed={listening} aria-label={listening ? 'Stop listening' : 'Speak your message'} title={problem || undefined}
        className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full border transition-colors ${listening ? 'border-primary bg-primary/20 text-primary' : 'border-input text-muted-foreground hover:text-foreground'}`}>
        {listening ? <Square aria-hidden="true" className="size-4" /> : <Mic aria-hidden="true" className="size-4" />}
      </button>
      <span role="status" className="sr-only">{problem || (listening ? 'Listening' : '')}</span>
    </>
  );
}

export function SpeakButton({ speaking, onClick }: { speaking: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
      {speaking ? <Square aria-hidden="true" className="size-3" /> : <Volume2 aria-hidden="true" className="size-3" />}
      {speaking ? 'Stop' : 'Listen'}
    </button>
  );
}
