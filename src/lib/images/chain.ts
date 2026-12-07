/**
 * Which image provider to use, in order: APInex (when APINEX_KEY is set), then OpenAI (when OPENAI_API_KEY is set),
 * then the free Pollinations service. A provider that fails is skipped (the reason, never the prompt, is reported to
 * `onSkip`) unless it refused the description, in which case the person is told and no other provider is tried.
 */
import { apinexKey, generateApinexImage, type ApinexConfig } from './apinex';
import { generateFreeImage } from './free';
import { generateOpenAiImage, type Aspect, type ImageResult, type Quality } from './openai';

export type ImageProviderName = 'apinex' | 'openai';
export type ChainOptions = {
  env?: Record<string, string | undefined>;
  onSkip?: (provider: ImageProviderName, reason: string) => Promise<void> | void;
  apinex?: Partial<ApinexConfig>;
  fetchImpl?: typeof fetch;
};

export async function generateImageChain(req: { prompt: string; aspect: Aspect; quality?: Quality }, opts: ChainOptions = {}): Promise<ImageResult> {
  const env = opts.env ?? process.env;
  const key = apinexKey(env);
  if (key) {
    const r = await generateApinexImage({ apiKey: key, model: env.APINEX_IMAGE_MODEL, fetchImpl: opts.fetchImpl, ...opts.apinex }, { prompt: req.prompt, aspect: req.aspect });
    if (r.ok || r.reason === 'refused') return r;
    await opts.onSkip?.('apinex', r.reason);
  }
  if (env.OPENAI_API_KEY) {
    const r = await generateOpenAiImage({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_IMAGE_MODEL, fetchImpl: opts.fetchImpl }, req);
    if (r.ok || r.reason === 'refused') return r;
    await opts.onSkip?.('openai', r.reason);
  }
  return generateFreeImage({ prompt: req.prompt, aspect: req.aspect }, { apiKey: env.POLLINATIONS_API_KEY || undefined, fetchImpl: opts.fetchImpl });
}
