'use client';

import Image from 'next/image';
import { Shot } from './shot';
import { useEffect, useRef, useState } from 'react';
import styles from '@/app/(public)/landing.module.css';

export type StoryStep = { name: string; text: string; shot: string; width: number; height: number; phone: readonly [number, number]; alt: string };

/**
 * The five-step loop. On wide screens the picture stays in place (CSS sticky) while the steps scroll past, and the
 * step in the middle of the screen chooses the picture. On phones, with reduced motion or without script, each step
 * simply shows its own picture underneath.
 */
export function Story({ steps }: { steps: ReadonlyArray<StoryStep> }) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!('IntersectionObserver' in window) || !list.current) return;
    const items = Array.from(list.current.children);
    const observer = new IntersectionObserver(
      (entries) => { for (const e of entries) if (e.isIntersecting) setActive(items.indexOf(e.target)); },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    items.forEach((i) => observer.observe(i));
    return () => observer.disconnect();
  }, []);

  return (
    <div className={`${styles.wrap} ${styles.story}`}>
      <ol ref={list} className={styles.storySteps}>
        {steps.map((s, i) => (
          <li key={s.name} data-active={i === active}>
            <p className={styles.stepNo}>{i + 1} of {steps.length}</p>
            <h3 className={styles.h3}>{s.name}</h3>
            <p className={styles.lead}>{s.text}</p>
            <Shot className={styles.stepShot} name={s.shot} width={s.width} height={s.height} phone={s.phone} alt={s.alt} />
          </li>
        ))}
      </ol>
      <div className={styles.stage} aria-hidden="true">
        <div>
          {steps.map((s, i) => (
            <Image key={s.name} data-active={i === active} src={`/landing/${s.shot}.webp`} width={s.width} height={s.height} alt="" sizes="(max-width: 60rem) 1px, 40rem" />
          ))}
        </div>
        <p className={styles.fine}>Demo workspace. Example, not real data.</p>
      </div>
    </div>
  );
}
