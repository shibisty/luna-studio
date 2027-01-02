/**
 * Files from this computer into an application's luna-files, for Claude's
 * MCP server: images, video, audio, documents. They become public (a site
 * shows them), so only files of the folders the user allowed are read, only
 * of the types a site uses, and never hidden ones.
 */
import { createHash } from 'node:crypto';
import { createReadStream, openAsBlob, promises as fs } from 'node:fs';
import path from 'node:path';
import { readDashboardLink } from './dashboardPublish';
import type { McpProject } from './mcpPort';
import { Remote } from './remote';

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', vtt: 'text/vtt', srt: 'application/x-subrip', epub: 'application/epub+zip', zip: 'application/zip', rtf: 'application/rtf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
};

/** Bigger files go straight to the storage (presigned), as from the editor. */
export const MAX_DIRECT = 10 * 1024 * 1024;

export interface UploadedFile {
  id: string;
  url: string;
  name: string;
  mime: string;
  size: number;
  width?: number;
  height?: number;
  folder_id?: string | null;
  /** The same bytes were there already. */
  existing?: boolean;
}

export interface FilesOptions {
  project?: McpProject;
  /** Folders files may be taken from. */
  roots: string[];
  /** A signed-in dashboard client (tests); default: this computer's sign-ins, read anew for every call. */
  remote?: () => Remote;
}

const inside = (root: string, file: string): boolean => {
  const r = path.relative(root, file);
  return r !== '' && !r.startsWith('..') && !path.isAbsolute(r);
};

/** The real path of a file that may be uploaded, or an error that says why not. */
export async function allowedFile(given: string, roots: string[]): Promise<{ file: string; size: number; mime: string }> {
  if (!roots.length) throw new Error('No folder is allowed for uploads. The user can allow some: `lunastudio mcp --files <folder>`, "mcp": {"files": ["<folder>"]} in lunastudio.json, or LUNA_STUDIO_FILES.');
  const real = await Promise.all(roots.map((r) => fs.realpath(path.resolve(r)).catch(() => '')));
  const dirs = real.filter(Boolean);
  // A relative path is looked for in every allowed folder.
  const tries = path.isAbsolute(given) ? [given] : dirs.map((r) => path.join(r, given));
  let file = '';
  for (const t of tries) {
    file = await fs.realpath(t).catch(() => '');
    if (file) break;
  }
  const where = `Allowed folders: ${roots.join(', ')}.`;
  if (!file) throw new Error(`No such file: ${given}. ${where}`);
  // By the real path: a link out of an allowed folder does not count.
  const root = dirs.find((r) => inside(r, file));
  if (!root) throw new Error(`${given} is outside the folders files may be uploaded from. ${where} The user can add one (--files, or "mcp": {"files": […]} in lunastudio.json).`);
  if (path.relative(root, file).split(path.sep).some((s) => s.startsWith('.') || s === 'node_modules')) throw new Error(`${given}: hidden files and node_modules are not uploaded.`);
  const st = await fs.stat(file);
  if (!st.isFile()) throw new Error(`${given} is not a file.`);
  if (!st.size) throw new Error(`${given} is empty.`);
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error(`.${ext || '(no extension)'} files are not uploaded: images, video, audio, documents, subtitles, fonts and ZIP archives are.`);
  return { file, size: st.size, mime };
}

async function sha256(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest('hex');
}

/** The application files go to: the project's, or the one the local folder publishes to. */
function target(project?: McpProject): { app: string; url?: string; name: string } {
  if (project?.kind === 'app') return { app: project.app, url: project.url, name: project.name || project.app };
  const link = project ? readDashboardLink(project.site) : null;
  if (link) return { app: link.app, url: link.url, name: link.name };
  throw new Error(
    'A local folder keeps no files: they go to the application it publishes to, and it has none yet. The user publishes a page to a dashboard application once (Publish in the studio, "Publish to the dashboard"), or Claude works on the application itself (lunastudio mcp --app <name>).'
  );
}

export function filesClient(opts: FilesOptions) {
  const make = opts.remote ?? (() => new Remote());
  const call = async () => {
    const t = target(opts.project);
    const remote = make();
    const account = await remote.account(t.url);
    if (!account) throw new Error(`The studio is not signed in to ${t.url || 'a dashboard'}: the user signs in from the studio's bar.`);
    return {
      app: t.name,
      req: <T = any>(method: string, rest: string, body?: unknown) => remote.appRequest<T>(t.app, 'files', method, rest, { body, url: account.url }).then((r) => r.body),
    };
  };
  const shape = (f: any, existing = false): UploadedFile => ({
    id: f.id, url: f.url, name: f.name, mime: f.mime, size: f.size,
    ...(f.width ? { width: f.width, height: f.height } : {}),
    ...(f.folder_id ? { folder_id: f.folder_id } : {}),
    ...(existing || f.deduplicated ? { existing: true } : {}),
  });

  return {
    async upload(given: string, name?: string): Promise<UploadedFile & { app: string }> {
      const { file, size, mime } = await allowedFile(given, opts.roots);
      const ext = path.extname(file);
      let as = (name || path.basename(file)).replace(/[\\/]/g, '-').trim();
      if (path.extname(as).toLowerCase() !== ext.toLowerCase()) as += ext;
      const { app, req } = await call();
      if (size <= MAX_DIRECT) {
        const fd = new FormData();
        fd.append('visibility', 'public');
        fd.append('origin', 'assets'); // no folder named: the application's Assets
        fd.append('rename', '1');
        fd.append('dedupe', '1');
        fd.append('file', await openAsBlob(file, { type: mime }), as);
        return { app, ...shape(await req('POST', '/files', fd)) };
      }
      const s = await req<any>('POST', '/uploads', { name: as, size, mime, sha256: await sha256(file), visibility: 'public', origin: 'assets', rename: true, dedupe: true });
      if (!s.upload) return { app, ...shape(s.file, true) };
      // The storage checks the exact size; a Blob of the file is streamed with its length.
      const r = await fetch(s.upload.url, { method: s.upload.method, headers: s.upload.headers || {}, body: await openAsBlob(file) });
      if (!r.ok) throw new Error(`The storage refused the file (HTTP ${r.status}).`);
      return { app, ...shape(await req('POST', `/files/${encodeURIComponent(s.file.id)}/complete`, {})) };
    },

    async list(q: { search?: string; images?: boolean; limit?: number; offset?: number }): Promise<{ app: string; total?: number; files: UploadedFile[] }> {
      const { app, req } = await call();
      const p = new URLSearchParams({ limit: String(q.limit ?? 100), offset: String(q.offset ?? 0) });
      if (q.search) p.set('q', q.search);
      else p.set('all', '1');
      if (q.images) p.set('images', '1');
      const r = await req<any>('GET', `/files?${p}`);
      // Private files have no address a page could use.
      return { app, ...(typeof r.total === 'number' ? { total: r.total } : {}), files: (r.data || []).filter((f: any) => f.url).map((f: any) => shape(f)) };
    },
  };
}

/** The HTML a page shows an uploaded file with. */
export function fileMarkup(f: UploadedFile): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const u = esc(f.url);
  if (f.mime.startsWith('image/')) return `<img src="${u}" alt=""${f.width ? ` width="${f.width}" height="${f.height}"` : ''} loading="lazy">`;
  if (f.mime.startsWith('video/')) return `<video src="${u}" controls playsinline preload="metadata"></video>`;
  if (f.mime.startsWith('audio/')) return `<audio src="${u}" controls preload="metadata"></audio>`;
  return `<a href="${u}">${esc(f.name)}</a>`;
}
