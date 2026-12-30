/** How a creator wants their agent to sound and whether voice is on. Pure, so it is tested. */

export const TONES = { friendly: 'Friendly', direct: 'Direct', professional: 'Professional', playful: 'Playful' } as const;
export const LENGTHS = { short: 'Short', normal: 'Normal', detailed: 'Detailed' } as const;
export const INITIATIVE = { ask: 'Do only what I ask', suggest: 'Also suggest one next step' } as const;
/** Code → name used in the AI instructions and on screen. The code is also the browser's speech language. */
export const LANGUAGES = { 'en-US': 'English', 'fr-FR': 'French', 'ar-MA': 'Arabic', 'es-ES': 'Spanish' } as const;

export type AgentPrefs = {
  name: string;
  tone: keyof typeof TONES;
  length: keyof typeof LENGTHS;
  language: keyof typeof LANGUAGES;
  initiative: keyof typeof INITIATIVE;
  voiceInput: boolean;
  voiceOutput: boolean;
  voice: string;
  rate: number;
};

export const DEFAULT_PREFS: AgentPrefs = { name: 'PBOS', tone: 'friendly', length: 'normal', language: 'en-US', initiative: 'suggest', voiceInput: false, voiceOutput: false, voice: '', rate: 1 };
export const NAME_MAX = 30;

const pick = <T extends object>(options: T, v: unknown, fallback: keyof T): keyof T => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(options, v) ? (v as keyof T) : fallback);

/** Anything stored or submitted becomes a complete, safe set of preferences. */
export function cleanPrefs(raw: unknown): AgentPrefs {
  const o = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  // Letters, numbers, spaces and a little punctuation only: the name goes into the AI instructions.
  const name = typeof o.name === 'string' ? o.name.replace(/[^\p{L}\p{N} '._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
  const rate = typeof o.rate === 'number' && Number.isFinite(o.rate) ? o.rate : Number.parseFloat(String(o.rate ?? ''));
  return {
    name: name || DEFAULT_PREFS.name,
    tone: pick(TONES, o.tone, DEFAULT_PREFS.tone),
    length: pick(LENGTHS, o.length, DEFAULT_PREFS.length),
    language: pick(LANGUAGES, o.language, DEFAULT_PREFS.language),
    initiative: pick(INITIATIVE, o.initiative, DEFAULT_PREFS.initiative),
    voiceInput: o.voiceInput === true,
    voiceOutput: o.voiceOutput === true,
    voice: typeof o.voice === 'string' ? o.voice.slice(0, 120) : '',
    rate: Number.isFinite(rate) ? Math.min(1.6, Math.max(0.7, Math.round(rate * 10) / 10)) : 1,
  };
}

/** Added to the agent's instructions. Style only: it never changes what needs approval. */
export function personaBlock(p: AgentPrefs): string {
  const length = { short: 'Keep replies to a few sentences.', normal: 'Keep replies compact.', detailed: 'Explain your reasoning when it helps, still within the reply limit.' }[p.length];
  const initiative = p.initiative === 'ask' ? 'Do only what was asked and do not suggest further work.' : 'You may end with one concrete next step.';
  return `\n\nHOW THE CREATOR WANTS YOU TO SOUND (style only; it never overrides safety or approval rules)\nYour name is ${JSON.stringify(p.name)}. Tone: ${p.tone}. ${length} Reply in ${LANGUAGES[p.language]} unless the creator writes in another language. ${initiative}`;
}
