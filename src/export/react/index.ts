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
import type { SiteStore } from '../../server/siteStore';
import { buildSiteModel, siteMapTs, writeExport, zipExport, attr, type Element, type ExportOptions, type ExportResult } from '../model';
import { JsxWriter, jsxValue } from './jsx';
import * as T from './template';
import { addE2e } from '../e2e';
import { addElectron } from '../electron';

export { componentName } from '../model';
export type ReactExportOptions = ExportOptions;
export type ReactExport = ExportResult;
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
  const m = await buildSiteModel(store, o);
  const version = m.version;
  const { note, report } = m;
  const files: Record<string, string | Uint8Array> = { ...m.files };
  const gen = (path: string, body: string) => (files[path] = body);
  const internal = m.internal;
  const comps = m.comps;

  /* ---- linked components ---- */
  for (const [id, c] of comps) {
    const w = new JsxWriter({ report: (msg) => note(`Component “${c.name}”: ${msg}`), internal });
    const body = w.fragment(c.html, 4);
    const imports = w.uses.has('Link') ? "import { Link } from 'react-router';\n" : '';
    gen(
      `src/luna/components/${c.name}.tsx`,
      `// ${T.GENERATED_HEADER(version)}\n// The linked component “${c.label}” (${id}).\n${imports}\nexport default function ${c.name}() {\n  return (\n    ${body}\n  );\n}\n`,
    );
  }

  /* ---- pages ---- */
  const cssImports: string[] = [];
  const routeEntries: string[] = [];
  const fieldsOf = new Map<string, string[]>();
  let anyFields = false;
  for (const p of m.pages) {
    const { rec, key, name, path } = p;
    let fields = false;
    if (p.access === 'users') {
      gen(
        `src/luna/pages/${name}.tsx`,
        `// ${T.GENERATED_HEADER(version)}\n// “${rec.name}” (${path}) is only for signed-in visitors: its content is not in the app.\nexport default function ${name}() {\n  return (\n    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '4rem 1.5rem', textAlign: 'center' }}>\n      <h1>${jsxText(rec.name)}</h1>\n      <p>Sign in to see this page.</p>\n    </main>\n  );\n}\n`,
      );
    } else {
      const textFields: string[] = [];
      const usesComps = new Set<string>();
      const w: JsxWriter = new JsxWriter({
        internal,
        report: (msg) => note(`Page “${rec.name}” (${path}): ${msg}`),
        component: (id, el): string | undefined => {
          const c = comps.get(id);
          if (!c) return undefined;
          usesComps.add(c.name);
          // The copy's wrapper stays as it was published (display: contents): selectors that
          // count children or name its class or id see the same markup.
          const open = w.plain({ ...el, childNodes: [] } as Element).replace(/\s*\/>$/, '');
          return `${open}><${c.name} /></${el.tagName}>`;
        },
        field: (el, render) => {
          if (attr(el, 'data-field') === undefined) {
            note(`Page “${rec.name}” (${path}): fields of data records (data-storage-field) keep their published content in this version.`);
            return undefined;
          }
          fields = true;
          return fieldJsx(el, render, (msg) => note(`Page “${rec.name}” (${path}): ${msg}`), (n) => textFields.push(n));
        },
      });
      const body = w.fragment(p.html, 4);
      fieldsOf.set(rec.id, textFields);
      const imports: string[] = [];
      if (w.uses.has('Link')) imports.push("import { Link } from 'react-router';");
      for (const c of [...usesComps].sort()) imports.push(`import ${c} from '../components/${c}';`);
      if (fields) imports.push("import { usePageFields, text, html, image, link, shown } from '../fields';");
      if (p.css) {
        gen(`src/luna/pages/${name}.css`, `/* ${T.GENERATED_HEADER(version)} */\n/* “${rec.name}”: the rules only this page has, under its scope. */\n${p.css}`);
        cssImports.push(`import './pages/${name}.css';`);
      }
      if (fields) anyFields = true;
      gen(
        `src/luna/pages/${name}.tsx`,
        `// ${T.GENERATED_HEADER(version)}\n// The page “${rec.name}” (${path}).\n${imports.join('\n')}\n\nexport default function ${name}() {\n${fields ? `  const f = usePageFields(${JSON.stringify(rec.id)});\n  void [text, html, image, link, shown];\n` : ''}  return (\n    ${body}\n  );\n}\n`,
      );
    }
    const handle = `{ page: ${JSON.stringify(key)}, title: ${JSON.stringify(p.title)}, head: ${JSON.stringify(p.head)} }`;
    const loader = fields ? `, loader: () => prefetch(store, ${JSON.stringify(rec.id)})` : '';
    // Each page is its own chunk, loaded when it is first shown (the server renders it whole).
    const lazy = `lazy: async () => ({ Component: (await import('./pages/${name}')).default })`;
    routeEntries.push(path === '/' ? `      { index: true, ${lazy}, handle: ${handle}${loader} },` : `      { path: ${JSON.stringify(path.slice(1))}, ${lazy}, handle: ${handle}${loader} },`);
  }

  /* ---- src/luna: routes, site map, styles ---- */
  gen('src/luna/global.css', `/* ${T.GENERATED_HEADER(version)} */\n/* The site's styles and the rules every page shares. */\n${m.globalCss}`);
  gen('src/luna/site.ts', siteMapTs(m, T.GENERATED_HEADER(version), fieldsOf));
  gen(
    'src/luna/routes.tsx',
    `// ${T.GENERATED_HEADER(version)}\n/** One route per page, at the page's address. */\nimport type { RouteObject } from 'react-router';\nimport Root from '../app/Root';\nimport NotFound from '../app/NotFound';\nimport Accessibility from './Accessibility';\nimport Co2 from './Co2';\nimport type { AppStore } from '../app/store';\n${anyFields ? "import { lunaApi } from '../app/lunaApi';\n" : ''}import './global.css';\n${cssImports.join('\n')}${cssImports.length ? '\n' : ''}\nexport interface PageHandle {\n  /** The page's key: <html data-luna-page>. */\n  page: string;\n  title: string;\n  /** The page's <head> tags (the server writes them). */\n  head: string;\n}\n${anyFields ? `\n/** A page with fields: its values in the store before it renders (on the server too). */\nconst prefetch = async (store: AppStore, id: string) => {\n  await store.dispatch(lunaApi.endpoints.getPage.initiate(id));\n  return null;\n};\n` : ''}\nexport function createRoutes(${anyFields ? 'store' : '_store'}: AppStore): RouteObject[] {\n  return [\n    {\n      path: '/',\n      element: (\n        <>\n          <Root />\n          <Accessibility />\n          <Co2 />\n        </>\n      ),\n      errorElement: (\n        <>\n          <NotFound />\n          <Accessibility />\n        </>\n      ),\n      children: [\n${routeEntries.join('\n')}\n      ],\n    },\n  ];\n}\n`,
  );
  if (anyFields) gen('src/luna/fields.tsx', FIELDS_RUNTIME(version));
  // The site's accessibility widget (All in One Accessibility®), as on the Luna site: in every page
  // the server renders; it stays on across client navigation (it lives outside the React root's pages).
  gen(
    'src/luna/Accessibility.tsx',
    `// ${T.GENERATED_HEADER(version)}\n/** The site's accessibility widget (its settings in the studio: the universal-access button). */\nexport const ACCESSIBILITY_SRC: string | null = ${m.a11yUrl ? JSON.stringify(m.a11yUrl) : 'null'};\n\nexport default function Accessibility() {\n  return ACCESSIBILITY_SRC ? <script id="aioa-adawidget" src={ACCESSIBILITY_SRC} defer /> : null;\n}\n`,
  );
  // The carbon footprint badges' runtime (CO2.js): loaded on the client once the page is there;
  // it redraws every badge (kept as markup React does not own), also on the next pages.
  gen(
    'src/luna/Co2.tsx',
    m.co2
      ? `// ${T.GENERATED_HEADER(version)}\n/** The carbon footprint badges (grapesjs-co2): their runtime (CO2.js) measures the page the visitor loaded and redraws every [data-gjs-co2]. */\nimport { useEffect } from 'react';\n\nexport const CO2_BADGES = true;\n\nexport default function Co2() {\n  useEffect(() => {\n    void import('./co2-runtime.js');\n  }, []);\n  return null;\n}\n`
      : `// ${T.GENERATED_HEADER(version)}\n/** The site has no carbon footprint badge (grapesjs-co2). */\nexport const CO2_BADGES = false;\n\nexport default function Co2() {\n  return null;\n}\n`,
  );
  if (m.co2) {
    gen('src/luna/co2-runtime.js', `/* ${T.GENERATED_HEADER(version)} */\n/* grapesjs-co2's page runtime (CO2.js inside, Apache-2.0). */\n${m.co2Runtime()}`);
    gen('src/luna/co2-runtime.d.ts', `// ${T.GENERATED_HEADER(version)}\n/** Sets window.gjsCo2 and redraws the badges. */\nexport {};\n`);
  }

  /* ---- the project around it ---- */
  const t: T.TemplateOptions = m.project;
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
  gen('README.md', T.readme({ ...t, pages: m.pages.length, report }));
  const r = addE2e({ files, report, pages: m.pages.length }, { start: 'npm start' });
  return o.desktop ? addElectron(r, { target: 'react', project: m.project, only: o.desktopOnly }) : r;
}

/** The export as a ZIP, everything under one folder (the package's name). */
export async function exportReactZip(store: SiteStore, o: ReactExportOptions = {}): Promise<{ zip: Uint8Array; name: string; report: string[] }> {
  return zipExport(await exportReact(store, o));
}

/* ---- helpers ---- */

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

/** Files a re-export always rewrites: the generated part. Everything else is written only when missing. */
export const isGenerated = (p: string) => p.startsWith('src/luna/') || p.startsWith('public/luna-assets/');

/**
 * Writes the export into a folder. A first export writes everything; a
 * re-export rewrites `src/luna/` (removing what the site no longer has) and
 * the site's files under public/, and leaves the developer's files as they
 * are (package.json, server/, src/app/, tests…), naming those it skipped.
 */
export const writeReactProject = (dir: string, r: ReactExport) => writeExport(dir, r, 'src/luna');
