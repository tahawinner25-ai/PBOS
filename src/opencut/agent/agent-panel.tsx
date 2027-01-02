"use client";

// The Studio's assistant: import video and chat, and the agent edits the timeline itself.
// It also carries the two PBOS hooks: videos from the creator's library, and an edit planned by PBOS's own agent.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { listStudioOrders, settleStudioOrder, signedVideoUrl, type StudioOrder } from "@/actions/studio";
import { LOCAL_FILE_MAX_BYTES, type LibraryVideo, type StudioPlan } from "@/lib/studio/types";
import { Button } from "@/opencut/components/ui/button";
import { cn } from "@/opencut/utils/ui";
import { analyzeAsset } from "./analyze";
import { createOpenCutHost } from "./host";
import type { HostAsset } from "./host-types";
import { applyStudioPlan } from "./plan-bridge";
import { createStudioAgent } from "./studio-agent";
import { wouldRebuildByAccident } from "./brain";
import { ProposalPanel } from "./proposal-panel";
import { speechLines, type SpeechLine } from "@/lib/studio/speech";
import { applyProposal, readTimelineView } from "./proposal-apply";
import { proposalFromOperations, requestProposal, type ShownProposal } from "./proposal-client";
import { audioLevelFor, silenceRangesFor } from "./analyze";
import { DEFAULT_WISH, detectClipWish, findHighlights, isClipRequest, keepWindowOperations, reelOperations, isSceneTransitionRequest, sceneTransitionOps, wantsVertical, type ClipWish, type Highlight } from "@/lib/studio/clip-finder";
import { detectFade, detectLook, detectZoom, isBalanceRequest, detectGenerateRequest, detectTargetDuration, isFillerRequest, isSilenceRequest, isSpeechCaptionRequest } from "@/lib/studio/intents";
import { DEFAULT_CAPTION_PREFS, describeCaptionPrefs, detectCaptionPrefs, type CaptionPrefs } from "@/lib/studio/caption-style";
import { balanceOperations, type BalancePlan } from "@/lib/studio/audio-balance";
import { LOOKS } from "@/lib/studio/looks";
import { silenceOperations, type Range } from "@/lib/studio/silence";
import { buildAgentBrief } from "@/lib/studio/agent-brief";
import { generateClip } from "./generate-client";
import { GENERATE_MODELS } from "@/lib/studio/generate";
import { toolsByGroup } from "@/lib/studio/tools-catalog";
import { fitToDuration } from "@/lib/studio/fit-duration";
import { findFillers, toSourceRanges } from "@/lib/studio/fillers";
import { formatSeconds, type EditOperation } from "@/lib/studio/edit-proposal";
import { comboEdit } from "@/lib/studio/combo-edits";
import { asksForWording, isCompoundRequest, quickEdit } from "@/lib/studio/quick-edits";
import { detectAgentRequest } from "@/lib/studio/agent-bridge";

type Message = {
	id: number;
	role: "user" | "assistant";
	text: string;
	actions?: { label: string; say: string }[];
	/** An AI proposal waiting for the creator. Nothing is applied until they press Apply. */
	proposal?: ShownProposal;
	proposalState?: "open" | "applied" | "discarded";
};

/** Words the built-in editor handles itself (undo, playback), never sent to the AI. */
const SPEECH_CAPTIONS_ACTION = "Generate captions from speech";
const GENERATE_ACTION = "Generate it (sends the description to the video provider)";
const FILLER_ACTION = "Find the ums and uhs";
const CLIP_ACTION = "Find my best clips";
const CLIP_PICK = "Use clip ";
const REEL_ACTION = "Join them into one reel";
const HANDOFF_ACTION = "Open the Agent with a note about this edit";
const LOCAL_WORDS = /^\s*(undo|redo|play|pause|stop)\b/i;

const START_CHIPS = ["Edit it for me", "Fast 15s reel", "Calm cinematic film"];
const REFINE_CHIPS = ["Shorter", "More energetic", "Calmer", "Longer", "Undo"];
const TOOL_CHIPS = ["Add captions from speech", "Remove silences", "Remove the ums", "Balance the audio", "Fade in and out", "Slow zoom in", "Cinematic look", "Black and white"];

const READ_SPEECH_KEY = "pbos.studio.readSpeech";

async function downloadLibraryVideo(video: LibraryVideo): Promise<File | null> {
	try {
		const signed = await signedVideoUrl(video.id);
		if (!signed.ok || !signed.data) return null;
		// Refuse oversized files before downloading them into the tab's memory.
		if (typeof signed.data.bytes === "number" && signed.data.bytes > LOCAL_FILE_MAX_BYTES) return null;
		const res = await fetch(signed.data.url, { signal: AbortSignal.timeout(120_000) });
		if (!res.ok) return null;
		if (Number(res.headers.get("content-length") ?? 0) > LOCAL_FILE_MAX_BYTES) return null;
		const blob = await res.blob();
		if (blob.size > LOCAL_FILE_MAX_BYTES) return null;
		const name = `${(video.label || "Library video").replace(/[^\w .-]+/g, "_")}.mp4`;
		return new File([blob], name, { type: blob.type || "video/mp4" });
	} catch {
		return null;
	}
}

export function StudioAgentPanel({ library, plan, planRequested }: { library: LibraryVideo[]; plan: StudioPlan | null; planRequested: boolean }) {
	const host = useMemo(() => createOpenCutHost(), []);
	const agent = useMemo(() => createStudioAgent(host, (asset) => analyzeAsset(asset)), [host]);
	const [messages, setMessages] = useState<Message[]>([
		{
			id: 0,
			role: "assistant",
			text: planRequested && !plan
				? "I could not find the edit your agent planned, or none of its videos are in your library any more. Import a video and tell me what you want instead."
				: "Hi! Import your videos and tell me what you want. I build a first cut on the timeline, then you can ask the AI planner for changes in plain words (trims, order, captions, volume, vertical or square). It shows a plan first and changes nothing until you press Accept. It cannot watch your video. Tick “Let the AI read what is said” below if you want it to cut by what you say.",
		},
	]);
	const [busy, setBusy] = useState<string | null>(null);
	const [edited, setEdited] = useState(false);
	const [planLoaded, setPlanLoaded] = useState(false);
	// The Studio stays mounted while the creator visits other pages, so a NEW plan from the agent must be offered again.
	const planKey = plan ? plan.clips.map((c) => `${c.video.id}:${c.start}:${c.end}`).join("|") + `#${plan.texts.length}` : "";
	useEffect(() => { setPlanLoaded(false); }, [planKey]);
	const [loadingLibrary, setLoadingLibrary] = useState<string | null>(null);
	const [draft, setDraft] = useState("");
	const [orders, setOrders] = useState<StudioOrder[]>([]);
	useEffect(() => {
		let alive = true;
		void listStudioOrders().then((r) => { if (alive && r.ok && r.data) setOrders(r.data.orders); }).catch(() => {});
		return () => { alive = false; };
	}, []);
	const clipWish = useRef<{ wish: ClipWish; vertical: boolean }>({ wish: DEFAULT_WISH, vertical: false });
	const clipFound = useRef<{ highlights: Highlight[]; total: number } | null>(null);
	const generatePrompt = useRef<string | null>(null);
	const agentAsk = useRef<string | null>(null);
	const captionPrefs = useRef<CaptionPrefs>(DEFAULT_CAPTION_PREFS);
	const [aiReady, setAiReady] = useState<boolean | null>(null);
	const fileInput = useRef<HTMLInputElement>(null);
	const nextId = useRef(1);
	const endRef = useRef<HTMLDivElement>(null);
	const recentAsks = useRef<string[]>([]);
	// Off until the creator ticks it. Remembered in this browser only.
	const [readSpeech, setReadSpeech] = useState(false);
	useEffect(() => { try { setReadSpeech(window.localStorage.getItem(READ_SPEECH_KEY) === "1"); } catch { /* storage blocked: stays off */ } }, []);
	function chooseReadSpeech(on: boolean) {
		setReadSpeech(on);
		try { window.localStorage.setItem(READ_SPEECH_KEY, on ? "1" : "0"); } catch { /* storage blocked: lasts while the page is open */ }
	}

	const push = useCallback((m: Omit<Message, "id">) => {
		setMessages((cur) => [...cur, { ...m, id: nextId.current++ }]);
		requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: "end", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
	}, []);

	const afterImport = useCallback(
		(imported: HostAsset[]) => {
			if (!imported.length) return;
			push({ role: "assistant", text: agent.greet(host.assets()), actions: START_CHIPS.map((label) => ({ label, say: label })) });
		},
		[agent, host, push],
	);

	async function importFiles(files: File[]) {
		const videos = files.filter((f) => f.type.startsWith("video/") || f.type.startsWith("image/") || f.type.startsWith("audio/"));
		if (!videos.length) { toast.error("Those files are not video, image or audio."); return; }
		setBusy("Importing…");
		const imported: HostAsset[] = [];
		try {
			for (const file of videos) {
				if (file.size > LOCAL_FILE_MAX_BYTES) { toast.error(`${file.name} is larger than ${Math.round(LOCAL_FILE_MAX_BYTES / 1_048_576)} MB.`); continue; }
				const asset = await host.importFile(file);
				if (asset) imported.push(asset);
			}
		} finally {
			setBusy(null);
		}
		afterImport(imported);
	}

	/** `local` sends the message straight to the built-in editor (chips, undo, building the first cut). */
	async function say(text: string, local = false) {
		const t = text.trim();
		if (!t || busy) return;
		push({ role: "user", text: t });
		setDraft("");
		setBusy("Working…");
		try {
			const view = readTimelineView(host);
			const hasClips = view.snapshot.clips.length > 0;

			if (t === SPEECH_CAPTIONS_ACTION) { await runSpeechCaptions(); return; }
			if (t === GENERATE_ACTION) { await runGenerate(); return; }
			if (t === FILLER_ACTION) { await proposeFillerCuts(); return; }
			if (t === CLIP_ACTION) { await runFindClips(); return; }
			if (t === REEL_ACTION) { proposeReel(); return; }
			if (t.startsWith(CLIP_PICK)) { proposeClip(Number(t.slice(CLIP_PICK.length)) - 1); return; }
			if (t === HANDOFF_ACTION) { handOffToAgent(agentAsk.current ?? undefined); return; }

			if (!local) {
				// Things Studio does itself, with no AI needed. Each still shows a plan and waits for Apply (captions wait for a click).
				const combo = hasClips ? comboEdit(t, view.snapshot.clips) : null;
				if (combo) {
					const answer = proposalFromOperations(host, combo.summary, combo.operations);
					if (answer.ok) { push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" }); return; }
				}
				if (isSpeechCaptionRequest(t)) {
					if (!hasClips) { push({ role: "assistant", text: "Put your video on the timeline first (import it, then Edit it for me), and then I can write captions from what is said." }); return; }
					captionPrefs.current = detectCaptionPrefs(t);
					push({
						role: "assistant",
						text: `I can write captions from the speech in your video, styled ${describeCaptionPrefs(captionPrefs.current)}. It runs in your browser with a speech model (Whisper): your audio is not uploaded. The first time, the model downloads from Hugging Face (a one-time download of a small model, usually under a minute on a normal connection). The captions land on their own track and one undo removes them. It works best with clear speech.`,
						actions: [{ label: SPEECH_CAPTIONS_ACTION, say: SPEECH_CAPTIONS_ACTION }],
					});
					return;
				}
				const wanted = detectGenerateRequest(t);
				if (wanted) {
					generatePrompt.current = wanted;
					push({
						role: "assistant",
						text: `I can generate a short AI clip of “${wanted}” and add it to your media. This one is different from my other tools: your description (only the text, never your footage) is sent to an outside video provider, and each clip costs the site some provider credits, so there is a daily limit. It makes a ${GENERATE_MODELS["seedance-lite-t2v"].label.split(" (")[0]} clip of about 5 seconds at low resolution, and takes a minute or two. Nothing is added to your timeline automatically.`,
						actions: [{ label: GENERATE_ACTION, say: GENERATE_ACTION }],
					});
					return;
				}
				if (isClipRequest(t)) { await offerClips(t, hasClips); return; }
				if (isFillerRequest(t)) {
					if (!hasClips) { push({ role: "assistant", text: "Build a first cut on the timeline first (Edit it for me), then I can find the ums and uhs." }); return; }
					push({
						role: "assistant",
						text: "I can find the ums and uhs and show you the cuts before anything changes. It listens with a speech model (Whisper) in your browser: your audio is not uploaded. The first time, the model downloads once from Hugging Face. It works best with clear speech in one language.",
						actions: [{ label: FILLER_ACTION, say: FILLER_ACTION }],
					});
					return;
				}
				if (isSilenceRequest(t)) {
					if (!hasClips) { push({ role: "assistant", text: "Build a first cut on the timeline first (Edit it for me), then I can remove the silences." }); return; }
					await proposeSilenceCuts();
					return;
				}
				if (isSceneTransitionRequest(t) && hasClips) { await proposeSceneTransitions(); return; }
				if (isBalanceRequest(t)) {
					if (!hasClips) { push({ role: "assistant", text: "Build a first cut on the timeline first (Edit it for me), then I can balance the audio." }); return; }
					await proposeBalance();
					return;
				}
				// Frame shape, volume, cutting the edges, removing or moving clips, titles: all built in, no AI needed.
				if (hasClips) {
					const quick = quickEdit(t, view.snapshot.clips);
					// Long or multi-part requests, and "add a hook" without words, go to the AI planner when it is available instead of a one-step shortcut.
					const aiTakes = aiReady !== false && quick !== null && (isCompoundRequest(t) || asksForWording(quick));
					if (quick && !aiTakes) {
						if (quick.kind === "reply") { push({ role: "assistant", text: quick.text }); return; }
						const answer = proposalFromOperations(host, quick.summary, quick.operations, quick.note);
						if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
						else push({ role: "assistant", text: answer.error });
						return;
					}
				}
				// Captions, hashtags, posts, scripts and hook ideas are the main Agent's job: offer the hand-off instead of guessing.
				const forAgent = detectAgentRequest(t);
				if (forAgent) {
					agentAsk.current = forAgent.ask;
					push({ role: "assistant", text: "That is a job for the PBOS Agent, which works with your drafts and posts. I can open it in a new tab with a short note about this edit in its message box (length, shape, look, whether it has captions; never your footage). You read it and press send, and anything it prepares still waits for your approval.", actions: [{ label: HANDOFF_ACTION, say: HANDOFF_ACTION }] });
					return;
				}
				const target = detectTargetDuration(t);
				if (target && hasClips && /\b(it|this|everything|down|shorter)\b/i.test(t) && !/\breel\b/i.test(t) && t.split(/\s+/).length <= 8) {
					const plan = fitToDuration(view.snapshot.clips, target);
					if (plan.operations.length === 0) { push({ role: "assistant", text: `It is already ${formatSeconds(plan.before)} long, which fits within ${formatSeconds(target)}. To make it longer I would need more footage.` }); return; }
					const answer = proposalFromOperations(host, `Shorten the video from ${formatSeconds(plan.before)} to about ${formatSeconds(plan.after)}.`, plan.operations, "Whole clips are dropped from the end first, then the rest are shortened evenly from their tails. It does not choose the best moments; use Remove silences or the ums first if you want smarter cuts.");
					if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
					else push({ role: "assistant", text: answer.error });
					return;
				}
				const fade = detectFade(t);
				const zoom = detectZoom(t);
				if ((fade || zoom) && hasClips && (aiReady === false || t.split(/\s+/).length <= 7)) {
					const clips = view.snapshot.clips;
					const ops: EditOperation[] = [];
					if (fade) {
						const first = clips[0].id;
						const last = clips[clips.length - 1].id;
						if (first === last) ops.push({ op: "fade_clip", clipId: first, fadeIn: fade.fadeIn ? 0.5 : 0, fadeOut: fade.fadeOut ? 0.5 : 0 });
						else {
							if (fade.fadeIn) ops.push({ op: "fade_clip", clipId: first, fadeIn: 0.5, fadeOut: 0 });
							if (fade.fadeOut) ops.push({ op: "fade_clip", clipId: last, fadeIn: 0, fadeOut: 0.5 });
						}
					}
					if (zoom) for (const c of clips.slice(0, 20)) ops.push({ op: "zoom_clip", clipId: c.id, scale: zoom });
					const answer = proposalFromOperations(host, [fade ? "Fade the video in and out" : "", zoom ? "add a slow push-in to each clip" : ""].filter(Boolean).join(" and ") + ".", ops);
					if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
					else push({ role: "assistant", text: answer.error });
					return;
				}
				const look = detectLook(t);
				if (look && hasClips && (aiReady === false || t.split(/\s+/).length <= 6)) {
					const answer = proposalFromOperations(host, look === "none" ? "Remove the colour look." : `Give the whole video the ${LOOKS[look].name} colour look.`, [{ op: "set_look", look }]);
					if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
					else push({ role: "assistant", text: answer.error });
					return;
				}
			}

			// With clips on the timeline, typed requests go to the AI (DeepSeek). It only PROPOSES; the creator applies.
			if (!local && hasClips && aiReady !== false && !LOCAL_WORDS.test(t)) {
				let speech: SpeechLine[] | undefined;
				if (readSpeech) {
					try {
						speech = speechLines(await host.speechWords((step) => setBusy(step)), view.snapshot.clips);
						if (!speech.length) push({ role: "assistant", text: "I did not hear any speech, so I will plan from your words and the clip times." });
					} catch {
						push({ role: "assistant", text: "I could not read the speech in this video, so I will plan from your words and the clip times." });
					}
				}
				setBusy("Asking the AI to plan the edit. Your timeline is not touched…");
				const answer = await requestProposal(host, t, { speech, recent: recentAsks.current });
				recentAsks.current = [...recentAsks.current, t].slice(-3);
				if (answer.ok) {
					push({ role: "assistant", text: answer.shown.proposal.summary || "Here is my plan.", proposal: answer.shown, proposalState: "open" });
					return;
				}
				if (answer.code === "ai_unavailable") {
					setAiReady(false);
					push({ role: "assistant", text: "The AI planner is not set up on this server yet (no AI key), so I will use the built-in editor, which follows simple instructions like “shorter”, “15 seconds” or “calmer”." });
				} else if (answer.code === "provider_error") {
					// The AI provider is refusing this server (bad key, no balance, wrong model). Say so, then keep going with the built-in editor.
					push({ role: "assistant", text: `${answer.error} I will use the built-in editor for this request instead.` });
				} else {
					push({ role: "assistant", text: answer.error });
					return;
				}
				setBusy("Working…");
			}
			if (!local && wouldRebuildByAccident(t, hasClips, agent.hasEdit())) {
				push({ role: "assistant", text: "I could not turn that into a safe edit without the AI planner, and I did not want to guess and rebuild your timeline. Nothing was changed. Try a plainer request (for example “cut it to 15 seconds”, “make it vertical”, “remove the silences”), or say “edit it for me” if you want a brand new first cut." });
				return;
			}
			const reply = await agent.say(t, (progress) => setBusy(progress));
			setEdited(agent.hasEdit());
			push({ role: "assistant", text: reply });
		} catch (e) {
			push({ role: "assistant", text: `Something went wrong: ${e instanceof Error ? e.message : "unknown error"}. Nothing was lost; you can undo or try again.` });
		} finally {
			setBusy(null);
		}
	}

	/** Opens the main PBOS Agent in a new tab with a plain-words note about this edit in its message box (never sent automatically). */
	function handOffToAgent(request?: string) {
		const view = host.readTimeline();
		if (view.clips.length === 0) { push({ role: "assistant", text: "Put at least one clip on the timeline first, then I can hand it to the Agent to write the caption and set up a post." }); return; }
		const brief = buildAgentBrief({
			seconds: host.timelineSeconds(), clips: view.clips.length, aspect: view.aspect, look: view.look, captionCount: view.texts.length,
			usesAiClip: view.clips.some((c) => c.name.startsWith("generated-clip")),
			request,
		});
		const opened = window.open(`/agent?ask=${encodeURIComponent(brief)}`, "_blank", "noopener");
		push({ role: "assistant", text: opened ? "Opened the Agent in a new tab with a note about this edit in its message box. Read it, then press send. It never sees your footage, only that short note." : "Your browser blocked the new tab. Allow pop-ups for this site and try again." });
	}

	async function runGenerate() {
		const prompt = generatePrompt.current;
		if (!prompt) { push({ role: "assistant", text: "Tell me what to generate first, for example “generate a clip of a sunrise over the sea”." }); return; }
		setBusy("Starting…");
		const result = await generateClip({ model: "seedance-lite-t2v", prompt, aspect: "16:9", duration: 5 }, (step) => setBusy(step));
		if (!result.ok) { push({ role: "assistant", text: result.error }); return; }
		const asset = await host.importFile(result.file);
		push({ role: "assistant", text: asset ? "The clip is in your media. It is AI generated, so check it before you use it. Say “Edit it for me” to put it on the timeline, or drag it in yourself." : "The clip downloaded but could not be opened in the editor. Nothing was added." });
	}

	async function runSpeechCaptions() {
		setBusy("Starting…");
		try {
			const added = await host.speechCaptions((step) => setBusy(step), captionPrefs.current);
			setEdited(true);
			push({ role: "assistant", text: added > 0 ? `Added ${added} caption${added === 1 ? "" : "s"} from the speech, on their own track. Undo removes them, and you can restyle or edit each one on the timeline.` : "I could not hear any speech to caption. Nothing was changed." });
		} catch (e) {
			push({ role: "assistant", text: `Could not make captions: ${e instanceof Error ? e.message : "unknown error"}. Nothing was changed. The speech model downloads from Hugging Face, so check your connection and try again.` });
		}
	}

	async function offerClips(t: string, hasClips: boolean) {
		clipWish.current = { wish: detectClipWish(t), vertical: wantsVertical(t) };
		clipFound.current = null;
		if (!hasClips) {
			const video = host.assets().find((a) => a.kind === "video");
			if (!video) { push({ role: "assistant", text: "Import the long video first (drag it in, or use the import button), and then I can find the best clips in it." }); return; }
			await host.group(async () => {
				await host.buildSequence([{ assetId: video.id, start: 0, end: video.duration, volume: 1 }]);
				host.seek(0);
			});
			setEdited(true);
		}
		const { wish, vertical } = clipWish.current;
		push({
			role: "assistant",
			text: `I can find the strongest ${wish.count} moment${wish.count === 1 ? "" : "s"} of about ${Math.round(wish.minSeconds)} to ${Math.round(wish.maxSeconds)} seconds${vertical ? " and make each one vertical (9:16)" : ""}. I pick them from what is said: the strongest opening lines, dense speech, no long dead pauses, and every clip starts and ends on a full sentence. I cannot judge the pictures, so check each one. It listens with a speech model (Whisper) in your browser: your audio is not uploaded. The first time, the model downloads once from Hugging Face. Nothing changes until you pick a clip and press Apply.`,
			actions: [{ label: CLIP_ACTION, say: CLIP_ACTION }],
		});
	}

	async function runFindClips() {
		setBusy("Starting…");
		try {
			const words = await host.speechWords((step) => setBusy(step));
			if (words.length === 0) { push({ role: "assistant", text: "I could not hear any speech, so I cannot pick clips from what is said. Nothing was changed." }); return; }
			const total = host.timelineSeconds();
			const found = findHighlights(words, clipWish.current.wish, total);
			if (found.length === 0) { push({ role: "assistant", text: "I could not find a stretch of speech of that length that starts and ends on a full sentence. Try a shorter length (for example “find 3 clips of 20 seconds”) or a longer video." }); return; }
			clipFound.current = { highlights: found, total };
			push({
				role: "assistant",
				text: `Here are the ${found.length} strongest moment${found.length === 1 ? "" : "s"} I heard:\n\n` +
					found.map((h, i) => `Clip ${i + 1}: ${formatSeconds(h.start)}–${formatSeconds(h.end)} (${Math.round(h.end - h.start)}s)\n“${h.hook}”${h.reasons.length ? `\n${h.reasons.slice(0, 3).join(", ")}` : ""}`).join("\n\n") +
					"\n\nPick one and I will show the exact cut before changing anything.",
				actions: [...found.map((_, i) => ({ label: `${CLIP_PICK}${i + 1}`, say: `${CLIP_PICK}${i + 1}` })), ...(found.length >= 2 ? [{ label: REEL_ACTION, say: REEL_ACTION }] : [])],
			});
		} catch (e) {
			push({ role: "assistant", text: `Could not listen to the speech: ${e instanceof Error ? e.message : "unknown error"}. Nothing was changed. The speech model downloads from Hugging Face, so check your connection and try again.` });
		}
	}

	async function proposeSceneTransitions() {
		setBusy("Looking for scene changes in your video (on this device)…");
		try {
			const view = readTimelineView(host);
			const cuts: Record<string, Array<{ t: number; strength?: number }>> = {};
			const analysed = new Map<string, Array<{ t: number; strength?: number }>>();
			for (const clip of view.snapshot.clips) {
				const assetId = view.assetByClip.get(clip.id);
				if (!assetId) continue;
				if (!analysed.has(assetId)) {
					const asset = host.assets().find((a) => a.id === assetId);
					analysed.set(assetId, asset && asset.kind === "video" ? (await analyzeAsset(asset)).cuts : []);
				}
				cuts[clip.id] = analysed.get(assetId) ?? [];
			}
			const plan = sceneTransitionOps(view.snapshot.clips, cuts);
			if (!plan) { push({ role: "assistant", text: "I did not find scene changes or clip seams long enough for a transition, so nothing was changed." }); return; }
			const answer = proposalFromOperations(host, `Dip through black at ${plan.operations.filter((o) => o.op === "add_transition").length} scene changes${plan.scenes ? ` (${plan.scenes} found inside your clips)` : ""}.`, plan.operations, "Scene changes are measured from the pictures in your browser: nothing is uploaded. It is a dip through black, not a crossfade, because the editor cannot overlap clips.");
			if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
			else push({ role: "assistant", text: answer.error });
		} catch (e) {
			push({ role: "assistant", text: `Could not look for scene changes: ${e instanceof Error ? e.message : "unknown error"}. Nothing was changed.` });
		}
	}

	function proposeReel() {
		const found = clipFound.current;
		if (!found || found.highlights.length < 2) { push({ role: "assistant", text: "Ask me to find the best clips first." }); return; }
		const view = readTimelineView(host);
		const totalNow = view.snapshot.clips.reduce((n, c) => n + (c.end - c.start), 0);
		if (Math.abs(totalNow - found.total) > 0.5) { push({ role: "assistant", text: "The timeline changed since I picked these clips. Undo back to the full video, or ask me to find the clips again." }); return; }
		const ops = reelOperations(view.snapshot.clips, found.highlights, clipWish.current.vertical ? "9:16" : undefined);
		if (!ops) { push({ role: "assistant", text: "I can join the moments into one reel when the video is a single clip on the timeline. Pick one clip at a time instead, or put the video back as one clip. Nothing was changed." }); return; }
		const answer = proposalFromOperations(host, `Join ${found.highlights.length} moments into one reel, with a dip through black between them.`, ops, "Chosen from the words and pauses, not from the pictures. Undo brings the full video back.");
		if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
		else push({ role: "assistant", text: answer.error });
	}

	function proposeClip(index: number) {
		const found = clipFound.current;
		const pick = found?.highlights[index];
		if (!found || !pick) { push({ role: "assistant", text: "Ask me to find the best clips first." }); return; }
		const view = readTimelineView(host);
		const totalNow = view.snapshot.clips.reduce((n, c) => n + (c.end - c.start), 0);
		if (Math.abs(totalNow - found.total) > 0.5) { push({ role: "assistant", text: "The timeline changed since I picked these clips. Undo back to the full video, or ask me to find the clips again." }); return; }
		const vertical = clipWish.current.vertical;
		const ops = keepWindowOperations(view.snapshot.clips, pick, vertical ? "9:16" : undefined);
		if (!ops) { push({ role: "assistant", text: "I could not cut that clip safely on this timeline. Nothing was changed." }); return; }
		const answer = proposalFromOperations(
			host,
			`Keep ${formatSeconds(pick.start)}–${formatSeconds(pick.end)} (${Math.round(pick.end - pick.start)}s) as your clip${vertical ? ", vertical 9:16" : ""}.`,
			ops,
			"Chosen from the words and pauses, not from the pictures. Undo brings the full video back so you can try another clip. After applying, say “Generate captions from speech” to add captions.",
		);
		if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
		else push({ role: "assistant", text: answer.error });
	}

	async function proposeFillerCuts() {
		setBusy("Starting…");
		try {
			const words = await host.speechWords((step) => setBusy(step));
			const view = readTimelineView(host);
			const fillers = findFillers(words);
			if (words.length === 0) { push({ role: "assistant", text: "I could not hear any speech, so there is nothing to clean up." }); return; }
			if (fillers.length === 0) { push({ role: "assistant", text: "I did not hear any ums or uhs, so nothing needs cutting." }); return; }
			const plan = silenceOperations(view.snapshot.clips, toSourceRanges(fillers, view.snapshot.clips));
			if (plan.operations.length === 0) { push({ role: "assistant", text: "The ums and uhs I heard are too close to the edges of the clips to cut cleanly, so I left them." }); return; }
			const more = plan.handled < plan.found ? ` ${plan.found - plan.handled} more were left alone to keep the change small; ask again after applying.` : "";
			const answer = proposalFromOperations(
				host,
				`Cut ${plan.handled} filler sound${plan.handled === 1 ? "" : "s"} (ums and uhs), about ${plan.secondsRemoved.toFixed(1)} seconds in total.`,
				plan.operations,
				`Found by listening to the speech in your browser. Play it back to check the cuts sound natural.${more}`,
			);
			if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
			else push({ role: "assistant", text: answer.error });
		} catch (e) {
			push({ role: "assistant", text: `Could not listen to the speech: ${e instanceof Error ? e.message : "unknown error"}. Nothing was changed. The speech model downloads from Hugging Face, so check your connection and try again.` });
		}
	}

	async function proposeBalance() {
		setBusy("Measuring the audio…");
		const view = readTimelineView(host);
		const levels: Record<string, number> = {};
		for (const clip of view.snapshot.clips) {
			const asset = host.assets().find((a) => a.id === view.assetByClip.get(clip.id));
			const level = asset ? await audioLevelFor(asset) : null;
			if (level !== null) levels[clip.id] = level;
		}
		const plan: BalancePlan = balanceOperations(view.snapshot.clips, levels);
		if (plan.operations.length === 0) {
			push({ role: "assistant", text: plan.skipped === view.snapshot.clips.length ? "I could not read any audio in these clips, so I cannot balance it." : "The clips are already close in loudness, so nothing needs changing." });
			return;
		}
		const answer = proposalFromOperations(host, `Even out the loudness of ${plan.adjusted} clip${plan.adjusted === 1 ? "" : "s"} so the volume stays steady.`, plan.operations, "Measured from your audio and changed through each clip's volume. Play it back to check.");
		if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
		else push({ role: "assistant", text: answer.error });
	}

	async function proposeSilenceCuts() {
		setBusy("Listening for silences…");
		const view = readTimelineView(host);
		const silences: Record<string, Range[]> = {};
		let unreadable = 0;
		for (const clip of view.snapshot.clips) {
			const asset = host.assets().find((a) => a.id === view.assetByClip.get(clip.id));
			const ranges = asset ? await silenceRangesFor(asset) : null;
			if (ranges) silences[clip.id] = ranges;
			else unreadable += 1;
		}
		const plan = silenceOperations(view.snapshot.clips, silences);
		if (plan.operations.length === 0) {
			push({ role: "assistant", text: unreadable === view.snapshot.clips.length ? "I could not read any audio in these clips, so I cannot find silences." : "I did not find silences longer than 0.8 seconds, so there is nothing to cut." });
			return;
		}
		const more = plan.handled < plan.found ? ` ${plan.found - plan.handled} more were left alone to keep the change small; ask again after applying to get them.` : "";
		const answer = proposalFromOperations(
			host,
			`Cut ${plan.handled} silence${plan.handled === 1 ? "" : "s"} longer than 0.8 seconds, about ${plan.secondsRemoved.toFixed(1)} seconds in total.`,
			plan.operations,
			`Found from the loudness of your audio, with a short breath of quiet kept at each cut. Check it by playing it back.${more}`,
		);
		if (answer.ok) push({ role: "assistant", text: answer.shown.proposal.summary, proposal: answer.shown, proposalState: "open" });
		else push({ role: "assistant", text: answer.error });
	}

	function setProposalState(id: number, proposalState: "applied" | "discarded") {
		setMessages((cur) => cur.map((m) => (m.id === id ? { ...m, proposalState } : m)));
	}

	async function applyShown(m: Message) {
		if (!m.proposal || busy) return;
		setBusy("Applying to the timeline…");
		try {
			const result = await applyProposal(host, m.proposal.proposal);
			if (result.ok) { setProposalState(m.id, "applied"); setEdited(true); push({ role: "assistant", text: result.message }); }
			else { if (result.stale) setProposalState(m.id, "discarded"); push({ role: "assistant", text: result.error }); }
		} finally {
			setBusy(null);
		}
	}

	async function addFromLibrary(video: LibraryVideo) {
		if (busy) return;
		setLoadingLibrary(video.id);
		try {
			const file = await downloadLibraryVideo(video);
			if (!file) { toast.error("Could not open that video from your library."); return; }
			const asset = await host.importFile(file);
			if (asset) afterImport([asset]);
		} finally {
			setLoadingLibrary(null);
		}
	}

	async function loadPlan() {
		if (!plan || busy) return;
		setBusy("Loading your agent's edit…");
		try {
			const result = await applyStudioPlan(host, plan, downloadLibraryVideo, (done, total) => setBusy(`Downloading your videos (${done}/${total})…`));
			push({ role: "assistant", text: result.message });
			if (result.ok) setPlanLoaded(true);
		} catch (e) {
			push({ role: "assistant", text: `I could not load that edit: ${e instanceof Error ? e.message : "unknown error"}. Nothing was exported.` });
		} finally {
			setBusy(null);
		}
	}

	return (
		<section aria-label="Assistant" className="bg-background flex h-full min-h-0 flex-col">
			<header className="border-b px-3 py-2.5">
				<h2 className="text-sm font-semibold tracking-tight">Edit assistant</h2>
				<p className="text-muted-foreground text-xs">Import footage, tell me what to make, and approve each change.</p>
			</header>
			{plan && !planLoaded ? (
				<div className="border-b bg-accent/40 p-3 text-xs">
					<p className="font-medium">Your PBOS agent planned an edit</p>
					<p className="text-muted-foreground mt-0.5">
						{plan.clips.length} clip{plan.clips.length === 1 ? "" : "s"}{plan.texts.length ? `, ${plan.texts.length} caption${plan.texts.length === 1 ? "" : "s"}` : ""}, {plan.aspect}.
						{plan.skipped > 0 ? ` ${plan.skipped} left out: not in your library any more.` : ""} Loading downloads those videos into this tab. Nothing is exported.
					</p>
					<Button size="sm" className="mt-2" onClick={() => void loadPlan()} disabled={Boolean(busy)}>Load the agent’s edit</Button>
				</div>
			) : null}

			<div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3" role="log" aria-live="polite" aria-label="Conversation">
				{messages.map((m) => (
					<div key={m.id} className={cn("msg-in max-w-[92%] whitespace-pre-wrap px-3 py-2 text-sm leading-relaxed shadow-sm", m.role === "user" ? "bg-primary text-primary-foreground ml-auto rounded-2xl rounded-br-sm" : "bg-accent rounded-2xl rounded-bl-sm")}>
						{m.text}
						{m.proposal ? (
							<div className="bg-background mt-2 space-y-2 whitespace-normal rounded-xl border p-3">
								{m.proposal.lines.length ? (
									<ol className="space-y-1.5">{m.proposal.lines.map((l, i) => (
										<li key={i} className="flex gap-2"><span className="bg-primary text-primary-foreground mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold" aria-hidden="true">{i + 1}</span><span>{l}</span></li>
									))}</ol>
								) : (
									<p className="text-muted-foreground">No timeline changes.</p>
								)}
								{m.proposal.lines.length ? <p className="text-muted-foreground text-xs">The edit would be {formatSeconds(m.proposal.seconds)} long. Applying is one undo step. Nothing is exported or saved.</p> : null}
								{m.proposal.proposal.note ? <p className="text-xs"><strong>Note:</strong> {m.proposal.proposal.note}</p> : null}
								{m.proposalState === "open" && m.proposal.lines.length ? (
									<div className="flex gap-1.5 border-t pt-2.5">
										<Button size="sm" disabled={Boolean(busy)} onClick={() => void applyShown(m)}>Accept</Button>
										<Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => setProposalState(m.id, "discarded")}>Deny</Button>
									</div>
								) : m.proposalState === "applied" ? <p className="border-t pt-2 text-xs font-medium">✓ Applied. Undo reverts it in one step.</p> : m.proposalState === "discarded" ? <p className="text-muted-foreground text-xs">Denied. Nothing changed.</p> : null}
							</div>
						) : null}
						{m.actions?.length ? (
							<div className="mt-2 flex flex-wrap gap-1.5">
								{m.actions.map((a) => (
									<Button key={a.label} size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void say(a.say, true)}>{a.label}</Button>
								))}
							</div>
						) : null}
					</div>
				))}
				{busy ? <p className="text-muted-foreground flex items-center gap-2 text-xs" role="status"><span className="border-primary size-3 animate-spin rounded-full border-2 border-t-transparent" aria-hidden="true" />{busy}</p> : null}
				<div ref={endRef} />
			</div>

			<ProposalPanel host={host} />

			{orders.length > 0 ? (
				<details open className="border-t bg-primary/5 px-3 py-2 text-xs">
					<summary className="cursor-pointer font-medium">Your agent asked me for this ({orders.length})</summary>
					<ul className="mt-2 max-h-32 space-y-1 overflow-y-auto">
						{orders.map((o) => (
							<li key={o.id} className="flex items-center justify-between gap-2">
								<span className="min-w-0 flex-1 break-words">{o.brief}</span>
								<Button size="sm" disabled={Boolean(busy)} onClick={() => { setOrders((cur) => cur.filter((x) => x.id !== o.id)); void settleStudioOrder(o.id, "done"); void say(o.brief); }}>Run</Button>
								<Button size="sm" variant="outline" onClick={() => { setOrders((cur) => cur.filter((x) => x.id !== o.id)); void settleStudioOrder(o.id, "dismissed"); }}>Dismiss</Button>
							</li>
						))}
					</ul>
					<p className="text-muted-foreground mt-1">Run sends the order to the assistant like a message. It shows a plan first and changes nothing until you press Apply.</p>
				</details>
			) : null}

			{library.length > 0 ? (
				<details className="border-t px-3 py-2 text-xs">
					<summary className="cursor-pointer font-medium">From your library ({library.length})</summary>
					<ul className="mt-2 max-h-32 space-y-1 overflow-y-auto">
						{library.map((v) => (
							<li key={v.id} className="flex items-center justify-between gap-2">
								<span className="truncate">{v.label || "Untitled video"}</span>
								<Button size="sm" variant="outline" disabled={Boolean(busy) || loadingLibrary === v.id} onClick={() => void addFromLibrary(v)}>{loadingLibrary === v.id ? "Opening…" : "Add"}</Button>
							</li>
						))}
					</ul>
				</details>
			) : null}

			<div className="space-y-2 border-t p-3">
				<details className="rounded-lg border text-xs">
					<summary className="cursor-pointer px-2.5 py-1.5 font-medium">All editing tools</summary>
					<div className="max-h-52 space-y-2 overflow-y-auto border-t p-2.5">
						<div className="flex items-center justify-between gap-2 rounded-md bg-accent/50 p-2">
							<span className="min-w-0"><span className="font-medium">Hand to the PBOS Agent</span><span className="text-muted-foreground block">The Agent writes the caption and sets up a post draft for your approval.</span></span>
							<Button size="sm" variant="outline" className="shrink-0" disabled={Boolean(busy)} onClick={() => handOffToAgent()}>Hand off</Button>
						</div>
						{toolsByGroup().map((g) => (
							<div key={g.group}>
								<p className="text-muted-foreground mb-1 font-medium uppercase tracking-wide">{g.title}</p>
								<ul className="space-y-1">
									{g.tools.map((tool) => (
										<li key={tool.id} className="flex items-center justify-between gap-2">
											<span className="min-w-0"><span className="font-medium">{tool.label}</span><span className="text-muted-foreground block truncate">{tool.description}{tool.needsAi ? " (uses the AI planner)" : ""}</span></span>
											<Button size="sm" variant="outline" className="shrink-0" disabled={Boolean(busy)} onClick={() => (tool.prompt ? void say(tool.prompt) : setDraft(tool.example ?? "Describe the edit, e.g. “open with the best 10 seconds and add big captions”"))}>{tool.prompt ? "Run" : "Type"}</Button>
										</li>
									))}
								</ul>
							</div>
						))}
					</div>
				</details>
				<label className="flex cursor-pointer items-start gap-2 text-xs">
					<input type="checkbox" className="accent-primary mt-0.5" checked={readSpeech} disabled={Boolean(busy)} onChange={(e) => chooseReadSpeech(e.target.checked)} />
					<span>
						<span className="font-medium">Let the AI read what is said</span>
						<span className="text-muted-foreground block">{readSpeech ? "On: the words are written down in your browser and sent as text to the AI provider with your request. The audio and video stay here." : "Lets it cut by what you say. Off: it only gets your request and the clip times."}</span>
					</span>
				</label>
				<div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
					{(edited ? REFINE_CHIPS : []).map((c) => (
						<Button key={c} size="sm" variant="outline" className="shrink-0 rounded-full" disabled={Boolean(busy)} onClick={() => void say(c, true)}>{c}</Button>
					))}
					{(edited || messages.length > 1 ? TOOL_CHIPS : []).map((c) => (
						<Button key={c} size="sm" variant="secondary" className="shrink-0 rounded-full" disabled={Boolean(busy)} onClick={() => void say(c)}>{c}</Button>
					))}
				</div>
				<input
					ref={fileInput}
					type="file"
					multiple
					accept="video/*,image/*,audio/*"
					className="sr-only"
					tabIndex={-1}
					aria-label="Import video, image or audio files"
					onChange={(e) => { void importFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }}
				/>
				<form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void say(draft); }}>
					<Button type="button" variant="outline" size="sm" disabled={Boolean(busy)} onClick={() => fileInput.current?.click()}>Import</Button>
					<textarea
						value={draft}
						onChange={(e) => setDraft(e.target.value)}
						onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void say(draft); } }}
						rows={2}
						placeholder="Tell me what to make, e.g. “fun 15s reel”"
						aria-label="Message the assistant"
						className="border-input bg-background focus-visible:ring-ring min-h-9 flex-1 resize-none rounded-xl border px-3 py-1.5 text-sm outline-none focus-visible:ring-2"
					/>
					<Button type="submit" size="sm" disabled={Boolean(busy) || !draft.trim()}>Send</Button>
				</form>
			</div>
		</section>
	);
}
