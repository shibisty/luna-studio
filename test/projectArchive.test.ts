import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { readArchive } from 'grapesjs-site-pages/archive';
import { createStudio, type Studio } from '../src/server/studio';
import { safePath } from '../src/server/projectArchive';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const H = { 'X-Luna-Studio': '1', 'Content-Type': 'application/json' };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0xff, 0x00, 0x80]);

let tmp: string;
const open: Array<{ studio: Studio; server: Server }> = [];

async function start(site: string) {
  const studio = createStudio({ dir: site, saveDelay: 0, credentials: path.join(tmp, 'creds.json'), fetch: (async () => new Response('{}', { status: 404 })) as typeof fetch, dashboard: 'https://dash.example.com' });
  await studio.ready;
  const server = createServer((req, res) => studio.handle(req, res, () => ((res.statusCode = 404), res.end('next'))));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  open.push({ studio, server });
  const base = `http://localhost:${(server.address() as { port: number }).port}`;
  const call = async (method: string, p: string, body?: unknown, headers: Record<string, string> = {}) => {
    const r = await fetch(base + p, { method, headers: { ...H, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: r.status, json };
  };
  return { studio, base, call };
}

afterEach(async () => {
  for (const o of open.splice(0)) {
    await o.studio.store.flush();
    await new Promise<void>((r) => o.server.close(() => r()));
  }
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

describe('site archive of a local folder (the whole project)', () => {
  it('moves designs, storage templates and data, forms, data records and files to another studio', async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'studio-arc-'));
    const a = await start(path.join(tmp, 'a'));
    // Designs.
    await a.call('PUT', `/studio/local/editor/pages/${ID(1)}`, { name: 'Home', slug: '/' });
    await a.call('POST', `/studio/local/editor/pages/${ID(1)}/publish`, { html: '<h1>Hi</h1><img src="images/logo.png">', css: 'h1{color:red}' });
    await a.call('PUT', `/studio/local/editor/templates/${ID(5)}`, { name: 'Product' });
    // A data record of the template (.studio/entries.json).
    a.studio.store.putEntry(ID(6), { template_id: ID(5), name: 'Lamp', values: { title: 'Lamp' } }, null);
    // Storage (grapesjs-storage): a template, an entry, languages.
    await a.call('PUT', '/studio/local/content/templates/tpl', { name: 'Card', fields: [{ id: 'f1', name: 'title', type: 'text' }] });
    await a.call('PUT', `/studio/local/content/entries/${ID(1)}`, { template_id: 'tpl', name: 'Home', values: { title: 'Привіт' } });
    await a.call('POST', `/studio/local/content/entries/${ID(1)}/publish`, undefined, { 'If-Match': '"1"' });
    await a.call('PUT', '/studio/local/content/languages', { default: 'uk-ua', enabled: ['uk-ua', 'en-gb'] });
    // A form.
    expect((await a.call('PUT', '/studio/local/forms/forms/contact', { name: 'Contact', fields: [{ name: 'email', type: 'email', label: 'Email' }] })).status).toBeLessThan(300);
    // Files the site uses, and what stays out.
    const site = path.join(tmp, 'a');
    await mkdir(path.join(site, 'images'), { recursive: true });
    await writeFile(path.join(site, 'images', 'logo.png'), PNG);
    await mkdir(path.join(site, 'node_modules', 'x'), { recursive: true });
    await writeFile(path.join(site, 'node_modules', 'x', 'i.js'), '1');
    await writeFile(path.join(site, '.env'), 'SECRET=1');
    await a.studio.store.flush();

    const res = await fetch(a.base + '/studio/api/export.zip');
    expect(res.status).toBe(200);
    const zip = new Uint8Array(await res.arrayBuffer());
    const files = unzipSync(zip);
    const names = Object.keys(files);
    expect(names).toContain('manifest.json');
    expect(names).toContain('studio-project.json');
    expect(names).toContain('content/templates/tpl.json');
    expect(names).toContain(`content/entries/${ID(1)}.json`);
    expect(names).toContain('content/languages.json');
    expect(names).toContain('forms/contact.json');
    expect(names).toContain('.studio/entries.json');
    expect(names).toContain('images/logo.png');
    expect(names.some((n) => n.startsWith('node_modules') || n === '.env' || n.startsWith('.studio/revisions') || n === '.studio/state.json')).toBe(false);
    expect([...files['images/logo.png']]).toEqual([...PNG]);
    expect(JSON.parse(strFromU8(files['studio-project.json']))).toMatchObject({ format: 'luna-studio-project', content: true, forms: true, records: true });
    // Still a design archive: a dashboard (grapesjs-pages) reads it and ignores the rest.
    expect(readArchive(zip).records.map((r) => r.name).sort()).toEqual(['Home', 'Product', 'a'].sort());

    // Another studio, with something of its own that the import replaces.
    const b = await start(path.join(tmp, 'b'));
    await b.call('PUT', `/studio/local/editor/pages/${ID(9)}`, { name: 'Other' });
    await b.call('PUT', '/studio/local/content/templates/old', { name: 'Old', fields: [] });
    await b.call('PUT', '/studio/local/forms/forms/old', { name: 'Old', fields: [{ name: 'x', type: 'text', label: 'X' }] });
    const imp = await fetch(b.base + '/studio/api/import', { method: 'POST', headers: { 'X-Luna-Studio': '1' }, body: zip });
    expect(imp.status).toBe(200);
    expect(await imp.json()).toMatchObject({ project: true, records: 3 });

    const names2 = async (s: typeof a) => (await s.call('GET', '/studio/local/editor/pages')).json.items.map((p: any) => p.name).sort();
    expect(await names2(b)).toEqual(await names2(a));
    expect(await names2(b)).not.toContain('Other');
    expect((await b.call('GET', `/studio/local/editor/pages/${ID(1)}`)).json.status).toBe('published');
    expect((await b.call('GET', '/studio/local/content/templates')).json.items.map((t: any) => t.name)).toEqual(['Card']);
    const entry = (await b.call('GET', `/studio/local/content/entries/${ID(1)}`)).json;
    expect(entry).toMatchObject({ name: 'Home', status: 'published' });
    expect((await b.call('GET', '/studio/local/content/languages')).json).toEqual({ default: 'uk-ua', enabled: ['uk-ua', 'en-gb'] });
    expect((await b.call('GET', '/studio/local/forms/forms')).json.items.map((f: any) => f.id)).toEqual(['contact']);
    expect(b.studio.store.entries(ID(5)).map((e) => e.name)).toEqual(['Lamp']);
    expect([...new Uint8Array(await readFile(path.join(tmp, 'b', 'images', 'logo.png')))]).toEqual([...PNG]);
    expect(existsSync(path.join(tmp, 'b', '.env'))).toBe(false);
  });

  it('a designs-only archive (a dashboard’s) leaves the folder’s storage and forms alone', async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'studio-arc-'));
    const a = await start(path.join(tmp, 'a'));
    await a.call('PUT', '/studio/local/content/templates/tpl', { name: 'Card', fields: [] });
    await a.call('PUT', `/studio/local/editor/pages/${ID(1)}`, { name: 'Home', slug: '/' });
    const files = unzipSync(new Uint8Array(await (await fetch(a.base + '/studio/api/export.zip')).arrayBuffer()));
    const design = Object.fromEntries(Object.entries(files).filter(([n]) => !n.startsWith('content/') && n !== 'studio-project.json'));
    const r = await fetch(a.base + '/studio/api/import', { method: 'POST', headers: { 'X-Luna-Studio': '1' }, body: zipSync(design) });
    expect(await r.json()).toMatchObject({ project: false, files: 0 });
    expect((await a.call('GET', '/studio/local/content/templates')).json.items.map((t: any) => t.name)).toEqual(['Card']);
  });

  it('never writes outside the folder or hidden files', async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'studio-arc-'));
    const a = await start(path.join(tmp, 'a'));
    const files = unzipSync(new Uint8Array(await (await fetch(a.base + '/studio/api/export.zip')).arrayBuffer()));
    files['../evil.txt'] = strToU8('x');
    files['.env'] = strToU8('x');
    files['.studio/state.json'] = strToU8('{}');
    files['ok/note.txt'] = strToU8('fine');
    const r = await fetch(a.base + '/studio/api/import', { method: 'POST', headers: { 'X-Luna-Studio': '1' }, body: zipSync(files) });
    expect(r.status).toBe(200);
    expect(existsSync(path.join(tmp, 'evil.txt'))).toBe(false);
    expect(existsSync(path.join(tmp, 'a', '.env'))).toBe(false);
    expect(await readFile(path.join(tmp, 'a', 'ok', 'note.txt'), 'utf8')).toBe('fine');
    for (const bad of ['../x', '/etc/x', 'C:/x', 'a/../b', 'node_modules/x', '.git/config', 'a\\..\\b']) expect(safePath(bad)).toBe('');
    expect(safePath('.studio/entries.json')).toBe('.studio/entries.json');
  });
});
