// The drawing layer on the shared page. It holds the tutor's marks and the
// student's pen, and sends nothing anywhere. All positions are screen pixels.
import { BUDDY_CSS, drawBuddy, DEFAULTS, SIZES } from './look.js';

(() => {
  if (globalThis.__tutorBoard) return;
  globalThis.__tutorBoard = true;

  const NS = 'http://www.w3.org/2000/svg';
  const COLORS = ['#d1341f', '#1a5fd0', '#0c7a43'];
  const PEN = '#6a3fc4';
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
    #pet{all:unset;position:absolute;pointer-events:auto;cursor:grab;touch-action:none;filter:drop-shadow(0 3px 6px #0005);user-select:none}
    #pet:active{cursor:grabbing} #pet:focus-visible{outline:3px solid #1a5fd0;outline-offset:4px;border-radius:20px}
    #says{position:absolute;max-width:260px;padding:9px 13px;border-radius:14px;background:#fff;color:#1d2433;font:15px/1.4 system-ui,sans-serif;box-shadow:0 3px 14px #0004;overflow-wrap:anywhere}
    #says:empty{display:none}
    ${BUDDY_CSS}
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
  let petSize = SIZES.medium;

  function place() {
    const keep = (v, max) => Math.max(petSize / 2 + 4, Math.min(max - petSize / 2 - 4, v));
    const [x, y] = [keep(spot.x * innerWidth, innerWidth), keep(spot.y * innerHeight, innerHeight)];
    Object.assign(pet.style, { left: `${x - petSize / 2}px`, top: `${y - petSize / 2}px`, width: `${petSize}px`, height: `${petSize}px` });
    // The speech bubble goes toward whichever side has room.
    says.style.cssText = (x > innerWidth / 2 ? `right:${innerWidth - x + petSize / 2 + 10}px;` : `left:${x + petSize / 2 + 10}px;`) +
      (y > innerHeight / 2 ? `bottom:${innerHeight - y - petSize / 3}px` : `top:${y - petSize / 3}px`);
  }
  function buddy(m) {
    if (m.look || !pet.isConnected) {
      const look = { ...DEFAULTS, ...m.look };
      petSize = SIZES[look.size] ?? SIZES.medium;
      drawBuddy(pet, look);
      pet.setAttribute('aria-label', `${look.name}, your tutor. Click to talk, or use the arrow keys to move.`);
      if (!pet.isConnected) root.append(says, pet);
    }
    if (m.spot && Number.isFinite(m.spot.x) && Number.isFinite(m.spot.y)) spot = m.spot;
    if (m.state) pet.dataset.state = m.state;
    if (m.says !== undefined) says.textContent = m.says;
    place();
  }
  const tell = (m) => { try { chrome.runtime.sendMessage(m).catch(() => {}); } catch { /* the extension was reloaded */ } };
  let grab = null;
  let dragged = false;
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
    if (grab && dragged) tell({ type: 'buddy-moved', ...spot });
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
    const under = document.elementFromPoint(x, y) ?? document.documentElement;
    const anchor = under.closest('svg,canvas,img') ?? under;
    const r = anchor.getBoundingClientRect();
    const g = el('g', {}, svg);
    const made = { g, anchor, left: r.left, top: r.top, n: groups.size };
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

  function addShape(parent, s, color) {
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
      if (!s.label) return;
      s = { x: s.x + 9, y: s.y - 9, text: s.label };
    }
    String(s.text).split('\n').forEach((line, i) => {
      el('text', { class: 'pop', x: s.x, y: s.y + i * 21, fill: color }, parent).textContent = line;
    });
  }

  function draw({ id, at, shapes, clip }) {
    const made = group(id, ...at);
    let parent = made.g;
    if (clip) {
      const clipId = `clip-${made.n}`;
      if (!root.getElementById(clipId)) {
        el('rect', { x: clip.left, y: clip.top, width: clip.right - clip.left, height: clip.bottom - clip.top }, el('clipPath', { id: clipId }, made.g));
      }
      parent = el('g', { 'clip-path': `url(#${clipId})` }, made.g);
    }
    for (const s of shapes) addShape(s.type === 'path' ? parent : made.g, s, COLORS[made.n % COLORS.length]);
  }

  // The student's pen.
  let penStroke = null;
  let penCount = 0;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    svg.setPointerCapture(e.pointerId);
    svg.classList.remove('pen'); // so the anchor is the page, not this layer
    const made = group(`pen-${++penCount}`, e.clientX, e.clientY);
    svg.classList.add('pen');
    penStroke = { points: [[e.clientX, e.clientY]], path: el('path', { class: 'line', stroke: PEN }, made.g) };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!penStroke) return;
    penStroke.points.push([e.clientX, e.clientY]);
    penStroke.path.setAttribute('d', pathOf(penStroke.points));
  });
  const penUp = () => { penStroke = null; };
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
    reply({ width: innerWidth, height: innerHeight, marks: groups.size, covered: covered() });
  });
})();
