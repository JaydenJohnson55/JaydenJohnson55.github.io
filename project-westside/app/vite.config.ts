import { defineConfig } from 'vite';
// Built files are committed to /westside so GitHub Pages can serve them without a build step.
const CSP = "default-src 'none'; script-src 'self'; worker-src 'self' blob:; connect-src 'self' https://api.weather.gov; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'";
/** Production pages may only load their own files and ask the weather service. GitHub Pages cannot set headers, so this is a meta tag. */
const policy = { name: 'csp', apply: 'build' as const, transformIndexHtml: { order: 'post' as const, handler: (h: string) => h.replace('<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="${CSP}">\n<meta name="referrer" content="strict-origin-when-cross-origin">`) } };
export default defineConfig({ base: './', plugins: [policy], build: { outDir: '../../westside', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200, rollupOptions: { input: { main: 'index.html', about: 'about.html' } } }, worker: { format: 'es' } });
