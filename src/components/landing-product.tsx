/**
 * Two drawn illustrations of the product for the landing page: the agent proposing something for approval, and the
 * Studio timeline. They are drawings with example wording, not screenshots, and carry no figures. The page says so.
 */
export function LandingProduct() {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <figure className="rounded-lg border border-border bg-card p-4" aria-labelledby="fig-agent">
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground" aria-hidden="true">
          <span className="h-2 w-2 rounded-full bg-border" /><span className="h-2 w-2 rounded-full bg-border" /><span className="h-2 w-2 rounded-full bg-border" />
          <span className="ml-2">Agent</span>
        </div>
        <div className="space-y-3 text-sm" aria-hidden="true">
          <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-muted px-3 py-2">Follow up with the brand that has not replied this week.</p>
          <p className="max-w-[90%] rounded-lg border border-border px-3 py-2">I found one deal waiting on a reply. I wrote a short follow-up and put it below. Nothing is sent until you approve it.</p>
          <div className="rounded-lg border border-border p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Email draft · waiting for you</p>
            <p className="mt-1 font-medium">Quick follow-up on our collaboration</p>
            <p className="mt-1 text-muted-foreground">Hi, just checking in on the proposal I sent. Happy to adjust the scope if that helps…</p>
            <div className="mt-3 flex gap-2">
              <span className="rounded-md bg-primary px-3 py-1 text-xs text-primary-foreground">Approve and send</span>
              <span className="rounded-md border border-border px-3 py-1 text-xs">Edit</span>
              <span className="rounded-md border border-border px-3 py-1 text-xs">Dismiss</span>
            </div>
          </div>
        </div>
        <figcaption id="fig-agent" className="mt-4 text-sm text-muted-foreground">The agent prepares the work. You press the button that sends it.</figcaption>
      </figure>

      <figure className="rounded-lg border border-border bg-card p-4" aria-labelledby="fig-studio">
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground" aria-hidden="true">
          <span className="h-2 w-2 rounded-full bg-border" /><span className="h-2 w-2 rounded-full bg-border" /><span className="h-2 w-2 rounded-full bg-border" />
          <span className="ml-2">Studio</span>
        </div>
        <div className="space-y-3 text-sm" aria-hidden="true">
          <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-3">
            <div className="flex aspect-[9/16] items-end rounded-md border border-border bg-muted p-1.5 text-[10px] leading-tight">your captions appear here</div>
            <div className="space-y-2">
              <p className="rounded-lg border border-border px-3 py-2">Find the best 30 seconds and make it vertical.</p>
              <p className="rounded-lg border border-dashed border-border px-3 py-2 text-muted-foreground">Proposal: keep 0:42 to 1:12, crop to 9:16, add captions. <span className="text-foreground">Apply · Undo</span></p>
            </div>
          </div>
          <div className="space-y-1.5 rounded-md border border-border p-2">
            <div className="flex gap-1"><span className="h-5 flex-[3] rounded bg-muted" /><span className="h-5 flex-[1] rounded bg-border" /><span className="h-5 flex-[2] rounded bg-muted" /></div>
            <div className="flex gap-1"><span className="h-3 flex-[2] rounded-sm border border-border" /><span className="h-3 flex-[3] rounded-sm border border-border" /><span className="h-3 flex-[1] rounded-sm border border-border" /></div>
          </div>
        </div>
        <figcaption id="fig-studio" className="mt-4 text-sm text-muted-foreground">Edit in your browser. The assistant proposes a change; you apply it and can undo it.</figcaption>
      </figure>
    </div>
  );
}
