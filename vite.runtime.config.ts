import { defineConfig } from 'vite';
import { resolve } from 'node:path';

/**
 * public/runtime/luna-auth.js: the sign-in runtime of published pages. The
 * studio serves it to its previews (/runtime/luna-auth.js) and puts it in
 * static exports; luna-pages serves a copy (`npm run sync:pages`). Built
 * before the app and the server, which carry it.
 */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'public/runtime',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2019',
    lib: { entry: resolve(__dirname, 'src/runtime/index.ts'), name: 'LunaAuthRuntime', formats: ['iife'], fileName: () => 'luna-auth.js' },
  },
});
