// Applies a validated AI edit proposal to the Studio timeline through StudioHost, the same door the chat editor uses.
// Order of events: read the live timeline, validate the proposal against it (this also rejects a stale proposal),
// work out the whole result in memory, and only then touch the timeline, as ONE undo step. If anything is wrong before
// that point nothing is changed; if the editor fails half way, the single step is undone.

import { snapshotRevision, validateProposal, type EditProposal, type EditSnapshot } from "@/lib/studio/edit-proposal";
import type { HostShape, HostEffect, HostAudio, HostClip, HostText, StudioHost } from "./host-types";

/** The numbers the model may see (no file names), plus what the browser needs to find the source files again. */
export interface TimelineView {
	snapshot: EditSnapshot;
	/** Display names for the creator's own screen. Never sent to the model. */
	names: string[];
	assetByClip: Map<string, string>;
}

export function readTimelineView(host: StudioHost): TimelineView {
	const t = host.readTimeline();
	return {
		snapshot: {
			aspect: t.aspect,
			complex: t.complex,
			clips: t.clips.map((c) => ({ id: c.id, sourceDuration: c.sourceDuration, start: c.start, end: c.end, volume: c.volume, ...(c.speed ? { speed: c.speed } : {}) })),
			texts: t.texts,
			look: t.look,
		},
		names: t.clips.map((c) => c.name),
		assetByClip: new Map(t.clips.map((c) => [c.id, c.assetId])),
	};
}

export type ApplyResult = { ok: true; message: string } | { ok: false; error: string; stale?: boolean };

export async function applyProposal(host: StudioHost, proposal: EditProposal): Promise<ApplyResult> {
	const view = readTimelineView(host);
	if (proposal.revision !== snapshotRevision(view.snapshot)) {
		return { ok: false, stale: true, error: "The timeline changed after this proposal was made, so it was not applied. Ask again to get a proposal for your current edit." };
	}
	const checked = validateProposal(proposal, view.snapshot);
	if (!checked.ok) return { ok: false, error: checked.error };
	const { edit } = checked;
	if (proposal.operations.length === 0) return { ok: false, error: "This proposal changes nothing." };

	const changesClips = proposal.operations.some((o) => o.op !== "set_aspect" && o.op !== "add_text" && o.op !== "set_look" && o.op !== "add_audio" && o.op !== "add_effect" && o.op !== "add_shape");
	const hostClips: HostClip[] = [];
	for (const c of edit.clips) {
		const assetId = view.assetByClip.get(c.origin);
		if (!assetId) return { ok: false, error: "One of the clips is no longer available, so nothing was changed. Ask again." };
		hostClips.push({ assetId, start: c.start, end: c.end, volume: c.volume, ...(c.fadeIn ? { fadeIn: c.fadeIn } : {}), ...(c.fadeOut ? { fadeOut: c.fadeOut } : {}), ...(c.zoom ? { zoom: c.zoom } : {}), ...(c.speed && c.speed !== 1 ? { speed: c.speed } : {}) });
	}
	const texts: HostText[] = edit.texts.map((t) => ({ text: t.text, start: t.start, end: t.end, position: t.position, size: t.size, color: t.color, box: t.box, ...(t.animation ? { animation: t.animation } : {}) }));
	const shapes: HostShape[] = edit.shapes.map((s) => ({ shape: s.shape, size: s.size, color: s.color, position: s.position, start: s.start, end: s.end, ...(s.animation ? { animation: s.animation } : {}) }));
	const aspect = edit.aspect ?? view.snapshot.aspect;

	const sounds: HostAudio[] = edit.audio.map((a) => ({ kind: a.kind, query: a.query, start: a.start, volume: a.volume }));
	const notes: string[] = [];
	let touched = false;
	try {
		await host.group(async () => {
			if (changesClips) {
				touched = true;
				await host.replaceClips(hostClips);
			}
			// Rebuilding the clips resets the frame to the first clip's size, so the frame is always set afterwards.
			if (aspect && (changesClips || aspect !== view.snapshot.aspect)) {
				touched = true;
				await host.setAspect(aspect);
			}
			if (edit.look !== undefined && edit.look !== view.snapshot.look) {
				touched = true;
				host.setLook(edit.look);
			}
			if (texts.length) {
				touched = true;
				await host.addTexts(texts);
			}
			if (shapes.length && host.addShapes) {
				touched = true;
				await host.addShapes(shapes);
			}
			for (const fx of edit.effects) {
				const added = await host.addEffect({ effect: fx.effect, intensity: fx.intensity, start: fx.start, end: fx.end } satisfies HostEffect);
				if (added) touched = true;
				else notes.push("Could not add the blur effect.");
			}
			for (const sound of sounds) {
				const added = await host.addSound(sound);
				if (added.ok) { touched = true; notes.push(`Added “${added.name}” (free, no credit needed).`); }
				else notes.push(`Could not add the ${sound.kind === "music" ? "music" : "sound effect"} “${sound.query}”: ${added.reason}`);
			}
			host.seek(0);
		});
	} catch {
		if (touched) host.undo();
		return { ok: false, error: "The editor could not apply the proposal, so it was undone. Your timeline is as it was." };
	}
	return { ok: true, message: `Applied: ${edit.lines.length} change${edit.lines.length === 1 ? "" : "s"}. Press undo to take them back. Nothing was exported or saved.${notes.length ? ` ${notes.join(" ")}` : ""}` };
}
