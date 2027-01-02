import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * What a page needs besides its markup, made fit for luna-pages when the
 * studio publishes to a dashboard:
 *
 * - Images kept in the page — `data:` URLs (luna-pages drops SVG ones: they
 *   can carry script) — and images of the folder named by a relative path
 *   (`images/logo.png`) become files of the application (luna-files, public,
 *   in its Assets folder) and the page names their address. The same content
 *   is uploaded once. So do the values of records that name such a file.
 * - The site's style libraries (grapesjs-scripts: fonts, icon fonts) are
 *   `<link>`s in the pages, which luna-pages keeps only with custom code;
 *   they go into the site's CSS as `@import` instead (luna-pages keeps those
 *   from its font hosts).
 */

/** Uploads bytes as a public file of the application; returns its address. */
export type Upload = (name: string, bytes: Uint8Array, mime: string) => Promise<string>;

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf',
};
const EXT: Record<string, string> = Object.fromEntries(Object.entries(MIME).map(([e, m]) => [m, e]));
const MAX = 10 * 1024 * 1024;

const DATA_URL = /data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+=*)/g;
/** A relative address in an attribute, a project's JSON or url(): src="images/a.png", "src":"images/a.png", url('../x.svg'). */
const REL = /(\b(?:src|href|poster|data-src)\s*=\s*["']|"(?:src|href|poster|data-src)"\s*:\s*"|url\(\s*["']?)((?![a-z][a-z0-9+.-]*:|\/\/|#|\/)[^"')\s?#]+\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm|pdf))/gi;

/** A bare relative path of a file: no scheme, not from the root, one of the kinds sent. */
const FILE_PATH = /^(?![a-z][a-z0-9+.-]*:|\/|#)[^"'<>\s?#]+\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm|pdf)$/i;

export class AssetFiles {
  private done = new Map<string, Promise<string>>();
  readonly uploaded: string[] = [];

  constructor(private dir: string, private upload: Upload) {}

  private file(hash: string, name: string, bytes: Uint8Array, mime: string): Promise<string> {
    if (!this.done.has(hash)) {
      const p = this.upload(name, bytes, mime).then((url) => {
        this.uploaded.push(name);
        return url;
      });
      p.catch(() => this.done.delete(hash));
      this.done.set(hash, p);
    }
    return this.done.get(hash)!;
  }

  /** Text (HTML, CSS or a project's JSON) with its images as files of the application. */
  async rewrite(text: string): Promise<string> {
    if (!text) return text;
    const swaps = new Map<string, Promise<string>>();
    for (const m of text.matchAll(DATA_URL)) {
      const [whole, mime, b64] = m;
      if (swaps.has(whole) || !mime.startsWith('image/') || b64.length < 64) continue;
      const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
      if (bytes.length > MAX) continue;
      const hash = createHash('sha256').update(bytes).digest('hex');
      swaps.set(whole, this.file(hash, `${hash.slice(0, 12)}.${EXT[mime] || 'bin'}`, bytes, mime));
    }
    for (const m of text.matchAll(REL)) {
      const rel = m[2];
      if (swaps.has(rel)) continue;
      const abs = path.resolve(this.dir, decodeURIComponent(rel));
      if (!abs.startsWith(path.resolve(this.dir) + path.sep) || !existsSync(abs)) continue;
      const st = statSync(abs);
      if (!st.isFile() || st.size > MAX) continue;
      const bytes = new Uint8Array(readFileSync(abs));
      const hash = createHash('sha256').update(bytes).digest('hex');
      const ext = path.extname(abs).slice(1).toLowerCase();
      swaps.set(rel, this.file(hash, path.basename(abs), bytes, MIME[ext] || 'application/octet-stream'));
    }
    if (!swaps.size) return text;
    const urls = new Map<string, string>();
    for (const [k, p] of swaps) urls.set(k, await p);
    let out = text.replace(DATA_URL, (whole) => urls.get(whole) ?? whole);
    out = out.replace(REL, (whole, pre: string, rel: string) => (urls.has(rel) ? pre + urls.get(rel) : whole));
    return out;
  }

  /** A file of the folder named by a bare relative path ("images/a.png"), as a file of the application; null when it is not one. */
  private async named(value: string): Promise<string | null> {
    if (value.length > 500 || !FILE_PATH.test(value)) return null;
    let abs: string;
    try {
      abs = path.resolve(this.dir, decodeURIComponent(value));
    } catch {
      return null;
    }
    if (!abs.startsWith(path.resolve(this.dir) + path.sep) || !existsSync(abs)) return null;
    const st = statSync(abs);
    if (!st.isFile() || st.size > MAX) return null;
    const bytes = new Uint8Array(readFileSync(abs));
    const hash = createHash('sha256').update(bytes).digest('hex');
    return this.file(hash, path.basename(abs), bytes, MIME[path.extname(abs).slice(1).toLowerCase()] || 'application/octet-stream');
  }

  /**
   * Values of a record (grapesjs-storage, a page's fields): a value that is
   * the path of a file of the folder — an image, file or gallery field —
   * names the application's file; texts with markup are rewritten as pages are.
   */
  async rewriteValues<T>(values: T): Promise<T> {
    const walk = async (v: unknown): Promise<unknown> => {
      if (typeof v === 'string') return (await this.named(v)) ?? (v.includes('data:') || /(?:src|href|poster)\s*=|url\(/i.test(v) ? this.rewrite(v) : v);
      if (Array.isArray(v)) return Promise.all(v.map(walk));
      if (v && typeof v === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, x] of Object.entries(v)) out[k] = await walk(x);
        return out;
      }
      return v;
    };
    return (await walk(values)) as T;
  }

  /** A project's data (JSON) with its images as files. */
  async rewriteData(data: unknown): Promise<unknown> {
    if (data == null) return data;
    const s = JSON.stringify(data);
    const t = await this.rewrite(s);
    return t === s ? data : JSON.parse(t);
  }
}

/** The site's enabled style libraries (grapesjs-scripts) as @import lines. */
export function libraryImports(siteData: unknown): string {
  const libs = (siteData as any)?.scripts?.libraries;
  if (!Array.isArray(libs)) return '';
  const out: string[] = [];
  for (const l of libs) {
    if (!l || l.enabled === false || !Array.isArray(l.files)) continue;
    for (const f of l.files) {
      const url = typeof f?.url === 'string' ? f.url : '';
      if ((f?.type === 'css' || /\.css(\?|$)/.test(url)) && /^https:\/\/[^\s"'()]+$/.test(url)) out.push(`@import url("${url}");`);
    }
  }
  return [...new Set(out)].join('\n');
}

/** CSS with the imports first (where @import must be), the ones it already has not repeated. */
export function withImports(css: string, imports: string): string {
  const missing = imports.split('\n').filter((l) => l && !css.includes(l.slice(13, -3)));
  return missing.length ? `${missing.join('\n')}\n${css}` : css;
}
