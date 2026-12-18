/** Next.js calls this for every uncaught server error (pages, route handlers, server actions). */
export async function onRequestError(error: unknown, request: { path: string }): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { reportError } = await import('@/lib/server/error-report');
  await reportError(error, { source: 'server', route: request.path });
}
