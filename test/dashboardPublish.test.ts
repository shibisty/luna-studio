import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SiteStore } from '../src/server/siteStore';
import { editorApi } from '../src/server/localApi';
import { ContentStore, contentApi } from '../src/server/contentStore';
import { Remote } from '../src/server/remote';
import { publishToDashboard, readDashboardLink, writeDashboardLink } from '../src/server/dashboardPublish';
import { createStudio } from '../src/server/studio';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const project = (html: string) => ({ assets: [], styles: [], pages: [{ frames: [{ component: { type: 'wrapper', components: html } }] }] });

let dir: string;
let local: SiteStore;
let dash: SiteStore;
let dashContent: ContentStore;
let server: Server;
let base: string;
let remote: Remote;
const calls: string[] = [];
const uploads: string[] = [];

/** The dashboard: the application app1's editor API over a second folder (the same contract), behind the studio token. */
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'luna-dash-'));
  local = new SiteStore(path.join(dir, 'local'), { saveDelay: 0 });
  dash = new SiteStore(path.join(dir, 'dash'), { saveDelay: 0 });
  await local.load();
  await dash.load();
  dashContent = new ContentStore(path.join(dir, 'dash'));
  server = createServer((req, res) => {
    const ct = (req.url || '').match(/^\/studio\/v1\/apps\/app1\/pages\/api\/content(\/.*)$/);
    if (ct && req.headers.authorization === 'Bearer lst_ok') return void contentApi(dashContent, req as any, res as any, ct[1]);
    if (req.url === '/studio/v1/apps/app1/files/api/files') {
      const parts: Buffer[] = [];
      req.on('data', (c) => parts.push(c));
      return void req.on('end', () => {
        const name = /filename="([^"]+)"/.exec(Buffer.concat(parts).toString('latin1'))?.[1];
        uploads.push(String(name));
        res.end(JSON.stringify({ id: name, url: `https://files.test/${name}` }));
      });
    }
    const m = (req.url || '').match(/^\/studio\/v1\/apps\/app1\/pages\/api\/editor(\/.*)?$/);
    calls.push(`${req.method} ${m ? m[1] || '/' : req.url}`);
    if (req.headers.authorization !== 'Bearer lst_ok') {
      res.statusCode = 401;
      return res.end('{}');
    }
    if (!m) {
      res.statusCode = 404;
      return res.end('{"error":"not found"}');
    }
    void editorApi(dash, req as any, res as any, m[1] || '/');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  const creds = path.join(dir, 'creds.json');
  await writeFile(creds, JSON.stringify({ current: base, accounts: [{ url: base, token: 'lst_ok', developer: {}, created_at: new Date().toISOString() }] }));
  remote = new Remote(creds);
  calls.length = 0;
  uploads.length = 0;
});

const stores: SiteStore[] = [];

afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  for (const s of [local, dash, ...stores.splice(0)]) await s.flush();
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
});

/** A layout, a parent page and its child, all published here. */
function seed() {
  local.put('layout', ID(1), { name: 'Main', data: project('<header>H</header><page-slot></page-slot>') }, null);
  local.publish('layout', ID(1), { html: '<header>H</header><page-slot></page-slot>', css: 'header{color:red}' }, null);
  local.put('page', ID(2), { name: 'Docs', slug: '/docs', layout_id: ID(1), data: project('<h1>Docs</h1>') }, null);
  local.publish('page', ID(2), { html: '<h1>Docs</h1>', css: '' }, null);
  local.put('page', ID(3), { name: 'Install', slug: '/docs/install', layout_id: ID(1), parent_id: ID(2), values: { 'seo.title': 'Install' }, data: project('<h1>Install</h1>') }, null);
  local.publish('page', ID(3), { html: '<h1>Install</h1>', css: 'h1{margin:0}', head: '<title>Install</title>' }, null);
}

describe('publishing a local record to a dashboard application', () => {
  it('takes the site’s SEO settings along; what was changed there since is kept; icons become files once', async () => {
    seed();
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    const link = () => readDashboardLink(local.dir)!;
    const set = (v: Record<string, unknown>) => local.putSite({ settings: { ...(local.records.get('site')!.settings as object), ...v } }, null);
    const there = () => dash.records.get('site')!.settings as Record<string, any>;
    writeDashboardLink(local.dir, { url: base, app: 'app1', name: 'App' });
    dash.putSite({ settings: { custom_code: true, 'org.name': 'Theirs' } }, null);
    set({ 'site.url': 'https://a.test', 'site.name': 'A', 'org.name': 'Ours', custom_code: false, 'favicon.icons': [{ alias: 'main', main: true, png: { '32': png, '180': png } }, { alias: 'msg', png: { '32': png } }] });
    let r = await publishToDashboard(local, remote, 'app1', 'page', ID(2));
    expect(there()).toMatchObject({ custom_code: true, 'site.url': 'https://a.test', 'org.name': 'Theirs' });
    expect(r.warnings.join()).toMatch(/its own org\.name/);
    expect(there()['favicon.icons'][0].png).toEqual({ '32': 'https://files.test/favicon-32x32.png', '180': 'https://files.test/favicon-180x180.png' });
    expect(uploads).toEqual(['favicon-32x32.png', 'favicon-180x180.png', 'favicon-msg-32x32.png']);

    // ours changed: sent; theirs changed: kept; the icons are not uploaded again
    set({ 'site.name': 'B' });
    dash.putSite({ settings: { ...there(), 'site.url': 'https://real.test' } }, null);
    r = await publishToDashboard(local, remote, 'app1', 'page', ID(2));
    expect(there()).toMatchObject({ 'site.name': 'B', 'site.url': 'https://real.test' });
    expect(uploads).toHaveLength(3);
    set({ 'site.url': 'https://b.test' });
    r = await publishToDashboard(local, remote, 'app1', 'page', ID(2));
    expect(there()['site.url']).toBe('https://real.test');
    expect(r.warnings.join()).toMatch(/site\.url/);
    // taken away here: taken away there
    set({ 'site.name': undefined });
    await publishToDashboard(local, remote, 'app1', 'page', ID(2));
    expect('site.name' in there()).toBe(false);
    expect(link().settings).toBeTruthy();
  });

  it('takes a data record with its page, the template and the data', async () => {
    const c = new ContentStore(path.join(dir, 'local'));
    const text = (name: string) => ({ name, type: 'text' });
    await c.putTemplate(ID(90), { name: 'Product', fields: [text('title')] });
    local.put('page', ID(80), { name: 'Product', slug: '/products', data: project('<h1 data-storage-field="title"></h1>'), values: { 'storage.template': ID(90) } }, null);
    local.put('page', ID(81), { name: 'Chair', slug: '/products/chair', parent_id: ID(80), data_of: ID(80), data: null }, null);
    await c.putEntry(ID(80), { template_id: ID(90), values: { title: 'Lamp' } }, null);
    await c.putEntry(ID(81), { template_id: ID(90), values: { title: 'Chair' } }, null);
    local.publish('page', ID(80), { html: '<h1 data-storage-field="title">Lamp</h1>', css: '' }, null);
    local.publish('page', ID(81), { html: '<h1 data-storage-field="title">Chair</h1>', css: '' }, null);
    // The application has the template already, with a field of its own, and an older value of the record.
    await dashContent.load();
    await dashContent.putTemplate(ID(90), { name: 'Product', fields: [text('extra')] });
    await dashContent.putEntry(ID(81), { template_id: ID(90), values: { title: 'Old', extra: 'x' } }, null);

    const r = await publishToDashboard(local, remote, 'app1', 'page', ID(81), c);
    expect(r.records.map((x) => [x.name, x.published])).toEqual([['Product', true], ['Chair', true]]);
    expect(dash.get('page', ID(81)).data_of).toBe(ID(80));
    expect(dashContent.entries.get(ID(80))!.values).toEqual({ title: 'Lamp' });
    expect(dashContent.entries.get(ID(81))!.values).toEqual({ title: 'Chair' });
    expect((dashContent.templates.get(ID(90))!.fields as any[]).map((f) => f.name)).toEqual(['title', 'extra']);
    expect(r.warnings.join()).toMatch(/also has extra/);
  });

  it('adds what the page needs there, then publishes it with what the editor sent', async () => {
    seed();
    const rep = await publishToDashboard(local, remote, 'app1', 'page', ID(3));
    expect(rep.records.map((r) => [r.name, r.created, r.published])).toEqual([
      ['Main', true, true],
      ['Docs', true, true],
      ['Install', true, true],
    ]);
    const page = dash.get('page', ID(3));
    expect(page.status).toBe('published');
    expect(page.published).toEqual({ html: '<h1>Install</h1>', css: 'h1{margin:0}' });
    expect(page.layout_id).toBe(ID(1));
    expect(page.parent_id).toBe(ID(2));
    expect(page.values).toEqual({ 'seo.title': 'Install' });
    expect(dash.get('layout', ID(1)).published?.css).toBe('header{color:red}');
    // The head the editor made for the local publish went along.
    expect(dash.lastPublish.get(`page:${ID(3)}`)?.head).toBe('<title>Install</title>');
    expect(calls.filter((c) => c.startsWith('POST')).length).toBe(3);
  });

  it('leaves what the application has, and matches a page by its address', async () => {
    seed();
    // The application already has the layout (changed there) and its own "/docs/install" with another id.
    dash.put('layout', ID(1), { name: 'Main', data: project('<nav>theirs</nav><page-slot></page-slot>') }, null);
    dash.put('page', ID(2), { name: 'Docs', slug: '/docs', layout_id: ID(1) }, null);
    dash.put('page', ID(9), { name: 'Old install', slug: '/docs/install', parent_id: ID(2) }, null);
    const rep = await publishToDashboard(local, remote, 'app1', 'page', ID(3));
    expect(rep.records.map((r) => [r.name, r.id, r.created])).toEqual([['Install', ID(9), false]]);
    expect(dash.get('page', ID(9)).name).toBe('Install');
    expect(dash.get('page', ID(9)).status).toBe('published');
    expect(dash.list('page').filter((p) => p.slug === '/docs/install')).toHaveLength(1);
    expect(JSON.stringify(dash.get('layout', ID(1)).data)).toContain('theirs');
  });

  it('publishes the site styles, and refuses entries and what is not published here', async () => {
    local.publish('site', 'site', { css: ':root{--brand:#123}' }, null);
    const rep = await publishToDashboard(local, remote, 'app1', 'site', 'site');
    expect(rep.records).toEqual([{ kind: 'site', name: expect.any(String), id: 'site', created: false, published: true }]);
    expect(dash.get('site', 'site').published?.css).toBe(':root{--brand:#123}');

    local.put('page', ID(5), { name: 'Draft', slug: '/draft' }, null);
    await expect(publishToDashboard(local, remote, 'app1', 'page', ID(5))).rejects.toThrow(/Publish it here first/);
  });

  it('runs from the studio, which remembers the application for the folder', async () => {
    const studio = createStudio({ dir: path.join(dir, 'local'), saveDelay: 0, credentials: path.join(dir, 'creds.json') });
    await studio.ready;
    stores.push(studio.store);
    // The studio's own store: seed it the same way.
    const s = studio.store;
    s.put('layout', ID(1), { name: 'Main' }, null);
    s.publish('layout', ID(1), { html: '<page-slot></page-slot>', css: '' }, null);
    s.put('page', ID(4), { name: 'Home', slug: '/', layout_id: ID(1) }, null);
    s.publish('page', ID(4), { html: '<p>Hi</p>', css: '' }, null);
    const app = createServer((req, res) => studio.handle(req as any, res as any, () => ((res.statusCode = 404), res.end())));
    await new Promise<void>((r) => app.listen(0, '127.0.0.1', () => r()));
    const url = `http://127.0.0.1:${(app.address() as any).port}`;
    try {
      // A publish that does not go through (the page is a draft here) leaves the folder publishing nowhere…
      s.put('page', ID(5), { name: 'Draft', slug: '/draft', layout_id: ID(1) }, null);
      const send = (id: string, appId: string, name: string) =>
        fetch(`${url}/studio/api/dashboard/publish`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Luna-Studio': '1' }, body: JSON.stringify({ kind: 'page', id, app: appId, name }) });
      expect((await send(ID(5), 'app1', 'Shop')).status).toBe(422);
      expect(readDashboardLink(path.join(dir, 'local'))).toBeNull();
      const r = await fetch(`${url}/studio/api/dashboard/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Luna-Studio': '1' },
        body: JSON.stringify({ kind: 'page', id: ID(4), app: 'app1', name: 'Shop' }),
      });
      expect(r.status).toBe(200);
      expect((await r.json()).records.at(-1)).toMatchObject({ name: 'Home', published: true });
      expect(dash.get('page', ID(4)).published?.html).toBe('<p>Hi</p>');
      expect(readDashboardLink(path.join(dir, 'local'))).toEqual({ url: base, app: 'app1', name: 'Shop' });
      // …and later, where it published before: not at the application of the failed try.
      expect((await send(ID(5), 'app2', 'Other')).status).toBe(422);
      expect(readDashboardLink(path.join(dir, 'local'))).toMatchObject({ app: 'app1', name: 'Shop' });
      const g = await (await fetch(`${url}/studio/api/dashboard`)).json();
      expect(g).toEqual({ current: base, link: { url: base, app: 'app1', name: 'Shop' } });
      // Without the studio header a page elsewhere cannot make it publish.
      const bad = await fetch(`${url}/studio/api/dashboard/publish`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      expect(bad.status).toBe(403);
      expect(JSON.parse(await readFile(path.join(dir, 'local', '.studio', 'dashboard.json'), 'utf8')).app).toBe('app1');
    } finally {
      await new Promise<void>((r) => app.close(() => r()));
    }
  });
});
