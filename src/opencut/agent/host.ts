// StudioHost on top of OpenCut's editor core. Both Studio agents go through this file only, so OpenCut can be
// updated without touching the agents. Every timeline change is a normal OpenCut command: it shows up in the
// timeline, can be edited by hand afterwards, and undoes with the editor's own history.

import { EditorCore } from "@/opencut/core";
import { decodeAudioToFloat32 } from "@/opencut/media/audio";
import { extractTimelineAudio } from "@/opencut/media/mediabunny";
import { transcriptionService } from "@/opencut/services/transcription/service";
import { insertCaptionChunksAsTextTrack } from "@/opencut/subtitles/insert";
import { buildCaptionChunks } from "@/opencut/transcription/caption";
import { DEFAULT_TRANSCRIPTION_SAMPLE_RATE } from "@/opencut/transcription/audio";
import { processMediaAssets } from "@/opencut/media/processing";
import { buildEffectElement, buildElementFromMedia, buildGraphicElement, buildLibraryAudioElement, buildTextElement } from "@/opencut/timeline/element-utils";
import { buildConstantRetime } from "@/opencut/retime";
import { captionStyleFor } from "@/lib/studio/caption-style";
import type { SubtitleStyleOverrides } from "@/opencut/subtitles/types";
import { SetLookCommand, getLook } from "@/opencut/look/look-store";
import { VOLUME_DB_MIN } from "@/opencut/timeline/audio-constants";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/opencut/wasm";
import type { Aspect, HostShape, HostAsset, HostAudio, HostEffect, HostClip, HostText, HostTimeline, HostTimelineClip, StudioHost } from "./host-types";

const CANVAS: Record<Aspect, { width: number; height: number }> = {
	"9:16": { width: 1080, height: 1920 },
	"1:1": { width: 1080, height: 1080 },
	"16:9": { width: 1920, height: 1080 },
};
// Text size is relative to the canvas height in OpenCut (fontSize * height / 90).
const TEXT_SIZE = { small: 5, medium: 8, large: 12 } as const;
const TEXT_COLOR = { white: "#ffffff", yellow: "#ffd60a", black: "#000000" } as const;

/** Level multiplier (0..1+) to OpenCut's decibel volume. */
/** What the timeline's sound is made of right now. The same signature means the same speech, so it is only transcribed once. */
function speechSignature(tracks: { main: { elements: unknown[] }; overlay: Array<{ elements: unknown[] }>; audio: Array<{ elements: unknown[] }> }): string {
	const els = [tracks.main, ...tracks.overlay, ...tracks.audio].flatMap((t) => t.elements) as Array<Record<string, unknown>>;
	return JSON.stringify(els.map((e) => [e.id, e.mediaId, e.startTime, e.duration, e.trimStart, e.trimEnd, e.volume ?? null, e.muted ?? null]));
}
type SpeechResult = Awaited<ReturnType<typeof transcriptionService.transcribe>>;
let speechCache: { key: string; result: SpeechResult } | null = null;

export function volumeToDb(volume: number): number {
	if (volume <= 0) return VOLUME_DB_MIN;
	return Math.max(VOLUME_DB_MIN, 20 * Math.log10(volume));
}

/** OpenCut's decibel volume back to a level multiplier (0 at the floor, 1 at 0 dB). */
export function dbToVolume(db: number): number {
	if (!Number.isFinite(db) || db <= VOLUME_DB_MIN) return 0;
	return Math.round(10 ** (db / 20) * 1000) / 1000;
}

const secs = (seconds: number) => mediaTimeFromSeconds({ seconds });
const toSeconds = (time: Parameters<typeof mediaTimeToSeconds>[0]["time"]) => mediaTimeToSeconds({ time });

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

	/** Entrance motion for a text element (times are relative to the element): fade in, slide up into place, or pop in. */
	function animateText(trackId: string, elementId: string, kind: "fade" | "slide_up" | "pop", restY: number) {
		const k = (propertyPath: "opacity" | "transform.positionY" | "transform.scaleX" | "transform.scaleY", time: number, value: number) => ({ trackId, elementId, propertyPath, time: secs(time), value, interpolation: "linear" as const });
		const keyframes =
			kind === "fade"
				? [k("opacity", 0, 0), k("opacity", 0.35, 1)]
				: kind === "slide_up"
					? [k("opacity", 0, 0), k("opacity", 0.3, 1), k("transform.positionY", 0, restY + 80), k("transform.positionY", 0.35, restY)]
					: [k("opacity", 0, 0), k("opacity", 0.12, 1), ...(["transform.scaleX", "transform.scaleY"] as const).flatMap((p) => [k(p, 0, 0.6), k(p, 0.2, 1.08), k(p, 0.32, 1)])];
		editor().timeline.upsertKeyframes({ keyframes });
	}

	/** Entrance motion for a shape (times relative to the element): fade, slide in from the left, grow from nothing, or pop. */
	function animateShape(trackId: string, elementId: string, kind: "fade" | "slide_in" | "grow" | "pop", g: { sx: number; sy: number; y: number; W: number }) {
		type P = "opacity" | "transform.positionX" | "transform.scaleX" | "transform.scaleY";
		const k = (propertyPath: P, time: number, value: number) => ({ trackId, elementId, propertyPath, time: secs(time), value, interpolation: "linear" as const });
		const keyframes =
			kind === "fade"
				? [k("opacity", 0, 0), k("opacity", 0.35, 1)]
				: kind === "slide_in"
					? [k("transform.positionX", 0, -g.W), k("transform.positionX", 0.4, 0)]
					: kind === "grow"
						? [k("transform.scaleX", 0, 0.001), k("transform.scaleX", 0.45, g.sx)]
						: [k("transform.scaleX", 0, g.sx * 0.5), k("transform.scaleX", 0.2, g.sx * 1.1), k("transform.scaleX", 0.32, g.sx), k("transform.scaleY", 0, g.sy * 0.5), k("transform.scaleY", 0.2, g.sy * 1.1), k("transform.scaleY", 0.32, g.sy), k("opacity", 0, 0), k("opacity", 0.12, 1)];
		editor().timeline.upsertKeyframes({ keyframes });
	}

	/** Slow push-in: scale 1 -> `scale` over the clip, on both axes (times are relative to the clip). */
	function pushIn(trackId: string, elementId: string, length: number, scale: number) {
		const keyframes = (["transform.scaleX", "transform.scaleY"] as const).flatMap((propertyPath) => [
			{ trackId, elementId, propertyPath, time: secs(0), value: 1, interpolation: "linear" as const },
			{ trackId, elementId, propertyPath, time: secs(length), value: scale, interpolation: "linear" as const },
		]);
		editor().timeline.upsertKeyframes({ keyframes });
	}

	/** Lays clips end to end from the start of the timeline. Returns the length in seconds. */
	async function layClips(clips: HostClip[]): Promise<number> {
		let at = 0;
		for (const c of clips) {
			const asset = editor().media.getAssets().find((a) => a.id === c.assetId);
			if (!asset) continue;
			const full = asset.duration ?? c.end;
			const start = Math.max(0, Math.min(c.start, full));
			const end = Math.max(start, Math.min(c.end, full));
			if (end - start < 0.05) continue;
			// A speed change plays the same source span in span / speed seconds on the timeline (images have no speed).
			const speed = asset.type === "video" && c.speed && c.speed > 0 && c.speed !== 1 ? c.speed : 1;
			const onTimeline = (end - start) / speed;
			const base = buildElementFromMedia({
				mediaId: asset.id,
				mediaType: asset.type,
				name: asset.name,
				duration: secs(onTimeline),
				startTime: secs(at),
			});
			const element = { ...base, trimStart: secs(start), trimEnd: secs(Math.max(0, full - end)), sourceDuration: secs(full), ...(speed !== 1 ? { retime: buildConstantRetime({ rate: speed, maintainPitch: true }) } : {}) } as typeof base;
			if (element.type === "video" && c.volume !== undefined) {
				if (c.volume <= 0) (element as { isSourceAudioEnabled: boolean }).isSourceAudioEnabled = false;
				else (element as { params: Record<string, unknown> }).params = { ...element.params, volume: volumeToDb(c.volume) };
			}
			const before = new Set(allElements().map((e) => e.id));
			editor().timeline.insertElement({ element, placement: { mode: "auto" } });
			if (c.fadeIn || c.fadeOut || (c.zoom && c.zoom > 1)) {
				const inserted = allElements().find((e) => !before.has(e.id));
				if (inserted) {
					if (c.fadeIn || c.fadeOut) fade(inserted.trackId, inserted.id, onTimeline, c.fadeIn ?? 0, c.fadeOut ?? 0);
					if (c.zoom && c.zoom > 1) pushIn(inserted.trackId, inserted.id, onTimeline, c.zoom);
				}
			}
			at += onTimeline;
		}
		return at;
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
			return layClips(clips);
		},

		readTimeline(): HostTimeline {
			const tracks = editor().scenes.getActiveScene().tracks;
			const size = editor().project.getActive().settings.canvasSize;
			const preset = (Object.keys(CANVAS) as Aspect[]).find((k) => CANVAS[k].width === size.width && CANVAS[k].height === size.height) ?? null;
			// A frame size that matches no preset is fine: aspect is then null and the frame is left alone unless the proposal sets it.
			const complex = false;
			const clips: HostTimelineClip[] = [];
			for (const el of tracks.main.elements) {
				// Anything else on the main row (not video or image) is left where it is; a rebuild only replaces video and image clips.
				if (el.type !== "video" && el.type !== "image") continue;
				// A retimed clip covers `length * rate` seconds of its source in `length` seconds of timeline.
				const rate = el.type === "video" && el.retime && el.retime.rate > 0 ? el.retime.rate : 1;
				const start = toSeconds(el.trimStart);
				const length = toSeconds(el.duration);
				const volume = el.type === "video" ? (el.isSourceAudioEnabled === false ? 0 : dbToVolume(typeof el.params.volume === "number" ? el.params.volume : 0)) : 1;
				clips.push({
					id: el.id,
					assetId: el.mediaId,
					name: el.name,
					sourceDuration: el.sourceDuration ? toSeconds(el.sourceDuration) : start + length + toSeconds(el.trimEnd),
					start,
					end: start + length * rate,
					volume,
					...(Math.abs(rate - 1) > 0.001 ? { speed: Math.round(rate * 1000) / 1000 } : {}),
				});
			}
			// Overlay video/image clips are not part of the snapshot and are not touched by a rebuild (see replaceClips).
			const texts = tracks.overlay.flatMap((t) =>
				t.elements.flatMap((el) => (el.type === "text" ? [{ text: String(el.params.content ?? ""), start: toSeconds(el.startTime), end: toSeconds(el.startTime) + toSeconds(el.duration) }] : [])),
			);
			return { aspect: preset, clips, texts, complex, look: getLook() };
		},

		async replaceClips(clips: HostClip[]) {
			const tracks = editor().scenes.getActiveScene().tracks;
			// Only the main row is rebuilt. Overlay clips (picture-in-picture, stickers) stay exactly where they are.
			const targets = tracks.main.elements.filter((el) => el.type === "video" || el.type === "image").map((el) => ({ trackId: tracks.main.id, elementId: el.id }));
			if (targets.length) editor().timeline.deleteElements({ elements: targets });
			return layClips(clips);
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
				const before = new Set(allElements().map((e) => e.id));
				editor().timeline.insertElement({ element, placement: { mode: "auto" } });
				if (t.animation) {
					try {
						const inserted = allElements().find((e) => !before.has(e.id));
						if (inserted) animateText(inserted.trackId, inserted.id, t.animation, y);
					} catch {
						/* the text stays, just without the motion */
					}
				}
			}
		},

		async addShapes(shapes: HostShape[]) {
			const size = editor().project.getActive().settings.canvasSize;
			const W = size.width;
			const H = size.height;
			const COLORS = { white: "#ffffff", yellow: "#ffd60a", black: "#000000", red: "#ff3b30" } as const;
			for (const s of shapes) {
				// A graphic is drawn on a 512 px square, so a scale of 1 is 512 canvas pixels.
				const base = Math.min(W, H);
				const [wPx, hPx] = s.size === "bar" ? [W * 0.7, Math.max(6, H * 0.008)] : s.size === "small" ? [base * 0.12, base * 0.12] : s.size === "medium" ? [base * 0.22, base * 0.22] : [base * 0.4, base * 0.4];
				const sx = wPx / 512;
				const sy = hPx / 512;
				const baseY = s.position === "top" ? -H * 0.32 : s.position === "bottom" ? H * 0.32 : 0;
				// A bar sits just under (bottom) or over (top) the text line it accents.
				const y = s.size === "bar" ? baseY + (s.position === "top" ? -H * 0.05 : H * 0.05) : baseY;
				const element = buildGraphicElement({
					definitionId: s.shape,
					name: s.shape,
					startTime: secs(s.start),
					params: { fill: COLORS[s.color], "transform.scaleX": sx, "transform.scaleY": sy, "transform.positionY": y },
				});
				const withDuration = { ...element, duration: secs(Math.max(0.1, s.end - s.start)) } as typeof element;
				const before = new Set(allElements().map((e) => e.id));
				editor().timeline.insertElement({ element: withDuration, placement: { mode: "auto", trackType: "graphic" } });
				if (s.animation) {
					try {
						const inserted = allElements().find((e) => !before.has(e.id));
						if (inserted) animateShape(inserted.trackId, inserted.id, s.animation, { sx, sy, y, W });
					} catch {
						/* the shape stays, just without the motion */
					}
				}
			}
		},

		async addEffect(fx: HostEffect) {
			try {
				const base = buildEffectElement({ effectType: fx.effect, startTime: secs(fx.start), duration: secs(Math.max(0.1, fx.end - fx.start)) });
				const element = { ...base, params: { ...base.params, intensity: fx.intensity } } as typeof base;
				editor().timeline.insertElement({ element, placement: { mode: "auto", trackType: "effect" } });
				return true;
			} catch {
				return false;
			}
		},

		async addSound(a: HostAudio) {
			try {
				const ed = editor();
				const total = toSeconds(ed.timeline.getTotalDuration());
				if (total <= 0 || a.start >= total) return { ok: false as const, reason: "there is no video at that time." };
				const found = await fetch(`/api/sounds/search?kind=${a.kind}&q=${encodeURIComponent(a.query)}`);
				if (!found.ok) {
					const body = (await found.json().catch(() => ({}))) as { error?: string };
					return { ok: false as const, reason: body.error ?? "the free sound library did not answer." };
				}
				const list = ((await found.json()) as { results?: Array<{ uuid?: string; name?: string; duration?: number; previewUrl?: string }> }).results ?? [];
				const pick = list.find((r) => r.previewUrl && typeof r.duration === "number" && r.duration > 0);
				if (!pick?.previewUrl) return { ok: false as const, reason: "no free sound matched those words. Try different words." };
				const file = await fetch(pick.previewUrl);
				if (!file.ok) {
					const body = (await file.json().catch(() => ({}))) as { error?: string };
					return { ok: false as const, reason: body.error ?? "the sound could not be downloaded." };
				}
				const context = new AudioContext();
				let buffer: AudioBuffer;
				try {
					buffer = await context.decodeAudioData(await file.arrayBuffer());
				} finally {
					void context.close();
				}
				const full = buffer.duration;
				const length = Math.max(0.1, Math.min(full, total - a.start));
				const base = buildLibraryAudioElement({ sourceUrl: pick.previewUrl, name: String(pick.name ?? a.query).slice(0, 60), duration: secs(full), startTime: secs(a.start), buffer });
				const element = { ...base, duration: secs(length), trimEnd: secs(Math.max(0, full - length)), params: { ...base.params, volume: volumeToDb(a.volume) } } as typeof base;
				ed.timeline.insertElement({ placement: { mode: "auto", trackType: "audio" }, element });
				return { ok: true as const, name: String(pick.name ?? a.query).slice(0, 60), seconds: length };
			} catch {
				return { ok: false as const, reason: "the sound could not be added." };
			}
		},

		async speechWords(onStep) {
			const ed = editor();
			const key = speechSignature(ed.scenes.getActiveScene().tracks);
			if (speechCache?.key === key && speechCache.result.words) {
				onStep?.("Using the speech I already heard…");
				return speechCache.result.words.map((w) => ({ text: w.text, start: w.start, end: w.end }));
			}
			onStep?.("Extracting audio…");
			const audioBlob = await extractTimelineAudio({
				tracks: ed.scenes.getActiveScene().tracks,
				mediaAssets: ed.media.getAssets(),
				totalDuration: ed.timeline.getTotalDuration(),
			});
			onStep?.("Preparing audio…");
			const { samples } = await decodeAudioToFloat32({ audioBlob, sampleRate: DEFAULT_TRANSCRIPTION_SAMPLE_RATE });
			const result = await transcriptionService.transcribe({
				audioData: samples,
				words: true,
				onProgress: (p) => onStep?.(p.status === "loading-model" ? `Loading the speech model ${Math.round(p.progress)}%` : "Listening to the speech…"),
			});
			speechCache = { key, result };
			return (result.words ?? []).map((w) => ({ text: w.text, start: w.start, end: w.end }));
		},

		async speechCaptions(onStep, prefs) {
			// The same steps as the Captions tab. Audio is decoded in this tab and Whisper runs in a worker here:
			// no audio leaves the browser. The first run downloads the model files from Hugging Face.
			const ed = editor();
			const key = speechSignature(ed.scenes.getActiveScene().tracks);
			let result: SpeechResult;
			if (speechCache?.key === key) {
				onStep?.("Using the speech I already heard…");
				result = speechCache.result;
			} else {
				onStep?.("Extracting audio…");
				const audioBlob = await extractTimelineAudio({
					tracks: ed.scenes.getActiveScene().tracks,
					mediaAssets: ed.media.getAssets(),
					totalDuration: ed.timeline.getTotalDuration(),
				});
				onStep?.("Preparing audio…");
				const { samples } = await decodeAudioToFloat32({ audioBlob, sampleRate: DEFAULT_TRANSCRIPTION_SAMPLE_RATE });
				result = await transcriptionService.transcribe({
					audioData: samples,
					onProgress: (p) => onStep?.(p.status === "loading-model" ? `Loading the speech model ${Math.round(p.progress)}%` : "Listening to the speech…"),
				});
				speechCache = { key, result };
			}
			onStep?.("Writing captions…");
			const chunks = buildCaptionChunks({ segments: result.segments, ...(prefs?.words ? { wordsPerChunk: prefs.words } : {}) });
			if (chunks.length === 0) return 0;
			const style = prefs ? (captionStyleFor(prefs) as SubtitleStyleOverrides) : undefined;
			const cues = style ? chunks.map((c) => ({ ...c, style })) : chunks;
			return insertCaptionChunksAsTextTrack({ editor: ed, captions: cues }) === null ? 0 : chunks.length;
		},

		setLook(look) {
			editor().command.execute({ command: new SetLookCommand(look) });
			// Redraws the paused frame so the new look shows straight away.
			editor().playback.seek({ time: editor().playback.getCurrentTime() });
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
