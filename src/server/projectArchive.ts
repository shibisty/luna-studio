import { promises as fs } from 'node:fs';
import path from 'node:path';
import { unzipSync, zipSync, type Zippable } from 'fflate';
import { readArchive } from 'grapesjs-site-pages/archive';
import type { SiteStore } from './siteStore';

/**
 * The whole local folder as one ZIP ("Site archive"), so a project moves to
 * another studio as it is: the designs in the grapesjs-pages archive layout
 * (manifest.json, site/, layouts/, templates/, pages/, components/ — a Luna
 * dashboard imports these and ignores the rest), and next to them what the
 * folder keeps besides:
 *
 *   content/…               grapesjs-storage: templates, entries, languages
 *   forms/<id>.json         the forms (grapesjs-forms)
 *   .studio/entries.json    data records of templates (pages made from a template)
 *   .studio/content.json    the content's versions and publish times
 *   any other file          images, fonts, documents the site uses
 *
 * `studio-project.json` marks such an archive; importing it replaces the
 * folder's content, forms and records too. Hidden files (other than the two
 * above), node_modules, the folder's revisions, form submissions and the
 * dashboard link stay out.
 */

export const PROJECT_FILE = 'studio-project.json';
export const PROJECT_FORMAT = 'luna-studio-project';
const STUDIO_FILES = ['entries.json', 'content.json'];
/** Files the design archive writes inside a record's folder (the store owns them). */
const DESIGN_FILES = new Set(['project.json', 'body.html', 'style.css', 'index.html', 'fields.json', 'settings.json']);
const MAX_TOTAL = 256 * 1024 * 1024;
const MAX_FILES = 20000;

export interface ProjectInfo {
  format: typeof PROJECT_FORMAT;
  version: 1;
  generator: string;
  content: boolean;
  forms: boolean;
  records: boolean;
  files: number;
}

/** A path from an archive that may be written into the folder ('' when it may not). */
export function safePath(name: string): string {
  const n = name.replace(/\\/g, '/');
  if (!n || n.startsWith('/') || /^[a-zA-Z]:/.test(n) || n.includes('\0')) return '';
  const parts = n.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return '';
  if (parts.includes('node_modules') || parts.includes('.git')) return '';
  const hidden = parts.findIndex((p) => p.startsWith('.'));
  if (hidden >= 0 && !(parts.length === 2 && parts[0] === '.studio' && STUDIO_FILES.includes(parts[1]))) return '';
  return n;
}

async function walk(dir: string, rel: string, out: string[]): Promise<void> {
  let list;
  try {
    list = await fs.readdir(path.join(dir, rel), { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of list) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      await walk(dir, r, out);
    } else if (e.isFile() && safePath(r)) out.push(r);
  }
}

/** The folder as a project archive. */
export async function packProject(store: SiteStore, generator = 'luna-studio'): Promise<Uint8Array> {
  await store.flush();
  const files: Zippable = {};
  const design = unzipSync(store.zip());
  for (const [name, bytes] of Object.entries(design)) if (!name.endsWith('/')) files[name] = bytes;
  // The records' folders: stale design files there (a record removed or renamed) stay out.
  const recordDirs = new Set(Object.keys(design).filter((n) => n.includes('/')).map((n) => n.split('/')[0]));
  const extra: string[] = [];
  await walk(store.dir, '', extra);
  for (const s of STUDIO_FILES) {
    try {
      await fs.access(path.join(store.dir, '.studio', s));
      extra.push(`.studio/${s}`);
    } catch {
      /* not there */
    }
  }
  let total = 0;
  let count = 0;
  let content = false;
  let forms = false;
  for (const rel of extra) {
    if (rel in files || rel === PROJECT_FILE || rel === 'manifest.json') continue;
    const top = rel.split('/')[0];
    if (recordDirs.has(top) && DESIGN_FILES.has(path.posix.basename(rel))) continue;
    const bytes = new Uint8Array(await fs.readFile(path.join(store.dir, rel)));
    total += bytes.length;
    if (total > MAX_TOTAL) throw new Error(`The folder is larger than ${MAX_TOTAL / 1024 / 1024} MB; move big files out of it first.`);
    if (++count > MAX_FILES) throw new Error(`The folder has more than ${MAX_FILES} files.`);
    files[rel] = bytes;
    if (top === 'content') content = true;
    if (top === 'forms') forms = true;
  }
  const info: ProjectInfo = {
    format: PROJECT_FORMAT,
    version: 1,
    generator,
    content,
    forms,
    records: '.studio/entries.json' in files,
    files: count,
  };
  files[PROJECT_FILE] = new TextEncoder().encode(JSON.stringify(info, null, 2) + '\n');
  return zipSync(files, { mtime: new Date() });
}

/** What an archive brings besides the designs (null: a designs-only archive). `prefix`: the folder it is wrapped in, if any. */
export function projectInfo(zip: Uint8Array): (ProjectInfo & { prefix: string }) | null {
  const re = /^(?:[^/]+\/)?studio-project\.json$/;
  let found: Record<string, Uint8Array>;
  try {
    found = unzipSync(zip, { filter: (f) => re.test(f.name) });
  } catch {
    return null;
  }
  const name = PROJECT_FILE in found ? PROJECT_FILE : Object.keys(found)[0];
  if (!name) return null;
  try {
    const info = JSON.parse(new TextDecoder().decode(found[name]));
    return info && info.format === PROJECT_FORMAT ? { ...info, prefix: name.slice(0, -PROJECT_FILE.length) } : null;
  } catch {
    return null;
  }
}

/**
 * Writes what a project archive has besides the designs into the folder
 * (after the designs were imported): content and forms are replaced
 * (their JSON files that the archive does not have are removed), the
 * records of templates too; other files are written over, none removed.
 * Returns how many files were written.
 */
export async function unpackProjectFiles(dir: string, zip: Uint8Array, design: Set<string>): Promise<number> {
  const info = projectInfo(zip);
  if (!info) return 0;
  const all = unzipSync(zip);
  const recordDirs = new Set([...design].filter((n) => n.includes('/')).map((n) => n.split('/')[0]));
  const write: Array<[string, Uint8Array]> = [];
  let total = 0;
  for (const [full, bytes] of Object.entries(all)) {
    if (!full.startsWith(info.prefix)) continue;
    const name = full.slice(info.prefix.length);
    if (name.endsWith('/') || name === PROJECT_FILE || name === 'manifest.json' || design.has(name)) continue;
    const rel = safePath(name);
    if (!rel) continue;
    if (recordDirs.has(rel.split('/')[0]) && DESIGN_FILES.has(path.posix.basename(rel))) continue;
    total += bytes.length;
    if (total > MAX_TOTAL) throw new Error(`The archive unpacks to more than ${MAX_TOTAL / 1024 / 1024} MB.`);
    write.push([rel, bytes]);
  }
  // Replaced as a whole: the folder's content and forms that the archive does not have go.
  const clear = async (sub: string) => {
    const found: string[] = [];
    await walk(dir, sub, found);
    for (const f of found) if (f.endsWith('.json') && !write.some(([r]) => r === f)) await fs.rm(path.join(dir, f), { force: true });
  };
  if (info.content) await clear('content');
  if (info.forms) await clear('forms');
  if (!info.records) await fs.rm(path.join(dir, '.studio', 'entries.json'), { force: true });
  for (const [rel, bytes] of write) {
    const abs = path.join(dir, ...rel.split('/'));
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, bytes);
  }
  return write.length;
}

/**
 * Imports an archive into the folder: the designs always (as before); a
 * project archive also brings its content, forms, records and files.
 * Throws `Not a site archive: …` for a file that is neither.
 */
export async function importProject(store: SiteStore, zip: Uint8Array): Promise<{ records: number; files: number; project: boolean }> {
  let arc;
  try {
    arc = readArchive(zip);
  } catch (e) {
    throw new Error(`Not a site archive: ${(e as Error).message}`);
  }
  const records = store.replaceAll(arc);
  await store.flush();
  const info = projectInfo(zip);
  if (!info) return { records, files: 0, project: false };
  // The records' folders (as the manifest names them): their design files were imported above.
  const design = new Set<string>(['manifest.json']);
  for (const r of (arc.manifest?.records || []) as Array<{ dir?: string }>) {
    const d = String(r.dir || '').replace(/^\/+|\/+$/g, '');
    if (d) for (const f of DESIGN_FILES) design.add(`${d}/${f}`);
  }
  const files = await unpackProjectFiles(store.dir, zip, design);
  // The records of templates came with the files: read the folder again.
  await store.load();
  return { records, files, project: true };
}
