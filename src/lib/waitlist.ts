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

/** An invite code from a link, or null. */
export function referralCode(raw: unknown): string | null {
  return typeof raw === 'string' && /^[0-9a-f]{10}$/.test(raw) ? raw : null;
}

/** Addresses of the people who run PBOS (OWNER_EMAILS, comma-separated). The form sends them to sign-in; it grants nothing. */
export function isOwnerEmail(email: string, list: string | undefined): boolean {
  return (list ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());
}

export const SPOTS_PER_FRIEND = 10;

export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export function waitlistLinks(siteUrl: string, row: { token: string; confirm_token: string; referral_code: string }) {
  return {
    invite: `${siteUrl}/?ref=${row.referral_code}#waitlist`,
    status: `${siteUrl}/waitlist/me?token=${row.token}`,
    confirm: `${siteUrl}/waitlist/confirm?code=${row.confirm_token}`,
  };
}
