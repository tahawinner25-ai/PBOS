// The Studio agent's decisions, kept free of React and of OpenCut's API so they can be unit tested:
// understand what the creator asked for, and choose which moments of which footage make the cut.
// agent/host.ts turns the resulting plan into timeline operations.

import { planAutoClips, smartTags } from "./analysis-core";

export interface Analysis {
	cuts: { t: number; strength?: number }[];
	motion: { t: number; motion: number }[];
	peaks: { t: number; level: number }[];
	stats: { luma: number } | null;
	faces: number | null;
}

export interface Source {
	id: string;
	name: string;
	kind: "video" | "image" | "audio";
	duration: number;
	analysis?: Analysis;
	tags?: string[];
}

export type Pace = "punchy" | "balanced" | "smooth";
/** How moments are found: scene by scene, or around the loud hits in the audio. */
export type CutMode = "scenes" | "peaks";
export interface Brief {
	text: string;
	/** Wanted length in seconds. */
	target: number;
	pace: Pace;
	mode?: CutMode;
}

export interface PlannedCut {
	sourceId: string;
	name: string;
	/** Source in/out points, seconds. */
	start: number;
	end: number;
	role: "Opener" | "Build" | "Climax" | "Closer" | "Clip";
	motion: number;
}

export type Intent =
	| { kind: "edit"; brief: Brief }
	| { kind: "revise"; change: "shorter" | "longer" | "faster" | "calmer" }
	| { kind: "undo" }
	| { kind: "redo" }
	| { kind: "tags" }
	| { kind: "export" }
	| { kind: "play" }
	| { kind: "pause" }
	| { kind: "help" }
	| { kind: "unknown" };

export const MAX_PLAN_SECONDS = 600;

export function modeOf(text: string): CutMode {
	return /\b(beat|beats|music|rhythm|on the beat|to the beat|drop)\b/i.test(text) ? "peaks" : "scenes";
}

export function paceOf(text: string): Pace {
	const g = text.toLowerCase();
	if (/fast|punchy|energetic|hype|trailer|tiktok|reel|short\b|snappy/.test(g)) return "punchy";
	if (/calm|smooth|slow|relax|cinematic|dreamy|gentle|chill/.test(g)) return "smooth";
	return "balanced";
}

const MAX_SHOT: Record<Pace, number> = { punchy: 2.5, balanced: 4, smooth: 6 };

export function durationFrom(text: string): number | undefined {
	const t = text.toLowerCase();
	let m = t.match(/(\d+(?:\.\d+)?)\s*(?:min|minutes?)\b/);
	if (m) return Math.min(MAX_PLAN_SECONDS, Number(m[1]) * 60);
	m = t.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)\b/);
	if (m) return Math.min(MAX_PLAN_SECONDS, Number(m[1]));
	return undefined;
}

export function inferTarget(sources: Source[], text: string): number {
	const given = durationFrom(text);
	if (given) return given;
	const total = sources.filter((s) => s.kind === "video").reduce((n, s) => n + s.duration, 0);
	if (/\b(short|tiktok|reel|shorts|story|teaser)\b/i.test(text)) return Math.min(30, Math.max(8, total * 0.5));
	return Math.min(60, Math.max(10, total * 0.6));
}

export function makeBrief(sources: Source[], text: string, target?: number): Brief {
	return { text, target: Math.round(target ?? inferTarget(sources, text)), pace: paceOf(text), mode: modeOf(text) };
}

export function parseIntent(raw: string, sources: Source[], current: Brief | null): Intent {
	const t = raw.toLowerCase().trim();
	if (!t) return { kind: "unknown" };
	if (/^(undo|go back|revert)\b/.test(t)) return { kind: "undo" };
	if (/^(redo)\b/.test(t)) return { kind: "redo" };
	if (/^(help|what can you do|how do you work)/.test(t)) return { kind: "help" };
	if (current) {
		if (/\b(shorter|shorten|cut it down|trim it down|too long|make it short)\b/.test(t)) return { kind: "revise", change: "shorter" };
		if (/\b(longer|too short|extend it|add more)\b/.test(t)) return { kind: "revise", change: "longer" };
		if (/\b(more energetic|more energy|punchier|snappier|faster[- ]paced|upbeat|more dynamic|faster)\b/.test(t)) return { kind: "revise", change: "faster" };
		if (/\b(calmer|more relaxed|slower[- ]paced|smoother|chill|more mellow|slower)\b/.test(t)) return { kind: "revise", change: "calmer" };
	}
	if (/\b(export|render|download|save (?:the )?video)\b/.test(t)) return { kind: "export" };
	if (/^(tag|tags|tag my clips|organi[sz]e|what(?:'s| is) in (?:my|the) (?:clips|footage|videos?))\b/.test(t)) return { kind: "tags" };
	// Only the bare command: "start with a calm intro" is a brief, not "play".
	if (/^(play|start)\s*[.!]?$/.test(t)) return { kind: "play" };
	if (/^(pause|stop)\s*[.!]?$/.test(t)) return { kind: "pause" };
	// Everything else is a creative brief for a whole edit.
	return { kind: "edit", brief: makeBrief(sources, raw) };
}

/** Words that clearly ask to build a whole new cut from the footage. */
const BUILD_CUT = /\b(edit (?:it|this|them|these|my (?:video|videos|footage|clips)) for me|edit it|first cut|auto[- ]?edit|start over|from scratch|rebuild|make (?:me )?a (?:video|reel|short|trailer|highlight|montage|teaser))\b/i;

/**
 * True when the built-in editor would throw away the current timeline and rebuild it from a vague sentence. That is only
 * right when the creator asked for a new cut (or there is nothing on the timeline yet); otherwise the request needed the
 * AI planner and the honest answer is that nothing was changed.
 */
export function wouldRebuildByAccident(raw: string, hasClips: boolean, hasEdit: boolean): boolean {
	if (!hasClips) return false;
	const intent = parseIntent(raw, [], hasEdit ? { text: "", target: 0, pace: "balanced", mode: "scenes" } : null);
	return intent.kind === "edit" && !BUILD_CUT.test(raw);
}

export function revise(prev: Brief, change: "shorter" | "longer" | "faster" | "calmer"): Brief {
	let { text, target } = prev;
	if (change === "shorter") target = Math.max(5, Math.round(target * 0.7));
	else if (change === "longer") target = Math.min(MAX_PLAN_SECONDS, Math.round(target * 1.4));
	else if (change === "faster") text = `${text} fast energetic punchy`;
	else text = `${text} calm smooth`;
	return { text, target, pace: change === "faster" ? "punchy" : change === "calmer" ? "smooth" : paceOf(text), mode: prev.mode };
}

const avgMotion = (an: Analysis | undefined, a: number, b: number) => {
	const v = (an?.motion ?? []).filter((m) => m.t >= a && m.t < b).map((m) => m.motion);
	return v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0;
};

interface Candidate extends PlannedCut {
	score: number;
	luma: number;
	face: boolean;
}

/** Pick the best moments up to the target length and order them as a story. */
export function planCuts(sources: Source[], brief: Brief): PlannedCut[] {
	const maxLen = MAX_SHOT[brief.pace];
	const cands: Candidate[] = [];
	for (const s of sources) {
		if (s.kind === "audio") continue;
		if (s.kind === "image") {
			cands.push({ sourceId: s.id, name: s.name, start: 0, end: Math.min(3, maxLen), role: "Clip", motion: 0, score: 0.02, luma: 0.5, face: false });
			continue;
		}
		const an = s.analysis;
		// Cutting on the beat needs audio peaks; without them the scenes are used instead.
		const mode = brief.mode === "peaks" && (an?.peaks.length ?? 0) > 0 ? "peaks" : "scenes";
		let ranges: { in: number; out: number }[] = an ? planAutoClips(an, s.duration, { mode, minLen: 1, maxLen }) : [];
		ranges = ranges.map((r) => ({ in: r.in, out: Math.min(r.out, r.in + maxLen) }));
		if (!ranges.length) ranges = [{ in: 0, out: Math.min(s.duration, maxLen) }];
		for (const r of ranges) {
			const m = avgMotion(an, r.in, r.out);
			const luma = an?.stats?.luma ?? 0.5;
			const face = (an?.faces ?? 0) > 0;
			cands.push({
				sourceId: s.id, name: s.name, start: r.in, end: r.out, role: "Clip", motion: m, luma, face,
				score: m * 2 + (face ? 0.15 : 0) + 0.1 - Math.abs(luma - 0.5) * 0.2,
			});
		}
	}

	const chosen: Candidate[] = [];
	let total = 0;
	for (const c of [...cands].sort((a, b) => b.score - a.score)) {
		const len = c.end - c.start;
		if (total >= brief.target) break;
		if (total + len > brief.target * 1.25 && chosen.length) continue;
		chosen.push(c);
		total += len;
	}
	if (!chosen.length) return [];

	let ordered: Candidate[];
	if (chosen.length >= 3) {
		// calm opener, rising energy, calm closer
		const calm = [...chosen].sort((a, b) => a.motion - b.motion);
		const opener = calm.find((c) => c.face || (c.luma > 0.3 && c.luma < 0.8)) ?? calm[0];
		const rest = chosen.filter((c) => c !== opener);
		const closer = [...rest].sort((a, b) => a.motion - b.motion)[0];
		const middle = rest.filter((c) => c !== closer).sort((a, b) => a.motion - b.motion);
		ordered = [opener, ...middle, closer];
	} else {
		ordered = [...chosen].sort((a, b) => a.sourceId.localeCompare(b.sourceId) || a.start - b.start);
	}

	const sum = ordered.reduce((n, c) => n + (c.end - c.start), 0);
	const f = sum > brief.target ? brief.target / sum : 1;
	return ordered.map((c, i) => {
		const len = Math.max(Math.min(1, c.end - c.start), (c.end - c.start) * f);
		const role: PlannedCut["role"] = i === 0 ? "Opener" : i === ordered.length - 1 ? "Closer" : i >= ordered.length - 2 ? "Climax" : "Build";
		return { sourceId: c.sourceId, name: c.name, start: c.start, end: c.start + len, role, motion: c.motion };
	});
}

export interface Fade {
	fadeIn: number;
	fadeOut: number;
}

/**
 * Soft starts and ends, and (for a smooth pace) a dip through black at every cut. OpenCut has no transition effect,
 * so these are opacity fades on each clip. A fade never takes more than a quarter of its clip.
 */
export function fadesFor(cuts: PlannedCut[], pace: Pace): Fade[] {
	const edge = pace === "punchy" ? 0.2 : 0.5;
	const between = pace === "smooth" ? 0.35 : 0;
	return cuts.map((c, i) => {
		const cap = Math.max(0, (c.end - c.start) * 0.25);
		const first = i === 0;
		const last = i === cuts.length - 1;
		const fadeIn = Math.min(cap, first ? edge : between);
		const fadeOut = Math.min(cap, last ? edge : between);
		return { fadeIn: Math.floor(fadeIn * 100) / 100, fadeOut: Math.floor(fadeOut * 100) / 100 };
	});
}

/** Smart tags for one clip from what was measured: dark, bright, action, static, beat-heavy, loud, face... */
export function tagsOf(s: Source): string[] {
	const an = s.analysis;
	if (!an) return [s.kind];
	const motionAvg = an.motion.length ? an.motion.reduce((n, m) => n + m.motion, 0) / an.motion.length : 0;
	// analysis-core is untyped JavaScript-style code, so give the call an explicit shape.
	const tag = smartTags as unknown as (input: Record<string, unknown>) => string[];
	return tag({ stats: an.stats, motionAvg, cuts: an.cuts, duration: s.duration, peaks: an.peaks, faces: an.faces, kind: s.kind });
}

export const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function describePlan(cuts: PlannedCut[]): string {
	let at = 0;
	const lines = cuts.map((c, i) => {
		const len = c.end - c.start;
		const line = `${i + 1}. ${c.role}: "${c.name}" ${fmt(at)}-${fmt(at + len)}`;
		at += len;
		return line;
	});
	return `${fmt(at)} from ${cuts.length} moments:\n${lines.join("\n")}`;
}

export const HELP =
	'Import your videos, then tell me what you want: "edit it for me", "something fun for Instagram, 15 seconds", "make it shorter", "more energetic", "calmer", "undo", "export".';
