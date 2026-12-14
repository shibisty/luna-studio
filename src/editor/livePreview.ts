/**
 * grapesjs-site-pages edits every record (site, layouts, pages) as its own
 * isolated GrapesJS project: a page's canvas only ever shows the page's own
 * CSS, never its layout's or the site's — those are composed together only
 * when the server publishes. That leaves the canvas looking unstyled while
 * editing, even though the published page is fine.
 *
 * This mirrors that composition live, for display only: on every page (or
 * layout) open, it fetches the site's record and, for a page, its layout's
 * record, renders each one's stored project data through a hidden, headless
 * GrapesJS instance to get its CSS text (`editor.getCss()`), and injects the
 * result as one <style data-luna-live-preview> at the top of the canvas
 * <head> — so the page's own styles (added after it, by grapesjs-site-pages
 * itself) still win on conflicts. Nothing here is read back, saved or
 * exported; it only changes what the iframe shows.
 */
type AnyEditor = any;
declare const window: Window & Record<string, any>;

export interface LivePreviewOptions {
  /** Base URL of the remote pages API (the same one given to grapesjs-pages' `remote.url`). */
  pagesApi: string;
  headers?: () => Record<string, string>;
}

interface CacheEntry {
  version: number;
  css: string;
}

/**
 * GrapesJS re-injects its own base canvas stylesheet (a hardcoded
 * `body { background-color: #fff }` plus scrollbar rules) on every frame
 * load, AFTER this module's listeners run — so appending our <style> last
 * is not enough to win on source order. Forcing !important on every
 * declaration here is the only reliable way to beat it. The trade-off: a
 * page's own styles (a separate, unprocessed stylesheet) could in theory
 * lose to one of these rules on an identical selector+property, which this
 * preview-only feature accepts since it never affects what gets published.
 */
function forceImportant(css: string): string {
  return css.replace(/([\w-]+)\s*:\s*([^;{}]+);/g, (m, prop, val) => (/!important/i.test(val) ? m : `${prop}: ${val.trim()} !important;`));
}

/** `data` (a GrapesJS project) rendered through a hidden editor, as CSS text. Never throws. */
function projectCss(data: unknown): Promise<string> {
  return new Promise((resolve) => {
    const grapesjs = window.grapesjs;
    if (!grapesjs || !data) return resolve('');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-99999px;top:-99999px;width:1px;height:1px;overflow:hidden;pointer-events:none';
    document.body.appendChild(host);
    let tmp: AnyEditor | null = null;
    try {
      tmp = grapesjs.init({ container: host, storageManager: false, telemetry: false, plugins: [] });
      tmp.loadProjectData(data);
      // Without this, getCss() drops any rule whose selector matches no
      // component in THIS hidden instance — true of nearly all of a site's
      // or layout's CSS, since their own classes are meant for other
      // records' content, not their own (near-empty) one.
      resolve(tmp.getCss({ keepUnusedStyles: true }) || '');
    } catch {
      resolve('');
    } finally {
      try {
        tmp && tmp.destroy();
      } catch {
        /* already gone */
      }
      host.remove();
    }
  });
}

export function livePreviewCss(editor: AnyEditor, opts: LivePreviewOptions): void {
  const headers = opts.headers || (() => ({}));
  const cache = new Map<string, CacheEntry>();

  async function recordCss(path: string, cacheKey: string): Promise<string> {
    const r = await fetch(`${opts.pagesApi}${path}`, { headers: { Accept: 'application/json', ...headers() } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const rec = await r.json();
    const cached = cache.get(cacheKey);
    if (cached && cached.version === rec.version) return cached.css;
    const css = await projectCss(rec.data);
    cache.set(cacheKey, { version: rec.version, css });
    return css;
  }

  let seq = 0;
  async function apply(): Promise<void> {
    const pm = editor.PagesManager;
    if (!pm || !pm.isRemote || !pm.isRemote()) return;
    const mine = ++seq;
    const id = pm.getActiveId();
    if (!id) return;
    let rec: { kind: string; layoutId?: string } | undefined;
    try {
      const list: Array<{ id: string; kind: string; layoutId?: string }> = await pm.list();
      rec = list.find((r) => r.id === id);
    } catch {
      return;
    }
    if (mine !== seq) return; // a newer open happened while this one was listing

    const doc = editor.Canvas.getDocument && editor.Canvas.getDocument();
    if (!doc || !doc.head) return;
    let styleEl = doc.querySelector('style[data-luna-live-preview]') as HTMLStyleElement | null;
    if (!rec || (rec.kind !== 'page' && rec.kind !== 'layout')) {
      if (styleEl) styleEl.remove();
      return;
    }
    if (!styleEl) {
      const created = doc.createElement('style') as HTMLStyleElement;
      created.setAttribute('data-luna-live-preview', '');
      doc.head.appendChild(created);
      styleEl = created;
    }
    try {
      const parts = await Promise.all([
        recordCss('/site', 'site'),
        rec.kind === 'page' && rec.layoutId ? recordCss(`/layouts/${rec.layoutId}`, rec.layoutId) : Promise.resolve(''),
      ]);
      if (mine !== seq) return;
      styleEl.textContent = forceImportant(parts.filter(Boolean).join('\n'));
    } catch {
      /* offline, or the server has none of this yet: leave the canvas as it is */
    }
  }

  editor.on('pages-manager:open', apply);
  editor.on('pages-manager:ready', apply);
}
