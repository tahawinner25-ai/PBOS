/**
 * Reads a TikTok Studio analytics export (CSV) into post rows. TikTok does not publish one fixed layout and it changes by
 * language and version, so columns are found by name, not position. Nothing is invented: a column that is not in the file
 * stays empty, a row with no usable date is skipped and counted, and numbers must be plain non-negative whole numbers.
 * Pure (no I/O), so it is tested.
 */
import type { SyncedPostRow } from './ports';

export const MAX_CSV_BYTES = 1_000_000;
export const MAX_CSV_ROWS = 2000;

/** RFC 4180 style: quoted fields, doubled quotes, newlines inside quotes. The delimiter (, ; or tab) is detected from the header line. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const count = (c: string) => firstLine.split(c).length - 1;
  const delim = count('\t') > count(',') && count('\t') > count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const COLUMNS: Record<'title' | 'date' | 'views' | 'likes' | 'comments' | 'shares' | 'saves' | 'url', string[]> = {
  title: ['video title', 'title', 'video description', 'description', 'caption', 'video'],
  date: ['post time', 'posted time', 'publish time', 'published time', 'post date', 'posted date', 'publish date', 'published date', 'date posted', 'date', 'time', 'created time'],
  views: ['video views', 'total views', 'views', 'plays', 'total plays', 'video plays'],
  likes: ['likes', 'total likes', 'like count'],
  comments: ['comments', 'total comments', 'comment count'],
  shares: ['shares', 'total shares', 'share count'],
  saves: ['saves', 'total saves', 'favorites', 'total favorites', 'add to favorites', 'bookmarks'],
  url: ['video link', 'link', 'url', 'video url', 'post link', 'share url'],
};

export function mapColumns(header: string[]): Partial<Record<keyof typeof COLUMNS, number>> {
  const names = header.map(norm);
  const out: Partial<Record<keyof typeof COLUMNS, number>> = {};
  for (const key of Object.keys(COLUMNS) as Array<keyof typeof COLUMNS>) {
    for (const candidate of COLUMNS[key]) {
      const at = names.indexOf(candidate);
      if (at >= 0) { out[key] = at; break; }
    }
  }
  return out;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** ISO, "2026-12-05 14:30", "12/05/2026" (US month first, or day first when the first number is over 12), "Dec 5, 2026", "5 Dec 2026". Returns an ISO string or null. */
export function parseDate(raw: string, now: Date): string | null {
  const s = raw.trim();
  if (!s) return null;
  let y: number, m: number, d: number, rest = '';
  let mt = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(.*)$/.exec(s);
  if (mt) { y = +mt[1]; m = +mt[2]; d = +mt[3]; rest = mt[4]; }
  else if ((mt = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(.*)$/.exec(s))) {
    const a = +mt[1], b = +mt[2];
    if (a > 12) { d = a; m = b; } else { m = a; d = b; }
    y = +mt[3]; rest = mt[4];
  } else if ((mt = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(.*)$/.exec(s))) {
    m = MONTHS.indexOf(mt[1].slice(0, 3).toLowerCase()) + 1; d = +mt[2]; y = +mt[3]; rest = mt[4];
  } else if ((mt = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})(.*)$/.exec(s))) {
    d = +mt[1]; m = MONTHS.indexOf(mt[2].slice(0, 3).toLowerCase()) + 1; y = +mt[3]; rest = mt[4];
  } else return null;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2016) return null;
  const t = /(\d{1,2}):(\d{2})/.exec(rest);
  const date = new Date(Date.UTC(y, m - 1, d, t ? Math.min(23, +t[1]) : 12, t ? Math.min(59, +t[2]) : 0));
  if (date.getUTCMonth() !== m - 1 || date.getTime() > now.getTime() + 86_400_000) return null;
  return date.toISOString();
}

/** "1,234" or "1 234" or "1234" → 1234. Anything else (blank, "-", "1.2K", negative) → null, never a guess. */
export function parseCount(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const s = raw.trim().replace(/[,\s\u00a0]/g, '');
  if (!/^\d{1,10}$/.test(s)) return null;
  const n = Number(s);
  return n <= 2_000_000_000 ? n : null;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export type TikTokImport = { rows: SyncedPostRow[]; skipped: number; notes: string[] };

export function tiktokRows(table: string[][], now: Date): { ok: true; result: TikTokImport } | { ok: false; error: string } {
  if (table.length < 2) return { ok: false, error: 'That file has no video rows. Export the content table from TikTok Studio and try again.' };
  const cols = mapColumns(table[0]);
  if (cols.date === undefined || cols.views === undefined) {
    return { ok: false, error: 'I could not find the date and views columns. Use TikTok Studio > Analytics > Content > Download data, and keep the header row.' };
  }
  const body = table.slice(1, MAX_CSV_ROWS + 1);
  const rows: SyncedPostRow[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const r of body) {
    const published = parseDate(r[cols.date] ?? '', now);
    const views = parseCount(r[cols.views]);
    if (!published || views === null) { skipped += 1; continue; }
    const title = (cols.title !== undefined ? (r[cols.title] ?? '').replace(/\s+/g, ' ').trim() : '').slice(0, 200);
    const link = cols.url !== undefined ? (r[cols.url] ?? '').trim() : '';
    const url = /^https:\/\/(www\.|vm\.|vt\.)?tiktok\.com\/[^\s]{1,300}$/i.test(link) ? link : null;
    const idFromUrl = url ? /\/video\/(\d{8,25})/.exec(url)?.[1] : undefined;
    // Stable id, so uploading a newer export updates the same posts instead of adding copies.
    const external_id = idFromUrl ? `tt:${idFromUrl}` : `csv:${published.slice(0, 16)}:${slug(title) || 'untitled'}`;
    if (seen.has(external_id)) { skipped += 1; continue; }
    seen.add(external_id);
    rows.push({
      platform: 'TikTok', format: 'Short video', title: title || null, published_at: published, views,
      likes: cols.likes !== undefined ? parseCount(r[cols.likes]) : null, comments: cols.comments !== undefined ? parseCount(r[cols.comments]) : null,
      shares: cols.shares !== undefined ? parseCount(r[cols.shares]) : null, saves: cols.saves !== undefined ? parseCount(r[cols.saves]) : null,
      external_id, external_url: url, source: 'tiktok_csv',
    });
  }
  if (rows.length === 0) return { ok: false, error: 'No row had both a readable date and a views number, so nothing was imported.' };
  const notes: string[] = [];
  if (table.length - 1 > MAX_CSV_ROWS) notes.push(`Only the first ${MAX_CSV_ROWS} rows were read.`);
  for (const [k, label] of [['likes', 'likes'], ['comments', 'comments'], ['shares', 'shares'], ['saves', 'saves']] as const) {
    if (cols[k] === undefined) notes.push(`The file has no ${label} column, so ${label} stay empty.`);
  }
  return { ok: true, result: { rows, skipped, notes } };
}
