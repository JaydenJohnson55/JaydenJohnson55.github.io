import { defineConfig } from 'vite';
// Built files are committed to /westside so GitHub Pages can serve them without a build step.
export default defineConfig({ base: './', build: { outDir: '../../westside', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1200, rollupOptions: { input: { main: 'index.html', about: 'about.html' } } }, worker: { format: 'es' } });
