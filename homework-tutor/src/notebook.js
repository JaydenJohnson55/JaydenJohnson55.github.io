import { applyLook } from './look.js';
import { addFile, allFiles, allNotes, removeFile, removeNote } from './notes.js';

const $ = (id) => document.getElementById(id);
const make = (tag, text, parent, cls) => {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  parent?.append(e);
  return e;
};

const skip = new Set(); // notes unticked for printing
const key = (n) => n.subject.trim().toLowerCase();

async function show() {
  const notes = (await allNotes()).sort((a, b) => key(a).localeCompare(key(b)) || b.at - a.at);
  const subject = $('subject').value;
  const subjects = new Map(notes.map((n) => [key(n), n.subject]));
  $('subject').replaceChildren(new Option('All subjects', ''), ...[...subjects].map(([k, name]) => new Option(name, k)));
  $('subject').value = subjects.has(subject) ? subject : '';
  $('notes').replaceChildren();
  $('empty').hidden = notes.length > 0;
  const shown = notes.filter((n) => !$('subject').value || key(n) === $('subject').value);
  const canPrint = () => { $('print').disabled = shown.every((n) => skip.has(n.id)); };
  canPrint();
  for (const n of shown) {
    const card = make('article', '', $('notes'));
    card.classList.toggle('skip', skip.has(n.id));
    const head = make('div', '', card, 'head');
    make('h2', n.title, head);
    const pick = make('label', '', head, 'pick');
    const box = make('input', '', pick);
    box.type = 'checkbox';
    box.checked = !skip.has(n.id);
    box.onchange = () => {
      if (box.checked) skip.delete(n.id); else skip.add(n.id);
      card.classList.toggle('skip', !box.checked);
      canPrint();
    };
    pick.append(' Print');
    const when = make('p', subjects.get(key(n)), card, 'when');
    make('span', `, ${new Date(n.at).toLocaleDateString()}`, when);
    make('p', n.idea, card);
    if (n.picture) {
      const img = make('img', '', card);
      img.src = n.picture;
      img.alt = `Picture of the work for ${n.title}`;
    }
    const ol = make('ol', '', card);
    for (const s of n.steps) make('li', s, ol);
    if (n.struggle) make('p', `Watch out: ${n.struggle}`, card, 'watch');
    const del = make('button', 'Delete', card, 'delete');
    del.onclick = async () => {
      if (!confirm(`Delete "${n.title}"?`)) return;
      await removeNote(n.id);
      show();
    };
  }
}
addEventListener('focus', show); // pick up notes saved since
new BroadcastChannel('notebook').onmessage = show;
async function showFiles() {
  $('files').replaceChildren();
  for (const f of await allFiles()) {
    const li = make('li', `${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB) `, $('files'));
    const del = make('button', 'Remove', li, 'delete');
    del.setAttribute('aria-label', `Remove ${f.name}`);
    del.onclick = async () => { await removeFile(f.id); showFiles(); };
  }
}
$('upload').onchange = async () => {
  const problems = [];
  for (const f of $('upload').files) await addFile(f).catch((e) => problems.push(e.message));
  $('upload').value = '';
  $('upload-status').textContent = problems.join(' ') || 'Added. Tutti reads them the next time you talk.';
  showFiles();
};
showFiles();
$('subject').onchange = show;
$('print').onclick = () => print();
show();
applyLook();
