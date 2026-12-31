import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { SiteStore } from '../src/server/siteStore';
import { exportReact, exportReactZip, writeReactProject } from '../src/export/react';
import { splitCss, scopeSelector } from '../src/export/react/css';
import { JsxWriter, styleObject, componentName } from '../src/export/react/jsx';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const project = (html: string) => ({ assets: [], styles: [], pages: [{ frames: [{ component: { type: 'wrapper', components: html } }] }] });
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let dir: string;
let store: SiteStore;

const HEADER = `<div data-gjsp-component="${ID(9)}" id="c1"><header class="top"><a href="/" class="brand">Site</a><a href="/docs">Docs</a><a href="https://example.com/x">Out</a></header></div>`;
const BASE_CSS = '*{box-sizing:border-box;}body{margin:0;}.top{display:flex;}';

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'luna-react-'));
  store = new SiteStore(dir, { saveDelay: 0 });
  await store.load();
  store.put('component', ID(9), { name: 'Site header', data: project('<header class="top"></header>') }, null);
  const page = (n: number, name: string, slug: string, html: string, css: string, extra: object = {}) => {
    store.put('page', ID(n), { name, slug, data: project(html), ...extra }, null);
    store.publish('page', ID(n), { html, css }, null);
  };
  page(1, 'Home', '/', `${HEADER}<h1 class="hero">Welcome home</h1><pre>a\n  b {c}</pre><img src="data:image/png;base64,${PNG}" alt="dot"><button onclick="alert(1)">Hi</button><script>alert(2)</script>`, BASE_CSS + '.hero{color:red;}');
  page(2, 'Docs', '/docs', `${HEADER}<h1 data-field="title" data-field-type="text">Docs title</h1><div data-field="body" data-field-type="richtext"><p>Body</p></div><label for="q" style="font-weight: 600; --gap: 2px">Q</label>`, BASE_CSS + '.hero{color:blue;}@media (max-width: 600px){.top{display:block;}}');
  page(3, 'Install guide', '/docs/install', `${HEADER}<h2>Install it</h2><a href="/docs">Back</a>`, BASE_CSS);
  page(4, 'Account', '/account', '<h1>Secret account data</h1>', BASE_CSS + '.secret{color:green;}', { values: { access: 'users' } });
  store.put('page', ID(5), { name: 'Draft', slug: '/draft', data: project('<h1>Draft</h1>') }, null);
});

afterEach(async () => {
  await store.flush();
  await rm(dir, { recursive: true, force: true });
});

const text = (f: string | Uint8Array | undefined) => (typeof f === 'string' ? f : f ? strFromU8(f) : '');

describe('export to React', () => {
  it('makes a route per published page at its own address, pages as lazy chunks', async () => {
    const r = await exportReact(store, { studioVersion: '9.9.9' });
    expect(r.pages).toBe(4);
    const routes = text(r.files['src/luna/routes.tsx']);
    expect(routes).toContain("{ index: true, lazy: async () => ({ Component: (await import('./pages/Home')).default })");
    expect(routes).toContain('{ path: "docs/install", lazy:');
    expect(routes).not.toContain('Draft');
    const site = text(r.files['src/luna/site.ts']);
    expect(site).toContain('path: "/docs/install"');
    expect(site).toContain('text: "Welcome home"');
    expect(site).toContain('links: ["/","/docs"]');
  });

  it('compiles the HTML to JSX: links, text, styles, images, and leaves code out with a note', async () => {
    const r = await exportReact(store);
    const home = text(r.files['src/luna/pages/Home.tsx']);
    expect(home).toContain('<SiteHeader />');
    expect(home).toContain("import SiteHeader from '../components/SiteHeader';");
    expect(home).toContain('<pre>{"a\\n  b {c}"}</pre>');
    expect(home).toMatch(/<img src="\/luna-assets\/[0-9a-f]{12}\.png" alt="dot" \/>/);
    expect(Object.keys(r.files).some((f) => /^public\/luna-assets\/[0-9a-f]{12}\.png$/.test(f))).toBe(true);
    expect(home).toContain('<button>Hi</button>');
    expect(home).not.toContain('alert');
    expect(r.report.join('\n')).toMatch(/event handler/);
    expect(r.report.join('\n')).toMatch(/<script>/);
    const header = text(r.files['src/luna/components/SiteHeader.tsx']);
    expect(header).toContain('<Link to="/" className="brand">Site</Link>');
    expect(header).toContain('<Link to="/docs">Docs</Link>');
    expect(header).toContain('<a href="https://example.com/x">Out</a>');
    const docs = text(r.files['src/luna/pages/Docs.tsx']);
    expect(docs).toContain('<label htmlFor="q" style={{ fontWeight: "600", "--gap": "2px" }}>Q</label>');
  });

  it('binds fields to the page values and loads them before the page renders', async () => {
    const r = await exportReact(store);
    const docs = text(r.files['src/luna/pages/Docs.tsx']);
    expect(docs).toContain(`const f = usePageFields("${ID(2)}");`);
    expect(docs).toContain('<h1 data-field="title" data-field-type="text">{text(f, "title", <>Docs title</>)}</h1>');
    expect(docs).toContain('{html(f, "body") ? <div data-field="body" data-field-type="richtext" dangerouslySetInnerHTML={html(f, "body")} /> : ');
    expect(text(r.files['src/luna/routes.tsx'])).toContain(`loader: () => prefetch(store, "${ID(2)}")`);
    expect(r.files['src/luna/fields.tsx']).toBeDefined();
  });

  it('keeps pages only for signed-in visitors out of the app', async () => {
    const r = await exportReact(store);
    const acc = text(r.files['src/luna/pages/Account.tsx']);
    expect(acc).not.toContain('Secret account data');
    expect(acc).toContain('Sign in to see this page.');
    expect(Object.values(r.files).map(text).join('\n')).not.toContain('.secret');
    expect(r.report.join('\n')).toMatch(/only for signed-in visitors/);
  });

  it('shares the rules every page has and scopes the others to their page', async () => {
    const r = await exportReact(store);
    const g = text(r.files['src/luna/global.css']);
    expect(g).toContain('.top{display:flex;}');
    expect(g).not.toContain('.hero');
    expect(text(r.files['src/luna/pages/Home.css'])).toContain(':where(:root[data-luna-page="home"]) .hero{color:red;}');
    const docsCss = text(r.files['src/luna/pages/Docs.css']);
    expect(docsCss).toContain(':where(:root[data-luna-page="docs"]) .hero{color:blue;}');
    expect(docsCss).toMatch(/@media \(max-width: 600px\) \{\n\s+:where\(:root\[data-luna-page="docs"\]\) \.top\{display:block;\}\n\}/);
    expect(text(r.files['src/luna/routes.tsx'])).toContain("import './pages/Home.css';");
  });

  it('writes the project: server for Node and Deno, SSR entries, store, tests, PWA when asked', async () => {
    const plain = await exportReact(store, { name: 'My Site!' });
    const pkg = JSON.parse(text(plain.files['package.json']));
    expect(pkg.name).toBe('my-site');
    expect(pkg.dependencies).toHaveProperty('@reduxjs/toolkit');
    expect(pkg.devDependencies).not.toHaveProperty('vite-plugin-pwa');
    for (const f of ['server/app.ts', 'server/node.ts', 'server/deno.ts', 'server/dev.ts', 'src/entry-client.tsx', 'src/entry-server.tsx', 'src/app/store.ts', 'test/server.test.ts', 'test/links.test.ts', 'index.html', 'tsconfig.json'])
      expect(plain.files[f], f).toBeDefined();
    expect(text(plain.files['vite.config.ts'])).not.toContain('VitePWA');
    const pwa = await exportReact(store, { pwa: true });
    expect(JSON.parse(text(pwa.files['package.json'])).devDependencies).toHaveProperty('vite-plugin-pwa');
    expect(text(pwa.files['vite.config.ts'])).toContain('VitePWA({');
    expect(pwa.files['public/pwa-icon.svg']).toBeDefined();
  });

  it('zips the project under its name', async () => {
    const { zip, name } = await exportReactZip(store, { name: 'shop' });
    const files = Object.keys(unzipSync(zip));
    expect(name).toBe('shop');
    expect(files).toContain('shop/package.json');
    expect(files).toContain('shop/src/luna/routes.tsx');
  });

  it('writes into a folder; a re-export rewrites src/luna/ and keeps the developer\'s files', async () => {
    const { readFile, writeFile, mkdir } = await import('node:fs/promises');
    const { existsSync } = await import('node:fs');
    const out = path.join(dir, 'app');
    const first = await writeReactProject(out, await exportReact(store, { name: 'app' }));
    expect(first.kept).toEqual([]);
    await writeFile(path.join(out, 'src/app/Root.tsx'), '// mine');
    await mkdir(path.join(out, 'src/luna/pages'), { recursive: true });
    await writeFile(path.join(out, 'src/luna/pages/Gone.tsx'), 'old');
    const again = await writeReactProject(out, await exportReact(store, { name: 'app' }));
    expect(again.kept).toContain('src/app/Root.tsx');
    expect(await readFile(path.join(out, 'src/app/Root.tsx'), 'utf8')).toBe('// mine');
    expect(existsSync(path.join(out, 'src/luna/pages/Gone.tsx'))).toBe(false);
    expect(existsSync(path.join(out, 'src/luna/pages/Home.tsx'))).toBe(true);
  });

  it('refuses a site with nothing published', async () => {
    const other = await mkdtemp(path.join(os.tmpdir(), 'luna-react-empty-'));
    const empty = new SiteStore(other, { saveDelay: 0 });
    await empty.load();
    await expect(exportReact(empty)).rejects.toThrow(/Nothing is published/);
    await empty.flush();
    await rm(other, { recursive: true, force: true });
  });
});

describe('JSX and CSS helpers', () => {
  it('turns style attributes into objects', () => {
    expect(styleObject('color: red; background: url("a;b.png"); -webkit-line-clamp: 2')).toBe('{ color: "red", background: "url(\\"a;b.png\\")", WebkitLineClamp: "2" }');
  });
  it('writes SVG attributes the React way and escapes what JSX would change', () => {
    const w = new JsxWriter({ report: () => {} });
    expect(w.fragment('<svg viewbox="0 0 1 1"><path stroke-width="2" d="M0 0"></path></svg>')).toBe('<svg viewBox="0 0 1 1"><path strokeWidth="2" d="M0 0" /></svg>');
    expect(w.fragment('<p title="a &quot;b&quot;">x &amp; y</p>')).toBe('<p title={"a \\"b\\""}>{"x & y"}</p>');
  });
  it('names components', () => {
    const taken = new Set<string>();
    expect(componentName('Site header', taken)).toBe('SiteHeader');
    expect(componentName('Site header', taken)).toBe('SiteHeader2');
    expect(componentName('404', taken, 'Page')).toBe('Page404');
  });
  it('scopes html, :root and body to the page', () => {
    const s = ':where(:root[data-luna-page="x"])';
    expect(scopeSelector('body', s)).toBe(`${s} body`);
    expect(scopeSelector(':root', s)).toBe(s);
    expect(scopeSelector('html .a', s)).toBe(`${s} .a`);
    expect(scopeSelector('.a > b', s)).toBe(`${s} .a > b`);
  });
  it('puts everything in the global sheet for a single page', () => {
    const r = splitCss(new Map([['a', '.x{color:red}']]), (k) => k);
    expect(r.global).toContain('.x{color:red}');
    expect(r.pages.get('a')).toBe('');
  });
});

describe('the studio route', () => {
  it('downloads the React project as a ZIP, with the notes in a header', async () => {
    const { createServer } = await import('node:http');
    const { createStudio } = await import('../src/server/studio');
    const sdir = await mkdtemp(path.join(os.tmpdir(), 'luna-react-studio-'));
    const studio = createStudio({ dir: path.join(sdir, 'site'), saveDelay: 0, credentials: path.join(sdir, 'creds.json') });
    await studio.ready;
    const server = createServer((req, res) => studio.handle(req, res, () => ((res.statusCode = 404), res.end('next'))));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    const base = `http://localhost:${(server.address() as { port: number }).port}`;
    const H = { 'X-Luna-Studio': '1', 'Content-Type': 'application/json' };
    try {
      let r = await fetch(`${base}/studio/api/export-react.zip`, { headers: H });
      expect(r.status).toBe(409);
      await fetch(`${base}/studio/local/editor/pages/${ID(1)}`, { method: 'PUT', headers: H, body: JSON.stringify({ name: 'Home', slug: '/' }) });
      await fetch(`${base}/studio/local/editor/pages/${ID(1)}/publish`, { method: 'POST', headers: H, body: JSON.stringify({ html: '<h1 onclick="x()">Hi</h1>', css: '' }) });
      r = await fetch(`${base}/studio/api/export-react.zip?name=shop&pwa=1`, { headers: H });
      expect(r.status).toBe(200);
      expect(r.headers.get('content-disposition')).toContain('shop-react.zip');
      expect(JSON.parse(decodeURIComponent(r.headers.get('x-luna-export-report')!)).join(' ')).toMatch(/event handler/);
      const files = unzipSync(new Uint8Array(await r.arrayBuffer()));
      expect(strFromU8(files['shop/package.json'])).toContain('vite-plugin-pwa');
      expect(strFromU8(files['shop/src/luna/pages/Home.tsx'])).toContain('<h1>Hi</h1>');
      // The same route for Vue, Angular and Svelte.
      r = await fetch(`${base}/studio/api/export-vue.zip?name=shop`, { headers: H });
      expect(r.headers.get('content-disposition')).toContain('shop-vue.zip');
      expect(strFromU8(unzipSync(new Uint8Array(await r.arrayBuffer()))['shop/src/luna/pages/Home.vue'])).toContain('<h1>Hi</h1>');
      r = await fetch(`${base}/studio/api/export-angular.zip?name=shop`, { headers: H });
      expect(r.headers.get('content-disposition')).toContain('shop-angular.zip');
      expect(strFromU8(unzipSync(new Uint8Array(await r.arrayBuffer()))['shop/src/luna/pages/home.page.html'])).toContain('<h1>Hi</h1>');
      r = await fetch(`${base}/studio/api/export-svelte.zip?name=shop`, { headers: H });
      expect(r.headers.get('content-disposition')).toContain('shop-svelte.zip');
      expect(strFromU8(unzipSync(new Uint8Array(await r.arrayBuffer()))['shop/src/luna/pages/Home.svelte'])).toContain('<h1>Hi</h1>');
      r = await fetch(`${base}/studio/api/export-svelte.zip?name=shop&desktop=1`, { headers: H });
      expect(r.headers.get('content-disposition')).toContain('shop-svelte-desktop.zip');
      expect(unzipSync(new Uint8Array(await r.arrayBuffer()))['shop/electron/main.mjs']).toBeDefined();
      r = await fetch(`${base}/studio/api/export-desktop.zip?name=shop`, { headers: H });
      expect(r.headers.get('content-disposition')).toContain('shop-desktop.zip');
      expect(strFromU8(unzipSync(new Uint8Array(await r.arrayBuffer()))['shop/package.json'])).toContain('"electron"');
    } finally {
      await studio.store.flush();
      await new Promise<void>((r) => server.close(() => r()));
      await rm(sdir, { recursive: true, force: true });
    }
  });
});
