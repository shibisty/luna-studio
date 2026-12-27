import { zipSync } from 'fflate';
import { compose } from 'grapesjs-site-pages/archive';
import type { Rec, SiteStore } from './siteStore';
import { accessOf, authRuntime, gate, hasAuth } from './authPages';
import { a11yTag } from './a11y';
import { co2Runtime, hasCo2 } from './co2';
import { headOf, iconsToFiles, SITE_FILES, siteFileText, siteSettings, type SeoOptions } from './siteFiles';

/**
 * The published site as a plain static bundle, ready for GitHub Pages (or
 * any static host): one flat `.html` file per page (`/` → `index.html`,
 * `/ext-bc-policy` → `ext-bc-policy.html` — the naming GitHub Pages itself
 * expects, and the one a site migrated from a flat-file host already used),
 * a single shared `style.css`, and a `CNAME` file when a custom domain is
 * given. Every page has its full `<head>` (Open Graph, icons, Schema.org), and
 * the bundle its robots.txt, sitemap.xml, llms.txt and llms-full.txt, with the
 * pages' addresses here (`/docs/start` → `/docs-start`). Unlike the site archive (`/studio/api/export.zip`, for working on
 * the designs elsewhere), this has no project data, no drafts, no `.studio/`
 * — only what a publish already produced, composed the way a visitor would
 * see it.
 *
 * Sign-in: a page only for signed-in visitors (its access, or its parent's)
 * goes out as its gate — the layout and `<div data-luna-auth-gate="/slug">`
 * in place of the body, which stays in Luna: the sign-in runtime (the
 * bundle's `luna-auth.js`) fetches it from luna-pages with the visitor's
 * token. So the site must be uploaded to its Luna application too, and its
 * sign-in settings must name luna-pages and the project's browser key.
 */

export interface GhPagesOptions {
  /** A custom domain: written to `CNAME` (GitHub Pages reads it on every push). */
  domain?: string;
}

/** `/` → `index`; `/ext-bc-policy` → `ext-bc-policy`; nested addresses flatten with `-`. */
function slugToName(slug: string): string {
  const s = slug.replace(/^\/+|\/+$/g, '').replace(/\//g, '-');
  return s || 'index';
}

/**
 * grapesjs-darkreader's own "Theme toggle" block bakes in, at the moment it
 * is dropped on a page, whatever `src` the editor was mounted with for the
 * darkreader.js runtime — here that is `/editor/darkreader.js`, a path this
 * studio's own dev server answers (so the editor's canvas and its own
 * preview work without a CDN). A page exported on its own has no such
 * server, so every occurrence is pointed at the same CDN copy the plugin
 * itself defaults to.
 */
const DARKREADER_CDN = 'https://cdn.jsdelivr.net/npm/darkreader@4.9.135/darkreader.min.js';
const fixDarkreaderSrc = (s: string): string => s.split('/editor/darkreader.js').join(DARKREADER_CDN);

/** Builds the static bundle as ZIP bytes. Throws if nothing is published yet. */
export async function buildGhPagesZip(store: SiteStore, opts: GhPagesOptions = {}): Promise<Uint8Array> {
  const site = store.records.get('site');
  const pages = store
    .list('page')
    .filter((r) => r.status === 'published' && r.published)
    .filter((r) => !r.template_id); // an entry of the *old* template-as-design kind has no html of its own

  if (!pages.length) throw new Error('Nothing is published yet.');

  // One file per address; also used to turn an internal link (the page's own address) into the
  // matching file name, the way a flat static host needs it.
  const fileOf = new Map<string, string>();
  for (const p of pages) if (p.slug) fileOf.set(p.slug.replace(/\/+$/, '') || '/', `${slugToName(p.slug)}.html`);

  function internalLinks(html: string): string {
    return html
      .replace(/((?:href|src)=")(\/[a-z0-9][a-z0-9\-/]*)("|\/")/gi, (m, pre, addr, post) => {
        const clean = addr.replace(/\/+$/, '') || '/';
        const file = fileOf.get(clean);
        return file ? `${pre}${file}${post.startsWith('/') ? '"' : post}` : m;
      })
      // Where a sign-in or sign-out button sends the visitor.
      .replace(/(data-luna-auth-after=")(\/[a-z0-9\-/]*)"/gi, (m, pre, addr) => {
        const file = fileOf.get(addr.replace(/\/+$/, '') || '/');
        return file ? `${pre}${file}"` : m;
      })
      .replace(/(<script\b[^>]*\bdata-luna-auth-config\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, json, close) => {
        // Where the sign-in runtime sends visitors: the file of that address.
        try {
          const cfg = JSON.parse(json);
          const r = cfg && cfg.page && cfg.page.redirect;
          const file = typeof r === 'string' ? fileOf.get(r.split('?')[0].replace(/\/+$/, '') || '/') : undefined;
          if (!file) return m;
          cfg.page.redirect = file + (r.includes('?') ? r.slice(r.indexOf('?')) : '');
          return open + JSON.stringify(cfg).replace(/</g, '\\u003c') + close;
        } catch {
          return m;
        }
      });
  }

  const cssBlocks: string[] = [];
  const seenCss = new Set<string>();
  const addCss = (css: string | undefined | null) => {
    const t = (css || '').trim();
    if (t && !seenCss.has(t)) {
      seenCss.add(t);
      cssBlocks.push(t);
    }
  };
  addCss(site?.published?.css);

  const files: Record<string, Uint8Array> = {};
  const enc = new TextEncoder();
  const layoutCache = new Map<string, Rec | undefined>();
  const layoutOf = (id: string | null | undefined) => {
    if (!id) return undefined;
    if (!layoutCache.has(id)) layoutCache.set(id, store.records.get(id));
    return layoutCache.get(id);
  };

  // The icons a folder keeps in its settings become files; a page's address is its file's (without .html).
  const settings = await iconsToFiles(siteSettings(store), async (name, bytes) => {
    files[name] = new Uint8Array(bytes);
    return `/${name}`;
  });
  const seo: SeoOptions = { settings, html: internalLinks, slug: (s) => (s === '/' ? '/' : `/${slugToName(s)}`) };
  const lang = String(settings['site.lang'] || 'en').replace(/[^a-z0-9-]/gi, '') || 'en';
  // Files next to the page: the site may live under a path (user.github.io/repo).
  const local = (head: string): string => head.replace(/ href="\/((?:favicon[\w.-]*|site\.webmanifest))"/g, ' href="$1"').replace(/(<meta name="favicon:[^"]*" content=")\/(favicon[\w.-]*")/g, '$1$2');

  for (const rec of pages) {
    const layout = layoutOf(rec.layout_id);
    addCss(layout?.published?.css);
    addCss(rec.published!.css);
    // Only for signed-in visitors: the body stays in Luna (see above).
    const own = rec.published!.html || '';
    const pageBody = accessOf(store, rec) === 'users' ? gate(rec.slug!.replace(/\/+$/, '') || '/', own) : own;
    let body = internalLinks(fixDarkreaderSrc(compose(layout?.published?.html, pageBody)));
    if (hasAuth(body)) {
      body += '\n<script src="luna-auth.js" defer></script>';
      files['luna-auth.js'] = enc.encode(authRuntime());
    }
    // The carbon footprint badges' runtime (CO2.js), next to the pages.
    if (hasCo2(body)) {
      body += '\n<script src="co2.js" defer></script>';
      files['co2.js'] = enc.encode(co2Runtime());
    }
    // The site's accessibility widget (on unless the site turned it off).
    body += a11yTag(store);
    const html =
      `<!doctype html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">\n${local(headOf(store, rec, seo))}\n` +
      `<link rel="stylesheet" href="style.css">\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
    files[fileOf.get(rec.slug!.replace(/\/+$/, '') || '/')!] = enc.encode(html);
  }

  files['style.css'] = enc.encode(fixDarkreaderSrc(cssBlocks.join('\n\n')));
  for (const name of SITE_FILES) {
    const text = siteFileText(store, name, seo);
    // The manifest's icons are next to it.
    if (text) files[name] = enc.encode(name === 'site.webmanifest' ? text.replace(/"src": "\/(favicon)/g, '"src": "$1') : text);
  }
  if (opts.domain?.trim()) files['CNAME'] = enc.encode(opts.domain.trim() + '\n');

  return zipSync(files, { mtime: new Date() });
}
