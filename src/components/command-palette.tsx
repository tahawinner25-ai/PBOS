'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { PALETTE_ITEMS, filterPalette } from '@/lib/palette';
import { cn } from '@/lib/utils';

/** Ctrl/Cmd+K quick-jump menu, plus a visible button so it can be found without the shortcut. Uses a native dialog (focus trap and Esc for free). */
export function CommandPalette({ className }: { className?: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const results = useMemo(() => filterPalette(PALETTE_ITEMS, query), [query]);

  const open = () => { setQuery(''); setActive(0); ref.current?.showModal(); requestAnimationFrame(() => input.current?.focus()); };
  const close = () => ref.current?.close();
  const go = (href: string) => { close(); router.push(href); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (ref.current?.open) close(); else open();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open and close only touch refs and state setters
  }, []);

  return (
    <>
      <button type="button" onClick={open} className={cn('flex w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground hover:bg-accent/50 hover:text-foreground', className)}>
        <Search aria-hidden="true" className="size-4" />
        <span className="flex-1 text-left">Jump to…</span>
        <kbd className="rounded border border-border px-1.5 text-[0.65rem]">Ctrl K</kbd>
      </button>
      <dialog
        ref={ref}
        aria-label="Jump to a page"
        className="m-auto mt-[12vh] w-[min(32rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-0 text-foreground shadow-2xl backdrop:bg-background/70 backdrop:backdrop-blur-sm"
        onClick={(e) => { if (e.target === ref.current) close(); }}
      >
        <div className="border-b border-border p-3">
          <input
            ref={input}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === 'Enter' && results[active]) { e.preventDefault(); go(results[active].href); }
            }}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
            placeholder="Where to? Try “studio”, “deals”, “connect”"
            className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <ul id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1.5">
          {results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</li> : null}
          {results.map((r, i) => (
            <li key={`${r.href}-${r.label}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button type="button" onMouseEnter={() => setActive(i)} onClick={() => go(r.href)} className={cn('flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm', i === active && 'bg-accent')}>
                <span>{r.label}</span>
                <span className="text-xs text-muted-foreground">{r.group}</span>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
