'use client';

import { useEffect } from 'react';

/** Cards marked data-fx tilt a little and light up under a mouse pointer. Off for touch and reduced motion. */
export function PointerGlow() {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const move = (e: PointerEvent) => {
      if (!fine.matches || still.matches || document.documentElement.dataset.motion === 'reduce') return;
      const card = (e.target as Element | null)?.closest?.<HTMLElement>('[data-fx]');
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const y = (e.clientY - r.top) / r.height;
      card.style.setProperty('--mx', `${x * 100}%`);
      card.style.setProperty('--my', `${y * 100}%`);
      card.style.setProperty('--rx', `${(0.5 - y) * 6}deg`);
      card.style.setProperty('--ry', `${(x - 0.5) * 6}deg`);
    };
    const leave = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.<HTMLElement>('[data-fx]');
      if (!card || (e.relatedTarget instanceof Node && card.contains(e.relatedTarget))) return;
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
    };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerout', leave, { passive: true });
    return () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerout', leave); };
  }, []);
  return null;
}
