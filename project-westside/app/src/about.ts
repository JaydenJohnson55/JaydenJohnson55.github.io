/** Fills the public report from the same JSON the test tools write, so the page cannot drift from the results. */
const $ = (s: string) => document.querySelector(s) as HTMLElement;
const table = (el: HTMLElement, head: string[], rows: (string | number)[][]) => { const t = document.createElement('table'), h = t.createTHead().insertRow(); for (const c of head) { const e = document.createElement('th'); e.textContent = c; h.append(e); } const b = t.createTBody(); for (const r of rows) { const tr = b.insertRow(); for (const c of r) tr.insertCell().textContent = String(c); } el.replaceChildren(t); };
fetch(new URL('data/report.json', document.baseURI)).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then(R => {
  document.querySelectorAll<HTMLElement>('[data-r]').forEach(e => e.textContent = R.text[e.dataset.r!] ?? ''); table($('#acc'), ['Check', 'Result', 'Sample'], R.accuracy); table($('#qa'), ['Test', 'Passed', 'Notes'], R.qa);
}).catch(() => { for (const s of ['#acc', '#qa']) $(s).innerHTML = '<p>The results file could not load. Reload the page to try again.</p>'; });
