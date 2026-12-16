import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works at https://<owner>.github.io/<repo>/ and inside Capacitor.
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
});
