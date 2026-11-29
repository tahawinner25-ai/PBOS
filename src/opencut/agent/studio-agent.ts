// The chat agent: the creator imports video and talks; the agent analyses the footage, plans the cut and builds it
// on the timeline by itself. It only depends on StudioHost, so the same agent drives OpenCut in the app and a fake in tests.

import { describePlan, fmt, HELP, makeBrief, parseIntent, planCuts, revise, type Analysis, type Brief, type Source } from "./brain";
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
		host.assets().map((a) => ({ id: a.id, name: a.name, kind: a.kind, duration: a.duration, analysis: analyses.get(a.id) }));

	async function ensureAnalysed(progress?: (s: string) => void) {
		const todo = host.assets().filter((a) => a.kind === "video" && !analyses.has(a.id));
		for (const [i, a] of todo.entries()) {
			progress?.(`Watching and listening to "${a.name}" (${i + 1}/${todo.length})…`);
			try {
				analyses.set(a.id, await analyze(a));
			} catch {
				// A clip that cannot be sampled is still edited, just without scene or motion information.
			}
		}
	}

	async function edit(next: Brief, progress?: (s: string) => void): Promise<string> {
		const media = host.assets().filter((a) => a.kind !== "audio");
		if (!media.length) return NO_FOOTAGE;
		await ensureAnalysed(progress);
		progress?.("Choosing the best moments and ordering the story…");
		const cuts = planCuts(sources(), next);
		if (!cuts.length) return "I could not find usable moments in that footage.";
		const length = await host.group(async () => {
			const total = await host.buildSequence(cuts.map((c) => ({ assetId: c.sourceId, start: c.start, end: c.end, volume: 1 })));
			host.seek(0);
			return total;
		});
		brief = next;
		return (
			`Done. Your video is ${fmt(length)} long, ${cuts.length} cuts, ${next.pace} pace.\n\nWhat I did:\n• Picked the best moments: ${describePlan(cuts)}\n\n` +
			`Tell me what to change ("shorter", "more energetic", "calmer"), or press play. ` +
			`I do not colour-grade or add transitions: this editor has no filters for me to drive yet.`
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
				case "export": host.exportVideo(); return "Exporting. The tab has to stay open until the download starts.";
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
