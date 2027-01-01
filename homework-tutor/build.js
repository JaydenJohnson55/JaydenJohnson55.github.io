// Bundles src/ into extension/. With --test it writes a copy to .test-build/
// that talks to a fake AI server and may run without a toolbar click.
import { build } from 'esbuild';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const test = process.argv.includes('--test');
const out = test ? process.env.OUT || '.test-build' : 'extension';
if (test) {
  rmSync(out, { recursive: true, force: true });
  cpSync('extension', out, { recursive: true });
  const m = JSON.parse(readFileSync(`${out}/manifest.json`));
  m.host_permissions = ['<all_urls>'];
  delete m.optional_host_permissions;
  writeFileSync(`${out}/manifest.json`, JSON.stringify(m).replace('connect-src https://api.anthropic.com', `connect-src ${process.env.API_BASE}`));
}
await build({
  entryPoints: ['src/background.js', 'src/board.js', 'src/panel.js', 'src/options.js', 'src/notebook.js', 'src/lesson.js'],
  outdir: out,
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  minify: !test,
  legalComments: 'none',
  define: { API_BASE: JSON.stringify(test ? process.env.API_BASE : 'https://api.anthropic.com') },
});
