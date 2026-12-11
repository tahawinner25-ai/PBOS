'use client';

import { useState } from 'react';
import { generateImage, improveImagePrompt } from '@/actions/images';
import { Button } from '@/components/ui/button';
import { IMAGE_STYLES, STYLE_IDS, type StyleId } from '@/lib/images/styles';
import { ActionForm, Field, SubmitButton } from '@/components/action-form';
import { Alert } from '@/components/ui/alert';
import { Select, Textarea } from '@/components/ui/input';
import { ASPECTS, IMAGE_PROMPT_MAX, type Aspect } from '@/lib/images/openai';

/** Describe an image, get it back in the library labelled as AI-generated. Nothing is posted from here. */
export function ImageGenerator({ configured, dailyLimit, usedToday }: { configured: boolean; dailyLimit: number; usedToday: number }) {
  const [prompt, setPrompt] = useState('');
  const [aspect, setAspect] = useState<Aspect>('square');
  const [style, setStyle] = useState<StyleId>('none');
  const [helping, setHelping] = useState(false);
  const [helpMsg, setHelpMsg] = useState<string | null>(null);
  const left = Math.max(0, dailyLimit - usedToday);

  async function improve() {
    setHelping(true);
    setHelpMsg(null);
    const fd = new FormData();
    fd.set('prompt', prompt);
    const r = await improveImagePrompt(fd);
    setHelping(false);
    if (r.ok && r.data) { setPrompt(r.data.prompt.slice(0, IMAGE_PROMPT_MAX)); setHelpMsg('Rewritten. Read it, change anything, then generate.'); }
    else setHelpMsg(r.ok ? 'No answer.' : r.error);
  }

  if (!configured) {
    return (
      <Alert variant="info" title="Image generation is not switched on">
        File storage is not set up on this deployment yet (SUPABASE_SERVICE_ROLE_KEY). Uploading your own images needs it too. See docs/INTEGRATIONS.md.
      </Alert>
    );
  }
  return (
    <ActionForm action={generateImage} className="space-y-4" onSuccess={() => setPrompt('')}>
      <Field label="Describe the image" name="prompt" required hint={`${prompt.length}/${IMAGE_PROMPT_MAX}. Say what is in it, the style and the mood. Do not ask for a real person’s likeness or for logos you do not own.`}>
        <Textarea rows={4} maxLength={IMAGE_PROMPT_MAX} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" disabled={helping || prompt.trim().length < 3} onClick={improve}>{helping ? 'Rewriting…' : 'Improve my description'}</Button>
        {helpMsg ? <p role="status" className="text-xs text-muted-foreground">{helpMsg}</p> : <p className="text-xs text-muted-foreground">Turns a rough idea into a detailed one that fits your niche. Text only, nothing else is sent.</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Style" name="style" hint="Adds look and lighting directions. Never changes your description.">
          <Select value={style} onChange={(e) => { const v = e.target.value as StyleId; setStyle(v); const a = IMAGE_STYLES[v].aspect; if (a) setAspect(a); }}>
            {STYLE_IDS.map((id) => <option key={id} value={id}>{IMAGE_STYLES[id].label}</option>)}
          </Select>
        </Field>
        <Field label="Shape" name="aspect" hint={ASPECTS[aspect].hint}>
          <Select value={aspect} onChange={(e) => setAspect(e.target.value as Aspect)}>
            {(Object.keys(ASPECTS) as Aspect[]).map((a) => <option key={a} value={a}>{ASPECTS[a].label}</option>)}
          </Select>
        </Field>
        <Field label="Quality" name="quality" hint="Higher quality takes longer.">
          <Select defaultValue="medium"><option value="low">Draft</option><option value="medium">Standard</option><option value="high">High</option></Select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Generating… this can take up to a minute" disabled={left === 0}>Generate image</SubmitButton>
        <p className="text-xs text-muted-foreground">{left} of {dailyLimit} generations left today. Failed attempts count.</p>
      </div>
      <p className="text-xs text-muted-foreground">The image is saved as AI-generated and stays private to you. When you post it, check that the platform’s own “AI-generated” disclosure setting matches.</p>
    </ActionForm>
  );
}
