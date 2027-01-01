// The tutor's side panel: runs the session and ties voice, page and AI together.
import { splitText } from './text.js';
import { mountModel } from './model.js';
import { applyLook, paintPet } from './look.js';
import { LANGUAGES, setLanguage, createListener, createSpeaker, sentenceSplitter } from './voice.js';
import { createTools } from './tools.js';
import { createTutor, explainError, QUIET } from './tutor.js';
import { addNote, allFiles, allNotes, filesAsContent, memoryOf } from './notes.js';
import { fitSize, pageChanged } from './image.js';

const $ = (id) => document.getElementById(id);
const MAX_SIDE = 1600; // readable, and about a third of the cost of full size
const WATCH_EVERY = 3000;
const WATCH_GAP = 15000; // never check the student's work more often than this

let tutor = null;
let shared = null;
let micOn = false;
let penOn = false;
let watchOn = false;
let turn = null; // the AbortController of the turn in progress
let readFiles = new Set(); // class notes this session has already been given
let reply = { node: null, full: '' }; // the bubble being written
let lastSent = null; // the page as the AI last saw it

// ---------- the shared page ----------

async function toPage(message) {
  if (!shared) throw new Error("The page isn't shared.");
  await chrome.scripting.executeScript({ target: { tabId: shared }, files: ['board.js'] });
  return chrome.tabs.sendMessage(shared, message);
}
chrome.tabs.onRemoved.addListener((id) => { if (id === shared) showSharing(); });
let drew = false; // whether the shared page has marks on it
const tools = createTools((m) => { drew = m.type === 'draw'; return toPage(m); }, async (note, area) => {
  let picture = '';
  // Look again, so the picture includes what was just drawn.
  if (area) await new Promise((ok) => setTimeout(ok, 800));
  const seen = area && (await look());
  if (seen) {
    const img = await load(seen.url);
    const [x, y] = [area.left * img.width, area.top * img.height].map((n) => Math.max(0, n));
    const w = Math.min(img.width, area.right * img.width) - x;
    const h = Math.min(img.height, area.bottom * img.height) - y;
    if (w > 10 && h > 10) {
      const c = document.createElement('canvas');
      const scale = Math.min(1, 1400 / Math.max(w, h));
      c.width = w * scale;
      c.height = h * scale;
      c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
      picture = c.toDataURL('image/png');
    }
  }
  await addNote({ ...note, picture });
  bubble('note', `Saved to your notebook: ${note.title}`);
}, (title, parts) => {
  const b = bubble('tutor', title);
  mountModel(b, parts, 300, 250);
  b.scrollIntoView({ block: 'end' });
});

async function load(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

/** Looks at the shared page. Returns null if it can't be seen right now. */
async function look() {
  if (!shared) return null;
  try {
    const tab = await chrome.tabs.get(shared);
    if (!tab.active) return null;
    const size = await toPage({ type: 'size' });
    const url = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    return { url, cssWidth: size.width, cssHeight: size.height, covered: size.covered };
  } catch {
    return null; // a new site, a Chrome page or a closed tab
  }
}

async function prepare(seen) {
  const img = await load(seen.url);
  const draw = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    return { c, ctx };
  };
  const shrink = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const [width, height] = fitSize(Math.round(img.width * shrink), Math.round(img.height * shrink));
  const small = draw(width, height).c.toDataURL('image/png');
  const full = draw(img.width, img.height).ctx.getImageData(0, 0, img.width, img.height);
  return { width, height, cssWidth: seen.cssWidth, cssHeight: seen.cssHeight, pixels: full, image: small.slice(small.indexOf(',') + 1) };
}

async function smallCopy(seen) {
  const img = await load(seen.url);
  const c = new OffscreenCanvas(seen.cssWidth, seen.cssHeight);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  for (const r of seen.covered) ctx.clearRect(r.x, r.y, r.w, r.h);
  return ctx.getImageData(0, 0, c.width, c.height);
}

async function showSharing() {
  const seen = await look();
  $('share').textContent = seen ? 'I can see your page' : 'No page shared. Open your homework and click the tutor button in the toolbar.';
  $('share').classList.toggle('live', Boolean(seen));
  return seen;
}

// ---------- the conversation ----------

const speaker = createSpeaker({
  onIdle() { settle(); caption(''); },
  onLine: caption,
});

/** Updates the buddy on the page. Nothing breaks if the page isn't shared. */
let petQueue = Promise.resolve(); // one at a time, so an old state never lands last
function buddy(m) {
  if (shared) petQueue = petQueue.then(() => toPage({ type: 'buddy', ...m })).catch(() => {});
}
function caption(says) { buddy({ says }); }
async function dressBuddy() {
  const { look = {}, spot } = await chrome.storage.local.get(['look', 'spot']);
  buddy({ look, spot, state: document.body.dataset.state });
}
const listener = createListener({
  onPartial: (t) => { $('heard').textContent = t; },
  onSaid: (t) => { $('heard').textContent = ''; say(t); },
  onProblem: (why) => {
    micOn = false;
    settle();
    if (why === 'not-allowed' || why === 'service-not-allowed' || why === 'audio-capture') {
      bubble('note', 'I need your microphone. Turn it on in the page that just opened, then press Talk again.');
      chrome.runtime.openOptionsPage();
    } else bubble('note', "I couldn't hear you just now. Press Talk to try again, or type.");
  },
});

/** Puts the buttons and microphone in the right state for what's happening. */
function settle() {
  const state = turn ? (speaker.busy ? 'talking' : 'thinking') : speaker.busy ? 'talking' : micOn ? 'listening' : 'idle';
  if (document.body.dataset.state !== state) buddy({ state });
  document.body.dataset.state = state;
  $('state').textContent = { talking: 'Talking', thinking: 'Thinking', listening: 'Listening', idle: 'Mic off' }[state];
  $('talk').textContent = state === 'talking' || state === 'thinking' ? 'Interrupt' : micOn ? 'Mute' : 'Talk';
  $('talk').setAttribute('aria-pressed', micOn);
  // Don't listen while the tutor speaks, or it would hear itself.
  if (state === 'listening') listener.start();
  else listener.stop();
}

function bubble(who, text = '') {
  const p = document.createElement('div');
  p.className = who;
  p.textContent = text;
  $('welcome').hidden = true;
  $('log').append(p);
  p.scrollIntoView({ block: 'end' });
  if (who !== 'you') reply = { node: null, full: '' }; // later words go below this
  return p;
}

/** Shows the tutor's text. Never inserts HTML. */
function render(node, text) {
  node.replaceChildren();
  for (const { kind, text: t } of splitText(text)) {
    const e = document.createElement({ words: 'span', bold: 'strong', code: 'code', block: 'pre' }[kind]);
    e.textContent = t;
    node.append(e);
    if (kind !== 'block') continue;
    const copy = document.createElement('button');
    copy.textContent = 'Copy';
    copy.className = 'copy';
    copy.onclick = () => navigator.clipboard.writeText(t).then(() => { copy.textContent = 'Copied'; });
    node.append(copy);
  }
  // Show the start of a long reply, not its end.
  node.scrollIntoView({ block: node.offsetHeight > $('log').clientHeight - 24 ? 'start' : 'end' });
}

function interrupt() {
  turn?.abort();
  turn = null;
  speaker.stop();
  caption('');
  settle();
}

async function ready() {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  if (!apiKey) {
    bubble('note', 'First, add your AI key in the page that just opened.');
    chrome.runtime.openOptionsPage();
    return false;
  }
  tutor ??= createTutor({ apiKey, baseURL: API_BASE, tools });
  return true;
}

async function say(text, { watching = null } = {}) {
  if (!watching) {
    interrupt();
    bubble('you', text);
  }
  const mine = new AbortController();
  turn = mine;
  settle();
  reply = { node: null, full: '' };
  let spoke = false;
  try {
    if (!(await ready())) return false;
    const seen = watching ?? (await showSharing());
    const view = seen && (await prepare(seen));
    if (mine.signal.aborted) return false;
    const plain = seen && (await smallCopy(seen));
    const same = plain && lastSent && !pageChanged(lastSent, plain, 1);
    const viewNote = !seen ? "[You can't see the student's page right now.]" : same ? '[The page looks the same as the last image.]' : `[Page image: ${view.width} by ${view.height} pixels.]`;
    if (same) delete view.image;

    const voice = sentenceSplitter((s) => { if (!mine.signal.aborted && $('aloud').checked) { speaker.say(s); settle(); } });
    const files = (await allFiles()).filter((f) => !readFiles.has(f.id));
    const { links } = await tutor.ask({
      text,
      language: LANGUAGES[language],
      school,
      level: $('level').value,
      mode: $('mode').value,
      hard: $('hard').checked,
      materials: filesAsContent(files),
      memory: memoryOf(await allNotes()),
      view,
      viewNote,
      signal: mine.signal,
      onText(delta) {
        if (mine.signal.aborted) return;
        let { node, full } = reply;
        full += delta;
        reply.full = full;
        if (!full.trim() || (watching && !spoke && QUIET.startsWith(full.trim().slice(0, QUIET.length)))) return; // nothing to say, so far
        const first = !node;
        if (first) node = bubble('tutor');
        reply = { node, full };
        render(node, full);
        voice.push(first ? full : delta);
        spoke = true;
      },
    });
    for (const f of files) readFiles.add(f.id);
    if (plain) lastSent = plain;
    if (spoke) voice.end();
    if (links.length) {
      const list = bubble('tutor links');
      for (const { url, title } of links) {
        const a = document.createElement('a');
        Object.assign(a, { href: url, textContent: title, target: '_blank', rel: 'noreferrer' });
        list.append(a);
      }
    }
    $('cost').textContent = `About $${tutor.cost.toFixed(2)} this session`;
    return true;
  } catch (e) {
    if (!mine.signal.aborted) bubble('note', explainError(e));
    return false;
  } finally {
    if (turn === mine) {
      turn = null;
      baseline = null; // the tutor's own drawing isn't the student's work
      settle();
    }
  }
}

// ---------- watching the student work ----------

// Checking for changes happens on this computer and costs nothing. The AI is
// asked only when the page has changed and then stayed still for a moment.
let previous = null;
let baseline = null;
let checkedAt = 0;
async function watch() {
  if (!watchOn) return;
  if (!turn && !speaker.busy && !$('heard').textContent) {
    const seen = await look();
    if (seen && watchOn && !turn) {
      const now = await smallCopy(seen);
      const still = previous && !pageChanged(previous, now);
      previous = now;
      if (still && !baseline) baseline = now;
      else if (still && !turn && pageChanged(baseline, now) && Date.now() - checkedAt > WATCH_GAP) {
        checkedAt = Date.now();
        await say("[Watching] The student's page changed.", { watching: seen });
      }
    }
  }
  setTimeout(watch, WATCH_EVERY);
}

// ---------- controls ----------

$('talk').onclick = async () => {
  if (document.body.dataset.state === 'talking' || document.body.dataset.state === 'thinking') return interrupt();
  if (!listener.supported) return bubble('note', "This browser can't listen. You can still type.");
  if (!micOn && !(await ready())) return;
  micOn = !micOn;
  settle();
};
chrome.runtime.onMessage.addListener((m, sender) => {
  if (m.type === 'buddy-click' && sender.id === chrome.runtime.id && sender.tab?.id === shared) $('talk').click();
});
chrome.runtime.onMessage.addListener((m, sender) => {
  if (m.type !== 'pen-off' || sender.id !== chrome.runtime.id) return;
  penOn = false;
  $('pen').setAttribute('aria-pressed', false);
});
// Keep the newest message in view when the panel changes size.
let atEnd = true;
$('log').onscroll = () => { atEnd = $('log').scrollHeight - $('log').scrollTop - $('log').clientHeight < 60; };
new ResizeObserver(() => { if (atEnd && $('welcome').hidden) $('log').scrollTop = $('log').scrollHeight; }).observe($('log'));
$('form').onsubmit = (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text) return;
  $('text').value = '';
  say(text);
};
$('text').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); }
};
$('professor').onclick = () => askOnce('Can you draft a question I could send my professor about where we got stuck?');
/** For buttons: does nothing while an answer is already on its way. */
const askOnce = (text) => { if (!turn) say(text); };
$('check').onclick = () => askOnce('Can you check my work so far?');
$('pen').onclick = async () => {
  try {
    await toPage({ type: 'pen', on: !penOn });
    penOn = !penOn;
    if (penOn) drew = true;
    $('pen').setAttribute('aria-pressed', penOn);
  } catch { showSharing(); }
};
$('clear').onclick = () => tools.run('clear_marks').catch(showSharing);
$('watch').onclick = () => {
  watchOn = !watchOn;
  $('watch').setAttribute('aria-pressed', watchOn);
  if (watchOn) {
    checkedAt = Date.now();
    bubble('note', "I'll watch while you work and speak up if I spot a mistake. Each look uses a little of your AI credit.");
    watch();
  }
};
$('aloud').onchange = () => { if (!$('aloud').checked) { speaker.stop(); settle(); } };
// Language and school mode, set on the settings page.
let language = 'en-US';
let school = false;
async function readSetup() {
  const saved = await chrome.storage.local.get(['language', 'school']);
  language = LANGUAGES[saved.language] ? saved.language : 'en-US';
  school = saved.school === true;
  setLanguage(language);
  const quick = $('mode').querySelector('[value="answer"]');
  quick.hidden = quick.disabled = school;
  if (school && $('mode').value === 'answer') $('mode').value = 'work';
}

// A timed mock exam.
let examEnds = 0;
function tick() {
  if (!examEnds) return;
  const left = Math.ceil((examEnds - Date.now()) / 1000);
  $('clock').textContent = left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '';
  if (left > 0) return setTimeout(tick, 500);
  endExam();
  const draft = $('text').value.trim();
  $('text').value = '';
  say(`Time's up. Please grade what I finished.${draft ? ` My last answer, not finished: ${draft}` : ''}`);
}
function endExam() {
  examEnds = 0;
  $('clock').textContent = '';
  $('exam-go').textContent = 'Start';
  $('mode').disabled = false;
}
$('exam-go').onclick = async () => {
  if (examEnds) { endExam(); return say("I'm finished. Please grade it."); }
  const minutes = Math.min(240, Math.max(1, Number($('minutes').value) || 30));
  $('mode').disabled = $('exam-go').disabled = true; // changing mode would end the exam
  const started = await say(`Start a ${minutes}-minute mock exam from my weak spots and class notes. Pick the number of questions to fit.`);
  $('exam-go').disabled = false;
  if (!started) return endExam();
  // The clock starts once the first question is on screen.
  examEnds = Date.now() + minutes * 60000;
  $('exam-go').textContent = 'Finish';
  tick();
};
const showMode = () => { $('exam').hidden = $('mode').value !== 'exam'; if ($('exam').hidden) endExam(); };
for (const id of ['level', 'mode']) $(id).onchange = () => { chrome.storage.local.set({ [id]: $(id).value }); showMode(); };
chrome.storage.local.get(['level', 'mode']).then((saved) => { for (const id in saved) $(id).value = saved[id]; showMode(); readSetup(); });
$('notebook').onclick = () => chrome.tabs.create({ url: 'notebook.html' });
$('lessons').onclick = () => chrome.tabs.create({ url: 'lesson.html' });
$('settings').onclick = () => chrome.runtime.openOptionsPage();
for (const b of document.querySelectorAll('[data-say]')) b.onclick = () => askOnce(b.dataset.say);

chrome.storage.onChanged.addListener((c, area) => {
  if (area === 'local' && c.apiKey) { tutor = null; lastSent = null; readFiles = new Set(); }
  if (area === 'local' && c.look) dressBuddy();
  if (area === 'local' && (c.language || c.school)) readSetup();
  if (area === 'session' && c.talk?.newValue) talkThrough();
  if (area === 'session' && c.shared) share(c.shared.newValue);
});
async function share(s) {
  if (s?.tabId === shared) return void showSharing();
  tools.reset();
  shared = s?.tabId ?? null;
  penOn = false;
  $('pen').setAttribute('aria-pressed', false);
  showSharing();
  dressBuddy();
}
chrome.storage.session.get('shared').then((s) => share(s.shared));
chrome.tabs.onUpdated.addListener((id, info) => {
  if (id !== shared || info.status !== 'complete') return;
  tools.reset();
  penOn = false;
  $('pen').setAttribute('aria-pressed', false);
  if (drew) bubble('note', 'Your page reloaded, so the drawings on it are gone. Ask me to draw them again.');
  drew = false;
  showSharing();
  dressBuddy();
});
settle();
/** Starts a spoken lesson chosen on the Lessons page. */
async function talkThrough() {
  const { talk } = await chrome.storage.session.get('talk');
  if (!talk) return;
  await chrome.storage.session.remove('talk');
  $('mode').value = 'study';
  say(`Teach me about this by talking it through with me: ${talk}`);
}
talkThrough();

// The pet in the little screen at the top.
let style = null;
let beat = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
function drawPet() {
  if (style) paintPet($('pet'), style, { state: document.body.dataset.state, beat });
}
applyLook((now) => {
  style = now;
  $('name').textContent = style.name;
  drawPet();
});
setInterval(() => { if (!calm) beat++; drawPet(); }, 180);
