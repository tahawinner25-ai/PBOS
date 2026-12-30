// Browser side of the Studio AI assistant: sends the typed request plus the timeline NUMBERS (never media or file names)
// to /api/studio/assistant, then checks the answer again against the live timeline. Changes nothing by itself.

import { formatSeconds, PROPOSAL_VERSION, snapshotRevision, validateProposal, type EditOperation, type EditProposal } from "@/lib/studio/edit-proposal";
import type { SpeechLine } from "@/lib/studio/speech";
import type { StudioHost } from "./host-types";
import { readTimelineView } from "./proposal-apply";

export interface ShownProposal {
	proposal: EditProposal;
	lines: string[];
	seconds: number;
	/** The clips as they were when the proposal was made, for the creator's own reference. */
	clips: string[];
}

export type ProposalAnswer =
	| { ok: true; shown: ShownProposal }
	/** code "ai_unavailable" means the server has no DeepSeek key; callers may fall back to the built-in editor. */
	| { ok: false; error: string; code?: string };

export interface ProposalExtras {
	/** Spoken lines, only when the creator switched on "Let the AI read what is said". */
	speech?: SpeechLine[];
	/** The creator's earlier typed requests, for follow-ups. */
	recent?: string[];
}

export async function requestProposal(host: StudioHost, text: string, extras: ProposalExtras = {}): Promise<ProposalAnswer> {
	const view = readTimelineView(host);
	if (view.snapshot.clips.length === 0) return { ok: false, error: "Import a video and put it on the timeline first.", code: "empty" };
	if (view.snapshot.complex) {
		return { ok: false, error: "This timeline has overlay clips or a custom frame size, which the assistant cannot rebuild safely. Edit this one by hand, or remove those first.", code: "unsupported" };
	}
	try {
		const res = await fetch("/api/studio/assistant", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ request: text, snapshot: view.snapshot, ...(extras.speech?.length ? { speech: extras.speech } : {}), ...(extras.recent?.length ? { recent: extras.recent } : {}) }),
			signal: AbortSignal.timeout(85_000),
		});
		const data = (await res.json().catch(() => null)) as { error?: string; code?: string; proposal?: unknown } | null;
		if (!res.ok || !data?.proposal) return { ok: false, error: data?.error ?? "The assistant could not answer. Nothing was changed.", code: data?.code };
		const now = readTimelineView(host);
		const checked = validateProposal(data.proposal, now.snapshot);
		if (!checked.ok) return { ok: false, error: checked.error, code: "invalid_proposal" };
		return {
			ok: true,
			shown: {
				proposal: checked.proposal,
				lines: checked.edit.lines,
				seconds: checked.edit.seconds,
				clips: now.snapshot.clips.map((c, i) => `Clip ${i + 1}: ${now.names[i] ?? "video"}, ${formatSeconds(c.start)}–${formatSeconds(c.end)}`),
			},
		};
	} catch (e) {
		const timedOut = e instanceof DOMException && e.name === "TimeoutError";
		return { ok: false, error: timedOut ? "The assistant took too long. Nothing was changed. Try again." : "Could not reach the assistant. Nothing was changed.", code: timedOut ? "timeout" : "network" };
	}
}

/**
 * A proposal Studio builds itself (colour looks, silence removal) from operations it computed locally. It goes through
 * the same validation as an AI proposal and is shown the same way, so nothing changes until the creator presses Apply.
 */
export function proposalFromOperations(host: StudioHost, summary: string, operations: EditOperation[], note?: string): ProposalAnswer {
	const view = readTimelineView(host);
	const checked = validateProposal(
		{ version: PROPOSAL_VERSION, revision: snapshotRevision(view.snapshot), summary, operations, ...(note ? { note } : {}) },
		view.snapshot,
	);
	if (!checked.ok) return { ok: false, error: checked.error, code: "invalid_proposal" };
	return {
		ok: true,
		shown: {
			proposal: checked.proposal,
			lines: checked.edit.lines,
			seconds: checked.edit.seconds,
			clips: view.snapshot.clips.map((c, i) => `Clip ${i + 1}: ${view.names[i] ?? "video"}, ${formatSeconds(c.start)}–${formatSeconds(c.end)}`),
		},
	};
}
