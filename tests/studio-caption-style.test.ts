import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_CAPTION_PREFS, captionStyleFor, describeCaptionPrefs, detectCaptionPrefs } from '../src/lib/studio/caption-style';

test('caption preferences come from plain words, with safe defaults', () => {
  assert.deepEqual(detectCaptionPrefs('add captions'), DEFAULT_CAPTION_PREFS);
  assert.deepEqual(detectCaptionPrefs('yellow captions at the top'), { style: 'yellow', position: 'top', words: null });
  assert.deepEqual(detectCaptionPrefs('tiktok style captions, two words at a time'), { style: 'bold', position: 'bottom', words: 2 });
  assert.equal(detectCaptionPrefs('word by word captions').words, 1);
  assert.equal(detectCaptionPrefs('captions 9 words').words, null, 'out of range falls back to the default');
  assert.equal(detectCaptionPrefs('captions with a dark box').style, 'boxed');
});

test('the style handed to the editor only holds values from the fixed table', () => {
  const s = captionStyleFor({ style: 'boxed', position: 'middle', words: null });
  assert.deepEqual(s, { color: '#ffffff', fontWeight: 'bold', background: { enabled: true, color: '#000000' }, placement: { verticalAlign: 'middle' } });
  assert.match(describeCaptionPrefs({ style: 'yellow', position: 'top', words: 3 }), /bold yellow, at the top, 3 words at a time/);
});
