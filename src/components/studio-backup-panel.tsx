'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { backUpStudioProject, deleteStudioBackup, getStudioBackup, listStudioBackups, type BackupRow } from '@/actions/studio-backups';

type Local = { id: string; name: string; updatedAt: string };

/** Loads the browser-side storage only when it is needed: it touches IndexedDB, which the server does not have. */
const storage = async () => (await import('@/opencut/services/storage/service')).storageService;

export function StudioBackupPanel() {
  const [local, setLocal] = useState<Local[]>([]);
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const refresh = useCallback(async () => {
    try {
      const projects = await (await storage()).exportSerializedProjects();
      setLocal(projects.map((p) => ({ id: p.metadata.id, name: p.metadata.name, updatedAt: p.metadata.updatedAt })));
    } catch { setLocal([]); }
    const r = await listStudioBackups();
    if (r.ok) setBackups(r.data ?? []);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const say = (ok: boolean, text: string) => setMsg({ ok, text });

  const backUp = (id: string) => start(async () => {
    try {
      const projects = await (await storage()).exportSerializedProjects();
      const p = projects.find((x) => x.metadata.id === id);
      if (!p) return say(false, 'That project is no longer in this browser.');
      const r = await backUpStudioProject(JSON.stringify(p));
      say(r.ok, r.ok ? (r.message ?? 'Backed up.') : r.error);
      await refresh();
    } catch { say(false, 'The backup could not be made. Nothing was changed.'); }
  });

  const restore = (id: string) => start(async () => {
    const r = await getStudioBackup(id);
    if (!r.ok || !r.data) return say(false, r.ok ? 'Empty backup.' : r.error);
    try {
      await (await storage()).importSerializedProject({ serialized: JSON.parse(r.data) });
      say(true, 'Restored as a new project. Reloading so Studio can open it. Re-import the video files it used.');
      setTimeout(() => window.location.reload(), 1200);
    } catch { say(false, 'The backup could not be restored. Nothing was changed.'); }
  });

  const remove = (id: string) => start(async () => {
    const r = await deleteStudioBackup(id);
    say(r.ok, r.ok ? (r.message ?? 'Deleted.') : r.error);
    await refresh();
  });

  return (
    <details className="mt-4 rounded-lg border p-4 text-sm">
      <summary className="cursor-pointer font-medium">Back up projects to your account</summary>
      <p className="mt-2 text-muted-foreground">Projects live in this browser. A backup saves the edit data (cuts, captions, text, settings) to your account so you can restore it here or on another device. It does not include your video files: import them again after restoring.</p>
      {msg && <p role="status" className={`mt-2 ${msg.ok ? 'text-muted-foreground' : 'text-destructive'}`}>{msg.text}</p>}
      <h3 className="mt-4 font-medium">In this browser</h3>
      {local.length === 0 ? <p className="text-muted-foreground">No projects yet.</p> : (
        <ul className="mt-1 space-y-1">{local.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3"><span className="truncate">{p.name}</span>
            <button type="button" disabled={pending} onClick={() => backUp(p.id)} className="shrink-0 underline disabled:opacity-60">Back up</button></li>
        ))}</ul>
      )}
      <h3 className="mt-4 font-medium">In your account</h3>
      {backups.length === 0 ? <p className="text-muted-foreground">No backups yet.</p> : (
        <ul className="mt-1 space-y-1">{backups.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3"><span className="truncate">{b.name} <span className="text-xs text-muted-foreground">· {new Date(b.updated_at).toLocaleString()}</span></span>
            <span className="flex shrink-0 gap-3"><button type="button" disabled={pending} onClick={() => restore(b.id)} className="underline disabled:opacity-60">Restore as copy</button>
              <button type="button" disabled={pending} onClick={() => remove(b.id)} className="underline disabled:opacity-60">Delete</button></span></li>
        ))}</ul>
      )}
    </details>
  );
}
