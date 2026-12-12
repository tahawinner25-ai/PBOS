import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTap, mouseInit, TAP_SLOP_PX } from '../src/opencut/timeline/hooks/touch-bridge';

test('a small movement is a tap and a larger one is a drag', () => {
  assert.equal(isTap({ clientX: 10, clientY: 10 }, { clientX: 12, clientY: 13 }), true);
  assert.equal(isTap({ clientX: 10, clientY: 10 }, { clientX: 10 + TAP_SLOP_PX, clientY: 10 }), false);
});

test('mouse events made from touches press the primary button only while down', () => {
  const p = { clientX: 5, clientY: 6 };
  assert.equal(mouseInit(p, 'mousedown').buttons, 1);
  assert.equal(mouseInit(p, 'mousemove').buttons, 1);
  assert.equal(mouseInit(p, 'mouseup').buttons, 0);
  assert.equal(mouseInit(p, 'click').button, 0);
  assert.equal(mouseInit(p, 'mousedown').clientX, 5);
});
