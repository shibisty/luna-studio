/**
 * Luna's site editor: GrapesJS with the plugins and the settings
 * luna-dashboard uses, as one function. The dashboard's editor page and
 * luna-studio both call `mount()`; the plugins' scripts must be loaded
 * first (`loadBundle`, or the dashboard's <script> tags), as they set the
 * globals read here (`grapesjs`, `grapesjsPages`, `grapesjsStorage`,
 * `grapesjsForms`, `grapesjsDarkReader`…).
 *
 * Built as `luna-editor.js` (global `LunaEditor`) for the dashboard.
 */
import { localized, RU, WORDS, type Words } from './words';
import { uploader, type FilesConfig } from './uploads';
import { mcpBridge, type McpBridgeOptions } from './mcpBridge';
import { lunaAuth, type AuthEditorOptions } from './auth';
import { livePreviewCss } from './livePreview';

export { loadBundle, SCRIPTS, STYLES, TUI_SCRIPTS, TUI_STYLES } from './bundle';
export { WORDS, RU, BLOCK_LABELS, BUTTON_TITLES, localized } from './words';
export type { Words } from './words';
export type { FilesConfig } from './uploads';
export { mcpBridge, DEFAULT_MCP_URL } from './mcpBridge';
export type { McpBridgeOptions } from './mcpBridge';
export { lunaAuth, configMarkup, SITE_KEYS as AUTH_SITE_KEYS } from './auth';
export type { AuthEditorOptions } from './auth';

type AnyEditor = any;
declare const window: Window & Record<string, any>;

/** grapesjs-forms' backend: luna-forms through the dashboard, or the studio's local API. */
export interface FormsConfig {
  /** Base URL of the forms API (grapesjs-forms' `rest.url`; `/forms…` follows). */
  api: string;
  /** Where the published site posts (`<submitUrl>/forms/<id>/submissions`); default `api`. */
  submitUrl?: string | null;
  headers?: () => Record<string, string>;
}

export interface MountConfig {
  /** Where the editor goes (`#gjs`). */
  container: string | HTMLElement;
  /** Base URL of the editor contract (grapesjs-pages remote mode), e.g. `/apps/x/pages/api/editor`. */
  pagesApi: string;
  /** Base URL of the content API (grapesjs-storage), e.g. `/apps/x/pages/api/content`. */
  contentApi: string;
  /** Headers for every call to both APIs (a CSRF token). */
  headers?: () => Record<string, string>;
  /** IndexedDB cache name of grapesjs-pages (one per server URL by default). */
  cacheDbName?: string;
  /** The application's images in luna-files; without it images are embedded as base64. */
  files?: FilesConfig | null;
  /** The editor's language: `en` or one GrapesJS has a locale for (`ru`…). */
  lang?: string;
  /**
   * The sections of the pages sidebar to show (grapesjs-site-pages' `page`,
   * `layout`, `template`, `component`, `site`); default pages and
   * components, as the plugin has them without a server. The records of the
   * others stay as they are (the site's styles are still saved and published).
   */
  pagesSections?: string[];
  /** grapesjs-forms' backend; without it forms stay in this browser (IndexedDB). */
  forms?: FormsConfig | null;
  /** darkreader.js for grapesjs-darkreader's preview (the bundle's copy; jsDelivr otherwise). */
  darkreader?: string;
  /** Jodit for grapesjs-storage's HTML fields (the bundle's copy; jsDelivr otherwise). */
  jodit?: { js: string; css: string };
  /** grapesjs-blueprints' library search through a proxy (npm, jsDelivr and cdnjs answer CORS, so optional). */
  librariesProxy?: string;
  /** Base URL of the fonts catalogues proxy (luna-dashboard's `/editor/fonts`). */
  fonts?: string;
  /** Font Awesome 4.7's CSS (GrapesJS fetches it from cdnjs otherwise). */
  icons: string;
  /** The TOAST UI image editor's files. */
  tui: { script: string[]; style: string[] };
  /** Where grapesjs-cloud-assets' sign-in popups come back (absolute or root-relative). */
  callbacks?: { dropbox: string; microsoft: string };
  /** Texts, block labels and button titles; default: English, or Russian with `lang: 'ru'`. */
  words?: Partial<Words>;
  labels?: Record<string, string>;
  titles?: Record<string, string>;
  /** Where the status and the plugins' messages go. */
  status?: (text: string, isError: boolean) => void;
  /** Extra GrapesJS config (merged over the built one) and plugins (after Luna's). */
  config?: Record<string, unknown>;
  plugins?: Array<(editor: AnyEditor) => void>;
  /** grapesjs-pages options added to the remote ones (e.g. `archiveName`). */
  pagesOptions?: Record<string, unknown>;
  /** Connect to Luna Studio's MCP server (`lunastudio mcp`), so Claude can edit the site. */
  mcp?: McpBridgeOptions | null;
  /**
   * The sign-in components (luna-auth): luna-auth's and luna-pages' public
   * addresses offered when the site's sign-in settings have none; `false`
   * leaves the components out.
   */
  auth?: { auth?: string; pages?: string; texts?: AuthEditorOptions['texts'] } | false;
}

/**
 * The page being edited, for a preview (a data record of grapesjs-storage
 * is a page too); an error for layouts, templates, components and the site.
 */
export async function previewTarget(editor: AnyEditor, words: Words = WORDS): Promise<{ id: string } | { error: string }> {
  const pm = editor.PagesManager;
  const id = pm && pm.getActiveId();
  if (!id) return { error: words.openFirst };
  const list = await pm.list();
  const rec = list.filter((r: any) => r.id === id)[0];
  if (!rec || (rec.kind && rec.kind !== 'page')) return { error: words.noPreview };
  return { id };
}

/**
 * The blueprint scripts of the open record (grapesjs-scripts), as tags at
 * the end of the published HTML. luna-pages has no files: a script the
 * settings put in a separate file goes inline.
 */
async function scriptsMarkup(out: { html: string; css: string; kind: string }): Promise<{ html: string; css: string } | void> {
  const sc = window.editor && window.editor.Scripts;
  if (!sc || out.kind === 'site') return;
  const e = await sc.exportPage();
  const tags: string[] = [];
  if (e.libraries) tags.push(e.libraries);
  if (e.files && e.files.length) {
    e.files.forEach((f: { code: string }) => tags.push('<script>' + String(f.code).replace(/<\/(script)/gi, '<\\/$1') + '<\/script>'));
  } else if (e.scripts) {
    tags.push(e.scripts);
  }
  if (!tags.length) return;
  return { html: out.html + '\n' + tags.join('\n'), css: out.css };
}

/**
 * grapesjs-darkreader's settings for the published page, as data:
 * `<script type="application/json" data-luna-darkreader>`. luna-pages keeps
 * that element (it runs nothing) and adds its own copy of the theme
 * runtime, which reads it; the plugin's own runtime script would need the
 * site's custom code.
 */
export const DARKREADER_ATTR = 'data-luna-darkreader';

function themeMarkup(out: { html: string; css: string; kind: string }): { html: string; css: string } | void {
  const dr = window.editor && window.editor.DarkReader;
  if (!dr || out.kind === 'site') return;
  const settings = dr.getSettings();
  if (!settings || settings.enabled === false) return;
  const json = JSON.stringify(dr.getRuntimeConfig()).replace(/</g, '\\u003c');
  return { html: out.html + '\n<script type="application/json" ' + DARKREADER_ATTR + '>' + json + '<\/script>', css: out.css };
}

/**
 * Hides the pages sidebar's sections not listed: grapesjs-site-pages draws
 * one list, a header (`li.gjsp-section[data-section]`) then its items, and
 * redraws it on every change, so the list is watched.
 */
function pagesSections(show: string[]): void {
  const apply = (list: Element) => {
    let hidden = false;
    for (const li of Array.from(list.children) as HTMLElement[]) {
      if (li.classList.contains('gjsp-section')) hidden = !show.includes(li.dataset.section || '');
      if (li.hidden !== hidden) li.hidden = hidden;
    }
  };
  const scan = () => document.querySelectorAll('.gjsp-section').forEach((h) => h.parentElement && apply(h.parentElement));
  scan();
  new MutationObserver((ms) => {
    if (ms.some((m) => m.type === 'childList' && Array.from(m.addedNodes).some((n) => n instanceof Element && (n.matches('li') || n.querySelector('.gjsp-section'))))) scan();
  }).observe(document.body, { childList: true, subtree: true });
}

/** The sign-in settings on the records with sign-in components or an access of their own (see auth.ts). */
async function authMarkup(out: { html: string; css: string; kind: string; record?: unknown }): Promise<{ html: string; css: string } | void> {
  const la = window.editor && window.editor.LunaAuth;
  if (la) return la.markup(out);
}

/**
 * A copy of a linked component (grapesjs-site-pages) is a wrapper,
 * `<div data-gjsp-component="<id>">`, around the component's elements. As a
 * box of its own it changes the layout: a sticky header sticks only inside
 * the wrapper (so not at all), and in a flex or grid row the wrapper, not
 * the aside, is the item. `display: contents` takes the wrapper's box away,
 * so the elements lay out as if they stood on the page themselves — on the
 * published page (this hook, also the archive's style.css) and in the canvas
 * (copyCanvasCss).
 */
export const COPY_CSS = '[data-gjsp-component]{display:contents}';
async function copiesMarkup(out: { html: string; css: string }): Promise<{ html: string; css: string } | void> {
  if (out.html.includes('data-gjsp-component') && !out.css.includes(COPY_CSS)) return { html: out.html, css: out.css + '\n' + COPY_CSS };
}
function copyCanvasCss(editor: AnyEditor): void {
  const put = (doc?: Document) => {
    if (!doc || !doc.head || doc.querySelector('style[data-luna-copies]')) return;
    const st = doc.createElement('style');
    st.setAttribute('data-luna-copies', '');
    st.textContent = COPY_CSS;
    doc.head.appendChild(st);
  };
  editor.on('canvas:frame:load', (e: { window?: Window }) => put(e?.window?.document));
  editor.onReady(() => put(editor.Canvas.getDocument && editor.Canvas.getDocument()));
}

/** The publish hooks of the open record, one after another. */
async function publishMarkup(out: { html: string; css: string; kind: string; record?: unknown }): Promise<{ html: string; css: string } | void> {
  let cur = { html: out.html, css: out.css };
  for (const hook of [scriptsMarkup, themeMarkup, authMarkup, copiesMarkup]) {
    const r = await hook({ ...cur, kind: out.kind, record: out.record });
    if (r) cur = r;
  }
  if (cur.html !== out.html || cur.css !== out.css) return cur;
}

/** Starts the editor; resolves to the GrapesJS editor (also `window.editor`). */
export function mount(cfg: MountConfig): AnyEditor {
  const grapesjs = window.grapesjs;
  if (!grapesjs) throw new Error('luna-editor: load the editor bundle first (grapesjs is not there)');
  const lang = cfg.lang || 'en';
  const builtIn = lang === 'ru' ? localized(RU) : localized();
  const words: Words = { ...builtIn.words, ...(cfg.words || {}) };
  const labels = cfg.labels || builtIn.labels;
  const titles = cfg.titles || builtIn.titles;
  const say = cfg.status || (() => undefined);
  const headers = cfg.headers || (() => ({}));
  const pages = window.grapesjsPages.default;
  const storage = window.grapesjsStorage;
  const files = cfg.files || null;
  const up = files ? uploader(files, words, say) : null;

  const plugins: Array<string | ((ed: AnyEditor) => void)> = [
    'grapesjs-preset-webpage',
    'gjs-blocks-basic',
    'grapesjs-plugin-forms',
    'grapesjs-navbar',
    'grapesjs-tabs',
    'grapesjs-component-countdown',
    'grapesjs-custom-code',
    'grapesjs-tooltip',
    'grapesjs-typed',
    'grapesjs-parser-postcss',
    'grapesjs-style-gradient',
    'grapesjs-style-bg',
    'grapesjs-style-filter',
    'grapesjs-plugin-export',
    'grapesjs-tui-image-editor',
  ];
  // Dropbox, Google Drive, OneDrive in the asset manager; each asks for its
  // app key once (kept in this browser). Box needs a token server.
  if (cfg.callbacks && window.grapesjsCloudAssets) {
    const cb = cfg.callbacks;
    plugins.push((ed) => {
      const ca = window.grapesjsCloudAssets;
      const back = (p: string) => (/^[a-z]+:/i.test(p) ? p : location.origin + p);
      return ca.default(ed, {
        providers: [
          new ca.DropboxProvider({ redirectUri: back(cb.dropbox) }),
          new ca.GoogleDriveProvider(),
          new ca.OneDriveProvider({ redirectUri: back(cb.microsoft) }),
        ],
      });
    });
  }
  plugins.push(
    // Every view is a tab the user can dock left, right or at the bottom.
    (ed) => window.grapesjsSidebarTools(ed, { sizes: { right: 320 } }),
    window.grapesjsContextMenu.default,
    // The order of luna's own plugins is the stand's (grapesjs/index.html):
    // grapesjs-pages before the plugins that hook into it (storage, the
    // theme's per-site settings, forms).
    (ed) =>
      pages(ed, {
        // The favicons made from a picture are kept in luna-files (a local folder: in the site's settings).
        ...(up ? { uploadFile: up.uploadFile } : {}),
        ...(cfg.pagesOptions || {}),
        remote: { url: cfg.pagesApi, headers, markup: publishMarkup, ...(cfg.cacheDbName ? { cacheDbName: cfg.cacheDbName } : {}) },
      }),
    // Blueprints: page behaviour as node graphs, compiled to JavaScript.
    (ed) => window.grapesjsScripts.default(ed, cfg.librariesProxy ? { libraries: { proxy: cfg.librariesProxy } } : {}),
    // Templates as groups of fields, every page's data, data records, languages.
    (ed) => storage.default(ed, { rest: { url: cfg.contentApi, headers }, ...(cfg.jodit ? { htmlEditor: cfg.jodit } : {}) }),
    // Web fonts; their catalogues through a proxy (the APIs send no CORS headers).
    (ed) => window.grapesjsFonts.default(ed, cfg.fonts ? { proxy: cfg.fonts } : {}),
    // Rulers, a crosshair and draggable guides (a button in the options panel;
    // shown or hidden as the user left it). Skipped when a host page has not
    // loaded the script (an older luna-dashboard).
    (ed) => window.grapesjsRuler && window.grapesjsRuler.default(ed, {}),
    // A generated dark (or light) theme of the site and its toggle; on
    // published pages luna-pages runs the theme (see themeMarkup).
    (ed) =>
      window.grapesjsDarkReader &&
      window.grapesjsDarkReader.default(ed, { ...(cfg.darkreader ? { src: cfg.darkreader } : {}), exportRuntime: false }),
    // The accessibility widget (All in One Accessibility®) on every page of the site, on
    // unless the site turns it off. Its settings are the site's values (a11y.*): luna-pages
    // and the studio's exports add the widget's script by them, so pages never carry it.
    (ed) => {
      const a11y = window.grapesjsAccessibility;
      if (!a11y) return;
      a11y.default(ed, {
        exportScript: false,
        store: {
          load: async () => a11y.fromValues(await ed.PagesManager.seo.site()),
          save: (s: unknown) => ed.PagesManager.seo.setSite(a11y.toValues(s)),
        },
      });
      // The site's values come with the pages' store: read them again once it is there.
      ed.on('pages-manager:ready', () => void ed.Accessibility?.reload());
    },
    // A carbon footprint badge (CO2.js): a block, the editor's estimate in the canvas.
    // Published pages run its runtime from luna-pages (/runtime/co2.js), the studio's
    // exports add it too, so the badges carry no script of their own.
    (ed) => window.grapesjsCo2 && window.grapesjsCo2.default(ed, { inlineScript: false }),
    // Forms with a backend: luna-forms keeps them and what visitors send
    // (luna-pages points every published form at it and adds its script).
    (ed) =>
      window.grapesjsForms &&
      window.grapesjsForms.default(ed, {
        rest: cfg.forms ? { url: cfg.forms.api, headers: cfg.forms.headers || headers } : null,
        submitUrl: (cfg.forms && cfg.forms.submitUrl) || null,
      }),
    // Sign-in: buttons, parts for signed-in visitors or guests, a profile
    // form, {{user.…}}; a page's access; the site's sign-in settings.
    ...(cfg.auth === false
      ? []
      : [lunaAuth({ lang, defaults: { auth: cfg.auth?.auth, pages: cfg.auth?.pages }, texts: cfg.auth ? cfg.auth.texts : undefined, say })]),
    ...(cfg.mcp ? [mcpBridge(cfg.mcp)] : []),
    ...(cfg.plugins || [])
  );

  const editor = grapesjs.init({
    container: cfg.container,
    height: '100%',
    width: 'auto',
    storageManager: false,
    telemetry: false,
    assetManager: up ? { upload: files!.api + '/files', uploadFile: up.uploadFiles, multiUpload: true, embedAsBase64: false } : {},
    cssIcons: cfg.icons,
    i18n: { locale: lang, detectLocale: false, messagesAdd: window.grapesjsLocales || {} },
    deviceManager: {
      devices: [
        { id: 'desktop', name: words.desktop, width: '' },
        { id: 'tablet', name: words.tablet, width: '768px', widthMedia: '992px' },
        { id: 'mobile', name: words.mobile, width: '375px', widthMedia: '767px' },
      ],
    },
    plugins,
    pluginsOpts: {
      // No jumping to the style manager on every selection; Luna's theme, not the preset's colors.
      'grapesjs-preset-webpage': { blocks: ['link-block', 'quote', 'text-basic'], showStylesOnChange: false, useCustomTheme: false },
      'gjs-blocks-basic': { flexGrid: true },
      'grapesjs-plugin-forms': { blocks: ['form', 'input', 'textarea', 'select', 'checkbox', 'radio', 'button'] },
      'grapesjs-plugin-export': { btnLabel: words.exportZip },
      // The image editor's files from our bundle, not uicdn.toast.com; no
      // usage statistics to Google Analytics, no logo from uicdn.
      'grapesjs-tui-image-editor': {
        script: cfg.tui.script,
        style: cfg.tui.style,
        config: {
          usageStatistics: false,
          includeUI: { theme: { 'common.bi.image': 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' } },
        },
      },
    },
    ...(cfg.config || {}),
  });
  window.editor = editor;
  if (up) editor.onReady(() => up.loadImages(editor));
  const sections = cfg.pagesSections || ['page', 'component'];
  editor.onReady(() => pagesSections(sections));
  // Without layouts a page is its own layout: the page properties' "Layout" field goes too (luna-theme.css).
  document.documentElement.classList.toggle('luna-no-layouts', !sections.includes('layout'));
  // A page's/layout's canvas shows only its own CSS (grapesjs-site-pages
  // composes layout + site only at publish); mirror that composition live,
  // for display only — see livePreview.ts.
  editor.onReady(() => livePreviewCss(editor, { pagesApi: cfg.pagesApi, headers }));
  copyCanvasCss(editor);
  editor.onReady(() => {
    // Plugins add their CSS as they start: the theme goes after it.
    document.querySelectorAll('link[href*="luna-theme.css"]').forEach((l) => document.head.appendChild(l));
    const bm = editor.Blocks;
    bm.getAll().forEach((b: any) => {
      const t = labels[b.get('label')];
      if (t) b.set('label', t);
    });
    bm.getCategories().forEach((c: any) => {
      const t = labels[c.get('label') || c.id];
      if (t) c.set('label', t);
    });
    bm.render();
    editor.Panels.getPanels().forEach((pn: any) => {
      pn.get('buttons').forEach((bt: any) => {
        const t = titles[bt.id];
        if (t) bt.set('attributes', Object.assign({}, bt.get('attributes'), { title: t }));
      });
    });
  });

  // What the plugins report.
  const state = (s: string) => {
    if (s === 'idle') say(words.saved, false);
    else if (s === 'saving') say(words.saving, false);
    else if (s === 'offline') say(words.offline, true);
    else if (s === 'error') say(words.error, true);
    else if (s === 'conflict') say(words.conflict, true);
  };
  editor.on('pages-manager:remote', state);
  editor.on('storage:state', state);
  editor.on('pages-manager:conflict', () => state('conflict'));
  // luna-pages' warnings (fields without an element, scripts a site without custom code leaves out).
  const warning = (m: string) => {
    if (/does not allow custom code/.test(m)) return words.noCustomCode;
    const f = /^The field (.+) has no element in the template/.exec(m);
    return f ? words.fieldNoElement.replace('{name}', f[1]) : m;
  };
  editor.on('pages-manager:published', (e: { warnings?: string[] }) => {
    const w = (e && e.warnings) || [];
    if (w.length) say(words.publishedWarnings + ' ' + w.map(warning).join(' '), true);
    else say(words.published, false);
  });
  return editor;
}
