/**
 * Recognises a short spoken or typed "yes" (or "no") to the cards the agent is waiting on. Pure and strict on purpose:
 * the WHOLE message has to be an approval, so "approve the budget idea after you change the title" is an ordinary
 * request and approves nothing. The decision is the creator's own words; the model is never asked about it.
 */
export type Verdict = { kind: 'approve' | 'deny'; all: boolean };

const APPROVE = /^(?:(?:yes|yeah|yep|ok|okay|sure|alright)[, ]*)?(?:i )?(?:approve[sd]?|allow(?:ed)?|confirm(?:ed)?|go ahead|do it|send it|post it|publish it|go for it|oui|j'approuve|approuv[eé]|vas[- ]y|d'accord)(?: (?:it|that|this|them))?(?: please| now)?$/;
const APPROVE_ALL = /^(?:(?:yes|ok|okay)[, ]*)?(?:i )?(?:approve[sd]?|allow(?:ed)?|confirm|do|send|post) (?:them )?(?:all|everything)(?: of (?:it|them))?(?: please| now)?$|^(?:all approved|approved all|everything approved)$/;
const DENY = /^(?:(?:no|nope)[, ]*)?(?:(?:i )?(?:deny|denied|reject(?:ed)?|dismiss(?:ed)?)|don'?t (?:send|post|do) (?:it|that|them)|cancel (?:it|that|them))(?: please)?$/;
const DENY_ALL = /^(?:(?:no)[, ]*)?(?:(?:deny|reject|dismiss|cancel) (?:them )?(?:all|everything)|(?:all|everything) (?:denied|rejected))$/;

export function spokenVerdict(message: string): Verdict | null {
  const t = message.toLowerCase().replace(/[’]/g, "'").replace(/[.!…]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 40) return null;
  if (APPROVE_ALL.test(t)) return { kind: 'approve', all: true };
  if (DENY_ALL.test(t)) return { kind: 'deny', all: true };
  if (APPROVE.test(t)) return { kind: 'approve', all: false };
  if (DENY.test(t)) return { kind: 'deny', all: false };
  return null;
}

/**
 * Which waiting cards a verdict covers. Without "all", only the ones the agent put in its newest reply that had cards:
 * that is what it just asked about. Older cards stay waiting.
 */
export function cardsFor(verdict: Verdict, waiting: string[], messages: Array<{ role: string; itemIds: string[] }>): string[] {
  if (verdict.all) return waiting;
  for (let i = messages.length - 1; i >= 0; i--) {
    const mine = messages[i].itemIds.filter((id) => waiting.includes(id));
    if (mine.length > 0) return mine;
  }
  return waiting.length === 1 ? waiting : [];
}
