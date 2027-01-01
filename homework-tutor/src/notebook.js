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

async function show() {
  const notes = await allNotes();
  const subject = $('subject').value;
  const subjects = [...new Set(notes.map((n) => n.subject))].sort();
  $('subject').replaceChildren(new Option('All subjects', ''), ...subjects.map((s) => new Option(s, s)));
  $('subject').value = subjects.includes(subject) ? subject : '';
  $('notes').replaceChildren();
  $('empty').hidden = notes.length > 0;
  for (const n of notes.filter((n) => !$('subject').value || n.subject === $('subject').value)) {
    const card = make('article', '', $('notes'));
    const head = make('div', '', card, 'head');
    make('h2', n.title, head);
    const pick = make('label', '', head, 'pick');
    const box = make('input', '', pick);
    box.type = 'checkbox';
    box.checked = true;
    box.onchange = () => card.classList.toggle('skip', !box.checked);
    pick.append(' Print');
    make('p', `${n.subject}, ${new Date(n.at).toLocaleDateString()}`, card, 'when');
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
