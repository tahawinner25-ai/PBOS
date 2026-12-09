import { AsyncLocalStorage } from 'node:async_hooks';
import type { CreatorContext } from '@/lib/auth';

/**
 * A creator context for background runs, where nobody is signed in. Only the scheduled agent route sets it, and only
 * after the CRON_SECRET check. `getCreatorContext()` consults it first, so the server actions the agent's tools call
 * work unchanged. The scope is the async call chain of `fn`; it never leaks to other requests.
 */
const store = new AsyncLocalStorage<CreatorContext>();

export function runAsCreator<T>(ctx: CreatorContext, fn: () => Promise<T>): Promise<T> {
  return store.run(ctx, fn);
}

export function headlessCreator(): CreatorContext | null {
  return store.getStore() ?? null;
}
