/**
 * Studio project backup: what may be stored in the account. Pure, no network. The stored text is the edit structure only:
 * the thumbnail (an image) is dropped, and nothing here ever holds a media file.
 */
export const MAX_BACKUP_BYTES = 800_000;
export const MAX_BACKUPS = 20;

export type BackupJson = { metadata: { id: string; name: string; [k: string]: unknown }; scenes: unknown[]; [k: string]: unknown };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Checks the text a browser sends, returns the cleaned object or why it was refused. The client text is untrusted. */
export function parseBackup(text: unknown): { ok: true; value: BackupJson; bytes: number; name: string } | { ok: false; error: string } {
  if (typeof text !== 'string' || text.length === 0) return { ok: false, error: 'There is nothing to back up.' };
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: 'This project is too large to back up to your account (limit 800 KB of edit data).' };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'The project data was not readable.' }; }
  if (!isObj(raw) || !isObj(raw.metadata) || !Array.isArray(raw.scenes)) return { ok: false, error: 'This does not look like a Studio project.' };
  const id = raw.metadata.id;
  const name = raw.metadata.name;
  if (typeof id !== 'string' || id.length < 1 || id.length > 100) return { ok: false, error: 'The project has no valid id.' };
  const cleanName = (typeof name === 'string' ? name : '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200) || 'Untitled project';
  const value = { ...raw, metadata: { ...raw.metadata, name: cleanName, thumbnail: undefined } } as unknown as BackupJson;
  const out = JSON.stringify(value);
  return { ok: true, value, bytes: out.length, name: cleanName };
}
