"use client";

// "Propose edits with AI": the creator describes an edit, the server asks DeepSeek for a JSON proposal (numbers only,
// no media), the panel shows it in plain language, and NOTHING changes until the creator presses Apply.
// Export and Save to my library are separate buttons elsewhere and are never triggered from here.

import { useRef, useState } from "react";
import { Button } from "@/opencut/components/ui/button";
import { formatSeconds, MAX_REQUEST_CHARS, validateProposal, type EditProposal } from "@/lib/studio/edit-proposal";
import type { StudioHost } from "./host-types";
import { applyProposal, readTimelineView } from "./proposal-apply";

interface Shown {
	proposal: EditProposal;
	lines: string[];
	seconds: number;
	/** The clips as they were when the proposal was made, for the creator's own reference. */
	clips: string[];
}

const EXAMPLES = ["Trim the first two seconds of clip 1", "Make it vertical with a title that says “Summer 2026”", "Put the clips in reverse order and mute clip 2"];

export function ProposalPanel({ host }: { host: StudioHost }) {
	const [request, setRequest] = useState("");
	const [busy, setBusy] = useState<"asking" | "applying" | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [status, setStatus] = useState<string | null>(null);
	const [shown, setShown] = useState<Shown | null>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const statusRef = useRef<HTMLParagraphElement>(null);

	async function ask() {
		const text = request.trim();
		if (busy || text.length < 3) return;
		setError(null);
		setStatus(null);
		const view = readTimelineView(host);
		if (view.snapshot.clips.length === 0) { setError("Import a video and put it on the timeline first."); return; }
		if (view.snapshot.complex) { setError("This timeline has overlay clips, speed changes, gaps or a custom frame size, which the assistant cannot rebuild safely. Edit this one by hand."); return; }
		setBusy("asking");
		try {
			const res = await fetch("/api/studio/assistant", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ request: text, snapshot: view.snapshot }),
				signal: AbortSignal.timeout(55_000),
			});
			const data = (await res.json().catch(() => null)) as { error?: string; proposal?: unknown; lines?: string[]; seconds?: number } | null;
			if (!res.ok || !data?.proposal) {
				setError(data?.error ?? "The assistant could not answer. Nothing was changed.");
				return;
			}
			// Second check, in the browser, against the timeline as it is now.
			const now = readTimelineView(host);
			const checked = validateProposal(data.proposal, now.snapshot);
			if (!checked.ok) { setError(checked.error); return; }
			setShown({
				proposal: checked.proposal,
				lines: checked.edit.lines,
				seconds: checked.edit.seconds,
				clips: now.snapshot.clips.map((c, i) => `Clip ${i + 1}: ${now.names[i] ?? "video"}, ${formatSeconds(c.start)}–${formatSeconds(c.end)}`),
			});
			requestAnimationFrame(() => heading.current?.focus());
		} catch (e) {
			setError(e instanceof DOMException && e.name === "TimeoutError" ? "The assistant took too long. Nothing was changed. Try again." : "Could not reach the assistant. Nothing was changed.");
		} finally {
			setBusy(null);
		}
	}

	async function apply() {
		if (!shown || busy) return;
		setBusy("applying");
		setError(null);
		try {
			const result = await applyProposal(host, shown.proposal);
			if (result.ok) {
				setStatus(result.message);
				setShown(null);
				requestAnimationFrame(() => statusRef.current?.focus());
			} else {
				setError(result.error);
				if (result.stale) setShown(null);
			}
		} finally {
			setBusy(null);
		}
	}

	return (
		<details className="border-t px-3 py-2 text-xs">
			<summary className="focus-visible:ring-ring cursor-pointer rounded font-medium focus-visible:outline-none focus-visible:ring-2">Propose edits with AI (DeepSeek)</summary>
			<div className="mt-2 space-y-2">
				<p className="text-muted-foreground">
					Describe an edit and I will propose it. Nothing changes until you press <strong>Apply edits</strong>. Export and Save to my library are separate and never happen from here.
				</p>
				<details className="text-muted-foreground">
					<summary className="cursor-pointer">What the AI can and cannot see</summary>
					<p className="mt-1">
						It gets only what you type and a list of numbers: each clip&rsquo;s length, trim points and volume, the frame shape, and the words of captions already on the timeline. It never receives your video, audio, frames, thumbnails or file names, and it cannot watch or listen, so it cannot find silence, speech, scenes or beats. Tell it exact times instead (&ldquo;cut 0:12 to 0:20&rdquo;).
					</p>
				</details>
				<label htmlFor="studio-ai-request" className="block font-medium">What should change?</label>
				<textarea
					id="studio-ai-request"
					value={request}
					onChange={(e) => setRequest(e.target.value)}
					onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void ask(); } }}
					maxLength={MAX_REQUEST_CHARS}
					rows={3}
					aria-describedby="studio-ai-hint"
					placeholder={EXAMPLES[0]}
					className="border-input bg-background focus-visible:ring-ring w-full resize-none rounded-md border px-2 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2"
				/>
				<p id="studio-ai-hint" className="text-muted-foreground">Ctrl or Cmd + Enter to send. Examples: {EXAMPLES.slice(1).join(" · ")}</p>
				<Button size="sm" onClick={() => void ask()} disabled={busy !== null || request.trim().length < 3}>
					{busy === "asking" ? "Asking…" : shown ? "Propose again" : "Propose edits"}
				</Button>

				<div aria-live="polite" role="status">
					{busy === "asking" ? <p className="text-muted-foreground">Waiting for DeepSeek to write a proposal. Your timeline is not touched.{shown ? " The proposal below stays until the new one arrives." : ""}</p> : null}
					{busy === "applying" ? <p className="text-muted-foreground">Applying to the timeline…</p> : null}
					{status ? <p ref={statusRef} tabIndex={-1} className="rounded-md bg-accent p-2 focus:outline-none">{status}</p> : null}
				</div>
				{error ? <p role="alert" className="border-destructive/40 text-destructive rounded-md border p-2">{error}</p> : null}

				{shown ? (
					<section aria-labelledby="studio-ai-proposal" className="bg-accent/40 space-y-2 rounded-md border p-2">
						<h3 id="studio-ai-proposal" ref={heading} tabIndex={-1} className="text-sm font-semibold focus:outline-none">Proposed edit</h3>
						<p>{shown.proposal.summary || "No summary."}</p>
						{shown.lines.length ? (
							<ol className="list-decimal space-y-0.5 pl-5">{shown.lines.map((l, i) => <li key={i}>{l}</li>)}</ol>
						) : (
							<p className="text-muted-foreground">No timeline changes.</p>
						)}
						{shown.lines.length ? <p className="text-muted-foreground">The edit would be {formatSeconds(shown.seconds)} long. Press undo after applying to go back.</p> : null}
						{shown.proposal.note ? <p><strong>Note:</strong> {shown.proposal.note}</p> : null}
						<details className="text-muted-foreground">
							<summary className="cursor-pointer">Clips this refers to</summary>
							<ul className="mt-1 space-y-0.5">{shown.clips.map((c) => <li key={c}>{c}</li>)}</ul>
						</details>
						<div className="flex gap-2">
							<Button size="sm" onClick={() => void apply()} disabled={busy !== null || shown.lines.length === 0}>Apply edits</Button>
							<Button size="sm" variant="outline" onClick={() => setShown(null)} disabled={busy !== null}>Discard</Button>
						</div>
					</section>
				) : null}
			</div>
		</details>
	);
}
