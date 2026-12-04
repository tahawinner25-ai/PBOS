// Browser-side footage analysis for the agent: samples frames and audio from a File and hands the numbers to the pure
// algorithms in analysis-core. Everything runs in this tab; footage is never uploaded.

import { colorStats, detectCuts, detectPeaks, downsample, motionSeries, rmsEnvelope } from "./analysis-core";
import { loudnessOf } from "@/lib/studio/audio-balance";
import { findSilences, type Range } from "@/lib/studio/silence";
import type { Analysis } from "./brain";
import type { HostAsset } from "./host-types";

const SW = 32;
const SH = 18;
const CAPTURE_FACTOR = 4; // capture at 4x the signature size, then box-average down
const MAX_AUDIO_BYTES = 400 * 1024 * 1024;

function once(el: HTMLMediaElement, ev: string, ms = 4000): Promise<void> {
	return new Promise((resolve) => {
		let done = false;
		const finish = () => {
			if (done) return;
			done = true;
			el.removeEventListener(ev, finish);
			resolve();
		};
		el.addEventListener(ev, finish);
		setTimeout(finish, ms);
	});
}

async function loadVideo(url: string): Promise<HTMLVideoElement> {
	const v = document.createElement("video");
	v.muted = true;
	v.preload = "auto";
	v.playsInline = true;
	v.src = url;
	await once(v, "loadedmetadata", 8000);
	if (v.readyState < 2) await once(v, "loadeddata", 8000);
	return v;
}

async function seekTo(v: HTMLVideoElement, t: number) {
	const target = Math.min(Math.max(0, t), Math.max(0, (v.duration || t) - 0.05));
	if (Math.abs(v.currentTime - target) < 0.001) return;
	v.currentTime = target;
	await once(v, "seeked", 2500);
}

async function audioEnvelope(file: File) {
	if (file.size > MAX_AUDIO_BYTES) return null;
	try {
		const buf = await file.arrayBuffer();
		const AC = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
		const audio = await new AC(1, 44100, 44100).decodeAudioData(buf);
		const hop = 0.05;
		const env = rmsEnvelope(audio.getChannelData(0), audio.sampleRate, hop);
		return { env, hop };
	} catch {
		return null; // no audio track, or a format this browser cannot decode
	}
}

export async function analyzeAsset(asset: HostAsset, onProgress?: (p: number) => void): Promise<Analysis> {
	if (asset.kind !== "video") return { cuts: [], motion: [], peaks: [], stats: null, faces: null };
	const url = URL.createObjectURL(asset.file);
	try {
		const video = await loadVideo(url);
		const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : asset.duration;
		const step = dur <= 60 ? 0.25 : dur / 240;
		const canvas = document.createElement("canvas");
		canvas.width = SW * CAPTURE_FACTOR;
		canvas.height = SH * CAPTURE_FACTOR;
		const ctx = canvas.getContext("2d", { willReadFrequently: true });
		if (!ctx) throw new Error("no 2d context");
		ctx.imageSmoothingQuality = "high";
		const samples: { t: number; gray: Uint8Array; r: number; g: number; b: number; sat: number }[] = [];
		let i = 0;
		for (let t = 0; t < dur - 0.02; t += step, i++) {
			await seekTo(video, t);
			ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
			const sig = downsample(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, CAPTURE_FACTOR);
			samples.push({ t, gray: sig.gray, r: sig.r, g: sig.g, b: sig.b, sat: sig.sat });
			if (i % 4 === 0) onProgress?.(0.8 * (t / dur));
		}
		const audio = await audioEnvelope(asset.file);
		onProgress?.(0.95);
		const cuts = samples.length ? detectCuts(samples, { sensitivity: 1 }) : [];
		return {
			cuts,
			// analysis-core is untyped JS ported as-is, so its inferred cut type is never[]
			motion: samples.length ? motionSeries(samples, cuts as never[]) : [],
			peaks: audio ? detectPeaks(audio.env, audio.hop) : [],
			stats: samples.length ? colorStats(samples) : null,
			faces: null, // no face detection here: it needs the experimental FaceDetector API
		};
	} finally {
		URL.revokeObjectURL(url);
	}
}

type Envelope = Awaited<ReturnType<typeof audioEnvelope>>;
const envelopeCache = new Map<string, Envelope>();

async function envelopeFor(asset: HostAsset) {
	if (!envelopeCache.has(asset.id)) envelopeCache.set(asset.id, await audioEnvelope(asset.file));
	return envelopeCache.get(asset.id) ?? null;
}

/** Silent stretches of the audio in a file, from its own loudness, in the browser. null when it has no readable audio. */
export async function silenceRangesFor(asset: HostAsset): Promise<Range[] | null> {
	const audio = await envelopeFor(asset);
	return audio ? findSilences(audio.env, audio.hop) : null;
}

/** Speech loudness of the audio in a file (0 to 1), measured in the browser. null when it has no readable audio. */
export async function audioLevelFor(asset: HostAsset): Promise<number | null> {
	const audio = await envelopeFor(asset);
	return audio ? loudnessOf(audio.env) : null;
}
