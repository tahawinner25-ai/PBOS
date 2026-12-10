'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { StudioApp } from '@/components/studio-app';
import { setStudioParked } from '@/opencut/editor/parked';
import type { LibraryVideo, StudioPlan } from '@/lib/studio/types';

type StudioProps = { library: LibraryVideo[]; plan: StudioPlan | null; planRequested: boolean };
type Ctx = { setProps: (p: StudioProps) => void; setSlot: (el: HTMLElement | null) => void };
const StudioCtx = createContext<Ctx | null>(null);

/**
 * Keeps ONE Studio alive for the whole visit. Leaving the Studio page does not unmount it: the editor is moved out of
 * sight (still full size, so rendering and background work continue) and moved back into the page when the creator
 * returns. The timeline, imported media, the assistant chat and anything it is working on are therefore never reset by
 * switching pages. Nothing is created until the creator first opens the Studio.
 */
export function StudioHostProvider({ children }: { children: React.ReactNode }) {
  const [props, setProps] = useState<StudioProps | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [holder, setHolder] = useState<HTMLElement | null>(null);
  const parkRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = document.createElement('div');
    el.style.width = '100%';
    el.style.height = '100%';
    setHolder(el);
  }, []);

  useEffect(() => {
    if (!holder) return;
    const target = slot ?? parkRef.current;
    if (target && holder.parentElement !== target) target.appendChild(holder);
    setStudioParked(!slot);
  }, [holder, slot, props]);

  return (
    <StudioCtx.Provider value={{ setProps, setSlot }}>
      {children}
      <div ref={parkRef} aria-hidden="true" inert style={{ position: 'fixed', left: -10000, top: 0, width: 1280, height: 720, overflow: 'hidden', pointerEvents: 'none' }} />
      {holder && props
        ? createPortal(
            <>
              {/* The editor's own styles (Tailwind 4, compiled separately from PBOS's Tailwind 3). Kept loaded while parked. */}
              <link rel="stylesheet" href="/studio/opencut.css" precedence="default" />
              <StudioApp library={props.library} plan={props.plan} planRequested={props.planRequested} />
            </>,
            holder,
          )
        : null}
    </StudioCtx.Provider>
  );
}

/** Where the Studio shows on the Studio page. Hands the page's data to the persistent Studio and reserves its space. */
export function StudioSlot({ library, plan, planRequested }: StudioProps) {
  const ctx = useContext(StudioCtx);
  const setProps = ctx?.setProps;
  useEffect(() => {
    setProps?.({ library, plan, planRequested });
  }, [setProps, library, plan, planRequested]);
  if (!ctx) return <StudioApp library={library} plan={plan} planRequested={planRequested} />;
  return <div ref={ctx.setSlot} className="h-full" />;
}
