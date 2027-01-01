import test from 'node:test';
import assert from 'node:assert/strict';
import { sentenceSplitter } from '../src/voice.js';

const spoken = (...chunks) => {
  const out = [];
  const s = sentenceSplitter((t) => out.push(t));
  chunks.forEach((c) => s.push(c));
  s.end();
  return out;
};

test('speaks whole sentences as they arrive', () => {
  assert.deepEqual(spoken('The slope is 2', '.5 here. Wha', 't next?'), ['The slope is 2.5 here.', 'What next?']);
});
test('never reads code aloud, even when the fence is split', () => {
  assert.deepEqual(spoken('Try this. ``', '`py\nprint(1. )\n``', '` See it?'), ['Try this.', 'See it?']);
  assert.deepEqual(spoken('Look. ```js\nunfinished'), ['Look.']);
});
