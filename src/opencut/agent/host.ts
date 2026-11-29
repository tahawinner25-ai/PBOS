// StudioHost on top of OpenCut's editor core. Both Studio agents go through this file only, so OpenCut can be
// updated without touching the agents. Every timeline change is a normal OpenCut command: it shows up in the
// timeline, can be edited by hand afterwards, and undoes with the editor's own history.

import { EditorCore } from "@/opencut/core";
import { processMediaAssets } from "@/opencut/media/processing";
import { buildElementFromMedia, buildTextElement } from "@/opencut/timeline/element-utils";
import { VOLUME_DB_MIN } from "@/opencut/timeline/audio-constants";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/opencut/wasm";
import type { Aspect, HostAsset, HostClip, HostText, StudioHost } from "./host-types";

const CANVAS: Record<Aspect, { width: number; height: number }> = {
	"9:16": { width: 1080, height: 1920 },
	"1:1": { width: 1080, height: 1080 },
	"16:9": { width: 1920, height: 1080 },
};
// Text size is relative to the canvas height in OpenCut (fontSize * height / 90).
const TEXT_SIZE = { small: 5, medium: 8, large: 12 } as const;
const TEXT_COLOR = { white: "#ffffff", yellow: "#ffd60a", black: "#000000" } as const;

/** Level multiplier (0..1+) to OpenCut's decibel volume. */
export function volumeToDb(volume: number): number {
	if (volume <= 0) return VOLUME_DB_MIN;
	return Math.max(VOLUME_DB_MIN, 20 * Math.log10(volume));
}

const secs = (seconds: number) => mediaTimeFromSeconds({ seconds });

export function createOpenCutHost(): StudioHost {
	const editor = () => EditorCore.getInstance();

	const toAsset = (m: ReturnType<ReturnType<typeof editor>["media"]["getAssets"]>[number]): HostAsset => ({
		id: m.id,
		name: m.name,
		kind: m.type as HostAsset["kind"],
		duration: m.duration ?? 0,
		width: m.width,
		height: m.height,
		file: m.file,
	});

	function clearTimeline() {
		const tracks = editor().scenes.getActiveScene().tracks;
		const all = [tracks.main, ...tracks.overlay, ...tracks.audio];
		const elements = all.flatMap((t) => t.elements.map((el) => ({ trackId: t.id, elementId: el.id })));
		if (elements.length) editor().timeline.deleteElements({ elements });
	}

	const allElements = () => {
		const tracks = editor().scenes.getActiveScene().tracks;
		return [tracks.main, ...tracks.overlay, ...tracks.audio].flatMap((t) => t.elements.map((e) => ({ id: e.id, trackId: t.id })));
	};

	/** Opacity keyframes: 0 -> 1 over `fadeIn`, and 1 -> 0 over the last `fadeOut` seconds (times are relative to the clip). */
	function fade(trackId: string, elementId: string, length: number, fadeIn: number, fadeOut: number) {
		const key = (time: number, value: number) => ({ trackId, elementId, propertyPath: "opacity" as const, time: secs(time), value, interpolation: "linear" as const });
		const keyframes = [
			...(fadeIn > 0 ? [key(0, 0), key(fadeIn, 1)] : []),
			...(fadeOut > 0 ? [key(Math.max(fadeIn, length - fadeOut), 1), key(length, 0)] : []),
		];
		if (keyframes.length) editor().timeline.upsertKeyframes({ keyframes });
	}

	return {
		async importFile(file) {
			const projectId = editor().project.getActive().metadata.id;
			const processed = await processMediaAssets({ files: [file] });
			const first = processed[0];
			if (!first) return null;
			const saved = await editor().media.addMediaAsset({ projectId, asset: first });
			return saved ? toAsset(saved) : null;
		},

		assets: () => editor().media.getAssets().map(toAsset),

		async buildSequence(clips: HostClip[]) {
			clearTimeline();
			let at = 0;
			for (const c of clips) {
				const asset = editor().media.getAssets().find((a) => a.id === c.assetId);
				if (!asset) continue;
				const full = asset.duration ?? c.end;
				const start = Math.max(0, Math.min(c.start, full));
				const end = Math.max(start, Math.min(c.end, full));
				if (end - start < 0.05) continue;
				const base = buildElementFromMedia({
					mediaId: asset.id,
					mediaType: asset.type,
					name: asset.name,
					duration: secs(end - start),
					startTime: secs(at),
				});
				const element = { ...base, trimStart: secs(start), trimEnd: secs(Math.max(0, full - end)), sourceDuration: secs(full) } as typeof base;
				if (element.type === "video" && c.volume !== undefined) {
					if (c.volume <= 0) (element as { isSourceAudioEnabled: boolean }).isSourceAudioEnabled = false;
					else (element as { params: Record<string, unknown> }).params = { ...element.params, volume: volumeToDb(c.volume) };
				}
				const before = new Set(allElements().map((e) => e.id));
				editor().timeline.insertElement({ element, placement: { mode: "auto" } });
				if (c.fadeIn || c.fadeOut) {
					const inserted = allElements().find((e) => !before.has(e.id));
					if (inserted) fade(inserted.trackId, inserted.id, end - start, c.fadeIn ?? 0, c.fadeOut ?? 0);
				}
				at += end - start;
			}
			return at;
		},

		async addTexts(texts: HostText[]) {
			const canvasH = editor().project.getActive().settings.canvasSize.height;
			for (const t of texts) {
				const y = t.position === "top" ? -canvasH * 0.32 : t.position === "bottom" ? canvasH * 0.32 : 0;
				const element = buildTextElement({
					raw: {
						name: t.text.slice(0, 24),
						duration: secs(Math.max(0.1, t.end - t.start)),
						params: {
							content: t.text,
							fontSize: TEXT_SIZE[t.size],
							color: TEXT_COLOR[t.color],
							"transform.positionY": y,
							"background.enabled": t.box,
							"background.color": "#000000",
						},
					},
					startTime: secs(t.start),
				});
				editor().timeline.insertElement({ element, placement: { mode: "auto" } });
			}
		},

		async setAspect(aspect) {
			await editor().project.updateSettings({ settings: { canvasSize: CANVAS[aspect], canvasSizeMode: "preset" }, pushHistory: false });
		},

		timelineSeconds() {
			const tracks = editor().scenes.getActiveScene().tracks;
			const ends = [tracks.main, ...tracks.overlay, ...tracks.audio].flatMap((t) => t.elements.map((e) => mediaTimeToSeconds({ time: e.startTime }) + mediaTimeToSeconds({ time: e.duration })));
			return ends.length ? Math.max(...ends) : 0;
		},

		group: (run) => editor().command.runAsGroup({ run }),
		seek: (seconds) => editor().playback.seek({ time: secs(Math.max(0, seconds)) }),
		play: () => editor().playback.play(),
		pause: () => editor().playback.pause(),
		undo: () => editor().command.undo(),
		redo: () => editor().command.redo(),
		exportVideo() {
			// Opens OpenCut's own export popover so the creator picks format and quality.
			const button = document.querySelector<HTMLButtonElement>("[data-studio-export] button");
			button?.click();
			return Boolean(button);
		},
	};
}
