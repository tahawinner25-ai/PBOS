import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apinexKey, generateApinexImage, safeApinexModel, APINEX_DEFAULT_MODEL } from '../src/lib/images/apinex';
import { generateImageChain } from '../src/lib/images/chain';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 1)]);
const ok = (bytes: Buffer) => new Response(JSON.stringify({ data: [{ b64_json: bytes.toString('base64') }] }), { status: 200 });
const KEY = 'sk-apx-SECRET-KEY';
const PROMPT = 'a private launch prompt';

function capture(reply: (url: string) => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetchImpl = (async (url: string, init: RequestInit) => { calls.push({ url: String(url), init }); return reply(String(url)); }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

test('the key is read from APINEX_KEY or APINEX_API_KEY', () => {
  assert.equal(apinexKey({ APINEX_KEY: ' a ' }), 'a');
  assert.equal(apinexKey({ APINEX_API_KEY: 'b' }), 'b');
  assert.equal(apinexKey({}), undefined);
});

test('model names are allowlisted', () => {
  assert.equal(safeApinexModel('gemini-3.1-flash-image'), 'gemini-3.1-flash-image');
  assert.equal(safeApinexModel('x; drop'), APINEX_DEFAULT_MODEL);
  assert.equal(safeApinexModel(undefined), APINEX_DEFAULT_MODEL);
});

test('no key: not_configured and no network call', async () => {
  const c = capture(() => ok(JPEG));
  const r = await generateApinexImage({ fetchImpl: c.fetchImpl }, { prompt: PROMPT, aspect: 'square' });
  assert.equal(r.ok === false && r.reason, 'not_configured');
  assert.equal(c.calls.length, 0);
});

test('request shape: endpoint, b64_json, aspect, key only as bearer header', async () => {
  const c = capture(() => ok(JPEG));
  const r = await generateApinexImage({ apiKey: KEY, fetchImpl: c.fetchImpl, toJpeg: async () => null }, { prompt: PROMPT, aspect: 'landscape' });
  assert.equal(r.ok, true);
  assert.equal(c.calls[0].url, 'https://api.apinex.bond/v1/images/generations');
  const body = JSON.parse(String(c.calls[0].init.body));
  assert.equal(body.response_format, 'b64_json');
  assert.equal(body.aspect_ratio, '16:9');
  assert.equal(body.n, 1);
  assert.equal((c.calls[0].init.headers as Record<string, string>).authorization, `Bearer ${KEY}`);
  assert.ok(!String(c.calls[0].init.body).includes(KEY));
});

test('a PNG is converted to JPEG; without a converter it is discarded', async () => {
  const c = capture(() => ok(PNG));
  const converted = await generateApinexImage({ apiKey: KEY, fetchImpl: c.fetchImpl, toJpeg: async () => ({ bytes: new Uint8Array(JPEG), width: 800, height: 600 }) }, { prompt: PROMPT, aspect: 'square' });
  assert.equal(converted.ok && converted.mime, 'image/jpeg');
  assert.equal(converted.ok && converted.width, 800);
  const none = await generateApinexImage({ apiKey: KEY, fetchImpl: c.fetchImpl, toJpeg: async () => null }, { prompt: PROMPT, aspect: 'square' });
  assert.equal(none.ok === false && none.reason, 'bad_response');
});

test('non-image bytes are rejected', async () => {
  const c = capture(() => ok(Buffer.from('<html>not an image at all</html>')));
  const r = await generateApinexImage({ apiKey: KEY, fetchImpl: c.fetchImpl }, { prompt: PROMPT, aspect: 'square' });
  assert.equal(r.ok === false && r.reason, 'bad_response');
});

test('errors map to reasons and never echo the prompt or key', async () => {
  for (const [status, reason] of [[429, 'rate_limited'], [402, 'http_error'], [401, 'http_error'], [400, 'refused'], [500, 'http_error']] as const) {
    const c = capture(() => new Response(JSON.stringify({ error: { message: `${PROMPT} ${KEY}` } }), { status }));
    const r = await generateApinexImage({ apiKey: KEY, fetchImpl: c.fetchImpl }, { prompt: PROMPT, aspect: 'square' });
    assert.equal(r.ok === false && r.reason, reason, String(status));
    const text = JSON.stringify(r);
    assert.ok(!text.includes(KEY) && !text.includes(PROMPT));
  }
});

test('chain: APInex first; on failure it is reported and the next provider is used', async () => {
  const skipped: string[] = [];
  const c = capture((url) => (url.includes('apinex') ? new Response('{}', { status: 402 }) : ok(JPEG)));
  const r = await generateImageChain({ prompt: PROMPT, aspect: 'square' }, { env: { APINEX_KEY: KEY, OPENAI_API_KEY: 'sk-x' }, fetchImpl: c.fetchImpl, onSkip: (p, why) => { skipped.push(`${p}:${why}`); } });
  assert.deepEqual(skipped, ['apinex:http_error']);
  assert.equal(r.ok && r.provider, 'openai');
});

test('chain: a refused description stops the chain', async () => {
  const c = capture(() => new Response('{}', { status: 400 }));
  const r = await generateImageChain({ prompt: PROMPT, aspect: 'square' }, { env: { APINEX_KEY: KEY, OPENAI_API_KEY: 'sk-x' }, fetchImpl: c.fetchImpl });
  assert.equal(r.ok === false && r.reason, 'refused');
  assert.equal(c.calls.length, 1);
});
