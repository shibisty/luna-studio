/**
 * Export → Angular: the site's published pages as an Angular CLI project
 * (see template.ts for the project, ngtpl.ts for the conversion, ../model.ts
 * for what is taken from the site the same way for every target).
 *
 * What a page becomes:
 * - a lazy route at its own address whose component is the page
 *   (`src/luna/pages/<name>.page.ts` + `.html` + `.css`);
 * - each linked component a shared component whose host is the copy's own
 *   wrapper (`<div luna-site-header data-gjsp-component …>`), so the markup
 *   stays as it was published;
 * - its fields (`data-field`) bindings to the page's values from the
 *   content API (`httpResource`, fetched on the server and handed over with
 *   hydration), its published content the placeholder until they come;
 * - its `<head>` written by the server.
 */
import type { SiteStore } from '../../server/siteStore';
import { buildSiteModel, kebab, siteMapTs, writeExport, zipExport, attr, type Element, type ExportOptions, type ExportResult } from '../model';
import { constsTs, ngAttr, ngText, NgWriter } from './ngtpl';
import * as T from './template';
import { addE2e } from '../e2e';
import { addElectron } from '../electron';

export type AngularExportOptions = ExportOptions;

const COPY_CSS = '[data-gjsp-component]{display:contents}';
const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const FIELDS = (v: string) => `// ${T.GENERATED_HEADER(v)}
/**
 * A page's fields: its values from the content API (/api/luna/pages/{id},
 * fetched on the server and handed over with hydration), its published
 * content until they come (and when a field has no value).
 */
import { httpResource } from '@angular/common/http';
import { computed } from '@angular/core';
import { lunaUrl, type LunaPage } from '../app/luna-api';

export function pageFields(id: string) {
  const page = httpResource<LunaPage>(() => lunaUrl(\`pages/\${encodeURIComponent(id)}\`));
  const f = computed<Record<string, unknown>>(() => (page.hasValue() ? page.value()?.fields : undefined) ?? {});
  const has = (name: string) => f()[name] !== undefined && f()[name] !== null && f()[name] !== '';
  return {
    has,
    /** Text, select, number, date, rich text: the value as text. */
    str: (name: string) => String(f()[name] ?? ''),
    /** An image: { url, alt } or a URL. */
    img(name: string, src: string, alt?: string) {
      const v = f()[name] as any;
      if (!has(name)) return { src, alt };
      if (typeof v === 'string') return { src: v, alt };
      return { src: v.url || src, alt: v.alt ?? alt };
    },
    /** A link: { url, label } or a URL. */
    lnk(name: string, href: string) {
      const v = f()[name] as any;
      if (!has(name)) return { href, label: '' };
      if (typeof v === 'string') return { href: v, label: '' };
      return { href: v.url || href, label: v.label || '' };
    },
    /** A yes/no field: false hides the element. */
    shown: (name: string) => f()[name] !== false && f()[name] !== 'false',
  };
}
`;

export async function exportAngular(store: SiteStore, o: AngularExportOptions = {}): Promise<ExportResult> {
  const m = await buildSiteModel(store, o, ['Component', 'Title', 'Router', 'Co2', 'LunaRoot', 'Inject']);
  const version = m.version;
  const H = T.GENERATED_HEADER(version);
  const { note, report, comps } = m;
  const files: Record<string, string | Uint8Array> = { ...m.files };
  const gen = (path: string, body: string) => (files[path] = body);
  const selectorOf = (name: string) => `luna-${kebab(name)}`;

  /** A component's class (decorator, imports, members). */
  const cls = (o: { comment: string; name: string; selector: string; template: string; css?: string; w: NgWriter; extraImports?: string[]; members?: string[] }) => {
    const ng = ['Component', 'ViewEncapsulation'];
    const trusted = [...o.w.consts.values()].some((c) => c.trusted);
    if (trusted) ng.push('inject');
    const imports = [`import { ${ng.join(', ')} } from '@angular/core';`];
    if (o.w.uses.has('RouterLink')) imports.push("import { RouterLink } from '@angular/router';");
    if (trusted) imports.push("import { DomSanitizer } from '@angular/platform-browser';");
    imports.push(...(o.extraImports || []));
    const deps = [...(o.w.uses.has('RouterLink') ? ['RouterLink'] : []), ...[...(o as any).deps || []]];
    const members = [...(o.members || []), constsTs(o.w)].filter(Boolean).join('\n');
    return `// ${H}\n// ${o.comment}\n${imports.join('\n')}\n\n@Component({\n  selector: ${JSON.stringify(o.selector)},\n  imports: [${deps.join(', ')}],\n  templateUrl: ${JSON.stringify(o.template)},\n${o.css ? `  styleUrl: ${JSON.stringify(o.css)},\n` : ''}  // The site's CSS is already scoped (see the README); the markup stays as it was published.\n  encapsulation: ViewEncapsulation.None,\n  preserveWhitespaces: true,\n${o.selector.startsWith('[') ? '' : "  host: { style: 'display: contents' },\n"}})\nexport class ${o.name} {${members ? '\n' + members + '\n' : ''}}\n`;
  };

  /* Linked components: the copy's wrapper is the host. */
  for (const [id, c] of comps) {
    const w = new NgWriter({ report: (msg) => note(`Component “${c.name}”: ${msg}`), internal: m.internal });
    const body = w.fragment(c.html);
    const file = kebab(c.name);
    gen(`src/luna/components/${file}.html`, body + '\n');
    gen(`src/luna/components/${file}.ts`, cls({ comment: `The linked component “${c.label}” (${id}): its host is the copy's wrapper on the page.`, name: c.name, selector: `[${selectorOf(c.name)}]`, template: `./${file}.html`, w }));
  }

  /* Pages. */
  const routes: string[] = [];
  const fieldsOf = new Map<string, string[]>();
  let anyFields = false;
  for (const p of m.pages) {
    const { rec, name, path } = p;
    const file = `${kebab(name)}.page`;
    let head = p.head;
    if (p.access === 'users') {
      const w = new NgWriter({ report: () => {} });
      gen(`src/luna/pages/${file}.html`, `<main style="font-family: system-ui, sans-serif; padding: 4rem 1.5rem; text-align: center">\n  <h1>${ngText(rec.name)}</h1>\n  <p>Sign in to see this page.</p>\n</main>\n`);
      gen(`src/luna/pages/${file}.ts`, cls({ comment: `“${rec.name}” (${path}) is only for signed-in visitors: its content is not in the app.`, name, selector: `luna-page-${kebab(name)}`, template: `./${file}.html`, w }));
    } else {
      const textFields: string[] = [];
      const usesComps = new Set<string>();
      let fields = false;
      const data: string[] = [];
      const w = new NgWriter({
        internal: m.internal,
        report: (msg) => note(`Page “${rec.name}” (${path}): ${msg}`),
        data: (html) => data.push(html),
        component: (id, el, wr) => {
          const c = comps.get(id);
          if (!c) return undefined;
          usesComps.add(c.name);
          return `<${el.tagName} ${selectorOf(c.name)}${wr.attrs(el)}></${el.tagName}>`;
        },
        field: (el, wr) => {
          const r = fieldNg(el, wr, (msg) => note(`Page “${rec.name}” (${path}): ${msg}`), (n) => textFields.push(n));
          if (r !== undefined) fields = true;
          return r;
        },
      });
      const body = w.fragment(p.html);
      fieldsOf.set(rec.id, textFields);
      if (fields) anyFields = true;
      // JSON data of the page (theme, sign-in settings): the server writes it into the head.
      if (data.length) head += '\n' + data.join('\n');
      if (p.css) gen(`src/luna/pages/${file}.css`, `/* ${H} */\n/* “${rec.name}”: the rules only this page has, under its scope. */\n${p.css}`);
      gen(`src/luna/pages/${file}.html`, body + '\n');
      const compImports = [...usesComps].sort().map((c) => `import { ${c} } from '../components/${kebab(c)}';`);
      const src = cls({
        comment: `The page “${rec.name}” (${path}).`,
        name,
        selector: `luna-page-${kebab(name)}`,
        template: `./${file}.html`,
        css: p.css ? `./${file}.css` : undefined,
        w,
        extraImports: [...compImports, ...(fields ? ["import { pageFields } from '../fields';"] : [])],
        members: fields ? [`  protected readonly f = pageFields(${JSON.stringify(rec.id)});`] : [],
      });
      // The shared components it uses.
      gen(`src/luna/pages/${file}.ts`, src.replace(/imports: \[([^\]]*)\]/, (_, a: string) => `imports: [${[...(a ? a.split(', ') : []), ...[...usesComps].sort()].join(', ')}]`));
    }
    const dataTs = `{ page: ${JSON.stringify(p.key)}, title: ${JSON.stringify(p.title)}, head: ${JSON.stringify(head)} }`;
    routes.push(`  { path: ${JSON.stringify(path.slice(1))}, pathMatch: 'full', loadComponent: () => import('./pages/${file}').then((m) => m.${name}), data: ${dataTs} },`);
  }

  gen('src/luna/global.css', `/* ${H} */\n/* The site's styles and the rules every page shares. */\n${m.globalCss}${comps.size && !m.globalCss.includes(COPY_CSS) ? '\n/* Linked components keep their wrapper (their host element). */\n' + COPY_CSS + '\n' : ''}`);
  gen('src/luna/site.ts', siteMapTs(m, H, fieldsOf));
  gen('src/luna/routes.ts', `// ${H}\n/** One route per page, at the page's address; each page is its own chunk (the server renders it whole). */\nimport type { Routes } from '@angular/router';\n\nexport const lunaRoutes: Routes = [\n${routes.join('\n')}\n];\n`);
  if (anyFields) gen('src/luna/fields.ts', FIELDS(version));
  gen('src/luna/accessibility.ts', `// ${H}\n/** The site's accessibility widget (its settings in the studio: the universal-access button); the server adds it to every page. */\nexport const ACCESSIBILITY_SRC: string | null = ${m.a11yUrl ? JSON.stringify(m.a11yUrl) : 'null'};\n`);
  gen(
    'src/luna/co2.ts',
    m.co2
      ? `// ${H}\n/** The carbon footprint badges (grapesjs-co2): their runtime (CO2.js) measures the page the visitor loaded and redraws every [data-gjs-co2]. */\nimport { afterNextRender, Component } from '@angular/core';\n\nexport const CO2_BADGES = true;\n\n@Component({ selector: 'luna-co2', template: '' })\nexport class Co2 {\n  constructor() {\n    afterNextRender(() => void import('./co2-runtime.js'));\n  }\n}\n`
      : `// ${H}\n/** The site has no carbon footprint badge (grapesjs-co2). */\nimport { Component } from '@angular/core';\n\nexport const CO2_BADGES = false;\n\n@Component({ selector: 'luna-co2', template: '' })\nexport class Co2 {}\n`,
  );
  if (m.co2) {
    gen('src/luna/co2-runtime.js', `/* ${H} */\n/* grapesjs-co2's page runtime (CO2.js inside, Apache-2.0). */\n${m.co2Runtime()}`);
    gen('src/luna/co2-runtime.d.ts', `// ${H}\n/** Sets window.gjsCo2 and redraws the badges. */\nexport {};\n`);
  }

  /* The project around it. */
  const t = m.project;
  gen('package.json', T.packageJson(t));
  gen('angular.json', T.angularJson(t));
  gen('tsconfig.json', T.TSCONFIG);
  gen('tsconfig.app.json', T.TSCONFIG_APP);
  gen('vitest.config.ts', T.VITEST_CONFIG);
  gen('src/index.html', T.indexHtml(t));
  gen('.env.example', T.envExample(t));
  gen('.gitignore', T.GITIGNORE);
  if (t.pwa) {
    gen('ngsw-config.json', T.NGSW_CONFIG);
    gen('public/manifest.webmanifest', T.manifest(t));
  }
  gen('server/app.ts', T.SERVER_APP);
  gen('src/server.ts', T.SERVER_TS);
  gen('src/main.ts', T.MAIN);
  gen('src/main.server.ts', T.MAIN_SERVER);
  gen('src/app/app.config.ts', T.appConfig(t));
  gen('src/app/app.config.server.ts', T.APP_CONFIG_SERVER);
  gen('src/app/app.routes.ts', T.APP_ROUTES);
  gen('src/app/app.routes.server.ts', T.APP_ROUTES_SERVER);
  gen('src/app/luna-api.ts', T.LUNA_API);
  gen('src/app/root.ts', T.ROOT);
  gen('src/app/not-found.ts', T.NOT_FOUND);
  gen('test/server.test.ts', T.testServer(t));
  gen('test/links.test.ts', T.TEST_LINKS);
  gen('README.md', T.readme({ ...t, pages: m.pages.length, report }));
  const r = addE2e({ files, report, pages: m.pages.length }, { start: 'npm start' });
  return o.desktop ? addElectron(r, { target: 'angular', project: m.project, only: o.desktopOnly }) : r;
}

export async function exportAngularZip(store: SiteStore, o: AngularExportOptions = {}) {
  return zipExport(await exportAngular(store, o));
}

export const writeAngularProject = (dir: string, r: ExportResult) => writeExport(dir, r, 'src/luna');

/**
 * A field element as a binding: its value from the page's fields, its
 * published content as the placeholder.
 */
function fieldNg(el: Element, w: NgWriter, report: (m: string) => void, textField: (name: string) => void): string | undefined {
  const name = attr(el, 'data-field')!;
  const type = (attr(el, 'data-field-type') || (el.tagName === 'img' ? 'image' : el.tagName === 'a' ? 'link' : 'text')).toLowerCase();
  const n = ngAttr(q(name));
  const inner = () => (el.tagName === 'template' ? (el as any).content.childNodes : el.childNodes).map((c: any) => w.node(c)).join('');
  const tag = el.tagName;
  const open = (skip: string[] = [], extra = '') => `<${tag}${w.attrs(el, skip)}${extra}`;
  switch (type) {
    case 'text':
    case 'select':
    case 'number':
    case 'date':
      textField(name);
      return `${open()}>@if (f.has(${n})) {<ng-container>{{ f.str(${n}) }}</ng-container>} @else {${inner()}}</${tag}>`;
    case 'richtext':
      return `@if (f.has(${n})) {${open([], ` [innerHTML]="f.str(${n})"`)}></${tag}>} @else {${open()}>${inner()}</${tag}>}`;
    case 'image': {
      if (tag !== 'img') return undefined;
      const src = w.constName(attr(el, 'src') || '', 'src');
      const alt = attr(el, 'alt');
      const a = alt !== undefined ? `, ${w.constName(alt, 'alt')}` : '';
      return `${open(['src', 'alt'], ` [src]="f.img(${n}, ${src}${a}).src" [attr.alt]="f.img(${n}, ${src}${a}).alt"`)} />`;
    }
    case 'link': {
      if (tag !== 'a') return undefined;
      const href = w.constName(attr(el, 'href') || '', 'href');
      return `${open(['href'], ` [href]="f.lnk(${n}, ${href}).href"`)}>@if (f.lnk(${n}, ${href}).label) {<ng-container>{{ f.lnk(${n}, ${href}).label }}</ng-container>} @else {${inner()}}</a>`;
    }
    case 'boolean':
      return `@if (f.shown(${n})) {${w.plain(el)}}`;
    default:
      report(`the field “${name}” (${type}) keeps its published content in this version`);
      return undefined;
  }
}
