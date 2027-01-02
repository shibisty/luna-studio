import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { SiteStore } from '../src/server/siteStore';
import { ContentStore } from '../src/server/contentStore';
import { packProject } from '../src/server/projectArchive';
import { projectToApp } from '../src/server/projectToApp';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let tmp: string;
afterEach(async () => tmp && rm(tmp, { recursive: true, force: true }));

/** An application's editor, content and forms API in memory (what the dashboard proxies to). */
function fakeApp(existing: Array<{ id: string; slug: string }> = []) {
  const recs = new Map<string, any>();
  for (const p of existing) recs.set(`/editor/pages/${p.id}`, { id: p.id, name: 'Old', slug: p.slug, version: 1 });
  recs.set('/editor/site', { name: 'app', settings: {}, version: 1 });
  const calls: string[] = [];
  const uploads: Array<{ name: string; origin: string; visibility: string }> = [];
  const remote: any = {
    async account() {
      return { url: 'https://dash.test' };
    },
    async appRequest(_app: string, service: string, method: string, rest: string, opts: any = {}) {
      calls.push(`${service} ${method} ${rest}`);
      const key = service === 'forms' ? `forms:${rest}` : rest.replace(/\/publish$/, '');
      if (method === 'GET') {
        const list = rest.match(/^\/editor\/(pages|layouts|templates|components)$/);
        if (list) return { status: 200, version: null, body: { items: [...recs.entries()].filter(([k]) => k.startsWith(rest + '/')).map(([, v]) => v) } };
        const v = recs.get(key);
        if (!v) {
          if (opts.allow?.includes(404)) return { status: 404, body: null, version: null };
          throw Object.assign(new Error('not found'), { status: 404 });
        }
        return { status: 200, body: v, version: v.version ?? 1 };
      }
      if (method === 'PUT') {
        const cur = recs.get(key);
        const next = { ...(cur || {}), ...(opts.body || {}), id: key.split('/').pop(), version: (cur?.version || 0) + 1 };
        recs.set(key, next);
        return { status: 200, body: next, version: next.version };
      }
      if (service === 'files' && method === 'POST') {
        const fd = opts.body as FormData;
        uploads.push({ name: (fd.get('file') as File).name, origin: String(fd.get('origin')), visibility: String(fd.get('visibility')) });
        return { status: 201, body: { url: `https://files.test/f${calls.length}` }, version: null };
      }
      if (method === 'POST' && rest.endsWith('/publish')) {
        const cur = recs.get(key) || {};
        recs.set(key, { ...cur, published: opts.body ?? true, version: (cur.version || 0) + 1 });
        return { status: 200, body: { warnings: [] }, version: (cur.version || 0) + 1 };
      }
      throw new Error(`unexpected ${method} ${rest}`);
    },
  };
  return { remote, recs, calls, uploads };
}

describe('a project archive into an application', () => {
  it('brings the storage, the forms and publishes what was published', async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'p2a-'));
    const dir = path.join(tmp, 'site');
    const store = new SiteStore(dir, { saveDelay: 0 });
    await store.load();
    store.put('page', ID(1), { name: 'Home', slug: '/', data: null }, null);
    store.publish('page', ID(1), { html: '<h1>Hi</h1>', css: 'h1{color:red}' }, null);
    store.put('page', ID(2), { name: 'Post', slug: '/blog/post', data: null }, null);
    store.publish('page', ID(2), { html: `<h1 data-field="title"></h1><img src="data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="9" height="9"/></svg>').toString('base64')}">`, css: '' }, null);
    // A draft that names a file of the folder; a record whose value is a file of the folder.
    store.put('page', ID(3), { name: 'Draft', slug: '/draft', data: { pages: [{ component: { components: [{ type: 'image', attributes: { src: 'images/team.png' } }] } }] } }, null);
    store.put('page', ID(4), { name: 'Plain draft', slug: '/plain', data: { pages: [] } }, null);
    await mkdir(path.join(dir, 'images'), { recursive: true });
    await writeFile(path.join(dir, 'images', 'team.png'), Buffer.from('png-team'));
    await writeFile(path.join(dir, 'images', 'cover.jpg'), Buffer.from('jpg-cover'));
    store.putSite({ name: 'site', data: { scripts: { libraries: [{ enabled: true, files: [{ url: 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.2/css/solid.min.css', type: 'css' }] }] } } }, null);
    store.publish('site', 'site', { html: '', css: 'body{font-family:Inter}' }, null);
    await store.flush();
    const content = new ContentStore(dir);
    await content.load();
    await mkdir(path.join(dir, 'content', 'templates'), { recursive: true });
    await mkdir(path.join(dir, 'content', 'entries'), { recursive: true });
    await writeFile(path.join(dir, 'content', 'templates', 'tpl.json'), JSON.stringify({ name: 'Blog post', fields: [{ name: 'title', type: 'text' }] }));
    await writeFile(path.join(dir, 'content', 'entries', `${ID(2)}.json`), JSON.stringify({ template_id: 'tpl', name: 'Post', slug: '/blog/post', values: { title: 'Hello', cover: 'images/cover.jpg', gallery: ['images/team.png', 'https://cdn.test/x.png'], note: 'images/none.png' }, published: { title: 'Hello' } }));
    await mkdir(path.join(dir, 'forms'), { recursive: true });
    await writeFile(path.join(dir, 'forms', 'contact.json'), JSON.stringify({ name: 'Contact', fields: [{ name: 'email', type: 'email', label: 'Email' }] }));
    const zip = await packProject(store);

    // The application already has a page at "/blog/post" (under another id).
    const { remote, recs, calls, uploads } = fakeApp([{ id: ID(9), slug: '/blog/post' }]);
    const r = await projectToApp(remote, 'app1', zip);
    expect(r.errors).toEqual([]);
    expect(r).toMatchObject({ templates: 1, entries: 1, forms: 1 });
    // The site's CSS is published, and the published pages; the draft is not.
    expect(recs.get('/editor/site').published.css).toBe('@import url("https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.2/css/solid.min.css");\nbody{font-family:Inter}');
    expect(recs.get(`/editor/pages/${ID(1)}`).published).toMatchObject({ html: '<h1>Hi</h1>', css: 'h1{color:red}' });
    // The SVG kept in the page became a file of the application.
    expect(recs.get(`/editor/pages/${ID(9)}`).published.html).toMatch(/^<h1 data-field="title"><\/h1><img src="https:\/\/files\.test\/f\d+">$/);
    expect(recs.get(`/editor/pages/${ID(3)}`)?.published).toBeUndefined();
    // The draft's picture is the application's file now; a draft with nothing to send is not written again.
    expect(JSON.stringify(recs.get(`/editor/pages/${ID(3)}`).data)).toMatch(/"src":"https:\/\/files\.test\/f\d+"/);
    expect(calls.filter((c) => c === `pages PUT /editor/pages/${ID(4)}`)).toEqual([]);
    // Every file went to Assets, public; the same picture once.
    expect(uploads.map((u) => u.name).sort()).toEqual([expect.stringMatching(/^[0-9a-f]{12}\.svg$/), 'cover.jpg', 'team.png'].sort());
    expect(uploads.every((u) => u.origin === 'assets' && u.visibility === 'public')).toBe(true);
    expect(r).toMatchObject({ files: 3, drafts: 1 });
    // Storage under the id the page has there, published.
    expect(recs.get('/content/templates/tpl')).toMatchObject({ name: 'Blog post' });
    expect(recs.get(`/content/entries/${ID(9)}`)).toMatchObject({ template_id: 'tpl', values: { title: 'Hello', note: 'images/none.png' }, published: true });
    const vals = recs.get(`/content/entries/${ID(9)}`).values;
    expect(vals.cover).toMatch(/^https:\/\/files\.test\/f\d+$/);
    expect(vals.gallery[0]).toMatch(/^https:\/\/files\.test\/f\d+$/);
    expect(vals.gallery[1]).toBe('https://cdn.test/x.png');
    expect(recs.get('forms:/forms/contact')).toMatchObject({ name: 'Contact' });
    expect(calls.indexOf('pages POST /editor/site/publish')).toBeLessThan(calls.findIndex((c) => c.startsWith('pages POST /editor/pages/')));
  });
});
