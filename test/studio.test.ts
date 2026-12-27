import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtemp, readFile, rm, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readArchive } from 'grapesjs-site-pages/archive';
import { unzipSync, strFromU8 } from 'fflate';
import { createStudio, type Studio } from '../src/server/studio';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const project = (html: string) => ({ assets: [], styles: [], pages: [{ frames: [{ component: { type: 'wrapper', components: html } }] }] });

let dir: string;
let server: Server;
let base: string;
let studio: Studio;
let dashboardCalls: Array<{ url: string; init?: RequestInit }> = [];

/** A fake dashboard for the sign-in and the proxy. */
const fakeDashboard: typeof fetch = async (input, init) => {
  const url = String(input);
  dashboardCalls.push({ url, init });
  const j = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ETag: '"3"' } });
  if (url === 'https://dash.example.com/studio/token') {
    const b = JSON.parse(String(init?.body));
    if (b.code !== 'good-code' || !b.code_verifier) return j(400, { error: 'invalid_grant' });
    return j(200, { access_token: 'lst_secret', token_type: 'Bearer', expires_in: 3600, developer: { name: 'Alex', email: 'a@x' } });
  }
  if (url.includes('/editor/fonts/')) throw new TypeError('fetch failed'); // the dashboard is down
  const auth = new Headers(init?.headers as HeadersInit).get('authorization');
  if (auth !== 'Bearer lst_secret') return j(401, { error: 'unauthorized' });
  if (url === 'https://dash.example.com/studio/v1/apps') return j(200, { items: [{ id: 'app1', name: 'Shop' }] });
  if (url === 'https://dash.example.com/studio/revoke') return new Response(null, { status: 204 });
  if (url.startsWith('https://dash.example.com/studio/v1/apps/app1/pages/api/editor/pages')) return j(200, { items: [], echo: { method: init?.method, ifMatch: new Headers(init?.headers as HeadersInit).get('if-match') } });
  return j(404, { error: 'not found' });
};

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'studio-'));
  dashboardCalls = [];
  studio = createStudio({ dir: path.join(dir, 'site'), saveDelay: 0, credentials: path.join(dir, 'creds.json'), fetch: fakeDashboard, dashboard: 'https://dash.example.com' });
  await studio.ready;
  server = createServer((req, res) => studio.handle(req, res, () => ((res.statusCode = 404), res.end('next'))));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const a = server.address() as { port: number };
  base = `http://localhost:${a.port}`;
});
afterEach(async () => {
  await studio.store.flush();
  await new Promise<void>((r) => server.close(() => r()));
  await rm(dir, { recursive: true, force: true });
});

const H = { 'X-Luna-Studio': '1', 'Content-Type': 'application/json' };
const call = async (method: string, p: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(base + p, { method, headers: { ...H, ...headers }, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: r.status, json, headers: r.headers };
};

describe('the editor contract over a folder', () => {
  it('creates, versions, lists and refuses stale writes', async () => {
    let r = await call('PUT', `/studio/local/editor/layouts/${ID(1)}`, { name: 'Main', data: project('<header>H</header><page-slot></page-slot>') });
    expect(r.status).toBe(201);
    expect(r.json.version).toBe(1);
    r = await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home', slug: '/', layout_id: ID(1), data: project('<p>home</p>'), values: { 'seo.title': 'Hi' } });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ slug: '/', layout_id: ID(1), page_kind: 'free', status: 'draft', values: { 'seo.title': 'Hi' } });
    r = await call('PUT', `/studio/local/editor/pages/${ID(3)}`, { name: 'About us' });
    expect(r.json.slug).toBe('/about-us');
    // Stale.
    r = await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home' }, { 'If-Match': '"7"' });
    expect(r.status).toBe(412);
    r = await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home!', values: { 'seo.title': null } }, { 'If-Match': '"1"' });
    expect(r.status).toBe(200);
    expect(r.json.version).toBe(2);
    expect(r.json.values).toEqual({});
    expect(r.json.data).toEqual(project('<p>home</p>')); // kept
    // Taken slug, bad refs, bad ids.
    expect((await call('PUT', `/studio/local/editor/pages/${ID(4)}`, { name: 'X', slug: '/' })).status).toBe(422);
    expect((await call('PUT', `/studio/local/editor/pages/${ID(4)}`, { name: 'X', layout_id: ID(9) })).status).toBe(422);
    expect((await call('PUT', `/studio/local/editor/pages/nope`, { name: 'X' })).status).toBe(422);
    r = await call('GET', '/studio/local/editor/pages');
    expect(r.json.items.map((p: any) => p.name)).toEqual(['Home!', 'About us']);
    expect(r.json.items[0].data).toBeUndefined();
    expect((await call('GET', '/studio/local/editor/site')).json).toMatchObject({ name: 'site', settings: {}, version: 1 });
  });

  it('publishes, keeps revisions, restores, unpublishes, deletes', async () => {
    await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home', slug: '/', data: project('<p>v1</p>') });
    let r = await call('POST', `/studio/local/editor/pages/${ID(2)}/publish`, { html: '<p>v1</p>', css: 'p{color:red}' }, { 'If-Match': '"1"' });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ revision: 1, warnings: [], record: { status: 'published', version: 2 } });
    await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home', data: project('<p>v2</p>') });
    r = await call('GET', `/studio/local/editor/pages/${ID(2)}/revisions`);
    expect(r.json.items).toHaveLength(1);
    expect(r.json.items[0]).toMatchObject({ revision: 1, live: true });
    r = await call('POST', `/studio/local/editor/pages/${ID(2)}/revisions/1/restore`);
    expect(r.json.data).toEqual(project('<p>v1</p>'));
    // A layout needs a slot.
    await call('PUT', `/studio/local/editor/layouts/${ID(1)}`, { name: 'L' });
    expect((await call('POST', `/studio/local/editor/layouts/${ID(1)}/publish`, { html: '<p>no slot</p>' })).status).toBe(422);
    r = await call('POST', `/studio/local/editor/pages/${ID(2)}/unpublish`);
    expect(r.json.status).toBe('draft');
    expect((await call('DELETE', `/studio/local/editor/pages/${ID(2)}`)).status).toBe(204);
    expect((await call('GET', `/studio/local/editor/pages/${ID(2)}`)).status).toBe(404);
  });

  it('keeps the site as an archive folder that reads back', async () => {
    await call('PUT', '/studio/local/editor/site', { name: 'Acme', settings: { custom_code: true }, data: project('') });
    await call('POST', '/studio/local/editor/site/publish', { css: 'body{margin:0}' });
    await call('PUT', `/studio/local/editor/layouts/${ID(1)}`, { name: 'Main', data: project('<page-slot></page-slot>') });
    await call('POST', `/studio/local/editor/layouts/${ID(1)}/publish`, { html: '<header>H</header><page-slot></page-slot>', css: 'header{x:y}' });
    await call('PUT', `/studio/local/editor/templates/${ID(5)}`, { name: 'Product', data: project('<h1 data-field="title">T</h1>') });
    await call('PUT', `/studio/local/editor/templates/${ID(5)}`, { name: 'Product', fields: [{ name: 'title', type: 'text' }] });
    await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home', slug: '/', layout_id: ID(1), data: project('<p>home</p>') });
    await call('POST', `/studio/local/editor/pages/${ID(2)}/publish`, { html: '<p>home</p>', css: '' });
    await call('PUT', `/studio/local/editor/pages/${ID(3)}`, { name: 'Post', slug: '/blog/post', data: project('<p>post</p>') });
    await studio.store.flush();

    const root = path.join(dir, 'site');
    const m = JSON.parse(await readFile(path.join(root, 'manifest.json'), 'utf8'));
    expect(m.format).toBe('grapesjs-pages-archive');
    expect(m.records.map((r: any) => r.dir).sort()).toEqual(['layouts/main', 'pages/blog/post', 'pages/index', 'site', 'templates/product']);
    expect(await readFile(path.join(root, 'pages/index/body.html'), 'utf8')).toBe('<p>home</p>');
    expect(await readFile(path.join(root, 'pages/index/index.html'), 'utf8')).toContain('<header>H</header><p>home</p>');
    expect(JSON.parse(await readFile(path.join(root, 'templates/product/fields.json'), 'utf8'))).toEqual([{ name: 'title', type: 'text' }]);
    expect(JSON.parse(await readFile(path.join(root, 'site/settings.json'), 'utf8'))).toEqual({ custom_code: true });
    expect(existsSync(path.join(root, '.studio/state.json'))).toBe(true);

    // A rename moves the folder; the old one goes when it is empty.
    await call('PUT', `/studio/local/editor/pages/${ID(3)}`, { name: 'Post', slug: '/news/post' });
    await studio.store.flush();
    expect(existsSync(path.join(root, 'pages/news/post/project.json'))).toBe(true);
    expect(existsSync(path.join(root, 'pages/blog'))).toBe(false);

    // The export is the same archive.
    const zip = await fetch(base + '/studio/api/export.zip');
    expect(zip.headers.get('content-type')).toBe('application/zip');
    const arc = readArchive(new Uint8Array(await zip.arrayBuffer()));
    expect(arc.records.map((r) => r.kind).sort()).toEqual(['layout', 'page', 'page', 'site', 'template']);

    // Edited in another tool, then read again: the record follows the HTML, with a new version.
    await writeFile(path.join(root, 'pages/index/body.html'), '<p>edited</p>');
    const r = await call('POST', '/studio/api/reload');
    expect(r.json.edited).toEqual([ID(2)]);
    const home = (await call('GET', `/studio/local/editor/pages/${ID(2)}`)).json;
    expect(home.data.pages[0].frames[0].component).toBe('<p>edited</p>');
    expect(home.version).toBe(3);
    expect(home.layout_id).toBe(ID(1));
    expect(home.status).toBe('published');
    // Versions survive a restart.
    const again = createStudio({ dir: root, saveDelay: 0, credentials: path.join(dir, 'creds.json') });
    await again.ready;
    expect(again.store.get('page', ID(3)).version).toBe(2);
  });

  it('serves grapesjs-storage 1.x: templates, data per page, languages, in content/', async () => {
    const T = 'tpl-product';
    let r = await call('PUT', `/studio/local/content/templates/${T}`, { name: 'Product', fields: [{ id: 'f1', name: 'title', type: 'text', translatable: true }, { id: 'f2', name: 'price', type: 'number' }] });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ id: T, name: 'Product', version: 1 });
    expect((await call('GET', '/studio/local/content/templates')).json.items.map((t: any) => t.name)).toEqual(['Product']);
    r = await call('PUT', `/studio/local/content/templates/${T}`, { name: 'Product', fields: [{ id: 'f1', name: 'title', type: 'text' }] });
    expect(r.json.version).toBe(2);

    // A page and a data record of it (data_of); the data is an entry with the page's id.
    await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Grinder', slug: '/grinder', values: { 'storage.template': T } });
    r = await call('PUT', `/studio/local/editor/pages/${ID(3)}`, { name: 'Product 1', slug: '/grinder/1', data_of: ID(2) });
    expect(r.json.data_of).toBe(ID(2));
    r = await call('PUT', `/studio/local/content/entries/${ID(2)}`, { template_id: T, name: 'Grinder', values: { title: { 'uk-ua': 'Кавомолка', 'en-gb': 'Grinder' }, price: 1200 } });
    expect(r.status).toBe(201);
    r = await call('PUT', `/studio/local/content/entries/${ID(2)}`, { values: { price: null } }, { 'If-Match': '"1"' });
    expect(r.json.values).toEqual({ title: { 'uk-ua': 'Кавомолка', 'en-gb': 'Grinder' } });
    expect((await call('PUT', `/studio/local/content/entries/${ID(2)}`, { values: {} }, { 'If-Match': '"1"' })).status).toBe(412);
    r = await call('POST', `/studio/local/content/entries/${ID(2)}/publish`, undefined, { 'If-Match': '"2"' });
    expect(r.json).toMatchObject({ status: 'published', version: 3 });
    expect((await call('GET', `/studio/local/content/entries?template=${T}`)).json.items).toHaveLength(1);

    // Languages: 404 until set.
    expect((await call('GET', '/studio/local/content/languages')).status).toBe(404);
    r = await call('PUT', '/studio/local/content/languages', { default: 'uk-ua', enabled: ['en-gb', 'uk-ua'] });
    expect(r.json).toEqual({ default: 'uk-ua', enabled: ['uk-ua', 'en-gb'] });
    expect((await call('PUT', '/studio/local/content/languages', { default: 'UA', enabled: [] })).status).toBe(422);
    expect((await call('PUT', '/studio/local/content/languages', { default: '', enabled: [] })).json).toEqual({ default: '', enabled: [] });
    expect((await call('GET', '/studio/local/content/languages')).status).toBe(404);
    await call('PUT', '/studio/local/content/languages', { default: 'uk-ua', enabled: ['en-gb', 'uk-ua'] });

    // In the folder, and read back by a new studio.
    const root = path.join(dir, 'site');
    expect(JSON.parse(await readFile(path.join(root, `content/templates/${T}.json`), 'utf8')).name).toBe('Product');
    expect(JSON.parse(await readFile(path.join(root, `content/entries/${ID(2)}.json`), 'utf8')).published.title['en-gb']).toBe('Grinder');
    await studio.store.flush();
    const again = createStudio({ dir: root, saveDelay: 0, credentials: path.join(dir, 'creds.json') });
    await again.ready;
    await again.content.load();
    expect(again.content.languages).toEqual({ default: 'uk-ua', enabled: ['uk-ua', 'en-gb'] });
    expect(again.store.get('page', ID(3)).data_of).toBe(ID(2));

    // Deleting the page takes its data records; deleting a template leaves the data.
    expect((await call('DELETE', `/studio/local/editor/pages/${ID(2)}`)).status).toBe(204);
    expect((await call('GET', `/studio/local/editor/pages/${ID(3)}`)).status).toBe(404);
    expect((await call('DELETE', `/studio/local/content/templates/${T}`)).status).toBe(204);
    expect((await call('GET', `/studio/local/content/entries/${ID(2)}`)).status).toBe(200);
  });

  it('keeps linked components (contract 2.1): /components, in the folder', async () => {
    let r = await call('PUT', `/studio/local/editor/components/${ID(7)}`, { name: 'Header', data: project('<header>H</header>') });
    expect(r.status).toBe(201);
    expect(r.json.kind).toBe('component');
    r = await call('POST', `/studio/local/editor/components/${ID(7)}/publish`, { html: '<header>H</header>', css: 'header{a:b}' });
    expect(r.status).toBe(200);
    expect((await call('GET', '/studio/local/editor/components')).json.items.map((c: any) => c.name)).toEqual(['Header']);
    await studio.store.flush();
    const again = createStudio({ dir: path.join(dir, 'site'), saveDelay: 0, credentials: path.join(dir, 'creds.json') });
    await again.ready;
    expect(again.store.get('component', ID(7)).name).toBe('Header');
  });

  it('previews a published page in its layout', async () => {
    await call('PUT', `/studio/local/editor/layouts/${ID(1)}`, { name: 'Main' });
    await call('POST', `/studio/local/editor/layouts/${ID(1)}/publish`, { html: '<main><page-slot></page-slot></main>', css: 'main{a:b}' });
    await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home', slug: '/', layout_id: ID(1) });
    let r = await fetch(`${base}/studio/preview/${ID(2)}`);
    expect(r.status).toBe(404);
    await call('POST', `/studio/local/editor/pages/${ID(2)}/publish`, { html: '<p>x</p>', css: 'p{c:d}' });
    r = await fetch(`${base}/studio/preview/${ID(2)}`);
    const html = await r.text();
    expect(html).toContain('<main><p>x</p></main>');
    expect(html).toContain('main{a:b}');
    expect(r.headers.get('content-security-policy')).toContain('sandbox');
  });

  it('previews and exports sign-in pages: the runtime, gates in place of bodies for signed-in visitors only', async () => {
    const cfg = (page?: object) =>
      `<script type="application/json" data-luna-auth-config>${JSON.stringify({ auth: 'https://auth.example.com', pages: 'https://pages.example.com', key: 'pk_live_x', ...(page ? { page } : {}) })}</script>`;
    await call('PUT', `/studio/local/editor/layouts/${ID(1)}`, { name: 'Main' });
    await call('POST', `/studio/local/editor/layouts/${ID(1)}/publish`, {
      html: `<header><button data-luna-auth="signin" data-luna-auth-after="/account">Sign in</button></header><main><page-slot></page-slot></main>${cfg()}`,
      css: '',
    });
    const pages: Array<[number, string, string, Record<string, unknown>, string, number?]> = [
      [2, 'Home', '/', {}, '<p>Welcome</p>'],
      [3, 'Account', '/account', { access: 'users', 'access.redirect': '/login' }, `<h1>Secret plan</h1>${cfg({ access: 'users', redirect: '/login' })}`],
      [4, 'Settings', '/account/settings', {}, '<p>Secret settings</p>', 3],
      [5, 'Sign in', '/login', { access: 'guests' }, `<p>Sign in here</p>${cfg({ access: 'guests', redirect: '/account' })}`],
    ];
    for (const [n, name, slug, values, html, parent] of pages) {
      await call('PUT', `/studio/local/editor/pages/${ID(n)}`, { name, slug, layout_id: ID(1), values, parent_id: parent ? ID(parent) : null });
      expect((await call('POST', `/studio/local/editor/pages/${ID(n)}/publish`, { html, css: '' })).status).toBe(200);
    }
    // The preview shows everything, with the runtime (its preview switch).
    const pv = await (await fetch(`${base}/studio/preview/${ID(3)}`)).text();
    expect(pv).toContain('<h1>Secret plan</h1>');
    expect(pv).toContain('<script src="/runtime/luna-auth.js" defer></script>');

    const r = await fetch(`${base}/studio/api/export-pages.zip`, { headers: H });
    expect(r.status).toBe(200);
    const files = unzipSync(new Uint8Array(await r.arrayBuffer()));
    const f = (n: string) => strFromU8(files[n]);
    expect(Object.keys(files).sort()).toEqual(['account-settings.html', 'account.html', 'index.html', 'llms-full.txt', 'llms.txt', 'login.html', 'luna-auth.js', 'robots.txt', 'style.css']);
    expect(f('luna-auth.js')).toContain('luna-auth');
    expect(f('llms-full.txt')).not.toContain('Secret settings');
    expect(f('llms.txt')).not.toContain('account');
    // Only for signed-in visitors (also by the parent): the gate and the settings, never the body.
    expect(f('account.html')).toContain('<div data-luna-auth-gate="/account"></div>');
    expect(f('account.html')).not.toContain('Secret plan');
    expect(f('account.html')).toContain('"redirect":"login.html"');
    expect(f('account-settings.html')).toContain('<div data-luna-auth-gate="/account/settings"></div>');
    expect(f('account-settings.html')).not.toContain('Secret settings');
    // Others whole; links of the buttons and the redirects go to the files.
    expect(f('login.html')).toContain('<p>Sign in here</p>');
    expect(f('login.html')).toContain('"redirect":"account.html"');
    expect(f('index.html')).toContain('data-luna-auth-after="account.html"');
    expect(f('index.html')).toContain('<script src="luna-auth.js" defer></script>');
  });

  it('replaces the folder designs with an archive (a pull), entries stay', async () => {
    await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Old', slug: '/' });
    await call('PUT', `/studio/local/editor/templates/${ID(5)}`, { name: 'Product' });
    await call('PUT', `/studio/local/content/entries/${ID(2)}`, { template_id: 'tpl', name: 'Old' });
    const zip = new Uint8Array(await (await fetch(base + '/studio/api/export.zip')).arrayBuffer());
    await call('PUT', `/studio/local/editor/pages/${ID(3)}`, { name: 'Extra' });
    const r = await fetch(base + '/studio/api/import', { method: 'POST', headers: { 'X-Luna-Studio': '1' }, body: zip });
    expect((await r.json()).records).toBe(3);
    const pages = (await call('GET', '/studio/local/editor/pages')).json.items.map((p: any) => p.name).sort();
    expect(pages).toEqual(['Old']);
    expect((await call('GET', `/studio/local/content/entries/${ID(2)}`)).json.name).toBe('Old');
    expect((await fetch(base + '/studio/api/import', { method: 'POST', headers: { 'X-Luna-Studio': '1' }, body: 'junk' })).status).toBe(422);
  });
});

describe('guards', () => {
  it('needs the studio header to change anything, and a local Host', async () => {
    const r = await fetch(`${base}/studio/local/editor/pages/${ID(1)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"name":"x"}' });
    expect(r.status).toBe(403);
    const port = (server.address() as { port: number }).port;
    const other = await new Promise<number>((resolve) => {
      const req = require('node:http').request({ host: '127.0.0.1', port, path: '/studio/api/state', headers: { Host: 'evil.test' } }, (res: any) => resolve(res.statusCode));
      req.end();
    });
    expect(other).toBe(403);
    // Not ours: passed on.
    expect((await fetch(`${base}/index.html`)).status).toBe(404);
  });
});

describe('signing in to a dashboard', () => {
  it('runs the code flow with PKCE, keeps the token server-side and proxies with it', async () => {
    let r = await call('POST', '/studio/api/sign-in', { url: 'dash.example.com' });
    const loc = new URL(r.json.location);
    expect(loc.origin + loc.pathname).toBe('https://dash.example.com/studio/authorize');
    expect(loc.searchParams.get('code_challenge_method')).toBe('S256');
    expect(loc.searchParams.get('redirect_uri')).toBe(`${base}/studio/auth/callback`);
    expect(loc.searchParams.get('client_id')).toBe('luna-studio');
    const state = loc.searchParams.get('state')!;

    // A wrong state is refused.
    r = await call('GET', `/studio/auth/callback?code=good-code&state=nope`);
    expect(r.status).toBe(400);
    r = await call('GET', `/studio/auth/callback?code=good-code&state=${state}`);
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toBe('/');
    const tokenCall = dashboardCalls.find((c) => c.url.endsWith('/studio/token'))!;
    const sent = JSON.parse(String(tokenCall.init!.body));
    // The verifier hashes to the challenge.
    const { createHash } = await import('node:crypto');
    const challenge = createHash('sha256').update(sent.code_verifier).digest('base64url');
    expect(challenge).toBe(loc.searchParams.get('code_challenge'));
    // A state works once.
    expect((await call('GET', `/studio/auth/callback?code=good-code&state=${state}`)).status).toBe(400);

    r = await call('GET', '/studio/api/state');
    expect(r.json.current).toBe('https://dash.example.com');
    expect(JSON.stringify(r.json)).not.toContain('lst_secret');
    expect(r.json.accounts[0].developer).toEqual({ name: 'Alex', email: 'a@x' });
    expect((await call('GET', '/studio/api/apps')).json.items).toEqual([{ id: 'app1', name: 'Shop' }]);

    r = await call('GET', '/studio/remote/app1/pages/editor/pages', undefined, { 'If-Match': '"2"' });
    expect(r.status).toBe(200);
    expect(r.json.echo).toEqual({ method: 'GET', ifMatch: '"2"' });
    expect(r.headers.get('etag')).toBe('"3"');
    const creds = JSON.parse(await readFile(path.join(dir, 'creds.json'), 'utf8'));
    expect(creds.accounts[0].token).toBe('lst_secret');

    // Nothing outside the application's API.
    const raw = (p: string) =>
      new Promise<number>((resolve) => {
        const port = (server.address() as { port: number }).port;
        const r = require('node:http').request({ host: '127.0.0.1', port, path: p, headers: { Host: `localhost:${port}` } }, (res: any) => resolve(res.statusCode));
        r.end();
      });
    expect(await raw('/studio/remote/app1/pages/editor/../../../../revoke')).toBe(400);
    expect(await raw('/studio/remote/app1/pages/editor/%2e%2e/x')).toBe(400);
    expect(await raw('/studio/remote/app1/pages/editor%2f..%2fx')).toBe(400);

    await call('POST', '/studio/api/sign-out');
    expect(dashboardCalls.some((c) => c.url.endsWith('/studio/revoke'))).toBe(true);
    expect((await call('GET', '/studio/api/apps')).status).toBe(401);
  });

  it('answers 502 when the fonts catalogues cannot be reached', async () => {
    const r = await call('GET', '/studio/fonts/google/v1/fonts');
    expect(r.status).toBe(502);
    expect(r.json.error).toContain('https://dash.example.com');
  });

  it('refuses plain http to a remote dashboard', async () => {
    const r = await call('POST', '/studio/api/sign-in', { url: 'http://dash.example.com' });
    expect(r.status).toBe(422);
  });

  it('allows plain http to a local dashboard (localhost, *.local, *.test)', async () => {
    for (const url of ['http://dash.test', 'dash.local', 'localhost:8000']) {
      const r = await call('POST', '/studio/api/sign-in', { url });
      expect(r.status).toBe(200);
      expect(new URL(r.json.location).protocol).toBe('http:');
    }
  });
});

it('keeps only its own files in the folder', async () => {
  await call('PUT', `/studio/local/editor/pages/${ID(2)}`, { name: 'Home', slug: '/' });
  await studio.store.flush();
  const top = (await readdir(path.join(dir, 'site'))).sort();
  expect(top).toEqual(['.studio', 'manifest.json', 'pages', 'site']);
});

describe('the forms over a folder (grapesjs-forms REST contract)', () => {
  const form = { name: 'Contact', fields: [{ id: 'f1', type: 'email', name: 'email', label: 'Email', required: true }, { id: 'f2', type: 'file', name: 'cv' }] };

  it('keeps forms in forms/ with versions, and refuses stale writes', async () => {
    let r = await call('PUT', '/studio/local/forms/forms/contact', form);
    expect(r.status).toBe(201);
    expect(r.headers.get('etag')).toBe('"1"');
    expect(JSON.parse(await readFile(path.join(dir, 'site/forms/contact.json'), 'utf8'))).toEqual(form);
    r = await call('PUT', '/studio/local/forms/forms/contact', { ...form, name: 'Contact us' }, { 'If-Match': '"7"' });
    expect(r.status).toBe(412);
    r = await call('PUT', '/studio/local/forms/forms/contact', { ...form, name: 'Contact us' }, { 'If-Match': '"1"' });
    expect(r.status).toBe(200);
    expect(r.json.version).toBe(2);
    expect((await call('GET', '/studio/local/forms/forms')).json.items.map((f: any) => f.name)).toEqual(['Contact us']);
    expect((await call('PUT', '/studio/local/forms/forms/bad id', form)).status).toBe(422);

    // A new studio on the same folder reads them back, with their versions.
    const again = createStudio({ dir: path.join(dir, 'site'), credentials: path.join(dir, 'creds.json') });
    await again.forms.load();
    expect(again.forms.get('contact').version).toBe(2);
  });

  it('checks submissions by the plugin\'s rules and keeps them in .studio', async () => {
    await call('PUT', '/studio/local/forms/forms/contact', form);
    let r = await call('POST', '/studio/local/forms/forms/contact/submissions', { data: { email: 'nope' }, meta: { url: 'http://x/' } });
    expect(r.status).toBe(422);
    expect(r.json.errors.email).toBeTruthy();
    r = await call('POST', '/studio/local/forms/forms/contact/submissions', { data: { email: 'a@b.test', _gjsf_hp: 'bot' } });
    expect(r.status).toBe(201);
    expect((await call('GET', '/studio/local/forms/forms/contact/submissions')).json.total).toBe(0);

    // Multipart with a file.
    const fd = new FormData();
    fd.append('email', 'a@b.test');
    fd.append('cv', new Blob(['%PDF'], { type: 'application/pdf' }), 'cv.pdf');
    fd.append('_meta', JSON.stringify({ url: 'http://x/', page_id: 'p1', secret: 'no' }));
    const up = await fetch(base + '/studio/local/forms/forms/contact/submissions', { method: 'POST', headers: { 'X-Luna-Studio': '1' }, body: fd });
    expect(up.status).toBe(201);
    const sid = (await up.json()).id;
    const list = (await call('GET', '/studio/local/forms/forms/contact/submissions')).json;
    expect(list.total).toBe(1);
    expect(list.items[0].data).toEqual({ email: 'a@b.test', cv: [{ name: 'cv.pdf', size: 4, type: 'application/pdf' }] });
    expect(list.items[0].meta).toEqual({ url: 'http://x/', page_id: 'p1', preview: true });
    expect(await readFile(path.join(dir, 'site/.studio/uploads/contact', sid, 'cv.pdf'), 'utf8')).toBe('%PDF');

    expect((await call('DELETE', `/studio/local/forms/forms/contact/submissions/${sid}`)).status).toBe(204);
    expect(existsSync(path.join(dir, 'site/.studio/uploads/contact', sid))).toBe(false);
    expect((await call('DELETE', '/studio/local/forms/forms/contact')).status).toBe(204);
    expect(existsSync(path.join(dir, 'site/forms/contact.json'))).toBe(false);
    expect((await call('GET', '/studio/local/forms/forms/contact')).status).toBe(404);
  });

  it('forwards the forms API of an application to the dashboard', async () => {
    await writeFile(path.join(dir, 'creds.json'), JSON.stringify({ current: 'https://dash.example.com', accounts: [{ url: 'https://dash.example.com', token: 'lst_secret', developer: {} }] }));
    await call('GET', '/studio/remote/app1/forms/forms');
    expect(dashboardCalls.at(-1)!.url).toBe('https://dash.example.com/studio/v1/apps/app1/forms/api/forms');
  });
});
