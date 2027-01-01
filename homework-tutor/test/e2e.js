// Runs the real extension in Chromium against a fake AI server and fake voice.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { chromium } = createRequire('/')('playwright');
const requests = [];
let plan = []; // what the fake AI does next
const usage = { input_tokens: 1000, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

const server = createServer((req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (req.method === 'OPTIONS') return res.writeHead(200, cors).end();
  if (req.method === 'GET') {
    const css = req.url.endsWith('.css');
    res.writeHead(200, { 'content-type': css ? 'text/css' : 'text/html' });
    return res.end(readFileSync(css ? 'practice/practice.css' : 'practice/index.html'));
  }
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    const r = JSON.parse(body);
    requests.push(r);
    const next = plan.shift() ?? { text: 'Okay.' };
    if (next.status) {
      res.writeHead(next.status, { ...cors, 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'x', message: 'nope' } }));
    }
    res.writeHead(200, { ...cors, 'content-type': 'text/event-stream' });
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: r.model, content: [], stop_reason: null, stop_sequence: null, usage } });
    let i = 0;
    if (next.search) {
      send('content_block_start', { index: i, content_block: { type: 'web_search_tool_result', tool_use_id: 's', content: next.search } });
      send('content_block_stop', { index: i++ });
    }
    if (next.text) {
      send('content_block_start', { index: i, content_block: { type: 'text', text: '' } });
      if (next.cite) send('content_block_delta', { index: i, delta: { type: 'citations_delta', citation: next.cite } });
      for (const t of next.text.match(/.{1,7}/gs)) send('content_block_delta', { index: i, delta: { type: 'text_delta', text: t } });
      if (next.hang) return;
      send('content_block_stop', { index: i++ });
    }
    for (const [name, input] of next.tools ?? []) {
      send('content_block_start', { index: i, content_block: { type: 'tool_use', id: `t${requests.length}_${i}`, name, input: {} } });
      send('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } });
      send('content_block_stop', { index: i++ });
    }
    send('message_delta', { delta: { stop_reason: next.stop ?? (next.tools ? 'tool_use' : 'end_turn'), stop_sequence: null }, usage });
    send('message_stop', {});
    res.end();
  });
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;
execFileSync('node', ['build.js', '--test'], { env: { ...process.env, API_BASE: base, OUT: process.env.PLAY ? path.resolve(process.env.PLAY, 'ext') : '' }, stdio: 'inherit' });

const ext = process.env.PLAY ? path.resolve(process.env.PLAY, 'ext') : path.resolve('.test-build');
const context = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'tutor-')), {
  channel: 'chromium', headless: true, viewport: { width: 1000, height: 760 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
await context.addInitScript(() => {
  window.spoken = [];
  Object.defineProperty(window, 'speechSynthesis', { value: { speak(u) { window.spoken.push(u.text); window.endSpeech = () => u.onend?.(); u.onstart?.(); if (!window.hold) setTimeout(() => u.onend?.(), 5); }, cancel() { window.cancelled = true; } } });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.rec = this; window.hearing = true; } abort() { window.hearing = false; } };
});
const problems = [];
const check = async (name, fn) => {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { problems.push(name); console.log(`FAIL ${name}\n     ${e.stack}`); }
};
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  const page = context.pages()[0];
  const errors = [];
  await page.goto(base);

  const opening = context.waitForEvent('page');
  await worker.evaluate((url) => chrome.windows.create({ url, width: 380, height: 760 }), `chrome-extension://${id}/panel.html`);
  const panel = await opening;
  await panel.setViewportSize({ width: 380, height: 760 });
  panel.on('pageerror', (e) => errors.push(e.message));
  panel.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await panel.waitForSelector('#talk');
  await worker.evaluate(async (base) => {
    const [tab] = (await chrome.tabs.query({})).filter((t) => t.url.startsWith(base));
    await chrome.storage.local.set({ apiKey: 'sk-ant-test-000000000000000000000' });
    await chrome.storage.session.set({ shared: { tabId: tab.id } });
  }, base);

  const idle = () => panel.waitForFunction(() => ['idle', 'listening'].includes(document.body.dataset.state) && document.querySelector('#log .you, #log .note'));
  const type = async (t) => { await panel.fill('#text', t); await panel.click('#form button'); await idle(); };
  const last = () => requests.at(-1);
  const shots = process.env.SHOTS;

  // Where the first graph really is, with the AI's reading 3 pixels off on purpose.
  const g = await page.locator('[data-graph="0"]').boundingBox();
  const at = (x, y) => [g.x + 202 + x * 18, g.y + 202 - y * 18];
  const graph = (reveal) => ['draw_graph', {
    equation: 'y = -2x + 3', reveal,
    x_marks: [{ px: at(-8, 0)[0] + 3, value: -8 }, { px: at(8, 0)[0] - 3, value: 8 }],
    y_marks: [{ px: at(0, 8)[1] + 3, value: 8 }, { px: at(0, -8)[1] - 3, value: -8 }],
    plot: { left: at(-10, 0)[0], right: at(10, 0)[0], top: at(0, 10)[1], bottom: at(0, -10)[1] },
  }];
  const ink = async ([x, y]) => {
    const buf = (await page.screenshot({ clip: { x: x - 2, y: y - 2, width: 4, height: 4 } })).toString('base64');
    return page.evaluate(async (b) => {
      const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))]));
      const ctx = new OffscreenCanvas(4, 4).getContext('2d');
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, 4, 4).data;
      return [d[20], d[21], d[22]];
    }, buf);
  };
  const isRed = ([r, gr, b]) => r > 170 && gr < 130 && b < 130;

  if (process.env.PLAY) { // see play.js
    const dir = path.resolve(process.env.PLAY);
    const shot = async (name) => {
      await page.screenshot({ path: `${dir}/${name}-page.png` });
      await panel.screenshot({ path: `${dir}/${name}-panel.png` });
    };
    writeFileSync(`${dir}/out.txt`, 'ready');
    for (const end = Date.now() + 25 * 60000; Date.now() < end; await new Promise((ok) => setTimeout(ok, 300))) {
      if (!existsSync(`${dir}/do.js`)) continue;
      const code = readFileSync(`${dir}/do.js`, 'utf8');
      rmSync(`${dir}/do.js`);
      if (code.trim() === 'quit') break;
      let out;
      try {
        const run = new (async () => {}).constructor('page', 'panel', 'context', 'plan', 'requests', 'shot', code);
        out = JSON.stringify(await run(page, panel, context, plan, requests, shot)) ?? 'done';
      } catch (e) { out = `ERROR ${e.message}`; }
      writeFileSync(`${dir}/out.txt`, `${out}\n${errors.join('\n')}`);
    }
    await context.close();
    process.exit(0);
  }

  await check('shows that the page is shared', () => panel.waitForSelector('#share.live', { timeout: 5000 }));
  if (shots) await panel.screenshot({ path: `${shots}/1-welcome.png` });

  await check('draws one step at a time, exactly on the grid, while talking', async () => {
    plan = [{ text: 'Start at the y-intercept.', tools: [graph('next'), graph('next')] }, { text: 'So we plot zero, three. Where does the slope take us next?' }];
    await type('help me graph this');
    const result = last().messages.at(-1).content;
    assert.match(result[1].content, /plot \(0, 3\)/);
    await page.waitForTimeout(400);
    assert.ok(isRed(await ink(at(0, 3))), 'point at (0, 3)');
    assert.ok(!isRed(await ink(at(4, -5))), 'line not drawn yet');
    const spoken = await panel.evaluate(() => window.spoken);
    assert.deepEqual(spoken, ['Start at the y-intercept.', 'So we plot zero, three.', 'Where does the slope take us next?']);
    if (shots) { await page.screenshot({ path: `${shots}/2-step.png` }); await panel.screenshot({ path: `${shots}/2-panel.png` }); }
  });

  await check('finishes the line through the right points', async () => {
    plan = [{ tools: [graph('all')] }, { text: 'There it is.' }];
    await type('show me the rest');
    await page.waitForTimeout(1000);
    for (const p of [[-3, 9], [4, -5], [6, -9]]) assert.ok(isRed(await ink(at(...p))), `line at ${p}`);
  });

  await check('marks follow the page when it scrolls', async () => {
    await page.evaluate(() => scrollBy(0, 100));
    await page.waitForTimeout(200);
    const [x, y] = at(4, -5);
    assert.ok(isRed(await ink([x, y - 100])));
    if (shots) await page.screenshot({ path: `${shots}/3-line.png` });
    await page.evaluate(() => scrollTo(0, 0));
  });

  await check('circles, arrows and written work land on the page', async () => {
    plan = [{ tools: [
      ['mark', { shape: 'circle', x1: 300, y1: 130, x2: 420, y2: 160, text: '' }],
      ['mark', { shape: 'arrow', x1: 700, y1: 300, x2: 600, y2: 250, text: '' }],
      ['mark', { shape: 'write', x1: 700, y1: 330, x2: 700, y2: 330, text: 'm = -2\nb = 3' }],
      ['mark', { shape: 'circle', x1: 300, y1: 130, x2: 9000, y2: 160, text: '' }],
    ] }, { text: 'See?' }];
    await type('where do I look');
    assert.deepEqual(last().messages.at(-1).content.map((c) => Boolean(c.is_error)), [false, false, false, true]);
    await page.waitForTimeout(1000);
    if (shots) await page.screenshot({ path: `${shots}/4-marks.png` });
  });

  await check('a bad equation goes back to the tutor as an error', async () => {
    const [name, input] = graph('all');
    plan = [{ tools: [[name, { ...input, equation: 'y = sin(x)' }]] }, { text: 'Let me say it instead.' }];
    await type('graph sine');
    assert.ok(last().messages.at(-1).content[0].is_error);
  });

  await check('hears a question, pauses listening while it talks, then listens again', async () => {
    await panel.click('#talk');
    await panel.waitForFunction(() => window.hearing);
    await panel.evaluate(() => { window.hold = true; });
    plan = [{ text: 'Good question.' }];
    await panel.evaluate(() => window.rec.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'why is it negative' }], { isFinal: true })] }));
    await panel.waitForSelector('[data-state="talking"]');
    assert.equal(await panel.evaluate(() => window.hearing), false);
    assert.match(last().messages.at(-1).content.at(-1).text, /why is it negative/);
    await panel.evaluate(() => { window.hold = false; window.endSpeech(); });
    await panel.waitForFunction(() => window.hearing && document.body.dataset.state === 'listening');
    await panel.click('#talk');
  });

  await check('can be interrupted, and remembers what it had said', async () => {
    plan = [{ text: 'Well, the thing about slope is', hang: true }];
    await panel.fill('#text', 'explain slope');
    await panel.click('#form button');
    await panel.waitForFunction(() => document.querySelector('#log').textContent.includes('about slope is'));
    await panel.click('#talk');
    await idle();
    plan = [{ text: 'Sure.' }];
    await type('wait, go back');
    assert.match(last().messages.at(-1).content.at(-1).text, /cut you off after you said: "Well, the thing/);
  });

  await check('recovers from a failed request without breaking the conversation', async () => {
    const before = last().messages.length;
    plan = [{ status: 401 }];
    await type('hello');
    assert.match(await panel.textContent('#log'), /key was not accepted/);
    plan = [{ text: 'Hi.' }];
    await type('hello again');
    assert.equal(last().messages.length, before + 2);
    plan = [{ text: 'Partly', stop: 'refusal' }];
    await type('x');
    assert.match(await panel.textContent('#log'), /can't help with that one/);
  });

  await check('grad level thinks harder and tells the tutor', async () => {
    await panel.selectOption('#level', 'grad');
    plan = [{ text: 'Apply Cauchy.' }];
    await type('prove it');
    assert.equal(last().output_config.effort, 'high');
    assert.match(last().messages.at(-1).content.at(-1).text, /level: graduate/);
    await type('go on');
    assert.doesNotMatch(last().messages.at(-1).content.at(-1).text, /level:/);
  });

  await check("the student's pen shows up in what the tutor sees", async () => {
    const images = () => JSON.stringify(last().messages.at(-1)).includes('"image"');
    await panel.click('#pen');
    await page.mouse.move(650, 400); await page.mouse.down(); await page.mouse.move(720, 460, { steps: 6 }); await page.mouse.up();
    await panel.click('#pen');
    await type('look at this');
    assert.ok(images());
    await type('and now');
    assert.ok(!images(), 'an unchanged page is not sent twice');
  });

  await check('tutor marks stay put with the pen on, a tap makes a dot, and Esc stops the pen', async () => {
    await page.evaluate(() => scrollTo(0, 0));
    await panel.click('#clear');
    await panel.click('#pen');
    plan = [{ tools: [graph('all')] }, { text: 'Look.' }];
    await type('draw it again');
    await page.mouse.click(at(-6, -6)[0], at(-6, -6)[1]);
    await page.waitForTimeout(900);
    await page.evaluate(() => scrollBy(0, 100));
    await page.waitForTimeout(200);
    for (const p of [[4, -5], [0, 3]]) assert.ok(isRed(await ink([at(...p)[0], at(...p)[1] - 100])), `mark at ${p}`);
    const [r, gr, b] = await ink([at(-6, -6)[0], at(-6, -6)[1] - 100]);
    assert.ok(b > r && r > gr, 'pen dot');
    await page.keyboard.press('Escape');
    await panel.waitForSelector('#pen[aria-pressed="false"]');
    await page.evaluate(() => scrollTo(0, 0));
  });

  await check('tutor text is never treated as HTML', async () => {
    plan = [{ text: '<img src=x onerror="window.bad=1"> **bold**' }];
    await type('hi');
    assert.equal(await panel.locator('#log img').count(), 0);
    assert.equal(await panel.evaluate(() => window.bad), undefined);
  });

  await check('watching stays silent for good work and ignores a still page', async () => {
    await panel.click('#watch');
    await page.waitForTimeout(8000);
    const n = requests.length;
    const bubbles = await panel.locator('#log .tutor').count();
    plan = [{ text: '(quiet)' }];
    await page.evaluate(() => scrollTo(0, 700));
    await page.locator('textarea').first().fill('v = sqrt(2 * 9.8 * 2.5) = 7 m/s');
    for (let i = 0; i < 40 && requests.length === n; i++) await page.waitForTimeout(500);
    assert.equal(requests.length, n + 1);
    await page.waitForTimeout(8000);
    assert.equal(requests.length, n + 1);
    assert.equal(await panel.locator('#log .tutor').count(), bubbles);
    await panel.click('#watch');
  });

  await check('a hard problem gets the most thinking, and a long calculation is resumed', async () => {
    await panel.check('#hard');
    plan = [{ text: 'Let me check.', stop: 'pause_turn' }, { text: 'It is 42.' }];
    await type('solve it');
    assert.equal(last().output_config.effort, 'xhigh');
    assert.equal(last().messages.at(-1).role, 'assistant');
    assert.match(await panel.locator('#log .tutor').last().textContent(), /42/);
    await panel.uncheck('#hard');
  });

  await check('drafts a question for the professor without reading it aloud', async () => {
    plan = [{ text: 'Here is a draft.\n```\nDear Professor,\n```' }];
    const n = await panel.locator('#log .you').count();
    await panel.click('#professor');
    await panel.waitForFunction((n) => document.querySelectorAll('#log .you').length > n, n);
    await idle();
    assert.equal(await panel.locator('#log pre').last().textContent(), 'Dear Professor,\n');
    assert.ok(!(await panel.evaluate(() => window.spoken)).some((s) => s.includes('Dear')));
  });

  await check('the pet walks by itself, and stands still while watched or used', async () => {
    await page.mouse.move(10, 10);
    const tab = () => worker.evaluate(async () => (await chrome.storage.session.get('shared')).shared.tabId);
    const where = async () => worker.evaluate(async (id) => (await chrome.tabs.sendMessage(id, { type: 'where' })).covered[0].x, await tab());
    const first = await where();
    let moved = false;
    for (let i = 0; i < 60 && !moved; i++) { await page.waitForTimeout(400); moved = Math.abs((await where()) - first) > 20; }
    assert.ok(moved);
    await worker.evaluate(async (id) => chrome.tabs.sendMessage(id, { type: 'buddy', state: 'idle', look: { moves: false }, spot: { x: 0.94, y: 0.86 } }), await tab());
    const still = await where();
    await page.waitForTimeout(1500);
    assert.equal(await where(), still);
  });

  await check('the buddy can be dragged, clicked and restyled', async () => {
    await page.evaluate(() => scrollTo(0, 0));
    const spot = () => worker.evaluate(async () => (await chrome.storage.local.get('spot')).spot);
    await page.mouse.move(940, 654); await page.mouse.down(); await page.mouse.move(700, 500, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(200);
    const s = await spot();
    assert.ok(Math.abs(s.x - 0.7) < 0.02 && Math.abs(s.y - 0.66) < 0.02, JSON.stringify(s));
    assert.notEqual(await panel.evaluate(() => document.body.dataset.state), 'listening');
    await page.mouse.click(s.x * 1000, s.y * 760);
    await panel.waitForSelector('[data-state="listening"]');
    await page.mouse.click(s.x * 1000, s.y * 760);
    await panel.waitForSelector('[data-state="idle"]');
    const made = context.waitForEvent('page');
    await panel.click('#settings');
    const o = await made;
    o.on('pageerror', (e) => errors.push(e.message));
    o.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await o.click('#characters button:has-text("axolotl")');
    await o.uncheck('#moves');
    await o.selectOption('#vision', 'safe');
    await o.click('[data-color="#f2a7c3"]');
    await o.selectOption('#theme', 'dark');
    await panel.waitForSelector('html[data-theme="dark"]');
    if (shots) await o.screenshot({ path: `${shots}/7-settings.png`, fullPage: true });
    await o.close();
    await page.bringToFront();
    await panel.evaluate(() => { window.hold = true; });
    plan = [{ text: 'Nice, you found the slope!' }];
    await panel.fill('#text', 'I got it');
    await panel.click('#form button');
    await panel.waitForSelector('[data-state="talking"]');
    await page.waitForTimeout(400);
    if (shots) { await page.screenshot({ path: `${shots}/8-buddy.png` }); await panel.screenshot({ path: `${shots}/8-panel.png` }); }
    await panel.evaluate(() => { window.hold = false; window.endSpeech(); });
    await idle();
  });

  await check('modes reach the tutor', async () => {
    await panel.selectOption('#mode', 'test');
    await type('quiz me');
    assert.match(last().messages.at(-1).content.at(-1).text, /Mode: Practice test/);
  });

  await check('saves a note with a picture of the drawing, and prints it', async () => {
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(300);
    plan = [{ tools: [graph('all'), ['save_note', {
      title: 'Graphing a line <b>', subject: 'Algebra', idea: 'Start at b, then use the slope.', steps: ['Plot (0, 3).', 'Down 2, right 1 to (1, 1).'], struggle: 'sign of the slope',
      picture: { left: g.x, top: g.y - 60, right: g.x + g.width, bottom: g.y + g.height },
    }]] }, { text: 'Saved.' }];
    await type('done');
    const made = context.waitForEvent('page');
    await panel.click('#notebook');
    const book = await made;
    book.on('pageerror', (e) => errors.push(e.message));
    await book.waitForSelector('article img');
    assert.equal(await book.textContent('article h2'), 'Graphing a line <b>');
    assert.equal(await book.locator('article li').count(), 2);
    assert.ok(await book.evaluate(() => document.querySelector('article img').naturalWidth) > 300);
    await book.emulateMedia({ media: 'print' });
    assert.ok(!(await book.isVisible('#print')));
    if (shots) await book.screenshot({ path: `${shots}/5-print.png` });
    await book.close();
    await page.bringToFront();
  });

  await check('a new session remembers what was hard', async () => {
    await panel.reload();
    await panel.waitForSelector('#talk');
    await type('hi again');
    assert.match(last().messages[0].content.at(-1).text, /struggled with: Graphing a line <b>: sign of the slope/);
  });

  const ramp = [
    { shape: 'wedge', at: [-4, 0, -1.5], to: [4, 4, 1.5], radius: 0, turn: 0, color: 'grey', see_through: false, label: '' },
    { shape: 'box', at: [-0.9, 2.1, -0.9], to: [0.9, 3.5, 0.9], radius: 0, turn: -26.6, color: 'blue', see_through: false, label: '2 kg' },
    { shape: 'arrow', at: [0, 2.8, 0], to: [0, -0.8, 0], radius: 0.07, turn: 0, color: 'red', see_through: false, label: 'mg' },
    { shape: 'arrow', at: [0, 2.8, 0], to: [1.4, 5.6, 0], radius: 0.07, turn: 0, color: 'green', see_through: false, label: 'N' },
    { shape: 'sphere', at: [0, 0], to: [0, 0], radius: 1, turn: 0, color: 'red', see_through: false, label: 'bad part' },
  ];

  await check('shows a 3D model in the chat and links what it found', async () => {
    plan = [{ tools: [['show_model', { title: 'Forces on the block', parts: ramp }], ['show_model', { title: 'x', parts: [] }]] }, { text: 'Spin it around.', cite: { type: 'web_search_result_location', url: 'https://example.org/ramp', title: 'Ramp model', encrypted_index: 'x', cited_text: 'x' } }];
    await type('show me the forces');
    const r = last().messages.at(-1).content;
    assert.match(r[0].content, /4 of 5 parts/);
    assert.ok(r[1].is_error);
    assert.equal(await panel.locator('#log canvas.model').count(), 1);
    assert.match(await panel.locator('#log .tutor').nth(-2).textContent(), /^Spin it around/);
    assert.equal(await panel.locator('#log .links a').getAttribute('href'), 'https://example.org/ramp');
    if (shots) await panel.screenshot({ path: `${shots}/9-model.png` });
  });

  await check('lessons: click through, quiz, watch, save, search and talk', async () => {
    const made = context.waitForEvent('page');
    await panel.click('#lessons');
    const v = await made;
    await v.setViewportSize({ width: 1000, height: 760 });
    v.on('pageerror', (e) => errors.push(e.message));
    v.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    const scene = { lines: [], graph_equation: '', graph_range: 10, model: [], question: '', choices: [], correct: 0, why: '' };
    plan = [{ text: JSON.stringify({ title: 'Blocks on ramps', scenes: [
      { ...scene, title: 'Three forces', narration: 'Gravity pulls straight down, and the ramp pushes back at a right angle.', lines: ['Along the ramp: mg sin θ'], model: ramp, question: 'Which way does N point?', choices: ['Straight up', 'Away from the ramp'], correct: 1, why: 'It is at a right angle to the surface.' },
      { ...scene, title: 'Falling height', narration: 'Height against time is a parabola.', lines: ['y = 9 − x²'], graph_equation: 'y = 9 - x^2' },
      { ...scene, title: 'Recap', narration: 'Split gravity into two parts.', graph_equation: 'y = tan(x)' },
    ] }) }];
    await v.fill('#topic', 'ramps');
    await v.click('#make');
    await v.waitForSelector('#card canvas.model');
    await v.click('text=Straight up');
    assert.match(await v.textContent('fieldset [role=status]'), /Not quite/);
    await v.click('text=Away from the ramp');
    assert.match(await v.textContent('fieldset [role=status]'), /right angle/);
    const before = await v.locator('#card canvas').screenshot();
    const box = await v.locator('#card canvas').boundingBox();
    await v.mouse.move(box.x + 100, box.y + 100); await v.mouse.down(); await v.mouse.move(box.x + 220, box.y + 120, { steps: 4 }); await v.mouse.up();
    assert.ok(!before.equals(await v.locator('#card canvas').screenshot()), 'the model turns');
    if (shots) await v.screenshot({ path: `${shots}/6-lesson.png` });
    await v.click('#next');
    await v.waitForSelector('#card canvas:not(.model)');
    if (shots) await v.screenshot({ path: `${shots}/6-graph.png` });

    plan = [{ search: [{ type: 'web_search_result', url: 'https://sketchfab.com/a', title: 'Real ramp', encrypted_content: 'x', page_age: null }, { type: 'web_search_result', url: 'https://other.org/b', title: 'Other', encrypted_content: 'x', page_age: null }], text: 'https://sketchfab.com/a\nhttps://made-up.example/c' }];
    await v.click('#find');
    await v.waitForSelector('#found a');
    assert.deepEqual(await v.locator('#found a').evaluateAll((a) => a.map((x) => x.href)), ['https://sketchfab.com/a']);

    await v.click('#watch-tab');
    await v.click('#play');
    await v.waitForTimeout(1500);
    if (shots) await v.screenshot({ path: `${shots}/6-watch.png` });
    await v.waitForSelector('#play:not([disabled])', { timeout: 40000 });
    assert.equal((await v.evaluate(() => window.spoken)).length, 3);
    const got = v.waitForEvent('download', { timeout: 60000 });
    await v.click('#save');
    assert.ok(readFileSync(await (await got).path()).length > 20000);

    const sharedFile = v.waitForEvent('download');
    await v.click('#share');
    const copy = readFileSync(await (await sharedFile).path());
    await v.setInputFiles('#import', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"scenes":[{}]}') });
    await v.waitForFunction(() => document.querySelector('#status').textContent.includes("isn't a Tutti lesson"));
    await v.setInputFiles('#import', { name: 'a.tutti.json', mimeType: 'application/json', buffer: copy });
    await v.waitForFunction(() => document.querySelectorAll('#saved option').length === 3);
    await v.reload();
    await v.selectOption('#saved', '0');
    await v.waitForSelector('#card canvas.model');
    const n = requests.length;
    await v.click('#talk-tab');
    for (let i = 0; i < 30 && requests.length === n; i++) await v.waitForTimeout(200);
    assert.match(last().messages.at(-1).content.at(-1).text, /talking it through with me: Blocks on ramps/);
    await v.close();
    await page.bringToFront();
  });

  await check('reads uploaded class notes once, and refuses other files', async () => {
    const made = context.waitForEvent('page');
    await panel.click('#notebook');
    const book = await made;
    await book.setInputFiles('#upload', [
      { name: 'week3.txt', mimeType: 'text/plain', buffer: Buffer.from('Always use g = 10.') },
      { name: 'board.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') },
      { name: 'app.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('MZ') },
    ]);
    await book.waitForFunction(() => document.querySelector('#upload-status').textContent.includes('app.exe'));
    assert.equal(await book.locator('#files li').count(), 2);
    await book.close();
    await page.bringToFront();
    await type('use my notes');
    const docs = last().messages.at(-1).content.filter((b) => b.type === 'document');
    assert.deepEqual(docs.map((d) => d.source.type), ['text', 'base64']);
    assert.equal(docs[0].source.data, 'Always use g = 10.');
    await type('next');
    assert.equal(last().messages.at(-1).content.filter((b) => b.type === 'document').length, 0);
  });

  await check('a mock exam runs on a clock and is graded when time is up', async () => {
    await panel.selectOption('#mode', 'exam');
    await panel.fill('#minutes', '1');
    await panel.click('#exam-go');
    await idle();
    assert.match(last().messages.at(-1).content.at(-1).text, /Mode: Exam prep[^]*1-minute mock exam/);
    assert.match(await panel.textContent('#clock'), /^(1:00|0:5\d)$/);
    assert.ok(await panel.locator('#mode').isDisabled());
    await panel.fill('#text', 'half an answer');
    await panel.evaluate(() => { const now = Date.now; Date.now = () => now() + 61000; });
    await panel.waitForFunction(() => document.querySelector('#log').textContent.includes("Time's up"));
    await idle();
    assert.equal(await panel.textContent('#clock'), '');
    assert.match(last().messages.at(-1).content.at(-1).text, /not finished: half an answer/);
    assert.ok(await panel.locator('#mode').isEnabled());
    plan = [{ status: 400 }];
    await panel.click('#exam-go');
    await idle();
    await panel.waitForFunction(() => document.querySelector('#exam-go').textContent === 'Start' && !document.querySelector('#exam-go').disabled);
    assert.equal(await panel.textContent('#clock'), '');
  });

  await check('language and school mode reach the tutor and the voice', async () => {
    await worker.evaluate(() => chrome.storage.local.set({ mode: 'work', language: 'es-US', school: true }));
    await panel.reload();
    await panel.waitForFunction(() => document.querySelector('#mode [value=answer]').disabled);
    await type('hola');
    assert.match(last().messages.at(-1).content.at(-1).text, /Language: Spanish. School mode: on/);
    await panel.click('#talk');
    await panel.waitForFunction(() => window.hearing);
    assert.equal(await panel.evaluate(() => window.rec.lang), 'es-US');
    await panel.click('#talk');
  });

  await check('works without a shared page, and says so', async () => {
    await worker.evaluate(() => chrome.storage.session.set({ shared: { tabId: 999999 } }));
    await panel.waitForSelector('#share:not(.live)');
    await type('what is entropy');
    assert.match(last().messages.at(-1).content.at(-1).text, /can't see the student's page/);
  });

  await check('web pages cannot reach the key, and the panel logged no errors', async () => {
    assert.equal(await page.evaluate(() => typeof window.chrome?.storage), 'undefined');
    assert.deepEqual(errors.filter((e) => !/status of 40[01]/.test(e)), []);
  });
} finally {
  await context.close();
  server.closeAllConnections();
  server.close();
}
console.log(problems.length ? `\n${problems.length} failed` : '\nAll passed');
process.exit(problems.length ? 1 : 0);
