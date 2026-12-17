import type { CaptionPrefs } from "@/lib/studio/caption-style";
import type { LookId } from "@/lib/studio/looks";
// What the Studio agents need from the editor. OpenCut implements it in host.ts; tests use a fake.
// Keeping this surface small is what lets both agents (PBOS's planner and the chat editor) work on the same timeline.

export interface HostAsset {
	/** OpenCut media id. */
	id: string;
	name: string;
	kind: "video" | "image" | "audio";
	duration: number;
	width?: number;
	height?: number;
	file: File;
}

export type Aspect = "9:16" | "1:1" | "16:9";

export interface HostClip {
	assetId: string;
	/** Source in/out, seconds. */
	start: number;
	end: number;
	/** 0 mutes, 1 is the original level. */
	volume?: number;
	/** Seconds to fade in from / out to black at the clip's edges (an opacity fade). */
	fadeIn?: number;
	fadeOut?: number;
	/** Slow push-in: the scale reached at the end of the clip (1 = none). */
	zoom?: number;
	/** Playback speed (1 is normal). The clip takes (end - start) / speed seconds on the timeline. */
	speed?: number;
}

export interface HostShape {
	shape: "rectangle" | "ellipse" | "star";
	size: "bar" | "small" | "medium" | "large";
	color: "white" | "yellow" | "black" | "red";
	position: "top" | "middle" | "bottom";
	/** Timeline seconds. */
	start: number;
	end: number;
	animation?: "fade" | "slide_in" | "grow" | "pop";
}

export interface HostText {
	text: string;
	/** Timeline seconds. */
	start: number;
	end: number;
	position: "top" | "middle" | "bottom";
	size: "small" | "medium" | "large";
	color: "white" | "yellow" | "black";
	box: boolean;
	animation?: "fade" | "slide_up" | "pop";
}

/** One video or image clip on the main row, as the editor has it right now. */
export interface HostTimelineClip {
	/** The timeline element's id. It changes whenever the editor rebuilds the clip. */
	id: string;
	assetId: string;
	name: string;
	/** Length of the whole source file, seconds. */
	sourceDuration: number;
	/** In and out points inside the source, seconds. */
	start: number;
	end: number;
	/** 0 mutes, 1 is the original level. */
	volume: number;
	/** Playback speed when it is not 1; the clip takes (end - start) / speed seconds on the timeline. */
	speed?: number;
}

export interface HostTimeline {
	/** Null when the frame is a custom size that is not one of the three presets. */
	aspect: Aspect | null;
	clips: HostTimelineClip[];
	texts: Array<{ text: string; start: number; end: number }>;
	/** The colour look currently on the whole video. */
	look: LookId | null;
	/** True when the timeline has overlay clips or a custom frame that a rebuild would lose (speed changes are kept; gaps are closed). */
	complex: boolean;
}

/** Music or a sound effect for the host to find, download and place. */
export interface HostAudio {
	kind: "music" | "sfx";
	query: string;
	/** Timeline seconds. */
	start: number;
	/** 0.02 to 1. */
	volume: number;
}

/** A visual effect over a part of the timeline. */
export interface HostEffect {
	effect: "blur";
	/** 1 to 100. */
	intensity: number;
	start: number;
	end: number;
}

export interface StudioHost {
	importFile(file: File): Promise<HostAsset | null>;
	assets(): HostAsset[];
	/** Replace everything on the timeline with these clips, laid end to end. Returns the timeline length in seconds. */
	buildSequence(clips: HostClip[]): Promise<number>;
	/** What the main row looks like right now. Read-only. */
	readTimeline(): HostTimeline;
	/** Replace only the video and image clips with these, laid end to end. Captions, audio and everything else stay. Returns the new length. */
	replaceClips(clips: HostClip[]): Promise<number>;
	addTexts(texts: HostText[]): Promise<void>;
	/** Adds simple animated graphics (accent bars, circles, stars). Optional: a host without graphics simply skips them. */
	addShapes?(shapes: HostShape[]): Promise<void>;
	/**
	 * Finds a free (CC0 / public domain) sound for the words, downloads it through PBOS, and puts it on an audio track,
	 * trimmed to the end of the video. Returns the track's name, or a reason it could not be added. One undo step with the rest.
	 */
	/** Adds an effect element (a blur over the picture) for that time range. One undo step with the rest. */
	addEffect(effect: HostEffect): Promise<boolean>;
	addSound(audio: HostAudio): Promise<{ ok: true; name: string; seconds: number } | { ok: false; reason: string }>;
	setAspect(aspect: Aspect): void | Promise<void>;
	/** Sets (or with null removes) the colour look on the whole video. Joins the undo history. */
	setLook(look: LookId | null): void;
	/**
	 * Transcribes the timeline's speech with Whisper in this tab and adds the words as a caption track (one undo step).
	 * Returns how many captions were added. Nothing is uploaded; the first run downloads the model.
	 */
	/**
	 * Transcribes the timeline's speech into words with timeline-second timings, in this tab. Nothing is uploaded.
	 * The result is only read; the caller decides what to do with it.
	 */
	speechWords(onStep?: (step: string) => void): Promise<Array<{ text: string; start: number; end: number }>>;
	speechCaptions(onStep?: (step: string) => void, prefs?: CaptionPrefs): Promise<number>;
	timelineSeconds(): number;
	/** Everything done inside `run` undoes as one step. */
	group<T>(run: () => Promise<T>): Promise<T>;
	seek(seconds: number): void;
	play(): void;
	pause(): void;
	undo(): void;
	redo(): void;
	/** False when the export control could not be opened. */
	exportVideo(): boolean;
}
