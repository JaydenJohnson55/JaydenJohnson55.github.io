// The drawing layer on the shared page. It holds the tutor's marks and the
// student's pen, and sends nothing anywhere. All positions are screen pixels.
import { DEFAULTS, MARKERS, paintPet, SIZES } from './look.js';

(() => {
  if (globalThis.__tutorBoard) return;
  globalThis.__tutorBoard = true;

  const NS = 'http://www.w3.org/2000/svg';
  const markers = () => MARKERS[look.vision] ?? MARKERS.standard;
  const host = document.createElement('div');
  host.dataset.tutorBoard = '';
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    svg{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;pointer-events:none}
    svg.pen{pointer-events:auto;cursor:crosshair;touch-action:none}
    .line{fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
    .halo{fill:none;stroke:#fff;stroke-width:7;stroke-linecap:round;stroke-linejoin:round;opacity:.75}
    .dash{stroke-width:2;stroke-dasharray:6 5}
    text{font:600 15px ui-rounded,"Segoe Print","Comic Sans MS",system-ui,sans-serif;paint-order:stroke;stroke:#fff;stroke-width:5px;stroke-linejoin:round}
    .draw{stroke-dasharray:1;stroke-dashoffset:1;animation:draw .7s ease-out forwards}
    .pop{animation:pop .25s ease-out}
    @keyframes draw{to{stroke-dashoffset:0}}
    @keyframes pop{from{opacity:0}}
    @media (prefers-reduced-motion:reduce){.draw,.pop{animation:none;stroke-dashoffset:0}}
    #pet{all:unset;position:absolute;pointer-events:auto;cursor:grab;touch-action:none;user-select:none}
    #pet:active{cursor:grabbing} #pet:focus-visible{outline:3px solid #1a5fd0;outline-offset:2px}
    #says{position:absolute;max-width:260px;padding:8px 12px;margin:3px;background:#fff;color:#171a17;font:15px/1.4 system-ui,sans-serif;box-shadow:0 -3px 0 #171a17,0 3px 0 #171a17,-3px 0 0 #171a17,3px 0 0 #171a17;overflow-wrap:anywhere}
    #says:empty{display:none}
    #pet canvas{display:block;width:100%;height:100%;image-rendering:pixelated}
  </style>`;
  const svg = document.createElementNS(NS, 'svg');
  root.append(svg);
  document.documentElement.append(host);

  // The buddy: drag it anywhere, click it to talk.
  const pet = document.createElement('button');
  pet.id = 'pet';
  const says = document.createElement('div');
  says.id = 'says';
  let spot = { x: 0.94, y: 0.86 }; // its middle, as a share of the window
  let home = spot; // where the student last put it
  let petSize = SIZES.medium;
  let grab = null;
  let dragged = false;

  function place() {
    const keep = (v, max) => Math.max(petSize / 2 + 4, Math.min(max - petSize / 2 - 4, v));
    const [x, y] = [keep(spot.x * innerWidth, innerWidth), keep(spot.y * innerHeight, innerHeight)];
    Object.assign(pet.style, { left: `${x - petSize / 2}px`, top: `${y - petSize / 2}px`, width: `${petSize}px`, height: `${petSize}px` });
    // The speech bubble goes toward whichever side has room.
    says.style.cssText = (x > innerWidth / 2 ? `right:${innerWidth - x + petSize / 2 + 10}px;` : `left:${x + petSize / 2 + 10}px;`) +
      (y > innerHeight / 2 ? `bottom:${innerHeight - y - petSize / 3}px` : `top:${y - petSize / 3}px`);
  }
  let look = DEFAULTS;
  let state = 'idle';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const face = document.createElement('canvas');
  pet.append(face);

  // Walking: now and then it strolls near where the student left it, and
  // stops whenever it's being used or the page is being looked at.
  let beat = 0;
  let walkTo = null;
  let restUntil = 0;
  let hovered = false;
  function live() {
    if (!pet.isConnected) return;
    beat++;
    const now = Date.now();
    const free = look.moves && !calm.matches && state === 'idle' && !grab && !hovered && !pet.matches(':focus-visible') && !document.hidden;
    let walking = 0;
    if (!free) walkTo = null;
    else if (now > restUntil) {
      if (walkTo === null) walkTo = Math.max(0.04, Math.min(0.96, home.x + (Math.random() - 0.5) * 0.4));
      const gap = walkTo * innerWidth - spot.x * innerWidth;
      if (Math.abs(gap) < 6) {
        walkTo = null;
        restUntil = now + 5000 + Math.random() * 9000;
      } else {
        walking = Math.sign(gap);
        spot = { ...spot, x: spot.x + (walking * 5) / innerWidth };
        place();
      }
    }
    if (beat % 2 === 0 || walking || state === 'talking') paintPet(face, look, { state, beat: calm.matches ? 1 : beat, walking });
    setTimeout(live, 130);
  }

  function buddy(m) {
    if (m.look) look = { ...DEFAULTS, ...m.look };
    petSize = SIZES[look.size] ?? SIZES.medium;
    pet.setAttribute('aria-label', `${look.name}, your tutor. Click to talk, or use the arrow keys to move.`);
    if (m.spot && Number.isFinite(m.spot.x) && Number.isFinite(m.spot.y)) spot = home = m.spot;
    if (m.state) state = m.state;
    if (m.says !== undefined) says.textContent = m.says;
    if (!pet.isConnected) {
      root.append(says, pet);
      restUntil = Date.now() + 4000;
      live();
    }
    place();
    paintPet(face, look, { state, beat });
  }
  const tell = (m) => { try { chrome.runtime.sendMessage(m).catch(() => {}); } catch { /* the extension was reloaded */ } };
  pet.addEventListener('pointerenter', () => { hovered = true; });
  pet.addEventListener('pointerleave', () => { hovered = false; });
  pet.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    pet.setPointerCapture(e.pointerId);
    grab = { x: e.clientX, y: e.clientY, from: spot };
    dragged = false;
  });
  pet.addEventListener('pointermove', (e) => {
    if (!grab) return;
    const [dx, dy] = [e.clientX - grab.x, e.clientY - grab.y];
    if (Math.hypot(dx, dy) > 5) dragged = true;
    if (!dragged) return;
    spot = { x: Math.max(0, Math.min(1, grab.from.x + dx / innerWidth)), y: Math.max(0, Math.min(1, grab.from.y + dy / innerHeight)) };
    place();
  });
  const drop = () => {
    if (grab && dragged) { home = spot; tell({ type: 'buddy-moved', ...spot }); }
    grab = null;
  };
  pet.addEventListener('pointerup', drop);
  pet.addEventListener('pointercancel', drop);
  pet.addEventListener('click', (e) => { if (e.isTrusted && !dragged) tell({ type: 'buddy-click' }); dragged = false; });
  pet.addEventListener('keydown', (e) => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    spot = { x: Math.max(0, Math.min(1, spot.x + move[0] * 0.03)), y: Math.max(0, Math.min(1, spot.y + move[1] * 0.03)) };
    home = spot;
    place();
    tell({ type: 'buddy-moved', ...spot });
  });
  addEventListener('resize', place);

  /** The area the buddy covers, so its animation isn't mistaken for work. */
  function covered() {
    return [pet, says].filter((n) => n.isConnected).map((n) => n.getBoundingClientRect())
      .filter((r) => r.width).map((r) => ({ x: r.x - 14, y: r.y - 14, w: r.width + 28, h: r.height + 28 }));
  }

  const el = (name, attrs, parent) => {
    const e = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent?.append(e);
    return e;
  };

  // Each group of marks remembers the page element under it and follows that
  // element as the page scrolls.
  const groups = new Map();
  function group(id, x, y) {
    if (groups.has(id)) return groups.get(id);
    // Look past the pen layer and the pet, to the page itself.
    const pen = svg.classList.contains('pen');
    svg.classList.remove('pen');
    pet.style.pointerEvents = 'none';
    const under = document.elementFromPoint(x, y) ?? document.documentElement;
    pet.style.pointerEvents = '';
    svg.classList.toggle('pen', pen);
    const anchor = under.closest('svg,canvas,img') ?? under;
    const r = anchor.getBoundingClientRect();
    const g = el('g', {}, svg);
    // Lines go underneath, so they never hide a point or its label.
    const made = { g, lines: el('g', {}, g), marks: el('g', {}, g), taken: [], anchor, left: r.left, top: r.top, n: groups.size };
    groups.set(id, made);
    if (groups.size === 1) requestAnimationFrame(follow);
    return made;
  }
  function follow() {
    for (const { g, anchor, left, top } of groups.values()) {
      const r = anchor.getBoundingClientRect();
      g.style.display = anchor.isConnected ? '' : 'none';
      g.setAttribute('transform', `translate(${r.left - left} ${r.top - top})`);
    }
    if (groups.size) requestAnimationFrame(follow);
  }

  const pathOf = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

  function stroke(parent, d, color, dashed) {
    if (!dashed) el('path', { class: 'halo', d }, parent);
    el('path', dashed ? { class: 'line dash pop', d, stroke: color } : { class: 'line draw', d, stroke: color, pathLength: 1 }, parent);
  }

  /** Finds the spot beside a point where its label covers the least. */
  function addLabel(parent, s, taken, color) {
    const t = el('text', { class: 'pop', fill: color }, parent);
    t.textContent = s.label;
    const w = t.getBBox().width;
    const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    const choices = [[9, -25], [9, 8], [-w - 9, -25], [-w - 9, 8], [-w / 2, 10], [-w / 2, -28], [-w / 2, 28], [-w / 2, -46]]
      .map(([dx, dy]) => ({ x: s.x + dx, y: s.y + dy, w, h: 18 }));
    const cost = (c) => taken.reduce((n, b) => n + overlap(c, b), 0);
    const best = choices.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    t.setAttribute('x', best.x);
    t.setAttribute('y', best.y + 14);
    taken.push(best);
  }

  function addShape(parent, s, taken, color) {
    if (s.type === 'path') return stroke(parent, pathOf(s.points), color, s.dashed);
    if (s.type === 'ellipse') {
      const { cx, cy, rx, ry } = s;
      return stroke(parent, `M${cx - rx} ${cy}a${rx} ${ry} 0 1 1 ${2 * rx} 0a${rx} ${ry} 0 1 1 ${-2 * rx} 0`, color);
    }
    if (s.type === 'arrow') {
      const [[x1, y1], [x2, y2]] = s.points;
      const a = Math.atan2(y2 - y1, x2 - x1);
      const wing = (t) => `L${x2 - 13 * Math.cos(a + t)} ${y2 - 13 * Math.sin(a + t)}`;
      return stroke(parent, `M${x1} ${y1}L${x2} ${y2}${wing(0.5)}M${x2} ${y2}${wing(-0.5)}`, color);
    }
    if (s.type === 'point') {
      el('circle', { class: 'pop', cx: s.x, cy: s.y, r: 5.5, fill: color, stroke: '#fff', 'stroke-width': 2 }, parent);
      if (s.label) addLabel(parent, s, taken, color);
      return;
    }
    String(s.text).split('\n').forEach((line, i) => {
      el('text', { class: 'pop', x: s.x, y: s.y + i * 21, fill: color }, parent).textContent = line;
    });
  }

  function draw({ id, at, shapes, clip }) {
    const made = group(id, ...at);
    let parent = made.lines;
    if (clip) {
      const clipId = `clip-${made.n}`;
      if (!root.getElementById(clipId)) {
        el('rect', { x: clip.left, y: clip.top, width: clip.right - clip.left, height: clip.bottom - clip.top }, el('clipPath', { id: clipId }, made.g));
      }
      parent = el('g', { 'clip-path': `url(#${clipId})` }, made.lines);
    }
    for (const s of shapes) if (s.type === 'point') made.taken.push({ x: s.x - 7, y: s.y - 7, w: 14, h: 14 });
    for (const s of shapes) addShape(s.type === 'path' ? parent : made.marks, s, made.taken, markers().tutor[made.n % 3]);
  }

  // The student's pen.
  let penStroke = null;
  let penCount = 0;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    svg.setPointerCapture(e.pointerId);
    const made = group(`pen-${++penCount}`, e.clientX, e.clientY);
    penStroke = { points: [[e.clientX, e.clientY]], path: el('path', { class: 'line', stroke: markers().pen }, made.g) };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!penStroke) return;
    penStroke.points.push([e.clientX, e.clientY]);
    penStroke.path.setAttribute('d', pathOf(penStroke.points));
  });
  const penUp = () => {
    if (penStroke?.points.length === 1) { // a tap makes a dot
      const [[x, y]] = penStroke.points;
      penStroke.path.setAttribute('d', `M${x} ${y}h.01`);
      penStroke.path.style.strokeWidth = '10';
    }
    penStroke = null;
  };
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !svg.classList.contains('pen')) return;
    svg.classList.remove('pen');
    tell({ type: 'pen-off' });
  }, true);
  svg.addEventListener('pointerup', penUp);
  svg.addEventListener('pointercancel', penUp);

  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (m.type === 'draw') draw(m);
    if (m.type === 'pen') svg.classList.toggle('pen', m.on);
    if (m.type === 'buddy') buddy(m);
    if (m.type === 'clear') {
      for (const { g } of groups.values()) g.remove();
      groups.clear();
    }
    if (m.type === 'size') restUntil = Math.max(restUntil, Date.now() + 900); // stand still for the picture
    reply({ width: innerWidth, height: innerHeight, marks: groups.size, covered: covered() });
  });
})();
