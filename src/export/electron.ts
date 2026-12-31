/**
 * The desktop app (Electron) around an exported app — React, Vue, Angular
 * or Svelte. The app stays what it is (its pages rendered by its own
 * server); Electron adds:
 *
 * - the main process (`electron/main.mjs`): starts the app's built server
 *   on this machine only (127.0.0.1, `utilityProcess`), opens it in a window;
 * - an offline cache of the content (`electron/lunaCache.mjs`): the server
 *   reaches luna-pages through it; what Luna answered is kept on disk and
 *   answered again when Luna cannot be reached;
 * - deep links (`<scheme>://about` opens /about; one instance of the app);
 * - the menu, the tray, the window's size and place remembered, links to
 *   other sites in the system browser;
 * - installers (electron-builder: NSIS, dmg, AppImage) and updates
 *   (electron-updater, when the build names where updates are published);
 * - a test of the desktop app (Playwright drives Electron).
 *
 * `electron/` is the developer's (written once, like `server/`).
 */
import { deflateSync } from 'node:zlib';
import type { ExportResult, ProjectOptions } from './model';

export const ELECTRON_VERSIONS = {
  electron: '^45.8.3',
  'electron-builder': '^26.18.0',
  'electron-updater': '^6.8.11',
};

export type DesktopTarget = 'react' | 'vue' | 'angular' | 'svelte';

export interface DesktopOptions {
  target: DesktopTarget;
  project: ProjectOptions;
  /** Only the desktop app (Export → Desktop app): the web-only parts are left out. */
  only?: boolean;
}

/** The built server each target starts with `node <entry>` (it reads PORT, HOST, LUNA_PAGES_URL, LUNA_KEY). */
const SERVER_ENTRY = (t: DesktopTarget, name: string) =>
  t === 'svelte' ? 'build/index.js' : t === 'angular' ? `dist/${name}/server/server.mjs` : 'dist/server/node.js';
const BUILD_FILES = (t: DesktopTarget) => (t === 'svelte' ? ['build/**/*'] : ['dist/**/*']);

/** A URL scheme from the package's name: letters first, then letters, digits, + - . */
export const schemeOf = (name: string) => {
  const s = name.toLowerCase().replace(/[^a-z0-9+.-]+/g, '');
  return /^[a-z]/.test(s) ? s : 'luna' + s;
};

/** A preferred port from the name (the window's origin stays the same between launches: its storage too). */
const portOf = (name: string) => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 41000 + (h % 8000);
};

const MAIN = (o: { entry: string; scheme: string; port: number; title: string }) => `// @ts-check
/**
 * The desktop app's main process: the app's own server on this machine
 * (127.0.0.1), a window on it, the content cache, deep links, the menu, the
 * tray, updates. The pages are the app's (src/); this file is the shell.
 */
import { app, BrowserWindow, Menu, Tray, nativeImage, net, shell, utilityProcess } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startLunaCache } from './lunaCache.mjs';
import { loadWindowState, trackWindowState } from './windowState.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
/** The built server (npm run build). */
const SERVER_ENTRY = path.join(root, ${JSON.stringify(o.entry)});
/** Deep links: ${o.scheme}://about opens /about. */
const SCHEME = ${JSON.stringify(o.scheme)};
/** The port tried first, so the window's origin (and its storage) stays the same between launches. */
const PREFERRED_PORT = ${o.port};
const TITLE = ${JSON.stringify(o.title)};

// A test or a second copy of the app can keep its data elsewhere.
if (process.env.LUNA_USER_DATA) app.setPath('userData', process.env.LUNA_USER_DATA);

/** luna-pages and the project's key: electron/luna.config.json, the environment over it. */
function lunaConfig() {
  let file = {};
  try {
    file = JSON.parse(readFileSync(path.join(here, 'luna.config.json'), 'utf8'));
  } catch {}
  return {
    pagesUrl: process.env.LUNA_PAGES_URL || file.pagesUrl || 'http://localhost:8080',
    key: process.env.LUNA_KEY || file.key || '',
  };
}

/** A free port on 127.0.0.1: the preferred one if it is free. */
function freePort(preferred) {
  const tryPort = (port) =>
    new Promise((resolve) => {
      const s = createServer();
      s.once('error', () => resolve(0));
      s.listen(port, '127.0.0.1', () => {
        const p = /** @type {import('node:net').AddressInfo} */ (s.address()).port;
        s.close(() => resolve(p));
      });
    });
  return tryPort(preferred).then((p) => p || tryPort(0));
}

/** Waits until the server answers. */
async function ready(url, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const res = await net.fetch(url, { method: 'HEAD' });
      if (res.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('the app server did not start: ' + url);
}

/** The app's address for a deep link (${o.scheme}://about/team → /about/team). */
function pathOfLink(link) {
  try {
    const u = new URL(link);
    if (u.protocol !== SCHEME + ':') return null;
    const p = ((u.host ? '/' + u.host : '') + u.pathname).replace(/\\/{2,}/g, '/');
    return (p === '' ? '/' : p) + u.search + u.hash;
  } catch {
    return null;
  }
}
const linkIn = (argv) => argv.find((a) => a.startsWith(SCHEME + ':'));

let win = null;
let tray = null;
let base = '';
let server = null;
let pendingPath = linkIn(process.argv) ? pathOfLink(linkIn(process.argv)) : null;

// One instance: a deep link opened while the app runs goes to its window.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  const link = linkIn(argv);
  if (link) open(pathOfLink(link));
  else show();
});
app.on('open-url', (e, url) => {
  e.preventDefault();
  open(pathOfLink(url));
});
if (process.defaultApp) app.setAsDefaultProtocolClient(SCHEME, process.execPath, [path.resolve(process.argv[1] || '.')]);
else app.setAsDefaultProtocolClient(SCHEME);

function show() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function open(p) {
  if (!p) return show();
  if (!win || !base) return void (pendingPath = p);
  win.loadURL(base + p);
  show();
}

function icon() {
  const file = path.join(here, 'icon.png');
  return existsSync(file) ? nativeImage.createFromPath(file) : nativeImage.createEmpty();
}

function createWindow() {
  const state = loadWindowState({ width: 1280, height: 860 });
  win = new BrowserWindow({
    ...state.bounds,
    title: TITLE,
    icon: icon(),
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  if (state.maximized) win.maximize();
  trackWindowState(win);
  win.once('ready-to-show', () => win && win.show());
  // Other sites open in the system browser; the app's own pages stay here.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto|tel):/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(base + '/') || url === base) return;
    e.preventDefault();
    if (/^(https?|mailto|tel):/.test(url)) void shell.openExternal(url);
  });
  win.on('closed', () => (win = null));
  win.loadURL(base + (pendingPath || '/'));
  pendingPath = null;
}

function createMenu() {
  const go = (p) => () => open(p);
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'Home', accelerator: 'CmdOrCtrl+Shift+H', click: go('/') }, { type: 'separator' }, process.platform === 'darwin' ? { role: 'close' } : { role: 'quit' }] },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }]),
      ],
    },
    {
      label: 'Go',
      submenu: [
        { label: 'Back', accelerator: 'Alt+Left', click: () => win && win.webContents.navigationHistory.goBack() },
        { label: 'Forward', accelerator: 'Alt+Right', click: () => win && win.webContents.navigationHistory.goForward() },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const img = icon();
  if (img.isEmpty()) return;
  tray = new Tray(img.resize({ width: process.platform === 'darwin' ? 16 : 24 }));
  tray.setToolTip(TITLE);
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open ' + TITLE, click: () => (win ? show() : createWindow()) }, { type: 'separator' }, { role: 'quit' }]));
  tray.on('click', () => (win ? show() : createWindow()));
}

async function checkForUpdates() {
  // Only an installed app whose build says where updates are published (electron-builder.config.cjs).
  if (!app.isPackaged || !existsSync(path.join(process.resourcesPath, 'app-update.yml'))) return;
  try {
    const { default: updater } = await import('electron-updater');
    await updater.autoUpdater.checkForUpdatesAndNotify();
  } catch (e) {
    console.error('update check failed:', e instanceof Error ? e.message : e);
  }
}

app.whenReady().then(async () => {
  const luna = lunaConfig();
  // The server reaches Luna through the cache: what Luna answered stays on disk for when it cannot be reached.
  const cache = await startLunaCache({ upstream: luna.pagesUrl, dir: path.join(app.getPath('userData'), 'luna-cache') });
  const port = await freePort(PREFERRED_PORT);
  base = 'http://127.0.0.1:' + port;
  server = utilityProcess.fork(SERVER_ENTRY, [], {
    serviceName: 'app-server',
    stdio: 'inherit',
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', LUNA_SERVE: '1', LUNA_PAGES_URL: cache.url, LUNA_KEY: luna.key, NODE_ENV: 'production' },
  });
  server.on('exit', (code) => {
    if (!app.isReady() || quitting) return;
    console.error('the app server stopped (' + code + ')');
    app.quit();
  });
  await ready(base + '/');
  createMenu();
  createWindow();
  createTray();
  void checkForUpdates();
  app.on('activate', () => (win ? show() : createWindow()));
});

let quitting = false;
app.on('before-quit', () => {
  quitting = true;
  if (server) server.kill();
});
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
`;

const CACHE = `// @ts-check
/**
 * The content cache: the app's server reaches luna-pages through this
 * small proxy on 127.0.0.1. Every answer of Luna to a GET is kept on disk;
 * when Luna cannot be reached (offline, an error 5xx), the last one is
 * answered instead (header X-Luna-Offline: 1). The key passes through as
 * the server sent it.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';

const KEEP = ['content-type', 'etag', 'cache-control', 'last-modified', 'vary'];

/**
 * @param {{ upstream: string, dir: string, fetch?: typeof fetch }} o
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
export async function startLunaCache(o) {
  const upstream = o.upstream.replace(/\\/+$/, '');
  const doFetch = o.fetch || fetch;
  await mkdir(o.dir, { recursive: true });
  const fileOf = (url) => path.join(o.dir, createHash('sha1').update(url).digest('hex') + '.json');

  const server = http.createServer(async (req, res) => {
    const url = upstream + (req.url || '/');
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string' && k !== 'host' && k !== 'connection') headers.set(k, v);
    const cached = async () => {
      try {
        return JSON.parse(await readFile(fileOf(url), 'utf8'));
      } catch {
        return null;
      }
    };
    const answer = (status, h, body) => {
      res.writeHead(status, h);
      res.end(body);
    };
    try {
      const up = await doFetch(url, { method: req.method, headers });
      if (up.status >= 500) throw new Error('HTTP ' + up.status);
      const body = Buffer.from(await up.arrayBuffer());
      const h = {};
      for (const k of KEEP) {
        const v = up.headers.get(k);
        if (v) h[k] = v;
      }
      if (req.method === 'GET' && up.status === 200) void writeFile(fileOf(url), JSON.stringify({ headers: h, body: body.toString('base64') })).catch(() => {});
      answer(up.status, h, body);
    } catch (e) {
      const hit = req.method === 'GET' || req.method === 'HEAD' ? await cached() : null;
      if (hit) return answer(200, { ...hit.headers, 'x-luna-offline': '1' }, req.method === 'HEAD' ? undefined : Buffer.from(hit.body, 'base64'));
      answer(502, { 'content-type': 'application/json' }, JSON.stringify({ error: 'luna-pages cannot be reached' }));
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  return { url: 'http://127.0.0.1:' + port, close: () => new Promise((r) => server.close(() => r(undefined))) };
}
`;

const WINDOW_STATE = `// @ts-check
/** The window's size and place, and whether it was maximized: kept between launches (userData/window-state.json). */
import { app, screen } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const file = () => path.join(app.getPath('userData'), 'window-state.json');

/** @param {{ width: number, height: number }} defaults */
export function loadWindowState(defaults) {
  try {
    const s = JSON.parse(readFileSync(file(), 'utf8'));
    // Only if it is still on a screen (a monitor may be gone).
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return s.bounds.x < a.x + a.width && s.bounds.x + s.bounds.width > a.x && s.bounds.y < a.y + a.height && s.bounds.y + s.bounds.height > a.y;
    });
    if (visible) return s;
  } catch {}
  return { bounds: { width: defaults.width, height: defaults.height }, maximized: false };
}

/** @param {Electron.BrowserWindow} win */
export function trackWindowState(win) {
  let t = null;
  const save = () => {
    if (win.isDestroyed()) return;
    const s = { bounds: win.isMaximized() ? win.getNormalBounds() : win.getBounds(), maximized: win.isMaximized() };
    try {
      writeFileSync(file(), JSON.stringify(s));
    } catch {}
  };
  const later = () => {
    clearTimeout(t);
    t = setTimeout(save, 300);
  };
  win.on('resize', later);
  win.on('move', later);
  win.on('close', save);
}
`;

const BUILDER = (o: { target: DesktopTarget; p: ProjectOptions; scheme: string }) => `// @ts-check
/**
 * Installers (npm run desktop:dist): Windows (NSIS), macOS (dmg), Linux
 * (AppImage) in release/. Updates: set LUNA_UPDATE_URL when building to the
 * address where you publish release/ (latest.yml and the installers) — the
 * installed app then checks it and updates itself (electron-updater). Code
 * signing: see https://www.electron.build/code-signing (CSC_LINK, …).
 */
const updates = process.env.LUNA_UPDATE_URL;

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: ${JSON.stringify('app.luna.' + o.p.name.replace(/[^a-z0-9]+/gi, '').toLowerCase())},
  productName: ${JSON.stringify(o.p.title)},
  directories: { output: 'release' },
  files: ['electron/**/*', ${BUILD_FILES(o.target)
    .map((f) => JSON.stringify(f))
    .join(', ')}, 'package.json'],
  // The built server runs as a Node process of its own (utilityProcess), with its packages: no asar archive.
  asar: false,
  protocols: [{ name: ${JSON.stringify(o.p.title)}, schemes: [${JSON.stringify(o.scheme)}] }],
  icon: 'electron/icon.png',
  win: { target: 'nsis' },
  nsis: { oneClick: false, allowToChangeInstallationDirectory: true },
  mac: { target: 'dmg', category: 'public.app-category.business' },
  linux: { target: 'AppImage', category: 'Network' },
  publish: updates ? [{ provider: 'generic', url: updates }] : null,
};
`;

const DESKTOP_SPEC = `/**
 * The desktop app (npm run test:desktop): Electron starts the built app,
 * the window shows the pages and navigates between them, other sites open
 * outside, a deep link opens its page, the content stays when Luna is gone.
 */
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test';
import { mkdtemp } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { site } from '../src/luna/site';
import startLuna, { LUNA_KEY, LUNA_PORT } from '../e2e/luna.setup';

const pages = site.pages.filter((p) => p.access !== 'users');
// As root (a CI container) Chromium needs --no-sandbox.
const sandbox = process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : [];

let stopLuna: (() => Promise<void>) | undefined;
let app: ElectronApplication;

test.beforeAll(async () => {
  stopLuna = (await startLuna()) || undefined;
  app = await electron.launch({
    args: [...sandbox, '.'],
    env: { ...process.env, LUNA_PAGES_URL: 'http://127.0.0.1:' + LUNA_PORT, LUNA_KEY, LUNA_USER_DATA: await mkdtemp(path.join(os.tmpdir(), 'luna-desktop-')) },
  });
});

test.afterAll(async () => {
  await app?.close();
  await stopLuna?.();
});

test('opens the home page in its window, on this machine only', async () => {
  const win = await app.firstWindow();
  await win.waitForLoadState('load');
  const home = pages[0];
  expect(new URL(win.url()).hostname).toBe('127.0.0.1');
  await expect(win.locator('html')).toHaveAttribute('data-luna-page', home.key);
  await expect(win).toHaveTitle(home.title);
});

test('the app menu is there', async () => {
  const labels = await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((i) => i.label) ?? []);
  expect(labels).toEqual(expect.arrayContaining(['File', 'View', 'Go']));
});

test('a link between pages navigates in the window, without reloading', async () => {
  const win = await app.firstWindow();
  const from = pages[0];
  const href = from.links.find((h) => pages.some((p) => p.path === (h.split(/[?#]/)[0].replace(/\\/+$/, '') || '/') && p.path !== from.path));
  test.skip(!href, 'the home page links to no other page');
  const to = pages.find((p) => p.path === (href!.split(/[?#]/)[0].replace(/\\/+$/, '') || '/'))!;
  await win.evaluate(() => ((window as any).__lunaE2e = 'same document'));
  await win.locator('a[href="' + href + '"]').filter({ visible: true }).first().click();
  await win.waitForFunction((k) => document.documentElement.dataset.lunaPage === k, to.key);
  expect(await win.evaluate(() => (window as any).__lunaE2e)).toBe('same document');
});

test('a deep link opens its page', async () => {
  const target = pages[pages.length - 1];
  const win = await app.firstWindow();
  await app.evaluate(({ app }, url) => app.emit('open-url', { preventDefault() {} }, url), ${'`'}\${SCHEME}:/\${target.path}${'`'});
  await win.waitForFunction((k) => document.documentElement.dataset.lunaPage === k, target.key);
});

test('pages keep their content from Luna when Luna cannot be reached', async () => {
  const p = pages.find((x) => x.fields.length);
  test.skip(!p, 'no page has fields');
  const win = await app.firstWindow();
  await win.goto(new URL(p!.path, win.url()).href);
  await expect(win.locator('body')).toContainText('luna:' + p!.fields[0]);
  await stopLuna?.();
  stopLuna = undefined;
  await win.reload();
  await expect(win.locator('body')).toContainText('luna:' + p!.fields[0]);
});
`;

const DESKTOP_CONFIG = `/** The desktop app's test (npm run test:desktop): Playwright drives Electron (npm run build first). */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e-desktop',
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
});
`;

/** A square PNG in the theme colour with rounded corners: the app's icon until the developer puts in their own. */
export function iconPng(color: string, size = 512): Uint8Array {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim()) || /^#?([0-9a-f]{3})$/i.exec(color.trim());
  let hex = m ? m[1] : '1976d2';
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const radius = size * 0.19;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      // Distance outside the rounded rectangle (anti-aliased edge).
      const dx = Math.max(radius - x - 0.5, x + 0.5 - (size - radius), 0);
      const dy = Math.max(radius - y - 0.5, y + 0.5 - (size - radius), 0);
      const d = Math.hypot(dx, dy) - radius;
      const a = dx > 0 && dy > 0 ? Math.max(0, Math.min(1, 0.5 - d)) : 1;
      // A lighter disc in the middle, so the icon is not a flat square.
      const c = Math.hypot(x - size / 2, y - size / 2) < size * 0.22 ? 1 : 0;
      const i = row + 1 + x * 4;
      raw[i] = c ? 255 : r;
      raw[i + 1] = c ? 255 : g;
      raw[i + 2] = c ? 255 : b;
      raw[i + 3] = Math.round(a * 255);
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

const README = (o: { scheme: string; only?: boolean; title: string }) => `## The desktop app (Electron)

${o.only ? `${o.title} as a desktop app for Windows, macOS and Linux. The app's server runs inside it,` : 'The same app as a desktop app for Windows, macOS and Linux: its server runs inside it,'}
on this machine only (127.0.0.1), and talks to Luna with the project's key (\`electron/luna.config.json\`,
or \`LUNA_PAGES_URL\` / \`LUNA_KEY\` in the environment).

\`\`\`sh
npm run desktop          # builds and opens the app
npm run test:desktop     # builds, then tests the app in Electron
npm run desktop:dist     # installers in release/: NSIS (Windows), dmg (macOS), AppImage (Linux)
\`\`\`

- **Offline:** what Luna answered is kept on disk (\`electron/lunaCache.mjs\`); without a network the
  pages show the content they had.
- **Deep links:** \`${o.scheme}://about\` opens /about in the app (one instance of the app).
- **Window, menu, tray:** the window's size and place are remembered; links to other sites open in the
  system browser.
- **Updates:** build with \`LUNA_UPDATE_URL=https://downloads.example.com/app/\` and publish \`release/\`
  there; the installed app checks it and updates itself (electron-updater). Signing: CSC_LINK and
  friends, see electron-builder.
- \`electron/icon.png\` is a generated placeholder — put your 512×512 icon there.
`;

/** Adds the desktop app (Electron) to an exported project. */
export function addElectron(r: ExportResult, o: DesktopOptions): ExportResult {
  const p = o.project;
  const files = r.files;
  const scheme = schemeOf(p.name);
  files['electron/main.mjs'] = MAIN({ entry: SERVER_ENTRY(o.target, p.name), scheme, port: portOf(p.name), title: p.title });
  files['electron/lunaCache.mjs'] = CACHE;
  files['electron/windowState.mjs'] = WINDOW_STATE;
  files['electron/luna.config.json'] = JSON.stringify({ pagesUrl: p.pagesUrl, key: p.key }, null, 2) + '\n';
  files['electron/icon.png'] = iconPng(p.themeColor);
  files['electron-builder.config.cjs'] = BUILDER({ target: o.target, p, scheme });
  files['e2e-desktop/desktop.spec.ts'] = DESKTOP_SPEC.replace('${SCHEME}', scheme);
  files['playwright.desktop.config.ts'] = DESKTOP_CONFIG;

  const pkg = JSON.parse(files['package.json'] as string);
  pkg.main = 'electron/main.mjs';
  pkg.description = pkg.description || p.title;
  pkg.author = pkg.author || p.title;
  pkg.scripts = {
    ...pkg.scripts,
    desktop: 'npm run build && electron .',
    'test:desktop': 'npm run build && playwright test -c playwright.desktop.config.ts',
    'desktop:dist': 'npm run build && electron-builder --config electron-builder.config.cjs',
  };
  const sort = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  pkg.dependencies = sort({ ...(pkg.dependencies || {}), 'electron-updater': ELECTRON_VERSIONS['electron-updater'] });
  pkg.devDependencies = sort({ ...(pkg.devDependencies || {}), electron: ELECTRON_VERSIONS.electron, 'electron-builder': ELECTRON_VERSIONS['electron-builder'] });
  if (o.only) {
    delete pkg.scripts['start:deno'];
    delete files['server/deno.ts'];
  }
  files['package.json'] = JSON.stringify(pkg, null, 2) + '\n';
  // The desktop test is type-checked with the rest.
  if (typeof files['tsconfig.json'] === 'string') files['tsconfig.json'] = files['tsconfig.json'].replace('"e2e",', '"e2e", "e2e-desktop",');
  if (typeof files['.gitignore'] === 'string' && !files['.gitignore'].includes('release/')) files['.gitignore'] += 'release/\n';
  if (typeof files['README.md'] === 'string') {
    const md = files['README.md'];
    const section = README({ scheme, only: o.only, title: p.title });
    // The desktop app first when it is what was exported.
    files['README.md'] = o.only ? md.replace(/\n## /, `\n${section}\n## `) : md.replace(/\n## What is whose/, `\n${section}\n## What is whose`);
  }
  return r;
}
