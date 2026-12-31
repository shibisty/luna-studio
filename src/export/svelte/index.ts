/**
 * Export → Svelte: the site's published pages as a SvelteKit project (see
 * template.ts for the project, markup.ts for the conversion, ../model.ts for
 * what is taken from the site the same way for every target).
 *
 * What a page becomes:
 * - a page of `src/luna/routes.ts` at its own address, shown by the
 *   catch-all route (`src/routes/[...path]`), its component
 *   (`src/luna/pages/<Name>.svelte`) loaded when it is first shown;
 * - each linked component a shared component (`src/luna/components/`);
 * - its fields (`data-field`) bindings to the page's values from the
 *   content API (SvelteKit's load: on the server, reused by the browser),
 *   its published content when there is no value;
 * - its `<head>` the page's `<svelte:head>`.
 */
import type { SiteStore } from '../../server/siteStore';
import { addE2e } from '../e2e';
import { addElectron } from '../electron';
import { attr, buildSiteModel, siteMapTs, writeExport, zipExport, type Element, type ExportOptions, type ExportResult } from '../model';
import { constsTs, SvelteWriter, svelteText } from './markup';
import * as T from './template';

export type SvelteExportOptions = ExportOptions;

const FIELDS = (v: string) => `// ${T.GENERATED_HEADER(v)}
/**
 * A page's fields: its values from the content API (/api/luna/pages/{id},
 * loaded by src/routes/[...path]/+page.ts), its published content when a
 * field has no value.
 */
export function pageFields(f: Record<string, unknown>) {
  const has = (name: string) => f[name] !== undefined && f[name] !== null && f[name] !== '';
  /** Text, select, number, date, rich text: the value as text. */
  const str = (name: string) => String(f[name] ?? '');
  /** An image: { url, alt } or a URL. */
  const img = (name: string, src: string, alt?: string) => {
    const v = f[name] as any;
    if (!has(name)) return { src, alt };
    if (typeof v === 'string') return { src: v, alt };
    return { src: v.url || src, alt: v.alt ?? alt };
  };
  /** A link: { url, label } or a URL. */
  const lnk = (name: string, href: string) => {
    const v = f[name] as any;
    if (!has(name)) return { href, label: '' };
    if (typeof v === 'string') return { href: v, label: '' };
    return { href: v.url || href, label: v.label || '' };
  };
  /** A yes/no field: false hides the element. */
  const shown = (name: string) => f[name] !== false && f[name] !== 'false';
  return { has, str, img, lnk, shown };
}
`;

export async function exportSvelte(store: SiteStore, o: SvelteExportOptions = {}): Promise<ExportResult> {
  const m = await buildSiteModel(store, o, ['Page', 'Layout', 'Error']);
  // SvelteKit serves static/ at the root (the notes name it).
  m.report.forEach((r, i) => (m.report[i] = r.replace(/\bpublic\//g, 'static/')));
  const version = m.version;
  const H = T.GENERATED_HEADER(version);
  const { note, report, comps } = m;
  const files: Record<string, string | Uint8Array> = {};
  // SvelteKit serves static/ at the root.
  for (const [p, b] of Object.entries(m.files)) files[p.replace(/^public\//, 'static/')] = b;
  const gen = (path: string, body: string) => (files[path] = body);
  // The markup right after the script: nothing added around the page's own.
  const svelte = (comment: string, script: string[], markup: string) =>
    `<script lang="ts">\n  // ${H}\n  // ${comment}\n${script.filter(Boolean).map((l) => l.replace(/^/gm, '  ')).join('\n')}\n</script>\n${markup}`;

  /* Linked components. */
  for (const [id, c] of comps) {
    const w = new SvelteWriter({ report: (msg) => note(`Component “${c.name}”: ${msg}`) });
    const body = w.fragment(c.html);
    gen(`src/luna/components/${c.name}.svelte`, svelte(`The linked component “${c.label}” (${id}).`, [constsTs(w)], body));
  }

  /* Pages. */
  const routes: string[] = [];
  const cssImports: string[] = [];
  const fieldsOf = new Map<string, string[]>();
  let anyFields = false;
  for (const p of m.pages) {
    const { rec, name, path } = p;
    let fields = false;
    if (p.access === 'users') {
      gen(
        `src/luna/pages/${name}.svelte`,
        svelte(`“${rec.name}” (${path}) is only for signed-in visitors: its content is not in the app.`, [], `<main style="font-family: system-ui, sans-serif; padding: 4rem 1.5rem; text-align: center">\n  <h1>${svelteText(rec.name)}</h1>\n  <p>Sign in to see this page.</p>\n</main>\n`),
      );
    } else {
      const textFields: string[] = [];
      const usesComps = new Set<string>();
      const w: SvelteWriter = new SvelteWriter({
        report: (msg) => note(`Page “${rec.name}” (${path}): ${msg}`),
        component: (id, el): string | undefined => {
          const c = comps.get(id);
          if (!c) return undefined;
          usesComps.add(c.name);
          // The copy's wrapper stays as it was published (display: contents).
          return `<${el.tagName}${w.attrs(el)}><${c.name} /></${el.tagName}>`;
        },
        field: (el, wr) => {
          const r = fieldSvelte(el, wr, (msg) => note(`Page “${rec.name}” (${path}): ${msg}`), (n) => textFields.push(n));
          if (r !== undefined) fields = true;
          return r;
        },
      });
      const body = w.fragment(p.html);
      fieldsOf.set(rec.id, textFields);
      if (fields) anyFields = true;
      const script = [
        ...[...usesComps].sort().map((c) => `import ${c} from '../components/${c}.svelte';`),
        ...(fields
          ? ["import { pageFields } from '../fields';", '', "let { fields = {} }: { fields?: Record<string, unknown> } = $props();", 'const f = $derived(pageFields(fields));']
          : []),
        constsTs(w),
      ];
      gen(`src/luna/pages/${name}.svelte`, svelte(`The page “${rec.name}” (${path}).`, script, body));
      if (p.css) {
        gen(`src/luna/pages/${name}.css`, `/* ${H} */\n/* “${rec.name}”: the rules only this page has, under its scope. */\n${p.css}`);
        cssImports.push(`import './pages/${name}.css';`);
      }
    }
    routes.push(
      `  { id: ${JSON.stringify(rec.id)}, path: ${JSON.stringify(path)}, key: ${JSON.stringify(p.key)}, title: ${JSON.stringify(p.title)}, head: ${JSON.stringify(p.head)}, fields: ${fields}, component: () => import('./pages/${name}.svelte') },`,
    );
  }

  gen('src/luna/global.css', `/* ${H} */\n/* The site's styles and the rules every page shares. */\n${m.globalCss}`);
  gen(
    'src/luna/styles.ts',
    `// ${H}\n/** The site's CSS, every page's: the server links it in every page (each page's own rules are under its scope). */\nimport './global.css';\n${cssImports.join('\n')}\n`,
  );
  gen('src/luna/site.ts', siteMapTs(m, H, fieldsOf));
  gen(
    'src/luna/routes.ts',
    `// ${H}\n/** One page per address; each page is its own chunk, loaded when it is first shown (src/routes/[...path]). */\nimport type { Component } from 'svelte';\n\nexport interface LunaPageRoute {\n  /** The page's id in Luna (the content API). */\n  id: string;\n  path: string;\n  /** <html data-luna-page>: the scope of its CSS. */\n  key: string;\n  title: string;\n  /** Its <head> tags. */\n  head: string;\n  /** It has fields to load from the content API. */\n  fields: boolean;\n  /** Pages with fields take them as \`fields\`. */\n  component: () => Promise<{ default: Component<any> }>;\n}\n\nexport const lunaPages: LunaPageRoute[] = [\n${routes.join('\n')}\n];\n\nconst byPath = new Map(lunaPages.map((p) => [p.path, p]));\n\n/** The page at an address (a trailing slash is the same address). */\nexport function findPage(pathname: string): LunaPageRoute | undefined {\n  let p = pathname;\n  try {\n    p = decodeURI(pathname);\n  } catch {}\n  return byPath.get(p.replace(/\\/+$/, '') || '/');\n}\n`,
  );
  if (anyFields) gen('src/luna/fields.ts', FIELDS(version));
  gen(
    'src/luna/accessibility.ts',
    `// ${H}\n/** The site's accessibility widget (its settings in the studio: the universal-access button). */\nexport const ACCESSIBILITY_SRC: string | null = ${m.a11yUrl ? JSON.stringify(m.a11yUrl) : 'null'};\n\n/** Its script tag, for every page's <head>. */\nexport const ACCESSIBILITY_TAG = ACCESSIBILITY_SRC ? \`<script id="aioa-adawidget" src="\${ACCESSIBILITY_SRC.replace(/"/g, '&quot;')}" defer></script>\` : '';\n`,
  );
  gen(
    'src/luna/co2.ts',
    m.co2
      ? `// ${H}\n/** The carbon footprint badges (grapesjs-co2): their runtime (CO2.js) measures the page the visitor loaded and redraws every [data-gjs-co2]. */\nexport const loadCo2: (() => Promise<unknown>) | null = () => import('./co2-runtime.js');\n`
      : `// ${H}\n/** The site has no carbon footprint badge (grapesjs-co2). */\nexport const loadCo2: (() => Promise<unknown>) | null = null;\n`,
  );
  if (m.co2) {
    gen('src/luna/co2-runtime.js', `/* ${H} */\n/* grapesjs-co2's page runtime (CO2.js inside, Apache-2.0). */\n${m.co2Runtime()}`);
    gen('src/luna/co2-runtime.d.ts', `// ${H}\n/** Sets window.gjsCo2 and redraws the badges. */\nexport {};\n`);
  }

  /* The project around it. */
  const t = m.project;
  gen('package.json', T.packageJson(t));
  gen('vite.config.ts', T.viteConfig(t));
  gen('tsconfig.json', T.TSCONFIG);
  gen('.env.example', T.envExample(t));
  gen('.gitignore', T.GITIGNORE);
  gen('src/app.html', T.appHtml(t));
  gen('src/app.d.ts', T.appDts(t));
  gen('src/env.ts', T.ENV_TS);
  gen('src/hooks.server.ts', T.HOOKS_SERVER);
  gen('src/app/lunaProxy.ts', T.LUNA_PROXY);
  gen('src/routes/+layout.svelte', T.layout(t));
  gen('src/routes/+error.svelte', T.ERROR_SVELTE);
  gen('src/routes/[...path]/+page.ts', T.PAGE_TS);
  gen('src/routes/[...path]/+page.svelte', T.PAGE_SVELTE);
  if (t.pwa) {
    gen('static/manifest.webmanifest', T.manifest(t));
    gen('src/service-worker/index.ts', T.SERVICE_WORKER);
    gen('src/service-worker/tsconfig.json', T.SERVICE_WORKER_TSCONFIG);
  }
  gen('test/proxy.test.ts', T.TEST_PROXY);
  gen('test/server.test.ts', T.testServer());
  gen('test/links.test.ts', T.TEST_LINKS);
  gen('README.md', T.readme({ ...t, pages: m.pages.length, report }));
  const r = addE2e({ files, report, pages: m.pages.length }, { start: 'npm start' });
  return o.desktop ? addElectron(r, { target: 'svelte', project: m.project, only: o.desktopOnly }) : r;
}

export async function exportSvelteZip(store: SiteStore, o: SvelteExportOptions = {}) {
  return zipExport(await exportSvelte(store, o));
}

export const writeSvelteProject = (dir: string, r: ExportResult) => writeExport(dir, r, 'src/luna', 'static');

/**
 * A field element as a binding: its value from the page's fields, its
 * published content as the placeholder.
 */
function fieldSvelte(el: Element, w: SvelteWriter, report: (m: string) => void, textField: (name: string) => void): string | undefined {
  const name = attr(el, 'data-field')!;
  const type = (attr(el, 'data-field-type') || (el.tagName === 'img' ? 'image' : el.tagName === 'a' ? 'link' : 'text')).toLowerCase();
  const n = JSON.stringify(name);
  const inner = () => (el.tagName === 'template' ? (el as any).content.childNodes : el.childNodes).map((c: any) => w.node(c)).join('');
  const open = (skip: string[] = [], extra = '') => `<${el.tagName}${w.attrs(el, skip)}${extra}`;
  switch (type) {
    case 'text':
    case 'select':
    case 'number':
    case 'date':
      textField(name);
      return `${open()}>{#if f.has(${n})}{f.str(${n})}{:else}${inner()}{/if}</${el.tagName}>`;
    case 'richtext':
      return `{#if f.has(${n})}${open()}>{@html f.str(${n})}</${el.tagName}>{:else}${open()}>${inner()}</${el.tagName}>{/if}`;
    case 'image': {
      if (el.tagName !== 'img') return undefined;
      const src = w.constName(attr(el, 'src') || '', 'src');
      const alt = attr(el, 'alt');
      const a = alt !== undefined ? `, ${w.constName(alt, 'alt')}` : '';
      return `${open(['src', 'alt'], ` src={f.img(${n}, ${src}${a}).src} alt={f.img(${n}, ${src}${a}).alt}`)} />`;
    }
    case 'link': {
      if (el.tagName !== 'a') return undefined;
      const href = w.constName(attr(el, 'href') || '', 'href');
      return `${open(['href'], ` href={f.lnk(${n}, ${href}).href}`)}>{#if f.lnk(${n}, ${href}).label}{f.lnk(${n}, ${href}).label}{:else}${inner()}{/if}</a>`;
    }
    case 'boolean':
      return `{#if f.shown(${n})}${w.plain(el)}{/if}`;
    default:
      report(`the field “${name}” (${type}) keeps its published content in this version`);
      return undefined;
  }
}
