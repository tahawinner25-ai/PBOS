'use client';

import { useEffect, useState } from 'react';
import { Select } from '@/components/ui/input';

/** The voices installed in this browser for the chosen language, and the speaking speed. */
export function VoiceChoice({ voice, rate, language }: { voice: string; rate: number; language: string }) {
  const [voices, setVoices] = useState<string[]>([]);
  const [chosen, setChosen] = useState(voice);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const read = () => setVoices(window.speechSynthesis.getVoices().filter((v) => v.lang.slice(0, 2) === language.slice(0, 2)).map((v) => v.name));
    read();
    window.speechSynthesis.addEventListener('voiceschanged', read);
    return () => window.speechSynthesis.removeEventListener('voiceschanged', read);
  }, [language]);
  // A saved voice stays selected even in a browser that does not have it.
  const list = chosen && !voices.includes(chosen) ? [chosen, ...voices] : voices;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-medium">Voice
        <Select name="voice" value={chosen} onChange={(e) => setChosen(e.target.value)}>
          <option value="">Browser default</option>
          {list.map((v) => <option key={v} value={v}>{v}</option>)}
        </Select>
      </label>
      <label className="grid gap-1 text-sm font-medium">Speaking speed
        <Select name="rate" defaultValue={String(rate)}>
          {[0.8, 0.9, 1, 1.1, 1.2, 1.4].map((r) => <option key={r} value={String(r)}>{r === 1 ? 'Normal' : `${r}×`}</option>)}
        </Select>
      </label>
    </div>
  );
}
