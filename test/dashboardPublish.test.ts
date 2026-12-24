import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SiteStore } from '../src/server/siteStore';
import { editorApi } from '../src/server/localApi';
import { Remote } from '../src/server/remote';
import { publishToDashboard, readDashboardLink } from '../src/server/dashboardPublish';
import { createStudio } from '../src/server/studio';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const project = (html: string) => ({ assets: [], styles: [], pages: [{ frames: [{ component: { type: 'wrapper', components: html } }] }] });

let dir: string;
let local: SiteStore;
let dash: SiteStore;
let server: Server;
let base: string;
let remote: Remote;
const calls: string[] = [];

/** The dashboard: the application app1's editor API over a second folder (the same contract), behind the studio token. */
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'luna-dash-'));
  local = new SiteStore(path.join(dir, 'local'), { saveDelay: 0 });
  dash = new SiteStore(path.join(dir, 'dash'), { saveDelay: 0 });
  await local.load();
  await dash.load();
  server = createServer((req, res) => {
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
      const r = await fetch(`${url}/studio/api/dashboard/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Luna-Studio': '1' },
        body: JSON.stringify({ kind: 'page', id: ID(4), app: 'app1', name: 'Shop' }),
      });
      expect(r.status).toBe(200);
      expect((await r.json()).records.at(-1)).toMatchObject({ name: 'Home', published: true });
      expect(dash.get('page', ID(4)).published?.html).toBe('<p>Hi</p>');
      expect(readDashboardLink(path.join(dir, 'local'))).toEqual({ url: base, app: 'app1', name: 'Shop' });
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
