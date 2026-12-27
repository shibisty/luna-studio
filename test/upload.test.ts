import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Remote } from '../src/server/remote';
import { allowedFile, fileMarkup, filesClient, MAX_DIRECT } from '../src/server/upload';
import { writeDashboardLink } from '../src/server/dashboardPublish';

let dir: string;
let root: string;
let server: Server;
let base: string;
let creds: string;
let seen: Array<{ method: string; url: string; auth?: string; type?: string; length?: string; body: Buffer }>;

/** The dashboard's files API and the storage the presigned uploads go to. */
beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'luna-up-'));
  root = path.join(dir, 'project');
  await mkdir(path.join(root, 'media'), { recursive: true });
  seen = [];
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    seen.push({ method: req.method!, url: req.url!, auth: req.headers.authorization, type: req.headers['content-type'], length: req.headers['content-length'], body });
    const json = (v: unknown, s = 200) => ((res.statusCode = s), res.setHeader('Content-Type', 'application/json'), res.end(JSON.stringify(v)));
    const api = '/studio/v1/apps/app1/files/api';
    if (req.url === api + '/files' && req.method === 'POST') return json({ id: 'f1', url: 'https://cdn.example/a.png', name: 'a.png', mime: 'image/png', size: 4, width: 2, height: 1 }, 201);
    if (req.url === api + '/uploads') return json({ file: { id: 'f2', name: 'v.mp4' }, upload: { method: 'PUT', url: base + '/store/x', headers: { 'Content-Type': 'video/mp4' } } }, 201);
    if (req.url === '/store/x') return json({});
    if (req.url === api + '/files/f2/complete') return json({ id: 'f2', url: 'https://cdn.example/v.mp4', name: 'v.mp4', mime: 'video/mp4', size: MAX_DIRECT + 1 });
    if (req.url!.startsWith(api + '/files?')) return json({ total: 2, data: [{ id: 'f1', url: 'https://cdn.example/a.png', name: 'a.png', mime: 'image/png', size: 4 }, { id: 'f3', name: 'private.pdf', mime: 'application/pdf', size: 9 }] });
    json({ error: 'not found' }, 404);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
  creds = path.join(dir, 'creds.json');
  // Another dashboard is the current one: files still go to the project's.
  const acc = (url: string, token: string) => ({ url, token, developer: {}, created_at: '' });
  await writeFile(creds, JSON.stringify({ current: 'https://other.example', accounts: [acc('https://other.example', 'lst_other'), acc(base, 'lst_ok')] }));
});
afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
});

const app = () => filesClient({ project: { kind: 'app', url: base, app: 'app1', name: 'GMV' }, roots: [root], remote: () => new Remote(creds) });

describe('files for Claude', () => {
  it('uploads a small file as a form to the project\'s application', async () => {
    await writeFile(path.join(root, 'media', 'a.png'), 'PNG!');
    const f = await app().upload('media/a.png');
    expect(f).toMatchObject({ app: 'GMV', id: 'f1', url: 'https://cdn.example/a.png', width: 2 });
    expect(seen[0].auth).toBe('Bearer lst_ok');
    expect(seen[0].type).toMatch(/^multipart\/form-data; boundary=/);
    const body = seen[0].body.toString();
    expect(body).toMatch(/name="visibility"\r\n\r\npublic/);
    expect(body).toMatch(/filename="a\.png"\r\nContent-Type: image\/png\r\n\r\nPNG!/);
    // The fields come before the file.
    expect(body.indexOf('name="dedupe"')).toBeLessThan(body.indexOf('name="file"'));
  });

  it('sends a big one straight to the storage, without the token', async () => {
    await writeFile(path.join(root, 'v.mp4'), Buffer.alloc(MAX_DIRECT + 1, 1));
    const f = await app().upload(path.join(root, 'v.mp4'), 'intro');
    expect(f).toMatchObject({ id: 'f2', mime: 'video/mp4' });
    expect(JSON.parse(seen[0].body.toString())).toMatchObject({ name: 'intro.mp4', size: MAX_DIRECT + 1, mime: 'video/mp4', visibility: 'public', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(seen[1]).toMatchObject({ method: 'PUT', url: '/store/x', auth: undefined, type: 'video/mp4', length: String(MAX_DIRECT + 1) });
    expect(seen[1].body.length).toBe(MAX_DIRECT + 1);
  });

  it('takes files only from the allowed folders, and only of the types a site uses', async () => {
    await writeFile(path.join(dir, 'secret.png'), 'x');
    await writeFile(path.join(root, '.env'), 'x');
    await mkdir(path.join(root, '.git'));
    await writeFile(path.join(root, '.git', 'a.png'), 'x');
    await writeFile(path.join(root, 'key.pem'), 'x');
    await writeFile(path.join(root, 'page.html'), 'x');
    await writeFile(path.join(root, 'empty.png'), '');
    const no = (p: string, re: RegExp, roots = [root]) => expect(allowedFile(p, roots)).rejects.toThrow(re);
    await no(path.join(dir, 'secret.png'), /outside/);
    await no('../secret.png', /outside/);
    await no('.env', /hidden/);
    await no('.git/a.png', /hidden/);
    await no('key.pem', /\.pem files are not uploaded/);
    await no('page.html', /\.html files/);
    await no('empty.png', /empty/);
    await no('media', /not a file/);
    await no('nope.png', /No such file/);
    await no('a.png', /No folder is allowed/, []);
    if (process.platform !== 'win32') {
      await symlink(path.join(dir, 'secret.png'), path.join(root, 'link.png'));
      await no('link.png', /outside/);
    }
    // A folder whose name only starts like the allowed one.
    await mkdir(root + '-old');
    await writeFile(path.join(root + '-old', 'b.png'), 'x');
    await no(path.join(root + '-old', 'b.png'), /outside/);
    expect(seen).toEqual([]);
  });

  it('sends a local folder\'s files to the application it publishes to', async () => {
    await writeFile(path.join(root, 'a.png'), 'x');
    const c = filesClient({ project: { kind: 'site', site: root }, roots: [root], remote: () => new Remote(creds) });
    await expect(c.upload('a.png')).rejects.toThrow(/publishes a page to a dashboard application once/);
    writeDashboardLink(root, { url: base, app: 'app1', name: 'GMV' });
    expect((await c.upload('a.png')).app).toBe('GMV');
    writeDashboardLink(root, { url: 'https://gone.example', app: 'app1', name: 'GMV' });
    await expect(c.upload('a.png')).rejects.toThrow(/not signed in to https:\/\/gone\.example/);
  });

  it('lists the public files', async () => {
    const r = await app().list({ search: 'a b', images: true });
    expect(r.files.map((f) => f.id)).toEqual(['f1']);
    expect(seen[0].url).toMatch(/\?limit=100&offset=0&q=a\+b&images=1$/);
  });

  it('gives the HTML of a file', () => {
    const f = { id: '1', url: 'https://x/a?b&c', name: '<a>.pdf', size: 1 };
    expect(fileMarkup({ ...f, mime: 'video/mp4' })).toBe('<video src="https://x/a?b&amp;c" controls playsinline preload="metadata"></video>');
    expect(fileMarkup({ ...f, mime: 'application/pdf' })).toBe('<a href="https://x/a?b&amp;c">&lt;a&gt;.pdf</a>');
  });
});
