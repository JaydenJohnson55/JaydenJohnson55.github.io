import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrate, curvePoints, evaluate, graphSteps, parseEquation, show } from '../src/math.js';

const view = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 };
const abc = (s) => { const f = parseEquation(s); return [f.a, f.b, f.c].map((n) => +n.toFixed(9)); };

test('reads lines however they are written', () => {
  assert.deepEqual(abc('y = 2x + 1'), [0, 2, 1]);
  assert.deepEqual(abc('3x + 2y = 6'), [0, -1.5, 3]);
  assert.deepEqual(abc('f(x) = 1/2x \u2212 3'), [0, 0.5, -3]);
  assert.deepEqual(abc('y - 4 = -3(x + 1)'), [0, -3, 1]);
  assert.deepEqual(abc('-x+5'), [0, -1, 5]);
  assert.deepEqual(abc('y=4'), [0, 0, 4]);
  assert.equal(parseEquation('2x = 6').x, 3);
});

test('reads parabolas in standard, vertex and factored form', () => {
  assert.deepEqual(abc('y = x\u00b2 - 4x + 3'), [1, -4, 3]);
  assert.deepEqual(abc('y = (x-1)(x-3)'), [1, -4, 3]);
  assert.deepEqual(abc('y = -2(x+1)^2 + 3'), [-2, -4, 1]);
  assert.deepEqual(abc('y = -x^2'), [-1, 0, 0]);
});

test('says no clearly instead of drawing something wrong', () => {
  for (const s of ['', 'y = x^3', 'y = 1/x', 'x^2 + y^2 = 9', 'y > 2x', 'y = sin(x)', 'y = 2x = 3', 'y = 1/0', 'y = x^99999', '5 = 5', 'y=(x', 'y'.repeat(300)]) {
    assert.throws(() => parseEquation(s), Error, s);
  }
});

test('every drawn point is on the curve and on the graph', () => {
  for (const s of ['y=2x+1', 'y=-2/3x+4', 'y=x-30', 'y=3x-25', 'y=x^2-4x+3', 'y=-(x-2)^2+5', 'y=x^2+50', '3x+2y=6', 'y=0.37x+1.13', 'y=4']) {
    const f = parseEquation(s);
    const steps = graphSteps(f, view);
    assert.ok(steps.at(-1).shapes.some((d) => d.type === 'curve'), s);
    for (const d of steps.flatMap((x) => x.shapes).filter((d) => d.type === 'point')) {
      assert.ok(Math.abs(evaluate(f, d.x) - d.y) < 1e-6, `${s} at ${d.x}`);
      assert.ok(Math.abs(d.x) <= 10 && Math.abs(d.y) <= 10, s);
    }
    for (const step of steps) assert.doesNotMatch(step.text, /NaN|undefined|Infinity/);
  }
});

test('slope step counts rise over run', () => {
  const steps = graphSteps(parseEquation('y = -2/3x + 4'), view);
  assert.match(steps[2].text, /right 3 and down 2.*\(3, 2\)/);
});

test('steep parabolas stay smooth, off-screen ones draw nothing', () => {
  const f = parseEquation('y = 1000x^2');
  assert.ok(curvePoints(f, view).every(([x]) => Math.abs(x) < 0.2));
  assert.deepEqual(curvePoints(parseEquation('y = x^2 + 500'), view), []);
});

test('fractions', () => {
  assert.equal(show(0.5), '1/2');
  assert.equal(show(-1.5), '\u22123/2');
  assert.equal(show(Math.SQRT2), '1.41');
  assert.equal(show(-0), '0');
});

test('calibration maps values to pixels and rejects bad marks', () => {
  const c = calibrate({ x: [[100, 0], [150, 5]], y: [[200, 0], [150, 5]] });
  assert.deepEqual(c.toPx(-5, 10), [50, 100]);
  assert.deepEqual(c.viewOf({ left: 0, top: 100, right: 200, bottom: 300 }), { xMin: -10, xMax: 10, yMin: -10, yMax: 10 });
  assert.equal(calibrate({ x: [[100, 0], [150, 0]], y: [[200, 0], [150, 5]] }), null);
  assert.equal(calibrate({ x: [[100, 0], [50, 5]], y: [[200, 0], [150, 5]] }), null);
  assert.equal(calibrate({ x: [[100, 0], [102, 5]], y: [[200, 0], [150, 5]] }), null);
  assert.equal(calibrate({ x: [[NaN, 0], [102, 5]], y: [[200, 0], [150, 5]] }), null);
});
