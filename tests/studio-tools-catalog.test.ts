import assert from 'node:assert/strict';
import test from 'node:test';
import { detectCaptionPrefs } from '../src/lib/studio/caption-style';
import { detectFade, detectLook, detectTargetDuration, detectZoom, isBalanceRequest, isFillerRequest, isSilenceRequest, isSpeechCaptionRequest } from '../src/lib/studio/intents';
import { STUDIO_TOOLS, toolsByGroup } from '../src/lib/studio/tools-catalog';

test('every tool has a unique id and a prompt the chat understands', () => {
  assert.equal(new Set(STUDIO_TOOLS.map((t) => t.id)).size, STUDIO_TOOLS.length);
  const understood: Record<string, (p: string) => boolean> = {
    target_length: (p) => detectTargetDuration(p) === 30,
    silences: isSilenceRequest, fillers: isFillerRequest, balance: isBalanceRequest,
    fade: (p) => detectFade(p) !== null, zoom: (p) => detectZoom(p) !== null,
    look_cinematic: (p) => detectLook(p) === 'cinematic', look_bw: (p) => detectLook(p) === 'black_and_white', look_warm: (p) => detectLook(p) === 'warm',
    captions: isSpeechCaptionRequest, captions_bold: (p) => isSpeechCaptionRequest(p) && detectCaptionPrefs(p).style === 'yellow' && detectCaptionPrefs(p).words === 3,
  };
  for (const [id, check] of Object.entries(understood)) {
    const tool = STUDIO_TOOLS.find((t) => t.id === id);
    assert.ok(tool, id);
    assert.ok(check(tool.prompt), `${id}: "${tool.prompt}" is not recognised`);
  }
  assert.ok(toolsByGroup().every((g) => g.tools.length > 0));
});
