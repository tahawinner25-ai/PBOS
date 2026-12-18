/**
 * The founder's numbers, computed from plain rows (pure, so they can be tested). No names, emails or content: only
 * creator ids, timestamps and statuses. A rate is null when there is nothing to divide by, never a made-up zero.
 */
export type Stamp = { creator_id: string; created_at: string };
export type ActionStamp = Stamp & { tier: string; status: string };

export type FounderInput = {
  now: number;
  creators: Stamp[];
  /** Rows that show a creator doing real work: ideas, posts, agent actions, drafts. */
  activity: Stamp[];
  actions: ActionStamp[];
  paying: number;
  /** Subscriptions that ended in the last 30 days. */
  canceled30d?: number;
};

export type FounderMetrics = {
  signups: number;
  signups7d: number;
  activated: number;
  activationRate: number | null;
  weeklyActive: number;
  /** Of creators who signed up 7 to 60 days ago: share active in the 7 days after their first week. */
  week1Retention: number | null;
  week1Cohort: number;
  approvalRate: number | null;
  approvalDecided: number;
  undoRate: number | null;
  paying: number;
  paidConversion: number | null;
  canceled30d: number;
  /** Cancelled in 30 days over (still paying + cancelled): null when nobody has paid yet. */
  churn30d: number | null;
};

const DAY = 86_400_000;
const rate = (n: number, d: number) => (d > 0 ? n / d : null);

export function computeFounderMetrics(i: FounderInput): FounderMetrics {
  const t = (s: string) => Date.parse(s);
  const signupAt = new Map(i.creators.map((c) => [c.creator_id, t(c.created_at)]));
  const ids = new Set(signupAt.keys());
  const byCreator = new Map<string, number[]>();
  for (const a of i.activity) {
    if (!ids.has(a.creator_id)) continue;
    const list = byCreator.get(a.creator_id) ?? [];
    list.push(t(a.created_at));
    byCreator.set(a.creator_id, list);
  }
  const activated = byCreator.size;
  const weeklyActive = [...byCreator.values()].filter((l) => l.some((x) => i.now - x <= 7 * DAY)).length;

  const cohort = [...signupAt.entries()].filter(([, s]) => i.now - s >= 7 * DAY && i.now - s <= 60 * DAY);
  const retained = cohort.filter(([id, s]) => (byCreator.get(id) ?? []).some((x) => x >= s + 7 * DAY && x < s + 14 * DAY)).length;

  const changes = i.actions.filter((a) => a.tier === 'change' && (a.status === 'approved' || a.status === 'dismissed'));
  const approved = changes.filter((a) => a.status === 'approved').length;
  const creates = i.actions.filter((a) => a.tier === 'create' && (a.status === 'done' || a.status === 'undone'));
  const undone = creates.filter((a) => a.status === 'undone').length;

  return {
    signups: ids.size,
    signups7d: [...signupAt.values()].filter((s) => i.now - s <= 7 * DAY).length,
    activated,
    activationRate: rate(activated, ids.size),
    weeklyActive,
    week1Retention: rate(retained, cohort.length),
    week1Cohort: cohort.length,
    approvalRate: rate(approved, changes.length),
    approvalDecided: changes.length,
    undoRate: rate(undone, creates.length),
    paying: i.paying,
    paidConversion: rate(i.paying, ids.size),
    canceled30d: i.canceled30d ?? 0,
    churn30d: rate(i.canceled30d ?? 0, i.paying + (i.canceled30d ?? 0)),
  };
}

/** Clerk user ids allowed to open the founder page: FOUNDER_USER_IDS, comma separated. Empty means nobody. */
export function founderIds(env: string | undefined): string[] {
  return (env ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

export type StudioRun = { outcome: string; created_at: string };

/** Studio assistant outcomes in the last `days` days: how many requests, how many failed, and why. */
export function studioHealth(runs: StudioRun[], now: number, days = 7) {
  const recent = runs.filter((r) => now - Date.parse(r.created_at) <= days * DAY);
  const byOutcome: Record<string, number> = {};
  for (const r of recent) byOutcome[r.outcome] = (byOutcome[r.outcome] ?? 0) + 1;
  const total = recent.length;
  const ok = byOutcome.ok ?? 0;
  return { total, ok, failed: total - ok, successRate: rate(ok, total), byOutcome };
}
