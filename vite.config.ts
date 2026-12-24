import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { studioPlugin } from './src/server/studio';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8'));

const mcpEnv = (v?: string) => (!v || v === '0' ? null : /^\d+$/.test(v) && v !== '1' ? { port: Number(v) } : true);

/**
 * `npm run dev`: the studio with hot reload, the API in the dev server.
 * `npm run build:app`: the app into dist/app (the CLI serves it).
 * The site folder in dev: STUDIO_DIR (default ./site); STUDIO_MCP=1 (the site's own port) or a port connects the editor to luna-studio-mcp.
 */
export default defineConfig(({ command }) => ({
  publicDir: 'public',
  // The version in the app's footer.
  define: { __STUDIO_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: 'dist/app', emptyOutDir: true },
  server: { port: 5174, host: '127.0.0.1' },
  plugins:
    command === 'serve'
      ? [studioPlugin({ dir: process.env.STUDIO_DIR || 'site', dashboard: process.env.STUDIO_DASHBOARD, mcp: mcpEnv(process.env.STUDIO_MCP) })]
      : [],
}));
