'use client';

import { useState, useTransition } from 'react';
import { importTikTokCsv, type TikTokImportResult } from '@/actions/tiktok';

export function TikTokImport() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<TikTokImportResult | null>(null);

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h3 className="font-medium">TikTok: import your numbers from a file</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        This is not a live connection. TikTok only lets approved apps read an account, and PBOS is not approved yet. Instead, download your video data and upload it here.
        In TikTok Studio on a computer: Analytics, then Content, pick a date range, then Download data. Upload the .csv file. Uploading a newer file updates the same videos, it does not add copies.
      </p>
      <form
        className="mt-3 flex flex-wrap items-center gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          setResult(null);
          start(async () => { setResult(await importTikTokCsv(data)); });
        }}
      >
        <input type="file" name="file" accept=".csv,.tsv,.txt,text/csv" required aria-label="TikTok Studio data file (.csv)" className="text-sm" />
        <button type="submit" disabled={pending} className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {pending ? 'Importing…' : 'Import'}
        </button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">The file is read once and not kept. Only the numbers and titles in it are saved as your posts.</p>
      <div aria-live="polite" className="mt-2 text-sm">
        {result?.ok ? (
          <div>
            <p className="text-success">Imported {result.imported} TikTok video{result.imported === 1 ? '' : 's'}{result.skipped ? `, skipped ${result.skipped} row${result.skipped === 1 ? '' : 's'} that had no readable date or views` : ''}.</p>
            {result.notes.map((n) => <p key={n} className="text-muted-foreground">{n}</p>)}
          </div>
        ) : result ? <p role="alert" className="text-destructive">{result.error}</p> : null}
      </div>
    </div>
  );
}
