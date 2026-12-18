/** Tells the server a page crashed (it forwards to error tracking when configured). Never throws; sends no page content. */
export function reportClientError(error: Error & { digest?: string }): void {
  try {
    const body = JSON.stringify({ name: error.name, message: error.message, stack: error.stack, path: typeof location === 'undefined' ? '' : location.pathname });
    void fetch('/api/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
  } catch {
    /* ignore */
  }
}
