'use client';

import dynamic from 'next/dynamic';
import type { LibraryVideo, StudioPlan } from '@/lib/studio/types';

// The editor needs WebAssembly, WebGPU/WebGL and browser storage, so it is never rendered on the server.
const StudioShell = dynamic(() => import('@/opencut/components/editor/studio-shell').then((m) => m.StudioShell), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-muted-foreground" role="status">Opening the Studio…</div>,
});

export function StudioApp({ library, plan, planRequested }: { library: LibraryVideo[]; plan: StudioPlan | null; planRequested: boolean }) {
  return <StudioShell library={library} plan={plan} planRequested={planRequested} />;
}
