/**
 * Export → React: the site's published pages as a React project (see
 * template.ts for the project, jsx.ts and css.ts for the conversion).
 *
 * What a page becomes:
 * - a route at its own address (`/docs/start` stays `/docs/start`) whose
 *   element is the page compiled to JSX (`src/luna/pages/<Name>.tsx`);
 * - each linked component a shared component (`src/luna/components/`),
 *   used by every page that has a copy of it;
 * - its fields (`data-field`) bindings to the page's values from the
 *   content API, its published content the placeholder until they come;
 * - its `<head>` (title, description, Open Graph, icons, Schema.org) the
 *   route's, rendered by the server.
 *
 * Left out, each with a note in the report and the README: pages only for
 * signed-in visitors (their content stays in Luna; the route says so),
 * data records and entries (their design is another page's), scripts and
 * event attributes (React does not run markup's code).
 */
import { createHash } from 'node:crypto';
import { zipSync } from 'fflate';
import { parseFragment, serializeOuter, type DefaultTreeAdapterMap } from 'parse5';
import type { Rec, SiteStore } from '../../server/siteStore';
import { accessOf } from '../../server/authPages';
import { headOf, iconsToFiles, SITE_FILES, siteFileText, siteSettings, type SeoOptions } from '../../server/siteFiles';
import { a11ySettings, a11yScriptUrl } from '../../server/a11y';
import { co2Runtime } from '../../server/co2';
import { componentName, JsxWriter, jsxValue } from './jsx';
import { mentionsId, splitCss } from './css';
import * as T from './template';

type Element = DefaultTreeAdapterMap['element'];

export interface ReactExportOptions {
  /** npm package name (default: from the site's name). */
  name?: string;
  /** An installable app that works offline (vite-plugin-pwa). */
  pwa?: boolean;
  /** luna-pages and the project's browser key, for .env.example. */
  pagesUrl?: string;
  key?: string;
  studioVersion?: string;
}

export interface ReactExport {
  files: Record<string, string | Uint8Array>;
  report: string[];
  pages: number;
}

const COPY_CSS = '[data-gjsp-component]{display:contents}';
const DARKREADER_CDN = 'https://cdn.jsdelivr.net/npm/darkreader@4.9.135/darkreader.min.js';
const DATA_URL = /^data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;
const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/avif': 'avif', 'image/x-icon': 'ico' };

const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;

function walk(nodes: any[], f: (el: Element) => void) {
  for (const n of nodes) {
    if (n.tagName) f(n);
    if (n.childNodes) walk(n.childNodes, f);
    if (n.content?.childNodes) walk(n.content.childNodes, f);
  }
}

/** `/` → home, `/docs/start` → docs-start: the page's key (CSS scope, data-luna-page). */
const keyOf = (slug: string) => slug.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'home';

const npmName = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'luna-site';

/** The field bindings a page may use (src/luna/fields.tsx). */
const FIELDS_RUNTIME = (v: string) => `// ${T.GENERATED_HEADER(v)}
/**
 * A page's fields: its values from the content API (/api/luna/pages/{id}),
 * its published content until they come (and when a field has no value).
 */
import type { ReactNode } from 'react';
import { useGetPageQuery } from '../app/lunaApi';

export type Fields = Record<string, unknown>;

export function usePageFields(id: string): Fields {
  return useGetPageQuery(id).data?.fields ?? {};
}

const has = (f: Fields, name: string) => f[name] !== undefined && f[name] !== null && f[name] !== '';

/** Text, select, number, date: the value as text. */
export function text(f: Fields, name: string, placeholder: ReactNode): ReactNode {
  return has(f, name) ? String(f[name]) : placeholder;
}

/** Rich text: the value's HTML (luna-pages keeps it sanitized), or undefined for the placeholder. */
export function html(f: Fields, name: string): { __html: string } | undefined {
  return has(f, name) ? { __html: String(f[name]) } : undefined;
}

/** An image: { url, alt } or a URL. */
export function image(f: Fields, name: string, src: string, alt?: string): { src: string; alt?: string } {
  const v = f[name] as any;
  if (!has(f, name)) return { src, alt };
  if (typeof v === 'string') return { src: v, alt };
  return { src: v.url || src, alt: v.alt ?? alt };
}

/** A link: { url, label } or a URL. */
export function link(f: Fields, name: string, href: string, label: ReactNode): { href: string; label: ReactNode } {
  const v = f[name] as any;
  if (!has(f, name)) return { href, label };
  if (typeof v === 'string') return { href: v, label };
  return { href: v.url || href, label: v.label || label };
}

/** A yes/no field: false hides the element. */
export const shown = (f: Fields, name: string) => f[name] !== false && f[name] !== 'false';
`;

export async function exportReact(store: SiteStore, o: ReactExportOptions = {}): Promise<ReactExport> {
  const version = o.studioVersion || '0.0.0';
  const report: string[] = [];
  const note = (s: string) => {
    if (!report.includes(s)) report.push(s);
  };
  const files: Record<string, string | Uint8Array> = {};
  const gen = (path: string, body: string) => (files[path] = body);

  const settings0 = siteSettings(store);
  const settings = await iconsToFiles(settings0, async (name, bytes) => {
    files[`public/${name}`] = new Uint8Array(bytes);
    return `/${name}`;
  });
  const title = String(settings['site.name'] || settings['site.title'] || store.records.get('site')?.name || 'Luna site');
  const lang = String(settings['site.lang'] || 'en').replace(/[^a-z0-9-]/gi, '') || 'en';
  const seo: SeoOptions = { settings };

  const all = store.list('page').filter((r) => r.status === 'published' && r.published);
  if (!all.length) throw new Error('Nothing is published yet: publish the pages first.');
  const pages: Rec[] = [];
  for (const r of all) {
    if (r.template_id || r.data_of) {
      note(`“${r.name}” (${r.slug}) is a data record or an entry: its design is another page's — not exported yet (it stays on the Luna site).`);
      continue;
    }
    if (!r.slug) continue;
    pages.push(r);
  }
  pages.sort((a, b) => (a.slug === '/' ? -1 : b.slug === '/' ? 1 : (a.slug || '').localeCompare(b.slug || '')));
  const slugs = new Set(pages.map((p) => (p.slug!.replace(/\/+$/, '') || '/')));
  const internal = (href: string) => {
    if (!href.startsWith('/') || href.startsWith('//')) return false;
    const path = href.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    return slugs.has(path);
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

  /* ---- CSS: what every page shares, and what is each page's own ---- */
  const site = store.records.get('site');
  const access = new Map(pages.map((p) => [p.id, accessOf(store, p)] as const));
  const cssOf = new Map<string, string>();
  for (const p of pages) if (access.get(p.id) !== 'users') cssOf.set(keyOf(p.slug!), p.published!.css || '');
  const split = splitCss(cssOf, (k) => `:where(:root[data-luna-page="${k}"])`);

  /* ---- linked components: one shared component each ---- */
  const takenNames = new Set<string>(['Root', 'NotFound', 'SignInRequired']);
  const comps = new Map<string, { name: string; html: string; wrapperIds: Set<string> }>();
  const allCss = [...cssOf.values()].join('\n') + '\n' + (site?.published?.css || '');
  for (const p of pages) {
    if (access.get(p.id) === 'users') continue;
    walk(parseFragment(p.published!.html || '').childNodes, (el) => {
      const id = attr(el, 'data-gjsp-component');
      if (!id) return;
      const rec = store.records.get(id);
      let c = comps.get(id);
      if (!c) {
        const html = (el.childNodes as any[]).map((n) => serializeNode(n)).join('');
        c = { name: componentName(rec?.name || 'Component', takenNames, 'Component'), html, wrapperIds: new Set() };
        comps.set(id, c);
      }
      const wid = attr(el, 'id');
      if (wid && mentionsId(allCss, wid)) c.wrapperIds.add(wid);
    });
  }
  let keepWrappers = false;
  // Carbon footprint badges (grapesjs-co2) somewhere: the app loads their runtime.
  let co2 = false;
  for (const [id, c] of comps) {
    const w = new JsxWriter({ report: (m) => note(`Component “${c.name}”: ${m}`), internal });
    const body = w.fragment(prepare(c.html), 4);
    const imports = w.uses.has('Link') ? "import { Link } from 'react-router';\n" : '';
    gen(
      `src/luna/components/${c.name}.tsx`,
      `// ${T.GENERATED_HEADER(version)}\n// The linked component “${store.records.get(id)?.name || c.name}” (${id}).\n${imports}\nexport default function ${c.name}() {\n  return (\n    ${body}\n  );\n}\n`,
    );
    if (c.wrapperIds.size) keepWrappers = true;
    if (w.co2) co2 = true;
  }

  /* ---- pages ---- */
  const siteEntries: string[] = [];
  const cssImports: string[] = [];
  const routeEntries: string[] = [];
  let anyFields = false;
  let theme = false;
  for (const p of pages) {
    const key = keyOf(p.slug!);
    const name = componentName(p.name || key, takenNames, 'Page');
    const path = p.slug!.replace(/\/+$/, '') || '/';
    const head0 = headOf(store, p, seo);
    const pageTitle = /<title>([\s\S]*?)<\/title>/i.exec(head0)?.[1]?.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'") || p.name;
    const html = prepare(p.published!.html || '');
    let head = head0;
    if (/data-luna-darkreader/.test(html)) {
      theme = true;
      head += '\n<script src="/runtime/theme.js" defer></script>';
    }
    const links: string[] = [];
    const textFields: string[] = [];
    let check: string | undefined;

    if (access.get(p.id) === 'users') {
      note(`“${p.name}” (${path}) is only for signed-in visitors: its content stays in Luna, the route shows a sign-in notice (sign-in in the export comes next).`);
      gen(
        `src/luna/pages/${name}.tsx`,
        `// ${T.GENERATED_HEADER(version)}\n// “${p.name}” (${path}) is only for signed-in visitors: its content is not in the app.\nexport default function ${name}() {\n  return (\n    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '4rem 1.5rem', textAlign: 'center' }}>\n      <h1>${jsxText(p.name)}</h1>\n      <p>Sign in to see this page.</p>\n    </main>\n  );\n}\n`,
      );
    } else {
      const nodes = parseFragment(html).childNodes;
      walk(nodes, (el) => {
        if (el.tagName === 'a') {
          const h = attr(el, 'href');
          if (h && internal(h)) links.push(h);
        }
        if (!check && /^h[1-3]$/.test(el.tagName)) {
          // A text of its own (not across elements: the rendered HTML has them in between).
          for (const c of el.childNodes as any[]) {
            const t = c.nodeName === '#text' ? String(c.value).replace(/\s+/g, ' ').trim() : '';
            if (!check && t.length >= 3 && !/[&<>"']/.test(t)) check = t.slice(0, 80);
          }
        }
      });
      const usesComps = new Set<string>();
      let fields = false;
      const w = new JsxWriter({
        internal,
        report: (m) => note(`Page “${p.name}” (${path}): ${m}`),
        component: (id, el) => {
          const c = comps.get(id);
          if (!c) return undefined;
          usesComps.add(c.name);
          const wid = attr(el, 'id');
          return wid && c.wrapperIds.has(wid) ? `<div data-gjsp-component=${jsxValue(id)} id=${jsxValue(wid)}><${c.name} /></div>` : `<${c.name} />`;
        },
        field: (el, render) => {
          if (attr(el, 'data-field') === undefined) {
            note(`Page “${p.name}” (${path}): fields of data records (data-storage-field) keep their published content in this version.`);
            return undefined;
          }
          fields = true;
          return fieldJsx(el, render, (m) => note(`Page “${p.name}” (${path}): ${m}`), (n) => textFields.push(n));
        },
      });
      const body = w.fragment(html, 4);
      if (w.co2) co2 = true;
      const imports: string[] = [];
      if (w.uses.has('Link')) imports.push("import { Link } from 'react-router';");
      for (const c of [...usesComps].sort()) imports.push(`import ${c} from '../components/${c}';`);
      if (fields) imports.push("import { usePageFields, text, html, image, link, shown } from '../fields';");
      const own = split.pages.get(key);
      if (own) {
        gen(`src/luna/pages/${name}.css`, `/* ${T.GENERATED_HEADER(version)} */\n/* “${p.name}”: the rules only this page has, under its scope. */\n${own}`);
        cssImports.push(`import './pages/${name}.css';`);
      }
      if (fields) anyFields = true;
      gen(
        `src/luna/pages/${name}.tsx`,
        `// ${T.GENERATED_HEADER(version)}\n// The page “${p.name}” (${path}).\n${imports.join('\n')}\n\nexport default function ${name}() {\n${fields ? `  const f = usePageFields(${JSON.stringify(p.id)});\n  void [text, html, image, link, shown];\n` : ''}  return (\n    ${body}\n  );\n}\n`,
      );
      if (fields) (p as any).__fields = true;
    }

    const handle = `{ page: ${JSON.stringify(key)}, title: ${JSON.stringify(pageTitle)}, head: ${JSON.stringify(head)} }`;
    const loader = (p as any).__fields ? `, loader: () => prefetch(store, ${JSON.stringify(p.id)})` : '';
    // Each page is its own chunk, loaded when it is first shown (the server renders it whole).
    const lazy = `lazy: async () => ({ Component: (await import('./pages/${name}')).default })`;
    routeEntries.push(path === '/' ? `      { index: true, ${lazy}, handle: ${handle}${loader} },` : `      { path: ${JSON.stringify(path.slice(1))}, ${lazy}, handle: ${handle}${loader} },`);
    siteEntries.push(
      `    { id: ${JSON.stringify(p.id)}, key: ${JSON.stringify(key)}, path: ${JSON.stringify(path)}, title: ${JSON.stringify(pageTitle)}, access: ${JSON.stringify(access.get(p.id))}, text: ${check ? JSON.stringify(check) : 'undefined'}, links: ${JSON.stringify([...new Set(links)])}, fields: ${JSON.stringify([...new Set(textFields)])} },`,
    );
  }
  if (theme) note('Pages with the theme switch (grapesjs-darkreader) load its runtime from luna-pages (/runtime/theme.js through the app\'s server).');

  /* ---- src/luna: routes, site map, styles ---- */
  gen(
    'src/luna/global.css',
    `/* ${T.GENERATED_HEADER(version)} */\n/* The site's styles and the rules every page shares. */\n${site?.published?.css ? site.published.css + '\n' : ''}${keepWrappers ? COPY_CSS + '\n' : ''}${split.global}`,
  );
  gen(
    'src/luna/site.ts',
    `// ${T.GENERATED_HEADER(version)}\n/** The site map: every exported page, its address and who may see it. */\nexport interface SitePage {\n  id: string;\n  key: string;\n  path: string;\n  title: string;\n  access: 'public' | 'users' | 'guests';\n  /** A heading of the page, for the tests. */\n  text?: string;\n  /** Its links to other pages. */\n  links: string[];\n  /** Its text fields (filled from the content API). */\n  fields: string[];\n}\n\nexport const site: { name: string; lang: string; pages: SitePage[] } = {\n  name: ${JSON.stringify(title)},\n  lang: ${JSON.stringify(lang)},\n  pages: [\n${siteEntries.join('\n')}\n  ],\n};\n`,
  );
  gen(
    'src/luna/routes.tsx',
    `// ${T.GENERATED_HEADER(version)}\n/** One route per page, at the page's address. */\nimport type { RouteObject } from 'react-router';\nimport Root from '../app/Root';\nimport NotFound from '../app/NotFound';\nimport Accessibility from './Accessibility';\nimport Co2 from './Co2';\nimport type { AppStore } from '../app/store';\n${anyFields ? "import { lunaApi } from '../app/lunaApi';\n" : ''}import './global.css';\n${cssImports.join('\n')}${cssImports.length ? '\n' : ''}\nexport interface PageHandle {\n  /** The page's key: <html data-luna-page>. */\n  page: string;\n  title: string;\n  /** The page's <head> tags (the server writes them). */\n  head: string;\n}\n${anyFields ? `\n/** A page with fields: its values in the store before it renders (on the server too). */\nconst prefetch = async (store: AppStore, id: string) => {\n  await store.dispatch(lunaApi.endpoints.getPage.initiate(id));\n  return null;\n};\n` : ''}\nexport function createRoutes(${anyFields ? 'store' : '_store'}: AppStore): RouteObject[] {\n  return [\n    {\n      path: '/',\n      element: (\n        <>\n          <Root />\n          <Accessibility />\n          <Co2 />\n        </>\n      ),\n      errorElement: (\n        <>\n          <NotFound />\n          <Accessibility />\n        </>\n      ),\n      children: [\n${routeEntries.join('\n')}\n      ],\n    },\n  ];\n}\n`,
  );
  if (anyFields) gen('src/luna/fields.tsx', FIELDS_RUNTIME(version));
  // The site's accessibility widget (All in One Accessibility®), as on the Luna site: in every page
  // the server renders; it stays on across client navigation (it lives outside the React root's pages).
  const a11y = a11ySettings(store);
  gen(
    'src/luna/Accessibility.tsx',
    `// ${T.GENERATED_HEADER(version)}\n/** The site's accessibility widget (its settings in the studio: the universal-access button). */\nexport const ACCESSIBILITY_SRC: string | null = ${a11y.enabled ? JSON.stringify(a11yScriptUrl(a11y)) : 'null'};\n\nexport default function Accessibility() {\n  return ACCESSIBILITY_SRC ? <script id="aioa-adawidget" src={ACCESSIBILITY_SRC} defer /> : null;\n}\n`,
  );
  if (!a11y.enabled) note('The accessibility widget is off for this site (its settings in the studio).');
  // The carbon footprint badges' runtime (CO2.js): loaded on the client once the page is there;
  // it redraws every badge (kept as markup React does not own), also on the next pages.
  gen(
    'src/luna/Co2.tsx',
    co2
      ? `// ${T.GENERATED_HEADER(version)}\n/** The carbon footprint badges (grapesjs-co2): their runtime (CO2.js) measures the page the visitor loaded and redraws every [data-gjs-co2]. */\nimport { useEffect } from 'react';\n\nexport const CO2_BADGES = true;\n\nexport default function Co2() {\n  useEffect(() => {\n    void import('./co2-runtime.js');\n  }, []);\n  return null;\n}\n`
      : `// ${T.GENERATED_HEADER(version)}\n/** The site has no carbon footprint badge (grapesjs-co2). */\nexport const CO2_BADGES = false;\n\nexport default function Co2() {\n  return null;\n}\n`,
  );
  if (co2) {
    gen('src/luna/co2-runtime.js', `/* ${T.GENERATED_HEADER(version)} */\n/* grapesjs-co2's page runtime (CO2.js inside, Apache-2.0). */\n${co2Runtime()}`);
    gen('src/luna/co2-runtime.d.ts', `// ${T.GENERATED_HEADER(version)}\n/** Sets window.gjsCo2 and redraws the badges. */\nexport {};\n`);
  }

  /* ---- public: robots, sitemap, llms, icons ---- */
  for (const n of SITE_FILES) {
    const t = siteFileText(store, n, seo);
    if (t) files[`public/${n}`] = t;
  }

  /* ---- the project around it ---- */
  const t: T.TemplateOptions = {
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
  if (t.pwa) {
    files['public/pwa-icon.svg'] = pwaIcon(title, t.themeColor);
    note('PWA: the app icon is a generated letter (public/pwa-icon.svg) — replace it with your own, and add 192×192 / 512×512 PNGs for older devices.');
  }
  gen('package.json', T.packageJson(t));
  gen('vite.config.ts', T.viteConfig(t));
  gen('tsconfig.json', T.TSCONFIG);
  gen('index.html', T.indexHtml(t));
  gen('.env.example', T.envExample(t));
  gen('.gitignore', T.GITIGNORE);
  gen('server/app.ts', T.SERVER_APP);
  gen('server/node.ts', T.SERVER_NODE);
  gen('server/deno.ts', T.SERVER_DENO);
  gen('server/dev.ts', T.SERVER_DEV);
  gen('src/app/store.ts', T.STORE);
  gen('src/app/lunaApi.ts', T.LUNA_API);
  gen('src/app/Root.tsx', T.ROOT);
  gen('src/app/NotFound.tsx', T.NOT_FOUND);
  gen('src/entry-client.tsx', T.ENTRY_CLIENT);
  gen('src/entry-server.tsx', T.ENTRY_SERVER);
  gen('test/server.test.ts', T.TEST_SERVER);
  gen('test/links.test.ts', T.TEST_LINKS);
  gen('README.md', T.readme({ ...t, pages: pages.length, report }));
  return { files, report, pages: pages.length };
}

/** The export as a ZIP, everything under one folder (the package's name). */
export async function exportReactZip(store: SiteStore, o: ReactExportOptions = {}): Promise<{ zip: Uint8Array; name: string; report: string[] }> {
  const r = await exportReact(store, o);
  const name = JSON.parse(r.files['package.json'] as string).name as string;
  const enc = new TextEncoder();
  const z: Record<string, Uint8Array> = {};
  for (const [p, b] of Object.entries(r.files)) z[`${name}/${p}`] = typeof b === 'string' ? enc.encode(b) : b;
  return { zip: zipSync(z, { mtime: new Date() }), name, report: r.report };
}

/* ---- helpers ---- */

function serializeNode(n: any): string {
  if (n.nodeName === '#text') return escText(n.value);
  if (n.nodeName === '#comment') return '';
  return serializeOuter(n);
}
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const jsxText = (s: string) => (/[{}<>&]/.test(s) ? `{${JSON.stringify(s)}}` : s);

/**
 * A field element: its value from the page's fields, its published
 * content as the placeholder. `render` is the element as it was published.
 */
function fieldJsx(el: Element, render: (el: Element) => string, report: (m: string) => void, textField: (name: string) => void): string | undefined {
  const name = attr(el, 'data-field')!;
  const type = (attr(el, 'data-field-type') || (el.tagName === 'img' ? 'image' : el.tagName === 'a' ? 'link' : 'text')).toLowerCase();
  const n = JSON.stringify(name);
  const jsx = render(el);
  const open = /^<([\w.]+)([^>]*?)(\s*\/?)>/.exec(jsx);
  switch (type) {
    case 'text':
    case 'select':
    case 'number':
    case 'date': {
      // <h1 …>placeholder</h1> → <h1 …>{text(f, "title", <>placeholder</>)}</h1>
      const m = /^(<([\w.]+)[^>]*>)([\s\S]*)(<\/\2>)$/.exec(jsx);
      if (!m) return undefined;
      textField(name);
      return `${m[1]}{text(f, ${n}, <>${m[3]}</>)}${m[4]}`;
    }
    case 'richtext': {
      const m = /^(<([\w.]+))([^>]*)>([\s\S]*)(<\/\2>)$/.exec(jsx);
      if (!m) return undefined;
      return `{html(f, ${n}) ? ${m[1]}${m[3]} dangerouslySetInnerHTML={html(f, ${n})} /> : ${jsx}}`;
    }
    case 'image': {
      if (!open || el.tagName !== 'img') return undefined;
      const src = attr(el, 'src') || '';
      const alt = attr(el, 'alt');
      const rest = open[2].replace(/\s(src|alt)=(?:"[^"]*"|\{[^}]*\})/g, '');
      return `<${open[1]}${rest} {...image(f, ${n}, ${JSON.stringify(src)}${alt !== undefined ? ', ' + JSON.stringify(alt) : ''})} />`;
    }
    case 'link': {
      const m = /^<(Link|a)([^>]*)>([\s\S]*)<\/\1>$/.exec(jsx);
      if (!m) return undefined;
      const href = attr(el, 'href') || '';
      const rest = m[2].replace(/\s(href|to)=(?:"[^"]*"|\{[^}]*\})/g, '');
      return `{((l) => <a${rest} href={l.href}>{l.label}</a>)(link(f, ${n}, ${JSON.stringify(href)}, <>${m[3]}</>))}`;
    }
    case 'boolean':
      return `{shown(f, ${n}) && ${jsx}}`;
    default:
      report(`the field “${name}” (${type}) keeps its published content in this version`);
      return undefined;
  }
}

function pwaIcon(title: string, color: string): string {
  const letter = (title.trim()[0] || 'L').toUpperCase().replace(/[<&>"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="${color.replace(/[^#\w(),.%\s-]/g, '')}"/><text x="256" y="340" font-family="system-ui, sans-serif" font-size="280" font-weight="700" text-anchor="middle" fill="#fff">${letter}</text></svg>\n`;
}

/** Files a re-export always rewrites: the generated part. Everything else is written only when missing. */
export const isGenerated = (p: string) => p.startsWith('src/luna/') || p.startsWith('public/luna-assets/');

/**
 * Writes the export into a folder. A first export writes everything; a
 * re-export rewrites `src/luna/` (removing what the site no longer has) and
 * the site's files under public/, and leaves the developer's files as they
 * are (package.json, server/, src/app/, tests…), naming those it skipped.
 */
export async function writeReactProject(dir: string, r: ReactExport): Promise<{ written: string[]; kept: string[] }> {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { existsSync } = await import('node:fs');
  await fs.rm(path.join(dir, 'src', 'luna'), { recursive: true, force: true });
  const written: string[] = [];
  const kept: string[] = [];
  const siteFiles = new Set(SITE_FILES.map((n) => `public/${n}`));
  for (const [p, body] of Object.entries(r.files)) {
    const file = path.join(dir, ...p.split('/'));
    if (!isGenerated(p) && !siteFiles.has(p) && existsSync(file)) {
      kept.push(p);
      continue;
    }
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body);
    written.push(p);
  }
  return { written, kept };
}
