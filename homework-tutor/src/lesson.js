// Lessons: the AI writes one, and the student clicks through it, watches it as a
// video or talks it through with Tutti. Curves come from math.js.
import { applyLook } from './look.js';
import { curvePoints, parseEquation } from './math.js';
import { checkParts, createModel, mountModel } from './model.js';
import { LANGUAGES } from './voice.js';
import { explainError, findModels, writeLesson } from './tutor.js';

const $ = (id) => document.getElementById(id);
const canvas = $('screen');
const ctx = canvas.getContext('2d');
const [W, H] = [canvas.width, canvas.height];
const INK = '#1d2433';
let lesson = null;
let playing = null;

function wrap(text, font, width) {
  ctx.font = font;
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (ctx.measureText(longer).width > width && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  return lines;
}

const clamp = (n) => Math.max(0, Math.min(1, n));

function drawGraph(ctx, graph, box, t) {
  const { f, view } = graph;
  const px = ([x, v]) => [box.left + ((x - view.xMin) / (view.xMax - view.xMin)) * box.size, box.top + ((view.yMax - v) / (view.yMax - view.yMin)) * box.size];
  const half = view.xMax;
  const step = half <= 10 ? 1 : half / 10;
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(...px(a)); ctx.lineTo(...px(b)); ctx.stroke(); };
  for (let k = -Math.floor(half / step); k <= half / step; k++) {
    ctx.strokeStyle = k ? '#d5dde9' : INK;
    ctx.lineWidth = k ? 1 : 2.5;
    line([k * step, -half], [k * step, half]);
    line([-half, k * step], [half, k * step]);
  }
  ctx.font = '17px system-ui';
  ctx.fillStyle = '#5a6478';
  ctx.textAlign = 'center';
  for (const v of [-half, half]) {
    const [x, y0] = px([v, 0]);
    ctx.fillText(String(v), x, y0 + 20);
    const [x0, yv] = px([0, v]);
    ctx.fillText(String(v), x0 - 18, yv + 5);
  }
  const points = curvePoints(f, view).map(px);
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.left, box.top, box.size, box.size);
  ctx.clip();
  ctx.strokeStyle = '#d1341f';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  const upTo = clamp(t) * (points.length - 1);
  points.forEach((p, i) => {
    if (i <= upTo) return i ? ctx.lineTo(...p) : ctx.moveTo(...p);
    const part = upTo - (i - 1);
    if (part > 0) ctx.lineTo(points[i - 1][0] + (p[0] - points[i - 1][0]) * part, points[i - 1][1] + (p[1] - points[i - 1][1]) * part);
  });
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#d1341f';
  ctx.font = '600 24px system-ui';
  ctx.fillText(f.text, box.left + box.size / 2, box.top + box.size + 36);
}

let filming = null; // the 3D model in the scene being drawn

/** Draws one scene. t runs from 0 to 1. */
export function paint(scene, t) {
  ctx.fillStyle = '#fbfcfe';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  let y = 84;
  for (const l of wrap(scene.title, '700 46px system-ui', W - 120).slice(0, 2)) { ctx.fillText(l, 60, y); y += 54; }

  const graph = scene.graph;
  const textWidth = graph || scene.model.length ? 560 : W - 120;
  y += 22;
  scene.lines.forEach((line, i) => {
    ctx.globalAlpha = clamp((t * 0.85 - (i / scene.lines.length) * 0.75) * 12);
    for (const l of wrap(line, '30px system-ui', textWidth)) { if (y < 590) ctx.fillText(l, 60, y); y += 42; }
    y += 14;
  });
  ctx.globalAlpha = 1;

  if (graph) drawGraph(ctx, graph, { left: 690, top: 150, size: 430 }, clamp(t * 1.8));
  else if (scene.model.length) {
    if (filming?.scene !== scene) {
      filming?.model.close();
      filming = { scene, model: createModel(scene.model, 520, 440) };
    }
    filming.model.draw(0.3 + t * 1.6);
    ctx.drawImage(filming.model.canvas, 690, 150, 520, 440);
  }

  // Captions, so a saved video makes sense without sound.
  const words = wrap(scene.narration, '23px system-ui', W - 160);
  const page = Math.min(Math.ceil(words.length / 2) - 1, Math.floor(t * Math.ceil(words.length / 2)));
  ctx.fillStyle = INK;
  ctx.fillRect(0, H - 86, W, 86);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  words.slice(page * 2, page * 2 + 2).forEach((l, i) => ctx.fillText(l, W / 2, H - 50 + i * 30));
}

const seconds = (s) => Math.max(4, s.narration.split(/\s+/).length / 2.5);

async function play({ aloud }) {
  const me = (playing = {});
  for (const scene of lesson.scenes) {
    let speaking = false;
    if (aloud) {
      const u = new SpeechSynthesisUtterance(scene.narration);
      u.lang = spokenIn;
      u.onend = u.onerror = () => { speaking = false; };
      speaking = true;
      speechSynthesis.speak(u);
    }
    const start = performance.now();
    const length = seconds(scene) * 1000;
    while (playing === me && (performance.now() - start < length || (speaking && performance.now() - start < length * 3))) {
      paint(scene, clamp((performance.now() - start) / length));
      await new Promise(requestAnimationFrame);
    }
    if (playing !== me) return false;
    paint(scene, 1);
  }
  playing = null;
  return true;
}
function stop() {
  playing = null;
  speechSynthesis.cancel();
}

function ready(on) {
  for (const id of ['play', 'save']) $(id).disabled = !on;
  $('stop').disabled = true;
}

// ---------- clicking through ----------

let at = 0;
let unmount = null;
const add = (tag, text, parent) => {
  const e = document.createElement(tag);
  e.textContent = text;
  parent.append(e);
  return e;
};

function showCard() {
  unmount?.();
  unmount = null;
  const s = lesson.scenes[at];
  const card = $('card');
  card.replaceChildren();
  const words = add('div', '', card);
  add('h2', s.title, words);
  add('p', s.narration, words);
  for (const l of s.lines) add('p', l, words).className = 'work';
  if (s.graph) {
    const c = add('canvas', '', card);
    c.width = c.height = 480;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `Graph of ${s.graph.f.text}`);
    drawGraph(c.getContext('2d'), s.graph, { left: 34, top: 14, size: 410 }, 1);
  } else if (s.model.length) {
    const box = add('figure', '', card);
    unmount = mountModel(box, s.model, 440, 380);
    add('figcaption', 'Drag to turn it, scroll to zoom.', box);
  }
  if (s.question && s.choices.length > 1 && s.choices[s.correct]) {
    const quiz = add('fieldset', '', words);
    add('legend', s.question, quiz);
    const verdict = add('p', '', quiz);
    verdict.setAttribute('role', 'status');
    s.choices.forEach((choice, i) => {
      const b = document.createElement('button');
      b.textContent = choice;
      b.onclick = () => {
        const right = i === s.correct;
        b.classList.add(right ? 'right' : 'wrong');
        if (!/^[✓✗]/.test(b.textContent)) b.prepend(right ? '✓ ' : '✗ ');
        if (right) for (const other of quiz.querySelectorAll('button')) other.disabled = other !== b;
        verdict.textContent = right ? `Yes. ${s.why}` : 'Not quite. Have another look and try again.';
      };
      quiz.insertBefore(b, verdict);
    });
  }
  $('found').replaceChildren();
  $('back').disabled = at === 0;
  $('next').disabled = at === lesson.scenes.length - 1;
  $('where').textContent = `${at + 1} of ${lesson.scenes.length}`;
}
$('back').onclick = () => { at--; showCard(); };
$('next').onclick = () => { at++; showCard(); };

const views = ['read', 'watch'];
function show(view) {
  stop();
  for (const v of views) {
    $(v).hidden = v !== view;
    $(`${v}-tab`).setAttribute('aria-pressed', v === view);
  }
}
for (const v of views) $(`${v}-tab`).onclick = () => show(v);
$('talk-tab').onclick = async () => {
  const topic = `${lesson.title}. We can follow these parts: ${lesson.scenes.map((s) => s.title).join('; ')}.`;
  const tab = chrome.sidePanel.open({ windowId: myWindow });
  await chrome.storage.session.set({ talk: topic.slice(0, 1500) });
  await tab;
};
let spokenIn = 'en-US';
chrome.storage.local.get('language').then((s) => { if (LANGUAGES[s.language]) spokenIn = s.language; });
let myWindow;
chrome.windows.getCurrent().then((w) => { myWindow = w.id; });

function open(script) {
  lesson = { ...script, scenes: script.scenes.map((s) => ({ ...s, graph: graphOf(s), model: checkParts(s.model) })) };
  at = 0;
  $('lesson').hidden = false;
  $('found').replaceChildren();
  show('read');
  showCard();
  paint(lesson.scenes[0], 1);
  ready(true);
}

// Sharing: a lesson file a friend can open, with no account or server.
$('share').onclick = () => {
  const { title, scenes } = lesson;
  const plain = { tutti: 1, title, scenes: scenes.map(({ graph, ...s }) => s) };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(plain)], { type: 'application/json' }));
  a.download = `${title.replace(/[^\w -]/g, '').trim().slice(0, 60) || 'lesson'}.tutti.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
/** Rebuilds a lesson from a file, keeping only what a lesson can contain. */
function fromFile(raw) {
  const text = (v, max = 2000) => (typeof v === 'string' ? v.slice(0, max) : '');
  const list = (v) => (Array.isArray(v) ? v.slice(0, 12).map((x) => text(x, 500)) : []);
  if (raw?.tutti !== 1 || !Array.isArray(raw.scenes) || !raw.scenes.some((s) => s?.title && s?.narration)) throw new Error();
  return {
    title: text(raw.title, 200) || 'Shared lesson',
    scenes: raw.scenes.filter((s) => s?.title && s?.narration).slice(0, 30).map((s) => ({
      title: text(s.title, 200), narration: text(s.narration), lines: list(s.lines), graph_equation: text(s.graph_equation, 200),
      graph_range: Number(s.graph_range) || 10, model: checkParts(s.model), question: text(s.question, 500), choices: list(s.choices),
      correct: Number.isInteger(s.correct) ? s.correct : 0, why: text(s.why),
    })),
  };
}
async function keep(script) {
  const { lessons = [] } = await chrome.storage.local.get('lessons');
  await chrome.storage.local.set({ lessons: [script, ...lessons].slice(0, 20) });
  await saved();
  open(script);
}
$('import').onchange = async () => {
  const [file] = $('import').files;
  $('import').value = '';
  if (!file) return;
  try {
    if (file.size > 2e6) throw new Error();
    await keep(fromFile(JSON.parse(await file.text())));
    $('status').textContent = '';
  } catch {
    $('status').textContent = "That isn't a Tutti lesson file.";
  }
};

// The last few lessons are kept, so reopening one costs nothing.
async function saved() {
  const { lessons = [] } = await chrome.storage.local.get('lessons');
  $('saved').replaceChildren(new Option('Open a past lesson', ''), ...lessons.map((l, i) => new Option(l.title, i)));
  $('saved').hidden = !lessons.length;
  return lessons;
}
$('saved').onchange = async () => {
  const pick = $('saved').value;
  const lessons = await saved();
  if (pick) open(lessons[pick]);
};

$('find').onclick = async () => {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  if (!apiKey) return chrome.runtime.openOptionsPage();
  $('find').disabled = true;
  $('status').textContent = 'Searching the web for a 3D model.';
  try {
    const links = await findModels({ apiKey, baseURL: API_BASE, topic: `${lesson.title}: ${lesson.scenes[at].title}` });
    $('found').replaceChildren();
    for (const { url, title } of links) {
      const a = add('a', `${title} (${new URL(url).hostname})`, add('li', '', $('found')));
      Object.assign(a, { href: url, target: '_blank', rel: 'noreferrer' });
    }
    $('status').textContent = links.length ? 'These open in a new tab.' : "I couldn't find a good one for this.";
  } catch (err) {
    $('status').textContent = explainError(err);
  } finally {
    $('find').disabled = false;
  }
};

$('form').onsubmit = async (e) => {
  e.preventDefault();
  const topic = $('topic').value.trim();
  if (!topic) return;
  if ($('make').disabled) return;
  $('make').disabled = true; // before anything slow, so a double click can't pay twice
  const { apiKey, level, language, school } = await chrome.storage.local.get(['apiKey', 'level', 'language', 'school']);
  if (!apiKey) {
    $('make').disabled = false;
    return chrome.runtime.openOptionsPage();
  }
  stop();
  ready(false);
  $('status').textContent = 'Writing the lesson. This can take a minute.';
  try {
    const script = await writeLesson({ apiKey, baseURL: API_BASE, topic, level: level ?? 'school', style: $('style').value, language: LANGUAGES[language] ?? 'English', school: school === true });
    await chrome.storage.local.set({ style: $('style').value });
    await keep(script);
    $('status').textContent = '';
  } catch (err) {
    $('status').textContent = explainError(err);
    ready(Boolean(lesson));
  } finally {
    $('make').disabled = false;
  }
};
function graphOf({ graph_equation: eq, graph_range: n }) {
  if (!eq) return null;
  try {
    const half = Math.min(1000, Math.max(1, Math.round(n) || 10));
    return { f: parseEquation(eq), view: { xMin: -half, xMax: half, yMin: -half, yMax: half } };
  } catch {
    return null; // a curve we can't draw exactly is left out
  }
}

$('play').onclick = async () => {
  ready(false);
  $('stop').disabled = false;
  await play({ aloud: true });
  ready(true);
};
$('stop').onclick = stop;
$('save').onclick = async () => {
  ready(false);
  $('stop').disabled = false;
  const type = ['video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 4e6 });
  const parts = [];
  recorder.ondataavailable = (e) => parts.push(e.data);
  const stopped = new Promise((ok) => { recorder.onstop = ok; });
  recorder.start();
  $('status').textContent = 'Recording. Keep this tab open and in front until it finishes.';
  const whole = await play({ aloud: false });
  recorder.stop();
  await stopped;
  if (whole) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(parts, { type }));
    a.download = `${lesson.title.replace(/[^\w -]/g, '').trim().slice(0, 60) || 'lesson'}.${type.slice(6)}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  $('status').textContent = whole ? 'Saved to your downloads, with captions.' : 'Recording stopped.';
  ready(true);
};
ready(false);
saved();
chrome.storage.local.get('style').then(({ style }) => { if (style) $('style').value = style; });
applyLook();
