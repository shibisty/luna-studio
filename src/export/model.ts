/**
 * What every export target (React, Vue, Angular) takes from the site, the
 * same for all: the published pages and their addresses, the linked
 * components, the CSS split into what every page shares and what is each
 * page's own, each page's <head>, the site's files (icons, robots.txt,
 * sitemap, llms), the images kept in the pages, the runtimes (theme,
 * accessibility widget, carbon footprint badge). A target compiles the
 * pages' HTML to its own templates and writes the project around them.
 */
import { createHash } from 'node:crypto';
import { zipSync } from 'fflate';
import { parseFragment, serializeOuter, type DefaultTreeAdapterMap } from 'parse5';
import type { Rec, SiteStore } from '../server/siteStore';
import { accessOf } from '../server/authPages';
import { headOf, iconsToFiles, SITE_FILES, siteFileText, siteSettings, type SeoOptions } from '../server/siteFiles';
import { a11ySettings, a11yScriptUrl } from '../server/a11y';
import { co2Runtime } from '../server/co2';
import { mentionsId, splitCss } from './css';

export type Element = DefaultTreeAdapterMap['element'];
export type Access = 'public' | 'users' | 'guests';

export interface ExportOptions {
  /** npm package name (default: from the site's name). */
  name?: string;
  /** An installable app that works offline. */
  pwa?: boolean;
  /** luna-pages and the project's browser key, for .env.example. */
  pagesUrl?: string;
  key?: string;
  studioVersion?: string;
  /** Also a desktop app (Electron) around it. */
  desktop?: boolean;
  /** Only the desktop app (Export → Desktop app): the web-only parts left out. */
  desktopOnly?: boolean;
}

export interface ExportResult {
  files: Record<string, string | Uint8Array>;
  report: string[];
  pages: number;
}

export interface PageModel {
  rec: Rec;
  /** `/` → home, `/docs/start` → docs-start: CSS scope and `<html data-luna-page>`. */
  key: string;
  /** An identifier for the page's component (Home, DocsStart…). */
  name: string;
  /** The address: `/`, `/docs/start`. */
  path: string;
  title: string;
  /** Its `<head>` tags (title, description, Open Graph, icons, Schema.org; the theme runtime). */
  head: string;
  /** The published HTML, its images as files. */
  html: string;
  access: Access;
  /** Its links to other pages of the site. */
  links: string[];
  /** A heading of the page, for the generated tests. */
  text?: string;
  /** The CSS only this page has, scoped to it (none for a page only for signed-in visitors). */
  css?: string;
}

export interface ComponentModel {
  id: string;
  /** Its name in the studio. */
  label: string;
  /** An identifier (SiteHeader…). */
  name: string;
  /** Its content (what is inside the copy's wrapper), images as files. */
  html: string;
  /** Wrapper ids the CSS names: those copies keep their wrapper. */
  wrapperIds: Set<string>;
}

export interface SiteModel {
  version: string;
  title: string;
  lang: string;
  settings: Record<string, unknown>;
  /** The project's files the model made (public/: icons, site files, images). */
  files: Record<string, string | Uint8Array>;
  report: string[];
  note(s: string): void;
  pages: PageModel[];
  comps: Map<string, ComponentModel>;
  /** The site's CSS and the rules every page shares (and the copies' wrapper rule when needed). */
  globalCss: string;
  /** Is this address one of the exported pages? */
  internal(href: string): boolean;
  /** The accessibility widget's script, or null when the site turned it off. */
  a11yUrl: string | null;
  /** Some page or component has a carbon footprint badge (grapesjs-co2). */
  co2: boolean;
  /** grapesjs-co2's page runtime (CO2.js), for a target to load on the client. */
  co2Runtime(): string;
  /** Options for the project's files. */
  project: ProjectOptions;
}

export interface ProjectOptions {
  /** npm package name. */
  name: string;
  title: string;
  lang: string;
  pwa: boolean;
  pagesUrl: string;
  key: string;
  themeColor: string;
  background: string;
  studioVersion: string;
}

const COPY_CSS = '[data-gjsp-component]{display:contents}';
const DARKREADER_CDN = 'https://cdn.jsdelivr.net/npm/darkreader@4.9.135/darkreader.min.js';
const DATA_URL = /^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/x-icon': 'ico' };

export const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;

export function walk(nodes: any[], f: (el: Element) => void) {
  for (const n of nodes) {
    if (n.tagName) f(n);
    if (n.childNodes) walk(n.childNodes, f);
    if (n.content?.childNodes) walk(n.content.childNodes, f);
  }
}

export const keyOf = (slug: string) => slug.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'home';

export const npmName = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'luna-site';

/** An identifier for a component or a page: "Docs top bar" → DocsTopBar. */
export function componentName(label: string, taken: Set<string>, fallback = 'Part'): string {
  let base = label
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, ' ')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
  if (!base || !/^[A-Za-z]/.test(base)) base = fallback + base;
  let n = base;
  for (let i = 2; taken.has(n); i++) n = base + i;
  taken.add(n);
  return n;
}

/** DocsTopBar → docs-top-bar. */
export const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase();

const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function serializeNode(n: any): string {
  if (n.nodeName === '#text') return escText(n.value);
  if (n.nodeName === '#comment') return '';
  return serializeOuter(n);
}

export async function buildSiteModel(store: SiteStore, o: ExportOptions = {}, reserved: string[] = []): Promise<SiteModel> {
  const version = o.studioVersion || '0.0.0';
  const report: string[] = [];
  const note = (s: string) => {
    if (!report.includes(s)) report.push(s);
  };
  const files: Record<string, string | Uint8Array> = {};

  const settings = await iconsToFiles(siteSettings(store), async (name, bytes) => {
    files[`public/${name}`] = new Uint8Array(bytes);
    return `/${name}`;
  });
  const title = String(settings['site.name'] || settings['site.title'] || store.records.get('site')?.name || 'Luna site');
  const lang = String(settings['site.lang'] || 'en').replace(/[^a-z0-9-]/gi, '') || 'en';
  const seo: SeoOptions = { settings };

  const all = store.list('page').filter((r) => r.status === 'published' && r.published);
  if (!all.length) throw new Error('Nothing is published yet: publish the pages first.');
  const recs: Rec[] = [];
  for (const r of all) {
    if (r.template_id || r.data_of) {
      note(`“${r.name}” (${r.slug}) is a data record or an entry: its design is another page's — not exported yet (it stays on the Luna site).`);
      continue;
    }
    if (!r.slug) continue;
    recs.push(r);
  }
  recs.sort((a, b) => (a.slug === '/' ? -1 : b.slug === '/' ? 1 : (a.slug || '').localeCompare(b.slug || '')));
  const slugs = new Set(recs.map((p) => p.slug!.replace(/\/+$/, '') || '/'));
  const internal = (href: string) => {
    if (!href.startsWith('/') || href.startsWith('//')) return false;
    const p = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    return slugs.has(p);
  };

  // Images kept in the pages as data: URLs become files.
  const imageFile = (url: string): string => {
    const m = DATA_URL.exec(url);
    if (!m) return url;
    const bytes = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
    const name = `luna-assets/${createHash('sha1').update(bytes).digest('hex').slice(0, 12)}.${EXT[m[1]] || 'bin'}`;
    files[`public/${name}`] = new Uint8Array(bytes);
    return '/' + name;
  };
  const prepare = (html: string) =>
    html
      .split('/editor/darkreader.js')
      .join(DARKREADER_CDN)
      .replace(/(\ssrc=")(data:image\/[^"]+)"/g, (_, pre: string, url: string) => `${pre}${imageFile(url)}"`);

  /* CSS: what every page shares, and what is each page's own. */
  const site = store.records.get('site');
  const access = new Map(recs.map((p) => [p.id, accessOf(store, p) as Access] as const));
  const cssOf = new Map<string, string>();
  for (const p of recs) if (access.get(p.id) !== 'users') cssOf.set(keyOf(p.slug!), p.published!.css || '');
  const split = splitCss(cssOf, (k) => `:where(:root[data-luna-page="${k}"])`);

  /* Linked components: one shared component each. */
  const taken = new Set<string>(['Root', 'NotFound', 'SignInRequired', 'App', ...reserved]);
  const comps = new Map<string, ComponentModel>();
  const allCss = [...cssOf.values()].join('\n') + '\n' + (site?.published?.css || '');
  for (const p of recs) {
    if (access.get(p.id) === 'users') continue;
    walk(parseFragment(p.published!.html || '').childNodes, (el) => {
      const id = attr(el, 'data-gjsp-component');
      if (!id) return;
      const rec = store.records.get(id);
      let c = comps.get(id);
      if (!c) {
        const html = prepare((el.childNodes as any[]).map((n) => serializeNode(n)).join(''));
        c = { id, label: rec?.name || 'Component', name: componentName(rec?.name || 'Component', taken, 'Component'), html, wrapperIds: new Set() };
        comps.set(id, c);
      }
      const wid = attr(el, 'id');
      if (wid && mentionsId(allCss, wid)) c.wrapperIds.add(wid);
    });
  }
  // Copies keep their wrapper as it was published: it shows its content (display: contents).
  const allSiteCss = allCss.replace(/\s+/g, '');
  const keepWrappers = comps.size > 0 && !allSiteCss.includes(COPY_CSS);

  /* Pages. */
  let theme = false;
  const pages: PageModel[] = recs.map((p) => {
    const key = keyOf(p.slug!);
    const name = componentName(p.name || key, taken, 'Page');
    const path = p.slug!.replace(/\/+$/, '') || '/';
    const head0 = headOf(store, p, seo);
    const pageTitle =
      /<title>([\s\S]*?)<\/title>/i
        .exec(head0)?.[1]
        ?.replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'") || p.name;
    const html = prepare(p.published!.html || '');
    let head = head0;
    if (/data-luna-darkreader/.test(html)) {
      theme = true;
      head += '\n<script src="/runtime/theme.js" defer></script>';
    }
    const acc = access.get(p.id)!;
    const links: string[] = [];
    let text: string | undefined;
    if (acc !== 'users') {
      walk(parseFragment(html).childNodes, (el) => {
        if (el.tagName === 'a') {
          const h = attr(el, 'href');
          if (h && internal(h)) links.push(h);
        }
        // (Not a field's: Luna fills that with its value.)
        if (!text && /^h[1-3]$/.test(el.tagName) && attr(el, 'data-field') === undefined) {
          // A text of its own (not across elements: the rendered HTML has them in between).
          for (const c of el.childNodes as any[]) {
            const t = c.nodeName === '#text' ? String(c.value).replace(/\s+/g, ' ').trim() : '';
            if (!text && t.length >= 3 && !/[&<>"']/.test(t)) text = t.slice(0, 80);
          }
        }
      });
    } else {
      note(`“${p.name}” (${path}) is only for signed-in visitors: its content stays in Luna, the route shows a sign-in notice (sign-in in the export comes next).`);
    }
    return { rec: p, key, name, path, title: pageTitle, head, html: acc === 'users' ? '' : html, access: acc, links: [...new Set(links)], text, css: acc === 'users' ? undefined : split.pages.get(key) };
  });
  if (theme) note("Pages with the theme switch (grapesjs-darkreader) load its runtime from luna-pages (/runtime/theme.js through the app's server).");

  const a11y = a11ySettings(store);
  if (!a11y.enabled) note('The accessibility widget is off for this site (its settings in the studio).');
  const co2 = pages.some((p) => /\sdata-gjs-co2[\s=>/]/.test(p.html)) || [...comps.values()].some((c) => /\sdata-gjs-co2[\s=>/]/.test(c.html));

  for (const n of SITE_FILES) {
    const t = siteFileText(store, n, seo);
    if (t) files[`public/${n}`] = t;
  }
  const project: ProjectOptions = {
    name: npmName(o.name || title),
    title,
    lang,
    pwa: !!o.pwa,
    pagesUrl: o.pagesUrl || 'http://localhost:8080',
    key: o.key || 'pk_...',
    themeColor: String(settings['site.themeColor'] || settings['site.theme_color'] || '#1976d2'),
    background: '#ffffff',
    studioVersion: version,
  };
  if (project.pwa) {
    files['public/pwa-icon.svg'] = pwaIcon(title, project.themeColor);
    note('PWA: the app icon is a generated letter (public/pwa-icon.svg) — replace it with your own, and add 192×192 / 512×512 PNGs for older devices.');
  }
  return {
    version,
    title,
    lang,
    settings,
    files,
    report,
    note,
    pages,
    comps,
    globalCss: `${site?.published?.css ? site.published.css + '\n' : ''}${keepWrappers ? COPY_CSS + '\n' : ''}${split.global}`,
    internal,
    a11yUrl: a11y.enabled ? a11yScriptUrl(a11y) : null,
    co2,
    co2Runtime,
    project,
  };
}

/** The site map module (`site.ts`) every target's tests read. */
export function siteMapTs(m: SiteModel, header: string, fields: Map<string, string[]>): string {
  const rows = m.pages.map(
    (p) =>
      `    { id: ${JSON.stringify(p.rec.id)}, key: ${JSON.stringify(p.key)}, path: ${JSON.stringify(p.path)}, title: ${JSON.stringify(p.title)}, access: ${JSON.stringify(p.access)}, text: ${p.text ? JSON.stringify(p.text) : 'undefined'}, links: ${JSON.stringify(p.links)}, fields: ${JSON.stringify([...new Set(fields.get(p.rec.id) || [])])} },`,
  );
  return `// ${header}\n/** The site map: every exported page, its address and who may see it. */\nexport interface SitePage {\n  id: string;\n  key: string;\n  path: string;\n  title: string;\n  access: 'public' | 'users' | 'guests';\n  /** A heading of the page, for the tests. */\n  text?: string;\n  /** Its links to other pages. */\n  links: string[];\n  /** Its text fields (filled from the content API). */\n  fields: string[];\n}\n\nexport const site: {\n  name: string;\n  lang: string;\n  pages: SitePage[];\n  /** The site's files at the root (robots.txt, sitemap.xml…). */\n  files: string[];\n  /** Exported as an installable app. */\n  pwa: boolean;\n} = {\n  name: ${JSON.stringify(m.title)},\n  lang: ${JSON.stringify(m.lang)},\n  pages: [\n${rows.join('\n')}\n  ],\n  files: ${JSON.stringify(siteFilesOf(m))},\n  pwa: ${m.project.pwa},\n};\n`;
}

/** The site's own files the export serves at the root. */
const siteFilesOf = (m: SiteModel) => SITE_FILES.filter((n) => m.files[`public/${n}`] !== undefined);

export function pwaIcon(title: string, color: string): string {
  const letter = (title.trim()[0] || 'L').toUpperCase().replace(/[<&>"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="${color.replace(/[^#\w(),.%\s-]/g, '')}"/><text x="256" y="340" font-family="system-ui, sans-serif" font-size="280" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>\n`;
}

/** An export as a ZIP, everything under one folder (the package's name). */
export function zipExport(r: ExportResult): { zip: Uint8Array; name: string; report: string[] } {
  const name = JSON.parse(r.files['package.json'] as string).name as string;
  const enc = new TextEncoder();
  const z: Record<string, Uint8Array> = {};
  for (const [p, b] of Object.entries(r.files)) z[`${name}/${p}`] = typeof b === 'string' ? enc.encode(b) : b;
  return { zip: zipSync(z, { mtime: new Date() }), name, report: r.report };
}

/**
 * Writes an export into a folder. A first export writes everything; a
 * re-export rewrites the generated part (`generatedDir`, removing what the
 * site no longer has), the site's files under public/ and the images, and
 * leaves the developer's files as they are, naming those it skipped.
 */
export async function writeExport(dir: string, r: ExportResult, generatedDir: string, publicDir = 'public'): Promise<{ written: string[]; kept: string[] }> {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { existsSync } = await import('node:fs');
  await fs.rm(path.join(dir, ...generatedDir.split('/')), { recursive: true, force: true });
  const written: string[] = [];
  const kept: string[] = [];
  const siteFiles = new Set(SITE_FILES.map((n) => `${publicDir}/${n}`));
  const generated = (p: string) => p.startsWith(generatedDir + '/') || p.startsWith(`${publicDir}/luna-assets/`);
  for (const [p, body] of Object.entries(r.files)) {
    const file = path.join(dir, ...p.split('/'));
    if (!generated(p) && !siteFiles.has(p) && existsSync(file)) {
      kept.push(p);
      continue;
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
    written.push(p);
  }
  return { written, kept };
}
