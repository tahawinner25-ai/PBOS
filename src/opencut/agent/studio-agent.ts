// The chat agent: the creator imports video and talks; the agent analyses the footage, plans the cut and builds it
// on the timeline by itself. It only depends on StudioHost, so the same agent drives OpenCut in the app and a fake in tests.

import { describePlan, fadesFor, fmt, HELP, makeBrief, parseIntent, planCuts, revise, tagsOf, type Analysis, type Brief, type Source } from "./brain";
import type { HostAsset, StudioHost } from "./host-types";

export type Analyze = (asset: HostAsset, onProgress?: (p: number) => void) => Promise<Analysis>;

export interface StudioAgent {
	/** What the agent says right after footage is imported. */
	greet(imported: HostAsset[]): string;
	/** Handle one chat message and return the reply. */
	say(text: string, say?: (progress: string) => void): Promise<string>;
	hasEdit(): boolean;
}

const NO_FOOTAGE = "Import a video first (drag it in, or use the import button) and I will edit it for you.";

export function createStudioAgent(host: StudioHost, analyze: Analyze): StudioAgent {
	let brief: Brief | null = null;
	const analyses = new Map<string, Analysis>();

	const sources = (): Source[] =>
		host.assets().map((a) => {
			const source: Source = { id: a.id, name: a.name, kind: a.kind, duration: a.duration, analysis: analyses.get(a.id) };
			return { ...source, tags: tagsOf(source) };
		});

	async function describeClips(progress?: (s: string) => void): Promise<string> {
		const media = host.assets();
		if (!media.length) return NO_FOOTAGE;
		await ensureAnalysed(progress);
		return sources()
			.map((s) => `• ${s.name} (${fmt(s.duration)}): ${(s.tags ?? []).filter((t) => t !== s.kind).join(", ") || s.kind}`)
			.join("\n");
	}

	async function ensureAnalysed(progress?: (s: string) => void) {
		const todo = host.assets().filter((a) => a.kind === "video" && !analyses.has(a.id));
		if (!todo.length) return;
		let done = 0;
		const label = todo.length === 1 ? `"${todo[0].name}"` : `${todo.length} clips`;
		progress?.(`Watching and listening to ${label}…`);
		// A few videos at a time: each one is mostly waiting on the browser's video decoder, so they overlap well.
		const queue = [...todo];
		const worker = async () => {
			for (let a = queue.shift(); a; a = queue.shift()) {
				try {
					analyses.set(a.id, await analyze(a));
				} catch {
					// A clip that cannot be sampled is still edited, just without scene or motion information.
				}
				done += 1;
				if (todo.length > 1) progress?.(`Watching and listening… ${done}/${todo.length} clips`);
			}
		};
		await Promise.all(Array.from({ length: Math.min(3, todo.length) }, worker));
	}

	async function edit(next: Brief, progress?: (s: string) => void): Promise<string> {
		const media = host.assets().filter((a) => a.kind !== "audio");
		if (!media.length) return NO_FOOTAGE;
		await ensureAnalysed(progress);
		progress?.("Choosing the best moments and ordering the story…");
		const cuts = planCuts(sources(), next);
		if (!cuts.length) return "I could not find usable moments in that footage.";
		// A reel, short, story or TikTok is vertical: switch the canvas to 9:16 so the export is ready to post.
		const vertical = /\b(reel|reels|tiktok|shorts?|stor(?:y|ies)|vertical|9:16)\b/i.test(next.text);
		const length = await host.group(async () => {
			const fades = fadesFor(cuts, next.pace);
			const total = await host.buildSequence(cuts.map((c, i) => ({ assetId: c.sourceId, start: c.start, end: c.end, volume: 1, ...fades[i] })));
			host.seek(0);
			return total;
		});
		// Building the sequence resets the canvas to the first clip, so the vertical canvas is set after it.
		if (vertical) await host.setAspect("9:16");
		brief = next;
		const dark = sources().filter((s) => s.tags?.includes("dark")).map((s) => s.name);
		const onBeat = next.mode === "peaks" && sources().some((s) => (s.analysis?.peaks.length ?? 0) > 0);
		const softEdges = next.pace === "smooth" ? "Added a dip through black between cuts" : "Added a fade in and out at the start and end";
		return (
			`Done. Your video is ${fmt(length)} long, ${cuts.length} cuts, ${next.pace} pace${vertical ? ", vertical 9:16" : ""}.\n\nWhat I did:\n• ${onBeat ? "Cut around the loud hits in the audio" : "Picked the best moments"}: ${describePlan(cuts)}\n• ${softEdges}.\n\n` +
			`Tell me what to change ("shorter", "more energetic", "calmer", "cut on the beat"), or press play.\n` +
			`Not yet: colour correction and style filters. This editor only has blur, so I do not touch colour.` +
			(dark.length ? ` ${dark.length === 1 ? `"${dark[0]}" looks dark` : `${dark.length} clips look dark`}; you can brighten ${dark.length === 1 ? "it" : "them"} by hand.` : "")
		);
	}

	return {
		hasEdit: () => brief !== null,
		greet(imported) {
			const videos = imported.filter((a) => a.kind === "video");
			if (!imported.length) return "";
			const total = videos.reduce((n, a) => n + a.duration, 0);
			return `I have ${imported.length} file${imported.length === 1 ? "" : "s"} (${fmt(total)} of video). Tell me what you want, or just say "edit it for me".`;
		},
		async say(text, progress) {
			const intent = parseIntent(text, sources(), brief);
			switch (intent.kind) {
				case "help": return HELP;
				case "undo": host.undo(); return "Undone.";
				case "redo": host.redo(); return "Redone.";
				case "play": host.play(); return "Playing.";
				case "pause": host.pause(); return "Paused.";
				case "tags": {
					const found = await describeClips(progress);
					return found === NO_FOOTAGE ? found : `Here is what I found in your footage:\n${found}`;
				}
				case "export":
					return host.exportVideo()
						? "Exporting. Pick the quality, and keep the tab open until the download starts."
						: "I could not open the export panel. Use the Export button at the top right.";
				case "revise": {
					if (!brief) return NO_FOOTAGE;
					return edit(revise(brief, intent.change), progress);
				}
				case "edit": return edit(makeBrief(sources(), text, intent.brief.target), progress);
				default: return HELP;
			}
		},
	};
}
