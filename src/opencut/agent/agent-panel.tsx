"use client";

// The Studio's assistant: import video and chat, and the agent edits the timeline itself.
// It also carries the two PBOS hooks: videos from the creator's library, and an edit planned by PBOS's own agent.

import { useCallback, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { signedVideoUrl } from "@/actions/studio";
import { LOCAL_FILE_MAX_BYTES, type LibraryVideo, type StudioPlan } from "@/lib/studio/types";
import { Button } from "@/opencut/components/ui/button";
import { cn } from "@/opencut/utils/ui";
import { analyzeAsset } from "./analyze";
import { createOpenCutHost } from "./host";
import type { HostAsset } from "./host-types";
import { applyStudioPlan } from "./plan-bridge";
import { createStudioAgent } from "./studio-agent";
import { ProposalPanel } from "./proposal-panel";

type Message = { id: number; role: "user" | "assistant"; text: string; actions?: { label: string; say: string }[] };

const START_CHIPS = ["Edit it for me", "Fast 15s reel", "Calm cinematic film"];
const REFINE_CHIPS = ["Shorter", "More energetic", "Calmer", "Longer", "Undo"];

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
				: "Hi! Import your videos and tell me what you want. I will watch the footage, pick the best moments, and build the edit on the timeline. You can still change anything by hand.",
		},
	]);
	const [busy, setBusy] = useState<string | null>(null);
	const [edited, setEdited] = useState(false);
	const [planLoaded, setPlanLoaded] = useState(false);
	const [loadingLibrary, setLoadingLibrary] = useState<string | null>(null);
	const [draft, setDraft] = useState("");
	const fileInput = useRef<HTMLInputElement>(null);
	const nextId = useRef(1);
	const endRef = useRef<HTMLDivElement>(null);

	const push = useCallback((m: Omit<Message, "id">) => {
		setMessages((cur) => [...cur, { ...m, id: nextId.current++ }]);
		requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: "end" }));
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

	async function say(text: string) {
		const t = text.trim();
		if (!t || busy) return;
		push({ role: "user", text: t });
		setDraft("");
		setBusy("Working…");
		try {
			const reply = await agent.say(t, (progress) => setBusy(progress));
			setEdited(agent.hasEdit());
			push({ role: "assistant", text: reply });
		} catch (e) {
			push({ role: "assistant", text: `Something went wrong: ${e instanceof Error ? e.message : "unknown error"}. Nothing was lost; you can undo or try again.` });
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
				<p className="text-muted-foreground text-xs">Import footage and tell me what to make. I cut it, you fine-tune it.</p>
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
					<div key={m.id} className={cn("max-w-[92%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm", m.role === "user" ? "bg-primary text-primary-foreground ml-auto" : "bg-accent")}>
						{m.text}
						{m.actions?.length ? (
							<div className="mt-2 flex flex-wrap gap-1.5">
								{m.actions.map((a) => (
									<Button key={a.label} size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void say(a.say)}>{a.label}</Button>
								))}
							</div>
						) : null}
					</div>
				))}
				{busy ? <p className="text-muted-foreground text-xs" role="status">{busy}</p> : null}
				<div ref={endRef} />
			</div>

			<ProposalPanel host={host} />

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
				<div className="flex flex-wrap gap-1.5">
					{(edited ? REFINE_CHIPS : []).map((c) => (
						<Button key={c} size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void say(c)}>{c}</Button>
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
						className="border-input bg-background min-h-9 flex-1 resize-none rounded-md border px-2 py-1.5 text-sm"
					/>
					<Button type="submit" size="sm" disabled={Boolean(busy) || !draft.trim()}>Send</Button>
				</form>
			</div>
		</section>
	);
}
