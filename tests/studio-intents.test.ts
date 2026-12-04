import assert from 'node:assert/strict';
import test from 'node:test';
import { detectLook, isSilenceRequest, isSpeechCaptionRequest } from '../src/lib/studio/intents';

test('colour looks are recognised from plain words', () => {
  const cases: Array<[string, string | null]> = [
    ['make it warmer', 'warm'], ['give it a cinematic look', 'cinematic'], ['black and white please', 'black_and_white'], ['B&W', 'black_and_white'],
    ['more vibrant', 'vivid'], ['retro film', 'vintage'], ['high contrast', 'high_contrast'], ['remove the filter', 'none'],
    ['original colors', 'none'], ['make it shorter', null], ['trim the first clip', null], ['add a title', null],
  ];
  for (const [text, want] of cases) assert.equal(detectLook(text), want, text);
});

test('silence requests need both a silence word and a removing verb', () => {
  assert.ok(isSilenceRequest('remove the silences'));
  assert.ok(isSilenceRequest('cut out the dead air'));
  assert.ok(isSilenceRequest('delete long pauses'));
  assert.ok(!isSilenceRequest('there is silence at the start'));
  assert.ok(!isSilenceRequest('make it shorter'));
});

test('speech caption requests are told apart from caption text the creator dictates', () => {
  assert.ok(isSpeechCaptionRequest('add captions'));
  assert.ok(isSpeechCaptionRequest('transcribe the video'));
  assert.ok(isSpeechCaptionRequest('auto captions please'));
  assert.ok(isSpeechCaptionRequest('add subtitles'));
  assert.ok(!isSpeechCaptionRequest('add a caption that says “Summer 2026” at the top'));
  assert.ok(!isSpeechCaptionRequest('make it shorter'));
});
