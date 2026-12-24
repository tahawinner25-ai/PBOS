/** Pure helpers for the waitlist (tested). */

/** Lower-cased, trimmed address, or null when it is not a plausible email. */
export function waitlistEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  return /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()".]{2,}$/.test(email) ? email : null;
}

/** CSV for the owner. Cells that a spreadsheet would run as a formula are prefixed with an apostrophe. */
export function waitlistCsv(rows: ReadonlyArray<{ email: string; created_at: string }>): string {
  const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return ['email,joined_at', ...rows.map((r) => `${cell(r.email)},${cell(r.created_at)}`)].join('\n') + '\n';
}
