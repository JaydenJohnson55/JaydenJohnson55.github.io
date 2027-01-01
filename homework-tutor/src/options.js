import { LANGUAGES } from './voice.js';
import { applyLook, BUDDY_CSS, drawBuddy, CHARACTERS, DEFAULTS } from './look.js';

const $ = (id) => document.getElementById(id);

chrome.storage.local.get('apiKey').then(({ apiKey }) => {
  if (apiKey) $('key-status').textContent = `A key ending in ${apiKey.slice(-4)} is saved on this computer.`;
});
$('key-form').onsubmit = async (e) => {
  e.preventDefault();
  const apiKey = $('key').value.trim();
  if (!/^sk-ant-\S{20,}$/.test(apiKey)) {
    $('key-status').textContent = 'That doesn\u2019t look like an Anthropic key. It should start with sk-ant-.';
    return;
  }
  await chrome.storage.local.set({ apiKey });
  $('key').value = '';
  $('key-status').textContent = 'Saved on this computer.';
};
$('remove').onclick = async () => {
  await chrome.storage.local.remove('apiKey');
  $('key-status').textContent = 'Key removed.';
};
$('mic').onclick = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    for (const t of stream.getTracks()) t.stop();
    $('mic-status').textContent = 'Your microphone is ready. Go back and press Talk.';
  } catch {
    $('mic-status').textContent = 'Chrome blocked the microphone. Click the icon at the left of the address bar and allow it.';
  }
};

// ---------- looks ----------
applyLook().then((look) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(BUDDY_CSS);
  document.adoptedStyleSheets = [sheet];
  const save = () => chrome.storage.local.set({ look });
  const draw = () => {
    $('characters').replaceChildren(...CHARACTERS.map((character) => {
      const b = document.createElement('button');
      drawBuddy(b, { ...look, character });
      b.setAttribute('aria-label', character);
      b.setAttribute('aria-pressed', character === look.character);
      b.onclick = () => { look.character = character; save(); draw(); };
      return b;
    }));
  };
  for (const id of ['name', 'color', 'size', 'theme']) {
    $(id).value = look[id];
    $(id).oninput = () => { look[id] = $(id).value.trim() || DEFAULTS[id]; save(); draw(); };
  }
  $('readable').checked = look.readable;
  $('readable').onchange = () => { look.readable = $('readable').checked; save(); };
  for (const b of document.querySelectorAll('[data-color]')) {
    b.style.background = b.dataset.color;
    b.onclick = () => { look.color = $('color').value = b.dataset.color; save(); draw(); };
  }
  draw();
});

chrome.storage.local.get('everyPage').then(({ everyPage }) => { $('every').checked = Boolean(everyPage); });
$('every').onchange = async () => {
  const on = $('every').checked && (await chrome.permissions.request({ origins: ['<all_urls>'] }));
  $('every').checked = on;
  await chrome.storage.local.set({ everyPage: on });
  if (!on) await chrome.permissions.remove({ origins: ['<all_urls>'] }).catch(() => {});
};

$('language').replaceChildren(...Object.entries(LANGUAGES).map(([code, name]) => new Option(name, code)));
chrome.storage.local.get(['language', 'school']).then(({ language, school }) => {
  $('language').value = LANGUAGES[language] ? language : 'en-US';
  $('school').checked = school === true;
});
$('language').onchange = () => chrome.storage.local.set({ language: $('language').value });
$('school').onchange = () => chrome.storage.local.set({ school: $('school').checked });
