/**
 * Pictures made on the creator's own device (web-txt2img, SD-Turbo in the browser). Nothing is sent to an AI provider:
 * the description stays in the tab and the model runs on the creator's GPU. Pure helpers, so they can be tested.
 */
import { cleanText } from '../studio/edit-proposal';

/** The only on-device model PBOS accepts for a saved picture. */
export const DEVICE_MODELS = ['sd-turbo'] as const;
export type DeviceModel = (typeof DEVICE_MODELS)[number];
export const isDeviceModel = (v: unknown): v is DeviceModel => typeof v === 'string' && (DEVICE_MODELS as readonly string[]).includes(v);

/** SD-Turbo makes 512 x 512 pictures; the prompt it understands is short. */
export const DEVICE_PROMPT_MAX = 300;
export const DEVICE_PROMPT_MIN = 3;
export const DEVICE_SIZE = 512;

/** Plain text only, trimmed and capped. Returns null when there is nothing usable. */
export function cleanDevicePrompt(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // cleanText drops control characters; also drop invisible direction and zero-width marks, which can disguise text.
  const text = cleanText(raw.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')).slice(0, DEVICE_PROMPT_MAX).trim();
  return text.length >= DEVICE_PROMPT_MIN ? text : null;
}

/** What the server stores for a picture the browser made: a checked model name and a clean prompt, or null. */
export function cleanDeviceMeta(raw: unknown): { model: DeviceModel; prompt: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const { model, prompt } = raw as { model?: unknown; prompt?: unknown };
  const p = cleanDevicePrompt(prompt);
  return isDeviceModel(model) && p ? { model, prompt: p } : null;
}
