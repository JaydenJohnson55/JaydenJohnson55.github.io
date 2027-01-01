// Reads line and parabola equations and works out how to graph them.
// The AI never computes a point: everything drawn comes from this file.

const MAX_LENGTH = 200;
const MAX_POWER = 4;
const EPS = 1e-9;

// A polynomial in x and y is a Map from "powerOfX,powerOfY" to a coefficient.
const constant = (n) => new Map([['0,0', n]]);

function add(p, q, sign = 1) {
  const r = new Map(p);
  for (const [k, v] of q) r.set(k, (r.get(k) ?? 0) + sign * v);
  return r;
}

function multiply(p, q) {
  const r = new Map();
  for (const [k1, v1] of p) {
    for (const [k2, v2] of q) {
      const [a, b] = k1.split(',').map(Number);
      const [c, d] = k2.split(',').map(Number);
      if (a + c > MAX_POWER || b + d > MAX_POWER) throw new Error('That power is too high for me to graph yet.');
      const k = `${a + c},${b + d}`;
      r.set(k, (r.get(k) ?? 0) + v1 * v2);
    }
  }
  return r;
}

function constantValue(p) {
  for (const [k, v] of p) if (k !== '0,0' && Math.abs(v) > EPS) return null;
  return p.get('0,0') ?? 0;
}

function parsePolynomial(s) {
  let i = 0;
  const unreadable = () => new Error(`I couldn't read "${s}" as an equation.`);

  function expression() {
    let p = term();
    while (s[i] === '+' || s[i] === '-') {
      const sign = s[i++] === '+' ? 1 : -1;
      p = add(p, term(), sign);
    }
    return p;
  }
  function term() {
    let p = signed();
    while (i < s.length) {
      if (s[i] === '*') {
        i++;
        p = multiply(p, signed());
      } else if (s[i] === '/') {
        i++;
        const d = constantValue(signed());
        if (d === null) throw new Error("I can't graph equations that divide by x or y yet.");
        if (d === 0) throw new Error('That equation divides by zero.');
        p = multiply(p, constant(1 / d));
      } else if (/[xy(\d.]/.test(s[i])) {
        p = multiply(p, power()); // 2x, 3(x-1), (x+1)(x-2)
      } else break;
    }
    return p;
  }
  function signed() {
    if (s[i] === '-') { i++; return multiply(constant(-1), signed()); }
    if (s[i] === '+') { i++; return signed(); }
    return power();
  }
  function power() {
    const base = atom();
    if (s[i] !== '^') return base;
    i++;
    const m = /^(\d+)/.exec(s.slice(i)) ?? /^\((\d+)\)/.exec(s.slice(i));
    if (!m) throw new Error('I can only graph whole-number powers for now.');
    i += m[0].length;
    const n = Number(m[1]);
    if (n > MAX_POWER) throw new Error('That power is too high for me to graph yet.');
    let p = constant(1);
    for (let k = 0; k < n; k++) p = multiply(p, base);
    return p;
  }
  function atom() {
    const number = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (number) { i += number[0].length; return constant(Number(number[0])); }
    if (s[i] === 'x') { i++; return new Map([['1,0', 1]]); }
    if (s[i] === 'y') { i++; return new Map([['0,1', 1]]); }
    if (s[i] === '(') {
      i++;
      const p = expression();
      if (s[i++] !== ')') throw unreadable();
      return p;
    }
    throw unreadable();
  }

  const p = expression();
  if (i !== s.length) throw unreadable();
  return p;
}

/** "y = 2(x-1)^2 + 3" -> { kind: 'curve', a, b, c, text } or { kind: 'vertical', x, text } */
export function parseEquation(input) {
  const text = String(input).trim();
  if (!text) throw new Error('Type an equation first, like y = 2x + 1.');
  if (text.length > MAX_LENGTH) throw new Error('That equation is too long for me to graph.');
  const s = text
    .toLowerCase()
    .replace(/[\u2212\u2013\u2014]/g, '-')
    .replace(/\u00b2/g, '^2').replace(/\u00b3/g, '^3')
    .replace(/[\u00b7\u00d7]/g, '*').replace(/\u00f7/g, '/')
    .replace(/\*\*/g, '^')
    .replace(/\s+/g, '')
    .replace(/^[fgh]\(x\)=/, 'y=');
  if (/[<>\u2264\u2265]/.test(s)) throw new Error("I can't shade inequalities yet, only draw lines and parabolas.");
  const sides = s.split('=');
  if (sides.length > 2) throw new Error('That has more than one equals sign.');
  const p = sides.length === 2
    ? add(parsePolynomial(sides[0]), parsePolynomial(sides[1]), -1)
    : add(new Map([['0,1', 1]]), parsePolynomial(s), -1);

  const at = (k) => { const v = p.get(k) ?? 0; return Math.abs(v) < EPS ? 0 : v; };
  for (const k of p.keys()) {
    if (at(k) && !['0,0', '1,0', '2,0', '0,1'].includes(k)) {
      throw new Error('I can graph lines and up-or-down parabolas for now. That one is a different shape.');
    }
  }
  const [c, b, a, y] = [at('0,0'), at('1,0'), at('2,0'), at('0,1')];
  if (y) {
    const coef = (v) => (v === 0 ? 0 : -v / y);
    const f = { kind: 'curve', a: coef(a), b: coef(b), c: coef(c), text };
    if (![f.a, f.b, f.c].every(Number.isFinite)) throw new Error('Those numbers are too big to graph.');
    return f;
  }
  if (b && !a) return { kind: 'vertical', x: c === 0 ? 0 : -c / b, text };
  throw new Error("That equation doesn't have a y to graph.");
}

export const evaluate = (f, x) => (f.a * x + f.b) * x + f.c;

/** 0.5 -> "1/2", 3 -> "3", 1.41421 -> "1.41" */
export function show(n) {
  if (Math.abs(n) < EPS) return '0';
  for (let d = 1; d <= 20; d++) {
    const top = Math.round(n * d);
    if (Math.abs(n * d - top) < 1e-7) return d === 1 ? String(top) : `${top}/${d}`.replace('-', '\u2212');
  }
  return n.toFixed(2).replace('-', '\u2212');
}
const neat = (n) => show(n).replace('-', '\u2212');
const pair = (x, y) => `(${neat(x)}, ${neat(y)})`;

function polynomialText(f) {
  let out = '';
  for (const [v, suffix] of [[f.a, 'x\u00b2'], [f.b, 'x'], [f.c, '']]) {
    if (!v) continue;
    const size = neat(Math.abs(v));
    const body = suffix && size === '1' ? suffix : suffix && size.includes('/') ? `(${size})${suffix}` : size + suffix;
    out += out ? (v < 0 ? ' \u2212 ' : ' + ') : v < 0 ? '\u2212' : '';
    out += body;
  }
  return `y = ${out || '0'}`;
}

const inside = (v, x, y) => x >= v.xMin - EPS && x <= v.xMax + EPS && y >= v.yMin - EPS && y <= v.yMax + EPS;
const point = (x, y, label = pair(x, y)) => ({ type: 'point', x, y, label });

/** Points along the curve, only where it crosses the visible part of the graph. */
export function curvePoints(f, view) {
  if (f.kind === 'vertical') return [[f.x, view.yMin], [f.x, view.yMax]];
  if (!f.a) return [[view.xMin, evaluate(f, view.xMin)], [view.xMax, evaluate(f, view.xMax)]];
  const h = -f.b / (2 * f.a);
  const k = evaluate(f, h);
  const height = view.yMax - view.yMin;
  const edge = f.a > 0 ? view.yMax + height : view.yMin - height;
  const reach = (edge - k) / f.a;
  if (reach < 0) return [];
  const from = Math.max(view.xMin, h - Math.sqrt(reach));
  const to = Math.min(view.xMax, h + Math.sqrt(reach));
  if (from >= to) return [];
  return Array.from({ length: 121 }, (_, i) => {
    const x = from + ((to - from) * i) / 120;
    return [x, evaluate(f, x)];
  });
}

function wholePointsInView(f, view) {
  const width = view.xMax - view.xMin;
  const step = Math.max(1, Math.ceil(width / 200));
  const found = [];
  for (let x = Math.ceil(view.xMin); x <= view.xMax; x += step) {
    if (inside(view, x, evaluate(f, x))) found.push([x, evaluate(f, x)]);
  }
  const whole = found.filter(([, y]) => Math.abs(y - Math.round(y)) < 1e-7);
  return whole.length >= 2 ? whole : found;
}

function lineSteps(f, view) {
  const { b: m, c } = f;
  const steps = [];
  const curve = { text: 'Draw a straight line through those points, all the way across the graph.', shapes: [{ type: 'curve', f }] };
  const form = polynomialText(f);
  if (!m) {
    return [
      { text: `This is ${form}. There's no x in it, so y is always ${neat(c)}.`, shapes: [] },
      { text: `Draw a flat line through ${neat(c)} on the y-axis.`, shapes: [point(0, c), { type: 'curve', f }] },
    ];
  }
  steps.push({ text: `Write it as y = mx + b: ${form}. The slope m is ${neat(m)} and the y-intercept b is ${neat(c)}.`, shapes: [] });
  if (inside(view, 0, c)) {
    steps.push({ text: `Start at the y-intercept. When x = 0, y = ${neat(c)}, so plot ${pair(0, c)}.`, shapes: [point(0, c)] });
    let run = 1;
    for (let d = 1; d <= 20; d++) if (Math.abs(m * d - Math.round(m * d)) < 1e-7) { run = d; break; }
    const next = [run, -run].find((dx) => inside(view, dx, c + m * dx));
    if (next) {
      const rise = m * next;
      const y = c + rise;
      steps.push({
        text: `Use the slope to find another point. Go ${next > 0 ? 'right' : 'left'} ${Math.abs(next)} and ${rise > 0 ? 'up' : 'down'} ${neat(Math.abs(rise))}. That lands on ${pair(next, y)}.`,
        shapes: [
          { type: 'segment', from: [0, c], to: [next, c] },
          { type: 'segment', from: [next, c], to: [next, y] },
          point(next, y),
        ],
      });
      return [...steps, curve];
    }
  }
  const points = wholePointsInView(f, view);
  if (points.length >= 2) {
    const [p, q] = [points[0], points[points.length - 1]];
    steps.push({
      text: `The usual starting points don't fit on this graph, so pick two x-values that do: x = ${neat(p[0])} gives ${pair(...p)}, and x = ${neat(q[0])} gives ${pair(...q)}.`,
      shapes: [point(...p), point(...q)],
    });
    return [...steps, curve];
  }
  return [...steps, { text: 'Draw the line with that slope and intercept. Only a small piece of it, or none, fits on this graph.', shapes: [{ type: 'curve', f }] }];
}

function parabolaSteps(f, view) {
  const { a, b, c } = f;
  const h = -b / (2 * a) || 0;
  const k = evaluate(f, h);
  const steps = [
    { text: `In standard form this is ${polynomialText(f)}. a is ${neat(a)}, which is ${a > 0 ? 'positive, so it opens up' : 'negative, so it opens down'}.`, shapes: [] },
    {
      text: `Find the vertex. x = \u2212b \u00f7 (2a) = ${neat(h)}. Put that back in and y = ${neat(k)}, so the vertex is ${pair(h, k)}.`,
      shapes: [point(h, k), { type: 'segment', from: [h, view.yMin], to: [h, view.yMax] }],
    },
  ];
  const side = [1, 2, 3, 0.5].find((d) => inside(view, h + d, evaluate(f, h + d)) && inside(view, h - d, evaluate(f, h - d)));
  if (side) {
    const y = evaluate(f, h + side);
    steps.push({
      text: `Go ${neat(side)} to each side of the vertex. Both sides match, so you get ${pair(h - side, y)} and ${pair(h + side, y)}.`,
      shapes: [point(h - side, y), point(h + side, y)],
    });
  }
  const disc = b * b - 4 * a * c;
  if (disc > EPS) {
    const r = Math.sqrt(disc) / (2 * Math.abs(a));
    const roots = [h - r, h + r];
    steps.push({
      text: `Set y = 0 to find where it crosses the x-axis: x = ${neat(roots[0])} and x = ${neat(roots[1])}${roots.some((n) => show(n).includes('.')) ? ' (rounded)' : ''}.`,
      shapes: roots.map((x) => point(x, 0)),
    });
  } else {
    steps.push({ text: disc < -EPS ? "It never touches the x-axis, because b\u00b2 \u2212 4ac is negative." : 'It touches the x-axis only at the vertex.', shapes: [] });
  }
  steps.push({ text: 'Connect the points with a smooth U shape, not straight pieces.', shapes: [{ type: 'curve', f }] });
  return steps;
}

/** The steps a student would take to graph f by hand, with what to draw at each one. */
export function graphSteps(f, view) {
  const steps = f.kind === 'vertical'
    ? [{ text: `x is always ${neat(f.x)}, whatever y is. Draw a straight up-and-down line through ${neat(f.x)} on the x-axis.`, shapes: [point(f.x, 0), { type: 'curve', f }] }]
    : f.a ? parabolaSteps(f, view) : lineSteps(f, view);
  // Points that fall off the graph are explained in the text but not drawn.
  return steps.map((s) => ({ ...s, shapes: s.shapes.filter((d) => d.type !== 'point' || inside(view, d.x, d.y)) }));
}

/**
 * Turns two known marks per axis into a converter between graph values and
 * pixels. Returns null if the marks can't describe a normal graph.
 * marks: { x: [[px, value], [px, value]], y: [[px, value], [px, value]] }
 */
export function calibrate({ x, y }) {
  const fit = ([[p1, v1], [p2, v2]]) => ({ scale: (p2 - p1) / (v2 - v1), zero: p1 - (v1 * (p2 - p1)) / (v2 - v1) });
  const marks = [...x, ...y].flat();
  if (!marks.every(Number.isFinite)) return null;
  if (x[0][1] === x[1][1] || y[0][1] === y[1][1]) return null;
  if (Math.abs(x[0][0] - x[1][0]) < 8 || Math.abs(y[0][0] - y[1][0]) < 8) return null;
  const fx = fit(x);
  const fy = fit(y);
  if (fx.scale <= 0 || fy.scale >= 0) return null; // x grows rightward, y grows upward
  return {
    toPx: (vx, vy) => [fx.zero + vx * fx.scale, fy.zero + vy * fy.scale],
    viewOf: ({ left, top, right, bottom }) => ({
      xMin: (left - fx.zero) / fx.scale, xMax: (right - fx.zero) / fx.scale,
      yMin: (bottom - fy.zero) / fy.scale, yMax: (top - fy.zero) / fy.scale,
    }),
  };
}
