import { isRequestId, type GenerateRequest } from "@/lib/studio/generate";

export type GenerateResult = { ok: true; file: File } | { ok: false; error: string };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function errorOf(res: Response, fallback: string): Promise<string> {
	try {
		const body = (await res.json()) as { error?: unknown };
		return typeof body.error === "string" ? body.error : fallback;
	} catch {
		return fallback;
	}
}

/**
 * Starts a clip on PBOS's server (the provider key never reaches the browser) and waits until it is finished.
 * The description is sent to the video provider, so callers must only use this after the creator agreed.
 */
export async function startClip(request: GenerateRequest, onStep: (step: string) => void, signal?: AbortSignal, consentImage = false): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
	try {
		onStep("Sending your description to the video provider…");
		const start = await fetch("/api/studio/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...request, consent: true, ...(consentImage ? { consentImage: true } : {}) }), signal });
		if (!start.ok) return { ok: false, error: await errorOf(start, "Could not start the clip.") };
		const { id } = (await start.json()) as { id?: unknown };
		if (!isRequestId(id)) return { ok: false, error: "The server sent back something unexpected. Nothing was added." };

		const began = Date.now();
		for (;;) {
			if (Date.now() - began > 5 * 60_000) return { ok: false, error: "The clip is taking too long. It may still finish on the provider, but nothing was added." };
			await wait(3000);
			const poll = await fetch(`/api/studio/generate?id=${encodeURIComponent(id)}`, { signal });
			if (poll.status === 429) { await wait(5000); continue; }
			if (!poll.ok) return { ok: false, error: await errorOf(poll, "Could not check the clip.") };
			const body = (await poll.json()) as { state?: string; message?: string };
			if (body.state === "failed") return { ok: false, error: body.message ?? "The clip could not be generated. Nothing was added." };
			if (body.state === "done") return { ok: true, id };
			onStep(`Generating the clip… ${Math.round((Date.now() - began) / 1000)}s`);
		}
	} catch (e) {
		return { ok: false, error: e instanceof DOMException && e.name === "AbortError" ? "Cancelled. Nothing was added." : "Could not reach the server. Nothing was added." };
	}
}

/** Starts a clip, waits for it, and downloads it as a File ready to import into the editor. */
export async function generateClip(request: GenerateRequest, onStep: (step: string) => void, signal?: AbortSignal): Promise<GenerateResult> {
	const started = await startClip(request, onStep, signal);
	if (!started.ok) return started;
	try {
		onStep("Downloading the clip…");
		const res = await fetch(`/api/studio/generate/file?id=${encodeURIComponent(started.id)}`, { signal });
		if (!res.ok) return { ok: false, error: await errorOf(res, "Could not download the clip.") };
		const blob = await res.blob();
		const ext = blob.type === "video/webm" ? "webm" : "mp4";
		return { ok: true, file: new File([blob], `generated-clip.${ext}`, { type: blob.type || "video/mp4" }) };
	} catch (e) {
		return { ok: false, error: e instanceof DOMException && e.name === "AbortError" ? "Cancelled. Nothing was added." : "Could not reach the server. Nothing was added." };
	}
}
