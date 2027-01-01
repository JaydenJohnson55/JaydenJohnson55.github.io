import test from 'node:test';
import assert from 'node:assert/strict';
import { fitSize, pageChanged, snapToLine } from '../src/image.js';

test('large screenshots shrink to the AI limit and keep their shape', () => {
  assert.deepEqual(fitSize(800, 600), [800, 600]);
  const [w, h] = fitSize(3840, 2160);
  assert.ok(w < 2577 && Math.ceil(w / 28) * Math.ceil(h / 28) <= 4784);
  assert.ok(Math.abs(w / h - 16 / 9) < 0.01);
  assert.deepEqual(fitSize(2160, 3840), [h, w]);
});

test('marks snap to the nearest grid line, or stay put', () => {
  const [width, height] = [100, 100];
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++) for (const x of [50, 51]) data.fill(0, 4 * (y * width + x), 4 * (y * width + x) + 3);
  const box = { left: 0, top: 0, right: 100, bottom: 100 };
  assert.equal(snapToLine({ data, width, height }, 'x', 47, 6, box), 51);
  assert.equal(snapToLine({ data, width, height }, 'x', 20, 6, box), 20);
  assert.equal(snapToLine({ data, width, height }, 'y', 47, 6, box), 47);
});

test('a blinking cursor is not a page change, a line of work is', () => {
  const page = () => ({ width: 100, height: 100, data: new Uint8ClampedArray(40000).fill(255) });
  const ink = (p, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.fill(0, 4 * (y * 100 + x), 4 * (y * 100 + x) + 3); return p; };
  assert.equal(pageChanged(page(), ink(page(), 2, 18)), false);
  assert.equal(pageChanged(page(), ink(page(), 20, 18)), true);
  const covered = page();
  covered.data.fill(0); // where the pet stands
  assert.equal(pageChanged(covered, ink(page(), 20, 18)), false);
});
