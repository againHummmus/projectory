import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

// Entries follow electron-vite defaults:
// src/main/index.ts, src/preload/index.ts, src/renderer/index.html
export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react()],
    // Fonts must stay files: the CSP does not allow data: fonts.
    build: { minify: true, assetsInlineLimit: 0 },
  },
});
