'use client';

import Link from 'next/link';
import { useState } from 'react';
import { saveGeneratedVideo } from '@/actions/video-generate';
import { startClip } from '@/opencut/agent/generate-client';
import { Alert } from '@/components/ui/alert';
import type { ClipPlan } from '@/lib/agent/handoff';
import { Button } from '@/components/ui/button';
import { Select, Textarea } from '@/components/ui/input';
import { DEFAULT_MODEL, GENERATE_MODELS, MAX_PROMPT_CHARS, modelSpec, type GenerateAspect, type GenerateModelId } from '@/lib/studio/generate';

const ASPECT_LABEL: Record<GenerateAspect, string> = { '9:16': 'Vertical 9:16 (Reels, Shorts, TikTok)', '16:9': 'Wide 16:9 (YouTube)', '1:1': 'Square 1:1' };

/**
 * Describe a short clip, get a real AI-generated video back in the library, then use it in a post from the Publish page.
 * The written description (never any footage) is sent to the video provider, so the creator must tick the box first.
 */
export function AiVideoGenerator({ ready, missing = [], suggestion, images = [] }: { ready: boolean; /** The creator's own library pictures, for animating one. */ images?: { id: string; label: string }[]; /** Names of the settings that are not set on this deployment, so the notice says exactly what is missing. */ missing?: string[]; suggestion?: ClipPlan | null }) {
  const [prompt, setPrompt] = useState(suggestion?.prompt ?? '');
  const [aspect, setAspect] = useState<GenerateAspect>(suggestion?.shape ?? '9:16');
  const [model, setModel] = useState<GenerateModelId>(suggestion?.model ?? DEFAULT_MODEL);
  const [duration, setDuration] = useState(suggestion?.seconds ?? 5);
  const [agreed, setAgreed] = useState(false);
  const [imageId, setImageId] = useState('');
  const [imageAgreed, setImageAgreed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const spec = modelSpec(model);
  const lengths: readonly number[] = spec.lengths;
  const shapes: readonly GenerateAspect[] = spec.aspects;

  if (!ready) {
    return (
      <Alert variant="info" title="AI video clips are not switched on">
        {missing.length > 0 ? `This deployment is missing: ${missing.join(' and ')}. ` : 'This deployment is missing a video provider key or file storage. '}The scene video maker below still works, and clips you make or import elsewhere can be added from the Library.
      </Alert>
    );
  }

  async function run() {
    setResult(null);
    const request = { model, prompt: prompt.trim(), aspect: shapes.includes(aspect) ? aspect : shapes[0] ?? aspect, duration: lengths.includes(duration) ? duration : lengths[0], ...(spec.kind === 'i2v' ? { imageAssetId: imageId } : {}) };
    setBusy('Starting…');
    const started = await startClip(request, (step) => setBusy(step), undefined, spec.kind === 'i2v');
    if (!started.ok) { setBusy(null); setResult({ ok: false, message: started.error }); return; }
    setBusy('Saving the clip to your library…');
    const saved = await saveGeneratedVideo({ id: started.id, ...request });
    setBusy(null);
    if (saved.ok) { setResult({ ok: true, message: saved.message ?? 'Added to your library.' }); setPrompt(''); }
    else setResult({ ok: false, message: saved.error ?? 'The clip could not be saved.' });
  }

  const tooShort = prompt.trim().length < 3;
  const needsImage = spec.kind === 'i2v';
  const blocked = Boolean(busy) || !agreed || tooShort || (needsImage && (!imageId || !imageAgreed));
  return (
    <section aria-labelledby="ai-video-title" className="space-y-4 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 id="ai-video-title" className="text-base font-semibold">Generate an AI video clip</h2>
        <p className="text-sm text-muted-foreground">Describe a short clip and an AI video model makes it. It is saved to your library as AI-generated, and you choose whether to post it from the Publish page. Nothing is posted from here.</p>
      </div>
      {suggestion ? <Alert variant="info" title={`Your agent suggested “${suggestion.title}”`}>Read the description, change anything you like, then tick the box and press Generate. Nothing has been sent yet.</Alert> : null}
      <label className="block space-y-1.5 text-sm font-medium">
        Describe the clip
        <Textarea rows={3} maxLength={MAX_PROMPT_CHARS} value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={Boolean(busy)} placeholder="A slow drone shot over a misty mountain lake at sunrise" />
        <span className="block text-xs font-normal text-muted-foreground">{prompt.length}/{MAX_PROMPT_CHARS}. Say what is in the shot, the camera movement and the mood. Do not ask for a real person’s likeness or logos you do not own.</span>
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-1.5 text-sm font-medium">Shape
          <Select value={shapes.includes(aspect) ? aspect : shapes[0] ?? ''} onChange={(e) => setAspect(e.target.value as GenerateAspect)} disabled={Boolean(busy) || shapes.length === 0}>
            {shapes.length === 0 ? <option value="">Chosen by the model</option> : shapes.map((a) => <option key={a} value={a}>{ASPECT_LABEL[a]}</option>)}
          </Select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Length
          <Select value={lengths.includes(duration) ? duration : lengths[0]} onChange={(e) => setDuration(Number(e.target.value))} disabled={Boolean(busy)}>
            {lengths.map((n) => <option key={n} value={n}>{n} seconds</option>)}
          </Select>
        </label>
        <label className="space-y-1.5 text-sm font-medium">Model
          <Select value={model} onChange={(e) => setModel(e.target.value as GenerateModelId)} disabled={Boolean(busy)}>
            {(Object.keys(GENERATE_MODELS) as GenerateModelId[]).map((m) => <option key={m} value={m}>{GENERATE_MODELS[m].label}</option>)}
          </Select>
        </label>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">{spec.note}</p>
      {needsImage ? (
        <div className="space-y-2 rounded-md border border-border p-3">
          <label className="block space-y-1.5 text-sm font-medium">Picture to animate
            <Select value={imageId} onChange={(e) => setImageId(e.target.value)} disabled={Boolean(busy)}>
              <option value="">{images.length ? 'Choose a picture from your library' : 'No pictures in your library yet'}</option>
              {images.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
            </Select>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={imageAgreed} onChange={(e) => setImageAgreed(e.target.checked)} disabled={Boolean(busy)} />
            <span>I agree that this one picture is sent to the outside video provider (through a link that expires in 10 minutes). No other media is sent.</span>
          </label>
        </div>
      ) : null}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={Boolean(busy)} />
        <span>I understand that this description is sent to an outside video provider (Muapi), that each clip uses credits, and that there is a daily limit. My footage is never sent{needsImage ? ', only the picture I chose above' : ''}.</span>
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void run()} disabled={blocked}>{busy ? 'Working…' : 'Generate video'}</Button>
        {busy ? <p className="text-sm text-muted-foreground" role="status">{busy} This usually takes one to three minutes. Keep this page open.</p> : null}
      </div>
      {result ? (
        <Alert variant={result.ok ? 'success' : 'destructive'} title={result.ok ? 'Video ready' : 'Could not generate the video'}>
          {result.message}{' '}
          {result.ok ? <><Link href="/library" className="underline">See it in your library</Link> or <Link href="/publish" className="underline">use it in a post</Link>.</> : null}
        </Alert>
      ) : null}
      <p className="text-xs text-muted-foreground">AI video can contain mistakes. Check the clip before you post it, and match the platform’s own “AI-generated” disclosure setting.</p>
    </section>
  );
}
