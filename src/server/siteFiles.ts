/**
 * What the local folder's site tells search engines, social networks and
 * language models: a page's `<head>` and the files robots.txt, sitemap.xml,
 * llms.txt, llms-full.txt and site.webmanifest, made from the settings and
 * the published pages whenever asked for (the plugin's own generators;
 * luna-pages does the same for an application).
 *
 * Other languages of the site are left out: neither the preview, nor the
 * static export, nor luna-pages serves a page at `/en/…` yet, and a sitemap
 * or hreflang must not lead to addresses that do not exist.
 */
import { faviconsOf, type FilePage, FAVICON_KEYS, seoHead, SITE_FILE_TYPES, SITE_FILES, siteFile, SITE_LANGUAGES_KEY } from 'grapesjs-site-pages/archive';
import type { Rec, SiteStore } from './siteStore';

type V = Record<string, unknown>;

export { SITE_FILE_TYPES, SITE_FILES };

export interface SeoOptions {
  /** Another address of a page (the static export has its own). */
  slug?(slug: string): string;
  /** A page's HTML with the links as they are there. */
  html?(html: string): string;
  /** Other settings (the static export's icons are files). */
  settings?: V;
}

export function siteSettings(store: SiteStore): V {
  const s: V = { ...((store.records.get('site')?.settings as V) || {}) };
  delete s[SITE_LANGUAGES_KEY];
  return s;
}

const pageOf = (r: Rec, o: SeoOptions): FilePage => ({
  id: r.id,
  name: r.name,
  kind: 'page',
  slug: r.slug && o.slug ? o.slug(r.slug) : r.slug,
  parentId: r.parent_id ?? null,
  position: r.position ?? 0,
  dataOf: r.data_of ?? null,
  status: r.status === 'published' && r.published ? 'published' : 'draft',
  publishedAt: r.published_at ?? null,
  updatedAt: r.published_at ?? undefined,
  values: (r.values as V) || {},
});

export const sitePages = (store: SiteStore, o: SeoOptions = {}): FilePage[] => store.list('page').filter((r) => !r.template_id).map((r) => pageOf(r, o));

/** A page's `<head>` tags (title, description, Open Graph, icons, Schema.org…). */
export function headOf(store: SiteStore, page: Rec, o: SeoOptions = {}): string {
  return seoHead({ page: pageOf(page, o), site: o.settings || siteSettings(store), pages: sitePages(store, o).filter((p) => p.status === 'published' || p.id === page.id), body: page.published?.html || undefined }, { title: true });
}

/** One file, '' when the site has none (switched off, no address). */
export function siteFileText(store: SiteStore, name: string, o: SeoOptions = {}): string {
  const html = (p: FilePage): string => {
    const src = store.records.get(p.id)?.published?.html || '';
    return o.html ? o.html(src) : src;
  };
  return siteFile(name, { site: o.settings || siteSettings(store), pages: sitePages(store, o), body: html, languages: false });
}

const DATA = /^data:([^;,]+)(;base64)?,(.*)$/s;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/x-icon': 'ico', 'image/svg+xml': 'svg', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

/**
 * Icons kept in the settings as `data:` URLs (a folder has no file
 * storage), each handed to `put` under a file name; the settings with the
 * addresses it answers, or the same settings when there are none.
 */
export async function iconsToFiles(settings: V, put: (name: string, bytes: Buffer, mime: string) => Promise<string>): Promise<V> {
  let changed = false;
  const move = async (url: string | undefined, name: string): Promise<string | undefined> => {
    const m = url && DATA.exec(url);
    if (!m) return url;
    changed = true;
    return put(`${name}.${EXT[m[1]] || 'png'}`, m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])), m[1]);
  };
  const icons = [];
  for (const icon of faviconsOf(settings)) {
    const base = icon.main ? 'favicon' : `favicon-${icon.alias}`;
    const png: Record<string, string> = {};
    for (const [size, url] of Object.entries(icon.png || {})) png[size] = (await move(url, `${base}-${size}x${size}`))!;
    const ico = await move(icon.ico, base);
    const svg = await move(icon.svg, base);
    icons.push({ ...icon, ...(ico ? { ico } : {}), ...(svg ? { svg } : {}), ...(Object.keys(png).length ? { png } : {}) });
  }
  return changed ? { ...settings, [FAVICON_KEYS.icons]: icons } : settings;
}
