import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { SiteStore } from '../src/server/siteStore';
import { exportVue, exportVueZip, writeVueProject } from '../src/export/vue';
import { exportAngular } from '../src/export/angular';
import { VueWriter } from '../src/export/vue/sfc';
import { NgWriter } from '../src/export/angular/ngtpl';
import { exportSvelte, exportSvelteZip, writeSvelteProject } from '../src/export/svelte';
import { SvelteWriter } from '../src/export/svelte/markup';
import { exportReact } from '../src/export/react';
import { exportDesktop } from '../src/export/desktop';
import { iconPng, schemeOf } from '../src/export/electron';
import { existsSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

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


describe('export to Vue', () => {
  it('makes a lazy route per published page and a component per linked component', async () => {
    const r = await exportVue(store, { studioVersion: '9.9.9' });
    expect(r.pages).toBe(4);
    const routes = text(r.files['src/luna/routes.ts']);
    expect(routes).toContain(`{ path: "/", component: () => import('./pages/Home.vue')`);
    expect(routes).toContain(`{ path: "/docs/install", component: () => import('./pages/InstallGuide.vue')`);
    expect(routes).toContain("name: 'not-found'");
    expect(routes).not.toContain('Draft');
    expect(routes).toContain("import './pages/Home.css';");
    const home = text(r.files['src/luna/pages/Home.vue']);
    // The copy keeps its wrapper as published; the component is the shared SFC.
    expect(home).toContain(`<div data-gjsp-component="${ID(9)}" id="c1"><SiteHeader /></div>`);
    expect(home).toContain("import SiteHeader from '../components/SiteHeader.vue';");
    expect(home).toContain('<pre>a\n  b {c}</pre>');
    expect(home).toMatch(/<img src="\/luna-assets\/[0-9a-f]{12}\.png" alt="dot" \/>/);
    expect(home).toContain('<button>Hi</button>');
    expect(home).not.toContain('alert');
    const header = text(r.files['src/luna/components/SiteHeader.vue']);
    expect(header).toContain('<RouterLink to="/" custom v-slot="{ href: to, navigate }"><a :href="to" @click="navigate" class="brand">Site</a></RouterLink>');
    expect(header).toContain('<a href="https://example.com/x">Out</a>');
    expect(r.report.join('\n')).toMatch(/event handler/);
  });

  it('binds fields through Pinia Colada, published content as the placeholder', async () => {
    const r = await exportVue(store);
    const docs = text(r.files['src/luna/pages/Docs.vue']);
    expect(docs).toContain(`usePageFields("${ID(2)}")`);
    expect(docs).toContain(`<h1 data-field="title" data-field-type="text"><template v-if="has('title')">{{ str('title') }}</template><template v-else>Docs title</template></h1>`);
    expect(docs).toContain(`v-if="has('body')" v-html="str('body')"`);
    expect(text(r.files['src/luna/fields.ts'])).toContain("useQuery({ key: ['luna', 'page', id]");
    expect(text(r.files['src/luna/site.ts'])).toContain('fields: ["title"]');
  });

  it('keeps Vue from reading the markup as its own', () => {
    const notes: string[] = [];
    const w = new VueWriter({ report: (m) => notes.push(m) });
    expect(w.fragment('<p :x="1" @click="go" v-if="no">{{ not vue }}</p>')).toBe(`<p>{{ '{' + '{' }} not vue }}</p>`);
    expect(notes).toHaveLength(3);
    const json = w.fragment('<script type="application/json" data-luna-darkreader>{"on":true}</script>');
    expect(json).toBe('<component is="script" type="application/json" data-luna-darkreader v-text="json0"></component>');
    expect(w.consts.get('json0')).toBe('{"on":true}');
  });

  it('writes the project: Vite, Pinia Colada, the Hono server for Node and Deno, tests, PWA when asked', async () => {
    const plain = await exportVue(store, { name: 'My site' });
    const pkg = JSON.parse(text(plain.files['package.json']));
    expect(pkg.name).toBe('my-site');
    expect(pkg.dependencies).toHaveProperty('@pinia/colada');
    expect(pkg.scripts.typecheck).toBe('vue-tsc --noEmit');
    for (const f of ['server/app.ts', 'server/node.ts', 'server/deno.ts', 'server/dev.ts', 'src/entry-server.ts', 'src/entry-client.ts', 'src/app/createApp.ts', 'src/app/App.vue', 'test/server.test.ts', 'test/links.test.ts'])
      expect(plain.files[f], f).toBeDefined();
    expect(text(plain.files['server/node.ts'])).toContain("'../src/entry-server.ts'");
    const pwa = await exportVue(store, { pwa: true });
    expect(text(pwa.files['vite.config.ts'])).toContain('VitePWA({');
    const { zip, name } = await exportVueZip(store, { name: 'shop' });
    expect(name).toBe('shop');
    expect(Object.keys(unzipSync(zip))).toContain('shop/src/luna/routes.ts');
  });

  it('a re-export rewrites src/luna/ and keeps the developer\'s files', async () => {
    const out = path.join(dir, 'out-vue');
    await writeVueProject(out, await exportVue(store));
    await writeFile(path.join(out, 'src/app/App.vue'), '<!-- mine -->');
    const again = await writeVueProject(out, await exportVue(store));
    expect(again.kept).toContain('src/app/App.vue');
    expect(await readFile(path.join(out, 'src/app/App.vue'), 'utf8')).toBe('<!-- mine -->');
  });
});

describe('export to Angular', () => {
  it('makes a lazy route per page; a linked component\'s host is the copy\'s wrapper', async () => {
    const r = await exportAngular(store, { studioVersion: '9.9.9' });
    expect(r.pages).toBe(4);
    const routes = text(r.files['src/luna/routes.ts']);
    expect(routes).toContain(`{ path: "", pathMatch: 'full', loadComponent: () => import('./pages/home.page').then((m) => m.Home)`);
    expect(routes).toContain(`{ path: "docs/install", pathMatch: 'full', loadComponent: () => import('./pages/install-guide.page').then((m) => m.InstallGuide)`);
    const home = text(r.files['src/luna/pages/home.page.html']);
    expect(home).toContain(`<div luna-site-header data-gjsp-component="${ID(9)}" id="c1"></div>`);
    expect(home).toContain('<pre>a\n  b &#123;c&#125;</pre>');
    expect(home).toContain('<button>Hi</button>');
    const page = text(r.files['src/luna/pages/home.page.ts']);
    expect(page).toContain('imports: [SiteHeader]');
    expect(page).toContain("styleUrl: \"./home.page.css\"");
    expect(page).toContain('encapsulation: ViewEncapsulation.None');
    const comp = text(r.files['src/luna/components/site-header.ts']);
    expect(comp).toContain('selector: "[luna-site-header]"');
    expect(text(r.files['src/luna/components/site-header.html'])).toContain('<a routerLink="/" class="brand">Site</a>');
    expect(text(r.files['src/luna/global.css'])).toContain('[data-gjsp-component]{display:contents}');
  });

  it('binds fields with httpResource, published content as the placeholder', async () => {
    const r = await exportAngular(store);
    const docs = text(r.files['src/luna/pages/docs.page.html']);
    expect(docs).toContain(`<h1 data-field="title" data-field-type="text">@if (f.has('title')) {<ng-container>{{ f.str('title') }}</ng-container>} @else {Docs title}</h1>`);
    expect(text(r.files['src/luna/pages/docs.page.ts'])).toContain(`protected readonly f = pageFields("${ID(2)}");`);
    expect(text(r.files['src/luna/fields.ts'])).toContain('httpResource<LunaPage>');
  });

  it('keeps Angular from reading the markup as its own', () => {
    const notes: string[] = [];
    const data: string[] = [];
    const w = new NgWriter({ report: (m) => notes.push(m), data: (h) => data.push(h) });
    expect(w.fragment('<p [x]="1" (click)="go()" *ngIf="no" title="{{t}}">a @if {b} {{c}}</p>')).toBe('<p [attr.title]="attr0">{{ text1 }}</p>');
    expect(w.consts.get('attr0')?.value).toBe('{{t}}');
    expect(w.consts.get('text1')?.value).toBe('a @if {b} {{c}}');
    expect(w.fragment('<p>mail@x {y}</p>')).toBe('<p>mail&#64;x &#123;y&#125;</p>');
    expect(notes).toHaveLength(3);
    expect(w.fragment('<script type="application/json" data-luna-darkreader>{"on":true}</script><script>x()</script>')).toBe('');
    expect(data).toEqual(['<script type="application/json" data-luna-darkreader="">{"on":true}</script>']);
  });

  it('writes the project: Angular CLI, AngularAppEngine in Hono for Node and Deno, tests, the service worker when asked', async () => {
    const plain = await exportAngular(store, { name: 'My site' });
    const pkg = JSON.parse(text(plain.files['package.json']));
    expect(pkg.dependencies).toHaveProperty('@angular/ssr');
    expect(pkg.dependencies).not.toHaveProperty('@angular/service-worker');
    expect(pkg.scripts.start).toBe('node dist/my-site/server/server.mjs');
    const ng = JSON.parse(text(plain.files['angular.json']));
    expect(ng.projects['my-site'].architect.build.options.ssr).toEqual({ entry: 'src/server.ts' });
    for (const f of ['server/app.ts', 'src/server.ts', 'src/main.ts', 'src/main.server.ts', 'src/app/app.config.ts', 'src/app/root.ts', 'src/app/luna-api.ts', 'test/server.test.ts'])
      expect(plain.files[f], f).toBeDefined();
    expect(text(plain.files['src/server.ts'])).toContain('new AngularAppEngine(');
    const pwa = await exportAngular(store, { pwa: true, name: 'My site' });
    expect(JSON.parse(text(pwa.files['angular.json'])).projects['my-site'].architect.build.options.serviceWorker).toBe('ngsw-config.json');
    expect(text(pwa.files['src/app/app.config.ts'])).toContain("provideServiceWorker('ngsw-worker.js'");
    expect(pwa.files['public/manifest.webmanifest']).toBeDefined();
  });
});

describe('export to Svelte', () => {
  it('makes a lazy page per address behind one SvelteKit route, and a component per linked component', async () => {
    const r = await exportSvelte(store, { studioVersion: '9.9.9' });
    expect(r.pages).toBe(4);
    const routes = text(r.files['src/luna/routes.ts']);
    expect(routes).toContain(`path: "/docs/install", key: "docs-install"`);
    expect(routes).toContain("component: () => import('./pages/InstallGuide.svelte')");
    expect(routes).not.toContain('Draft');
    expect(text(r.files['src/luna/styles.ts'])).toContain("import './pages/Home.css';");
    expect(text(r.files['src/routes/[...path]/+page.ts'])).toContain('error(404');
    const home = text(r.files['src/luna/pages/Home.svelte']);
    expect(home).toContain(`<div data-gjsp-component="${ID(9)}" id="c1"><SiteHeader /></div>`);
    expect(home).toContain("import SiteHeader from '../components/SiteHeader.svelte';");
    expect(home).toContain('<pre>a\n  b &#123;c&#125;</pre>');
    expect(home).toMatch(/<img src="\/luna-assets\/[0-9a-f]{12}\.png" alt="dot" \/>/);
    expect(home).toContain('<button>Hi</button>');
    expect(home).not.toContain('alert');
    // SvelteKit navigates in the app for every <a> to the same origin: links stay as published.
    expect(text(r.files['src/luna/components/SiteHeader.svelte'])).toContain('<a href="/" class="brand">Site</a><a href="/docs">Docs</a>');
    // Files SvelteKit serves at the root are in static/.
    expect(Object.keys(r.files).some((f) => /^static\/luna-assets\/[0-9a-f]{12}\.png$/.test(f))).toBe(true);
    expect(Object.keys(r.files).some((f) => f.startsWith('public/'))).toBe(false);
  });

  it('binds fields to what load fetched, published content as the placeholder', async () => {
    const r = await exportSvelte(store);
    const docs = text(r.files['src/luna/pages/Docs.svelte']);
    expect(docs).toContain('const f = $derived(pageFields(fields));');
    expect(docs).toContain('<h1 data-field="title" data-field-type="text">{#if f.has("title")}{f.str("title")}{:else}Docs title{/if}</h1>');
    expect(docs).toContain('{#if f.has("body")}<div data-field="body" data-field-type="richtext">{@html f.str("body")}</div>{:else}');
    expect(text(r.files['src/luna/routes.ts'])).toMatch(/path: "\/docs", [^\n]*fields: true/);
  });

  it('keeps Svelte from reading the markup as its own', () => {
    const notes: string[] = [];
    const w = new SvelteWriter({ report: (m) => notes.push(m) });
    expect(w.fragment('<p onclick="go()" bind:value="x" title="{t}">a {b} }</p>')).toBe('<p title="&#123;t&#125;">a &#123;b&#125; &#125;</p>');
    expect(notes).toHaveLength(2);
    expect(w.fragment('<script type="application/json" data-luna-darkreader>{"on":true}</script><script>x()</script>')).toBe('{@html json0}');
    expect(w.consts.get('json0')).toBe('<script type="application/json" data-luna-darkreader="">{"on":true}</script>');
  });

  it('writes the project: SvelteKit with adapter-node, the proxy in the server hook, tests, the service worker when asked', async () => {
    const plain = await exportSvelte(store, { name: 'My site' });
    const pkg = JSON.parse(text(plain.files['package.json']));
    expect(pkg.name).toBe('my-site');
    expect(pkg.devDependencies).toHaveProperty('@sveltejs/adapter-node');
    expect(pkg.scripts.start).toBe('node build');
    for (const f of ['src/hooks.server.ts', 'src/env.ts', 'src/app/lunaProxy.ts', 'src/routes/+layout.svelte', 'src/routes/[...path]/+page.svelte', 'test/server.test.ts', 'test/proxy.test.ts', 'test/links.test.ts'])
      expect(plain.files[f], f).toBeDefined();
    expect(text(plain.files['src/hooks.server.ts'])).toContain("from '$app/env/private'");
    expect(plain.files['src/service-worker/index.ts']).toBeUndefined();
    const pwa = await exportSvelte(store, { pwa: true });
    expect(pwa.files['src/service-worker/index.ts']).toBeDefined();
    expect(pwa.files['static/manifest.webmanifest']).toBeDefined();
    expect(text(pwa.files['src/app.html'])).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    const { zip, name } = await exportSvelteZip(store, { name: 'shop' });
    expect(name).toBe('shop');
    expect(Object.keys(unzipSync(zip))).toContain('shop/src/luna/routes.ts');
  });

  it("a re-export rewrites src/luna/ and static/'s site files, and keeps the developer's files", async () => {
    const out = path.join(dir, 'out-svelte');
    await writeSvelteProject(out, await exportSvelte(store));
    await writeFile(path.join(out, 'src/routes/+layout.svelte'), '<!-- mine -->');
    await writeFile(path.join(out, 'static/robots.txt'), 'old');
    const again = await writeSvelteProject(out, await exportSvelte(store));
    expect(again.kept).toContain('src/routes/+layout.svelte');
    expect(await readFile(path.join(out, 'src/routes/+layout.svelte'), 'utf8')).toBe('<!-- mine -->');
    expect(again.written).toContain('static/robots.txt');
  });
});

describe('browser tests in every exported app', () => {
  it('adds Playwright, the tests and the fake Luna to React, Vue, Angular and Svelte', async () => {
    for (const make of [exportReact, exportVue, exportAngular, exportSvelte]) {
      const r = await make(store, { pwa: true });
      const pkg = JSON.parse(text(r.files['package.json']));
      expect(pkg.devDependencies).toHaveProperty('@playwright/test');
      expect(pkg.scripts['test:e2e']).toBe('npm run build && playwright test');
      expect(pkg.scripts['e2e:install']).toBe('playwright install chromium');
      const config = text(r.files['playwright.config.ts']);
      expect(config).toContain("command: process.env.E2E_START || \"npm start\"");
      expect(config).toContain('LUNA_KEY: "pk_e2e_local"');
      expect(config).toContain('webServer: remote');
      expect(text(r.files['e2e/site.spec.ts'])).toContain("import { site } from '../src/luna/site';");
      expect(text(r.files['e2e/luna.setup.ts'])).toContain("req.headers['x-api-key'] !== LUNA_KEY");
      expect(text(r.files['.gitignore'])).toContain('playwright-report/');
      expect(text(r.files['README.md'])).toContain('## Before production: the browser tests');
      const site = text(r.files['src/luna/site.ts']);
      expect(site).toContain('pwa: true');
      expect(site).toMatch(/files: \[[^\]]*"robots\.txt"/);
      // A heading that is a field is not the page's text (Luna fills it).
      expect(site).toMatch(/path: "\/docs", [^\n]*text: undefined/);
    }
  });
});

describe('the desktop app (Electron)', () => {
  it('adds Electron to any of the four exports: the server inside, the cache, deep links, installers, its test', async () => {
    for (const [make, entry] of [
      [exportReact, 'dist/server/node.js'],
      [exportVue, 'dist/server/node.js'],
      [exportAngular, 'dist/my-site/server/server.mjs'],
      [exportSvelte, 'build/index.js'],
    ] as const) {
      const r = await make(store, { name: 'My site', desktop: true, pagesUrl: 'https://pages.example.com', key: 'pk_live' });
      const pkg = JSON.parse(text(r.files['package.json']));
      expect(pkg.main).toBe('electron/main.mjs');
      expect(pkg.devDependencies).toHaveProperty('electron');
      expect(pkg.devDependencies).toHaveProperty('electron-builder');
      expect(pkg.dependencies).toHaveProperty('electron-updater');
      expect(pkg.scripts.desktop).toBe('npm run build && electron .');
      expect(pkg.scripts['desktop:dist']).toContain('electron-builder');
      const main = text(r.files['electron/main.mjs']);
      expect(main).toContain(`path.join(root, ${JSON.stringify(entry)})`);
      expect(main).toContain('const SCHEME = "my-site";');
      expect(main).toContain("HOST: '127.0.0.1'");
      expect(JSON.parse(text(r.files['electron/luna.config.json']))).toEqual({ pagesUrl: 'https://pages.example.com', key: 'pk_live' });
      expect(text(r.files['electron-builder.config.cjs'])).toContain('schemes: ["my-site"]');
      expect(text(r.files['e2e-desktop/desktop.spec.ts'])).toContain('`my-site:/${target.path}`');
      expect(r.files['electron/icon.png']).toBeInstanceOf(Uint8Array);
      expect(text(r.files['README.md'])).toContain('## The desktop app (Electron)');
    }
    // Without the option, no Electron.
    expect((await exportVue(store)).files['electron/main.mjs']).toBeUndefined();
  });

  it('exports the desktop app alone: React inside, no PWA, no Deno', async () => {
    const r = await exportDesktop(store, { pwa: true });
    const pkg = JSON.parse(text(r.files['package.json']));
    expect(pkg.dependencies).toHaveProperty('react');
    expect(pkg.devDependencies).not.toHaveProperty('vite-plugin-pwa');
    expect(pkg.scripts['start:deno']).toBeUndefined();
    expect(r.files['server/deno.ts']).toBeUndefined();
    expect(text(r.files['README.md']).indexOf('## The desktop app')).toBeLessThan(text(r.files['README.md']).indexOf('## Run'));
  });

  it('makes a URL scheme and a PNG icon', () => {
    expect(schemeOf('fresh-house-cleaning')).toBe('fresh-house-cleaning');
    expect(schemeOf('123 shop')).toBe('luna123shop');
    const png = iconPng('#1976d2', 64);
    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });
});
