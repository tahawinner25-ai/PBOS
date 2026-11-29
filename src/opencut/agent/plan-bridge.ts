// Puts the edit PBOS's own agent planned (a StudioPlan) onto the timeline.
// The plan only ever names videos in the creator's library; they were re-checked for that creator on the server.

import type { LibraryVideo, StudioPlan } from "@/lib/studio/types";
import type { HostAsset, StudioHost } from "./host-types";

export interface PlanResult {
	ok: boolean;
	message: string;
	clips: number;
	texts: number;
}

/**
 * @param download fetches one library video as a File (a short-lived signed link, checked server side); null if it could not be opened.
 */
export async function applyStudioPlan(
	host: StudioHost,
	plan: StudioPlan,
	download: (video: LibraryVideo) => Promise<File | null>,
	onProgress?: (done: number, total: number) => void,
): Promise<PlanResult> {
	const wanted = Array.from(new Map(plan.clips.map((c) => [c.video.id, c.video])).values());
	const imported = new Map<string, HostAsset>();
	let n = 0;
	for (const video of wanted) {
		const file = await download(video);
		n += 1;
		onProgress?.(n, wanted.length);
		if (!file) return { ok: false, message: `Could not open "${video.label ?? "a video"}" from your library. Nothing was changed.`, clips: 0, texts: 0 };
		const asset = await host.importFile(file);
		if (!asset) return { ok: false, message: `"${video.label ?? "A video"}" could not be read. Nothing was changed.`, clips: 0, texts: 0 };
		imported.set(video.id, asset);
	}

	return host.group(async () => {
		const clips = plan.clips.flatMap((c) => {
			const asset = imported.get(c.video.id);
			if (!asset) return [];
			// The plan was written from the library's recorded length; the real file wins.
			const end = Math.min(c.end, asset.duration || c.end);
			return end > c.start ? [{ assetId: asset.id, start: c.start, end, volume: c.volume }] : [];
		});
		const length = await host.buildSequence(clips);
		// After the clips: OpenCut resets the canvas to the first clip's size when it inserts into an empty timeline.
		await host.setAspect(plan.aspect);
		// A caption that starts after the real end of the edit is left out rather than forced in.
		const texts = plan.texts.filter((t) => t.start < length).map((t) => ({ ...t, end: Math.min(t.end, length) }));
		if (texts.length) await host.addTexts(texts);
		host.seek(0);
		return {
			ok: true,
			message: `Loaded the edit your agent planned: ${clips.length} clip${clips.length === 1 ? "" : "s"}${texts.length ? `, ${texts.length} caption${texts.length === 1 ? "" : "s"}` : ""}. Nothing is exported yet.`,
			clips: clips.length,
			texts: texts.length,
		};
	});
}
