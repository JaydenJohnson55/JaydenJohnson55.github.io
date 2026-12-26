// Copy the email address. If the browser refuses, the mailto link beside it still works.
const b = document.getElementById('copy');
b?.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; } catch { b.textContent = 'Press the address to email me'; }
  setTimeout(() => { b.textContent = 'Copy email'; }, 2200);
});
