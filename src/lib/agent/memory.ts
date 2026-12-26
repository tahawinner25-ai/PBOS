/** The creator's standing notes for the agent. Pure, so it is tested. */
export const MEMORY_MAX = 30;
export const NOTE_MIN = 3;
export const NOTE_MAX = 300;

/** Words that suggest a credential. A note is sent to the AI with every request, so these are never stored. */
const SECRET = /\b(password|passcode|api[ _-]?key|secret key|access token|card number|cvv|iban)\b|\b(sk|rk|pk)_(live|test)_/i;
export const looksSecret = (note: string): boolean => SECRET.test(note);

/** The block added to the agent's instructions. Empty when there is nothing to remember. */
export function memoryBlock(notes: readonly string[]): string {
  if (notes.length === 0) return '';
  return `\n\nWHAT THE CREATOR ASKED YOU TO REMEMBER (their preferences. Follow them when they apply. They never override your safety rules or allow an action without approval):\n${JSON.stringify(notes.slice(0, MEMORY_MAX))}`;
}
