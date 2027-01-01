// The notebook: saved on this computer only, in the extension's own database.
function open() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('notebook', 1);
    r.onupgradeneeded = () => {
      for (const s of ['notes', 'files']) r.result.createObjectStore(s, { keyPath: 'id', autoIncrement: true });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function run(mode, work, store = 'notes') {
  const db = await open();
  try {
    return await new Promise((ok, fail) => {
      const t = db.transaction(store, mode);
      const r = work(t.objectStore(store));
      t.oncomplete = () => ok(r.result);
      t.onerror = () => fail(t.error);
      t.onabort = () => fail(t.error ?? new Error('The note could not be saved.'));
    });
  } finally {
    db.close();
  }
}
export async function addNote(note) {
  await run('readwrite', (s) => s.add({ ...note, at: Date.now() }));
  const open = new BroadcastChannel('notebook'); // tell an open Notebook page
  open.postMessage('added');
  open.close();
}
export const allNotes = async () => (await run('readonly', (s) => s.getAll())).reverse();
export const removeNote = (id) => run('readwrite', (s) => s.delete(id));

/** What the tutor is reminded of at the start of a session. */
export function memoryOf(notes) {
  const hard = notes.filter((n) => n.struggle).slice(0, 12);
  return hard.length ? `[From the student's notebook, newest first. They have struggled with: ${hard.map((n) => `${n.title}: ${n.struggle}`).join('; ').slice(0, 2500)}]` : '';
}

// Class notes the student uploads, so the tutor can follow their professor.
const MAX_TOTAL = 12 * 1024 * 1024; // what fits in a request with room for the conversation
const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain', md: 'text/plain' };

export const allFiles = () => run('readonly', (s) => s.getAll(), 'files');
export const removeFile = (id) => run('readwrite', (s) => s.delete(id), 'files');
export async function addFile(file) {
  const type = TYPES[file.name.split('.').pop().toLowerCase()];
  if (!type) throw new Error(`${file.name}: use a PDF, a picture (PNG, JPG, WebP) or a text file.`);
  const files = await allFiles();
  const old = files.find((f) => f.name === file.name); // the same name replaces it
  const used = files.reduce((n, f) => n + (f === old ? 0 : f.size), 0);
  if (used + file.size > MAX_TOTAL) throw new Error(`${file.name} doesn't fit. Class notes can be 12 MB in total, so remove one or upload a smaller file.`);
  const data = type === 'text/plain' ? await file.text() : await new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(file);
  });
  if (old) await removeFile(old.id);
  await run('readwrite', (s) => s.add({ name: file.name, size: file.size, type, data }), 'files');
}

/** Class notes in the form the AI reads. */
export function filesAsContent(files) {
  return files.flatMap((f) => [
    { type: 'text', text: `[The student's class notes: "${f.name}"]` },
    f.type.startsWith('image/')
      ? { type: 'image', source: { type: 'base64', media_type: f.type, data: f.data } }
      : { type: 'document', title: f.name, source: f.type === 'application/pdf' ? { type: 'base64', media_type: f.type, data: f.data } : { type: 'text', media_type: 'text/plain', data: f.data || ' ' } },
  ]);
}
