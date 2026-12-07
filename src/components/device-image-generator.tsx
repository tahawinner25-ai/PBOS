'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { registerMedia, requestMediaUpload } from '@/actions/publish';
import { ProgressBar } from '@/components/progress-bar';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { cleanDevicePrompt, DEVICE_PROMPT_MAX, DEVICE_SIZE } from '@/lib/images/device';
import { putWithProgress } from '@/lib/client/upload';

/** The few parts of web-txt2img this component uses. */
interface Txt2Img {
  detect?: () => Promise<unknown>;
  listModels?: () => Promise<Array<{ id?: string; sizeGBApprox?: number; sizeBytesApprox?: number }>>;
  load: (model: string, options?: unknown, onProgress?: (p: unknown) => void) => Promise<unknown>;
  generate: (params: { prompt: string; seed?: number }, onProgress?: (e: unknown) => void, options?: unknown) => { promise: Promise<{ ok: true; blob: Blob } | { ok: false; reason?: string; message?: string }>; abort: () => void };
}

const MODEL = 'sd-turbo';

/** 0..100 from whatever shape the library reports its progress in, or null. */
function percentOf(p: unknown): number | null {
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  const v = typeof o.pct === 'number' ? o.pct : typeof o.percent === 'number' ? o.percent : typeof o.progress === 'number' ? o.progress : null;
  if (v === null || !Number.isFinite(v)) return null;
  return Math.max(0, Math.min(100, v <= 1 ? v * 100 : v));
}

async function toJpeg(blob: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92));
  } catch {
    return null;
  }
}

/**
 * Makes a 512 x 512 picture on the creator's own device (Stable Diffusion Turbo through WebGPU). It costs nothing and the
 * description never leaves the tab. The first time, the model downloads to the browser (a large file), only after a click.
 */
export function DeviceImageGenerator({ storageReady }: { storageReady: boolean }) {
  const router = useRouter();
  const client = useRef<Txt2Img | null>(null);
  const job = useRef<{ abort: () => void } | null>(null);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const [sizeGb, setSizeGb] = useState<number | null>(null);
  const [preview, setPreview] = useState<{ url: string; blob: Blob; prompt: string } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSupported(typeof navigator !== 'undefined' && 'gpu' in navigator);
    return () => { job.current?.abort(); };
  }, []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  async function getClient(): Promise<Txt2Img> {
    if (client.current) return client.current;
    const mod = (await import('web-txt2img')) as unknown as { Txt2ImgWorkerClient: { createDefault(): Txt2Img } };
    client.current = mod.Txt2ImgWorkerClient.createDefault();
    try {
      const models = await client.current.listModels?.();
      const info = models?.find((m) => m.id === MODEL);
      const gb = info?.sizeGBApprox ?? (info?.sizeBytesApprox ? info.sizeBytesApprox / 1e9 : null);
      if (typeof gb === 'number' && gb > 0) setSizeGb(Math.round(gb * 10) / 10);
    } catch { /* the size is only a hint */ }
    return client.current;
  }

  async function loadModel() {
    setMessage(null); setBusy('Downloading the picture model to this browser…'); setPct(0);
    try {
      const c = await getClient();
      await c.load(MODEL, { backendPreference: ['webgpu'] }, (p) => { const v = percentOf(p); if (v !== null) setPct(v); });
      setLoaded(true);
    } catch (e) {
      setMessage({ ok: false, text: `The model could not be loaded: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown error'}. Check that your browser supports WebGPU and that the download was not blocked.` });
    } finally { setBusy(null); setPct(null); }
  }

  async function make() {
    const text = cleanDevicePrompt(prompt);
    if (!text) { setMessage({ ok: false, text: 'Describe the picture first (at least a few words).' }); return; }
    setMessage(null); setBusy('Making the picture on your device…'); setPct(null);
    try {
      const c = await getClient();
      const started = c.generate({ prompt: text, seed: Math.floor(Math.random() * 1_000_000) }, (e) => { const v = percentOf(e); if (v !== null) setPct(v); });
      job.current = started;
      const res = await started.promise;
      if (!res.ok) { setMessage({ ok: false, text: res.reason === 'cancelled' ? 'Cancelled.' : `The picture could not be made (${res.message ?? res.reason ?? 'unknown reason'}).` }); return; }
      const jpeg = await toJpeg(res.blob);
      if (!jpeg) { setMessage({ ok: false, text: 'The picture was made but could not be converted. Try again.' }); return; }
      setPreview({ url: URL.createObjectURL(jpeg), blob: jpeg, prompt: text });
    } catch (e) {
      setMessage({ ok: false, text: `Something went wrong: ${e instanceof Error ? e.message.slice(0, 200) : 'unknown error'}.` });
    } finally { job.current = null; setBusy(null); setPct(null); }
  }

  async function save() {
    if (!preview) return;
    setMessage(null); setBusy('Saving to your library…'); setPct(0);
    try {
      const file = new File([preview.blob], 'on-device-picture.jpg', { type: 'image/jpeg' });
      const asked = await requestMediaUpload({ mime: 'image/jpeg', bytes: file.size });
      if (!asked.ok || !asked.data) { setMessage({ ok: false, text: asked.ok ? 'Could not prepare the upload.' : asked.error }); return; }
      const uploaded = await putWithProgress(asked.data.uploadUrl, file, setPct);
      if (!uploaded) { setMessage({ ok: false, text: 'The upload failed. Check your connection and try again.' }); return; }
      const reg = await registerMedia({ path: asked.data.path, label: preview.prompt.slice(0, 80), width: DEVICE_SIZE, height: DEVICE_SIZE, device: { model: MODEL, prompt: preview.prompt } });
      if (!reg.ok) { setMessage({ ok: false, text: reg.error }); return; }
      setMessage({ ok: true, text: 'Saved to your library, labelled AI-generated.' });
      setPreview(null); setPrompt('');
      router.refresh();
    } finally { setBusy(null); setPct(null); }
  }

  if (supported === false) {
    return <Alert variant="info" title="Free on-device pictures need WebGPU">This browser does not offer WebGPU. Try a recent Chrome or Edge on a computer with a graphics chip. Nothing is lost: the other ways to make or upload pictures still work.</Alert>;
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Makes a 512 × 512 picture with Stable Diffusion Turbo running on <em>your</em> device. It is free, private (the description never leaves this page) and not as detailed as the paid generators. {sizeGb ? `The first use downloads about ${sizeGb} GB to your browser.` : 'The first use downloads a large model (about a gigabyte or more) to your browser.'}</p>
      {!loaded ? (
        <Button type="button" onClick={() => void loadModel()} disabled={busy !== null || supported === null}>Download the model and get ready</Button>
      ) : (
        <>
          <Textarea rows={3} maxLength={DEVICE_PROMPT_MAX} value={prompt} onChange={(e) => setPrompt(e.target.value)} aria-label="Describe the picture" placeholder="a watercolor cabin by a lake at sunrise" />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void make()} disabled={busy !== null}>Make the picture</Button>
            {busy && job.current ? <Button type="button" variant="outline" onClick={() => job.current?.abort()}>Cancel</Button> : null}
            <span className="text-xs text-muted-foreground">{prompt.length}/{DEVICE_PROMPT_MAX}. Do not ask for a real person’s likeness or logos you do not own.</span>
          </div>
        </>
      )}
      {busy ? <div className="space-y-1"><p className="text-sm" role="status">{busy}</p>{pct !== null ? <ProgressBar percent={pct} label={busy} /> : null}</div> : null}
      {preview ? (
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.url} alt={preview.prompt} width={DEVICE_SIZE} height={DEVICE_SIZE} className="max-w-full rounded-lg border border-border" />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void save()} disabled={busy !== null || !storageReady}>Save to my library</Button>
            <Button type="button" variant="outline" onClick={() => setPreview(null)} disabled={busy !== null}>Discard</Button>
            {!storageReady ? <span className="text-xs text-muted-foreground">File storage is not set up on this deployment (SUPABASE_SERVICE_ROLE_KEY).</span> : null}
          </div>
          <p className="text-xs text-muted-foreground">It is saved as AI-generated. When you post it, check that the platform’s own “AI-generated” disclosure setting matches.</p>
        </div>
      ) : null}
      {message ? <Alert variant={message.ok ? 'success' : 'destructive'} title={message.ok ? 'Done' : 'Could not finish'}>{message.text}</Alert> : null}
    </div>
  );
}
