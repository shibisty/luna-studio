/**
 * Export → Vue: the site's published pages as a Vue project (see
 * template.ts for the project, sfc.ts for the conversion, ../model.ts for
 * what is taken from the site the same way for every target).
 *
 * What a page becomes:
 * - a route at its own address whose component is the page as a Vue SFC
 *   (`src/luna/pages/<Name>.vue`), loaded when it is first shown;
 * - each linked component a shared SFC (`src/luna/components/`);
 * - its fields (`data-field`) bindings to the page's values from the
 *   content API (Pinia Colada, fetched on the server too), its published
 *   content the placeholder until they come;
 * - its `<head>` the route's, rendered by the server.
 */
import type { SiteStore } from '../../server/siteStore';
import { buildSiteModel, siteMapTs, writeExport, zipExport, attr, type Element, type ExportOptions, type ExportResult } from '../model';
import { constsTs, VueWriter } from './sfc';
import * as T from './template';
import { addE2e } from '../e2e';
import { addElectron } from '../electron';

export type VueExportOptions = ExportOptions;

const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

const FIELDS = (v: string) => `// ${T.GENERATED_HEADER(v)}
/**
 * A page's fields: its values from the content API (/api/luna/pages/{id},
 * fetched on the server too), its published content until they come (and
 * when a field has no value).
 */
import { computed } from 'vue';
import { useQuery } from '@pinia/colada';
import { useLunaApi } from '../app/lunaApi';

export function usePageFields(id: string) {
  const api = useLunaApi();
  const { data } = useQuery({ key: ['luna', 'page', id], query: () => api.page(id) });
  const f = computed<Record<string, unknown>>(() => data.value?.fields ?? {});
  const has = (name: string) => f.value[name] !== undefined && f.value[name] !== null && f.value[name] !== '';
  /** Text, select, number, date, rich text: the value as text. */
  const str = (name: string) => String(f.value[name] ?? '');
  /** An image: { url, alt } or a URL. */
  const img = (name: string, src: string, alt?: string) => {
    const v = f.value[name] as any;
    if (!has(name)) return { src, alt };
    if (typeof v === 'string') return { src: v, alt };
    return { src: v.url || src, alt: v.alt ?? alt };
  };
  /** A link: { url, label } or a URL. */
  const lnk = (name: string, href: string) => {
    const v = f.value[name] as any;
    if (!has(name)) return { href, label: '' };
    if (typeof v === 'string') return { href: v, label: '' };
    return { href: v.url || href, label: v.label || '' };
  };
  /** A yes/no field: false hides the element. */
  const shown = (name: string) => f.value[name] !== false && f.value[name] !== 'false';
  return { has, str, img, lnk, shown };
}
`;

export async function exportVue(store: SiteStore, o: VueExportOptions = {}): Promise<ExportResult> {
  const m = await buildSiteModel(store, o);
  const version = m.version;
  const H = T.GENERATED_HEADER(version);
  const { note, report, comps } = m;
  const files: Record<string, string | Uint8Array> = { ...m.files };
  const gen = (path: string, body: string) => (files[path] = body);
  const sfc = (comment: string, imports: string[], setup: string[], template: string) =>
    `<!-- ${H} -->\n<!-- ${comment.replace(/--/g, '—')} -->\n<script setup lang="ts">\n${[...imports, ...setup].join('\n')}${imports.length || setup.length ? '\n' : ''}</script>\n\n<template>\n${template}\n</template>\n`;
  const importsOf = (w: VueWriter, extra: string[] = []) => [...(w.uses.has('RouterLink') ? ["import { RouterLink } from 'vue-router';"] : []), ...extra];

  /* Linked components. */
  for (const [id, c] of comps) {
    const w = new VueWriter({ report: (msg) => note(`Component “${c.name}”: ${msg}`), internal: m.internal });
    const body = w.fragment(c.html);
    gen(`src/luna/components/${c.name}.vue`, sfc(`The linked component “${c.label}” (${id}).`, importsOf(w), constsTs(w) ? [constsTs(w)] : [], body));
  }

  /* Pages. */
  const routes: string[] = [];
  const cssImports: string[] = [];
  const fieldsOf = new Map<string, string[]>();
  let anyFields = false;
  for (const p of m.pages) {
    const { rec, name, path } = p;
    if (p.access === 'users') {
      gen(
        `src/luna/pages/${name}.vue`,
        sfc(`“${rec.name}” (${path}) is only for signed-in visitors: its content is not in the app.`, [], [], `  <main style="font-family: system-ui, sans-serif; padding: 4rem 1.5rem; text-align: center">\n    <h1>${new VueWriter({ report: () => {} }).text(rec.name)}</h1>\n    <p>Sign in to see this page.</p>\n  </main>`),
      );
    } else {
      const textFields: string[] = [];
      const usesComps = new Set<string>();
      let fields = false;
      const w: VueWriter = new VueWriter({
        internal: m.internal,
        report: (msg) => note(`Page “${rec.name}” (${path}): ${msg}`),
        component: (id, el): string | undefined => {
          const c = comps.get(id);
          if (!c) return undefined;
          usesComps.add(c.name);
          // The copy's wrapper stays as it was published (display: contents).
          return `<${el.tagName}${w.attrs(el)}><${c.name} /></${el.tagName}>`;
        },
        field: (el, wr) => {
          const r = fieldVue(el, wr, (msg) => note(`Page “${rec.name}” (${path}): ${msg}`), (n) => textFields.push(n));
          if (r !== undefined) fields = true;
          return r;
        },
      });
      const body = w.fragment(p.html);
      fieldsOf.set(rec.id, textFields);
      if (fields) anyFields = true;
      const imports = importsOf(w, [...[...usesComps].sort().map((c) => `import ${c} from '../components/${c}.vue';`), ...(fields ? ["import { usePageFields } from '../fields';"] : [])]);
      const setup = [...(fields ? [`const { has, str, img, lnk, shown } = usePageFields(${JSON.stringify(rec.id)});`, 'void [has, str, img, lnk, shown];'] : []), ...(constsTs(w) ? [constsTs(w)] : [])];
      gen(`src/luna/pages/${name}.vue`, sfc(`The page “${rec.name}” (${path}).`, imports, setup, body));
      if (p.css) {
        gen(`src/luna/pages/${name}.css`, `/* ${H} */\n/* “${rec.name}”: the rules only this page has, under its scope. */\n${p.css}`);
        cssImports.push(`import './pages/${name}.css';`);
      }
    }
    const meta = `{ page: ${JSON.stringify(p.key)}, title: ${JSON.stringify(p.title)}, head: ${JSON.stringify(p.head)} }`;
    routes.push(`  { path: ${JSON.stringify(path)}, component: () => import('./pages/${name}.vue'), meta: ${meta} },`);
  }

  gen('src/luna/global.css', `/* ${H} */\n/* The site's styles and the rules every page shares. */\n${m.globalCss}`);
  gen('src/luna/site.ts', siteMapTs(m, H, fieldsOf));
  gen(
    'src/luna/routes.ts',
    `// ${H}\n/** One route per page, at the page's address; each page is its own chunk (the server renders it whole). */\nimport type { RouteRecordRaw } from 'vue-router';\nimport NotFound from '../app/NotFound.vue';\nimport './global.css';\n${cssImports.join('\n')}${cssImports.length ? '\n' : ''}\ndeclare module 'vue-router' {\n  interface RouteMeta {\n    /** The page's key: <html data-luna-page>. */\n    page?: string;\n    title?: string;\n    /** The page's <head> tags (the server writes them). */\n    head?: string;\n  }\n}\n\nexport const routes: RouteRecordRaw[] = [\n${routes.join('\n')}\n  { path: '/:rest(.*)*', name: 'not-found', component: NotFound, meta: { page: '', title: 'Page not found', head: '<title>Page not found</title>' } },\n];\n`,
  );
  if (anyFields) gen('src/luna/fields.ts', FIELDS(version));
  gen(
    'src/luna/Accessibility.ts',
    `// ${H}\n/** The site's accessibility widget (its settings in the studio: the universal-access button). */\nimport { defineComponent, h } from 'vue';\n\nexport const ACCESSIBILITY_SRC: string | null = ${m.a11yUrl ? JSON.stringify(m.a11yUrl) : 'null'};\n\nexport default defineComponent({\n  name: 'Accessibility',\n  setup: () => () => (ACCESSIBILITY_SRC ? h('script', { id: 'aioa-adawidget', src: ACCESSIBILITY_SRC, defer: true }) : null),\n});\n`,
  );
  gen(
    'src/luna/Co2.ts',
    m.co2
      ? `// ${H}\n/** The carbon footprint badges (grapesjs-co2): their runtime (CO2.js) measures the page the visitor loaded and redraws every [data-gjs-co2]. */\nimport { defineComponent, onMounted } from 'vue';\n\nexport const CO2_BADGES = true;\n\nexport default defineComponent({\n  name: 'Co2',\n  setup() {\n    onMounted(() => void import('./co2-runtime.js'));\n    return () => null;\n  },\n});\n`
      : `// ${H}\n/** The site has no carbon footprint badge (grapesjs-co2). */\nimport { defineComponent } from 'vue';\n\nexport const CO2_BADGES = false;\n\nexport default defineComponent({ name: 'Co2', setup: () => () => null });\n`,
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
  gen('env.d.ts', T.ENV_DTS);
  gen('index.html', T.indexHtml(t));
  gen('.env.example', T.envExample(t));
  gen('.gitignore', T.GITIGNORE);
  gen('server/app.ts', T.SERVER_APP);
  gen('server/node.ts', T.SERVER_NODE);
  gen('server/deno.ts', T.SERVER_DENO);
  gen('server/dev.ts', T.SERVER_DEV);
  gen('src/app/lunaApi.ts', T.LUNA_API);
  gen('src/app/createApp.ts', T.CREATE_APP);
  gen('src/app/App.vue', T.APP_VUE);
  gen('src/app/NotFound.vue', T.NOT_FOUND);
  gen('src/entry-client.ts', T.ENTRY_CLIENT);
  gen('src/entry-server.ts', T.ENTRY_SERVER);
  gen('test/server.test.ts', T.TEST_SERVER);
  gen('test/links.test.ts', T.TEST_LINKS);
  gen('README.md', T.readme({ ...t, pages: m.pages.length, report }));
  const r = addE2e({ files, report, pages: m.pages.length }, { start: 'npm start' });
  return o.desktop ? addElectron(r, { target: 'vue', project: m.project, only: o.desktopOnly }) : r;
}

export async function exportVueZip(store: SiteStore, o: VueExportOptions = {}) {
  return zipExport(await exportVue(store, o));
}

export const writeVueProject = (dir: string, r: ExportResult) => writeExport(dir, r, 'src/luna');

/**
 * A field element as a binding: its value from the page's fields, its
 * published content as the placeholder.
 */
function fieldVue(el: Element, w: VueWriter, report: (m: string) => void, textField: (name: string) => void): string | undefined {
  const name = attr(el, 'data-field')!;
  const type = (attr(el, 'data-field-type') || (el.tagName === 'img' ? 'image' : el.tagName === 'a' ? 'link' : 'text')).toLowerCase();
  const n = escAttr(q(name));
  const inner = () => (el.tagName === 'template' ? (el as any).content.childNodes : el.childNodes).map((c: any) => w.node(c)).join('');
  const open = (skip: string[] = [], extra = '') => `<${el.tagName}${w.attrs(el, skip)}${extra}`;
  switch (type) {
    case 'text':
    case 'select':
    case 'number':
    case 'date':
      textField(name);
      return `${open()}><template v-if="has(${n})">{{ str(${n}) }}</template><template v-else>${inner()}</template></${el.tagName}>`;
    case 'richtext':
      return `${open([], ` v-if="has(${n})" v-html="str(${n})"`)}></${el.tagName}>${open([], ' v-else')}>${inner()}</${el.tagName}>`;
    case 'image': {
      if (el.tagName !== 'img') return undefined;
      const src = w.constName(attr(el, 'src') || '', 'src');
      const alt = attr(el, 'alt');
      const a = alt !== undefined ? `, ${w.constName(alt, 'alt')}` : '';
      return `${open(['src', 'alt'], ` :src="img(${n}, ${src}${a}).src" :alt="img(${n}, ${src}${a}).alt"`)} />`;
    }
    case 'link': {
      if (el.tagName !== 'a') return undefined;
      const href = w.constName(attr(el, 'href') || '', 'href');
      return `${open(['href'], ` :href="lnk(${n}, ${href}).href"`)}><template v-if="lnk(${n}, ${href}).label">{{ lnk(${n}, ${href}).label }}</template><template v-else>${inner()}</template></a>`;
    }
    case 'boolean':
      return w.plain(el, ` v-if="shown(${n})"`);
    default:
      report(`the field “${name}” (${type}) keeps its published content in this version`);
      return undefined;
  }
}
