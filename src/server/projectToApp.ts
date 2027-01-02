import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ContentStore } from './contentStore';
import { appUpload, publishToDashboard } from './dashboardPublish';
import { AssetFiles } from './publishAssets';
import { FormsStore } from './formsStore';
import { importProject } from './projectArchive';
import type { Remote } from './remote';
import { SiteStore } from './siteStore';

/**
 * A project archive (Export → Site archive of a studio) into an application
 * of the signed-in dashboard, after the editor imported its designs there:
 * what a design import leaves out comes here —
 *
 *   - the storage (grapesjs-storage): templates, languages, the pages' data
 *     (an entry has its page's id: a page the application already had at
 *     that address gets the entry under its own id);
 *   - the forms (luna-forms, the same ids: the pages' forms keep working);
 *   - the files: pictures kept in the designs (data: URLs) and the archive's
 *     own files the designs and the records' values name (images/logo.png)
 *     become public files of the application, in its Assets folder, and are
 *     named by their address there — in what is published and in the drafts;
 *   - publishing: what was published in the folder is published there too,
 *     with the folder's HTML and CSS — the site's CSS first, then layouts,
 *     components, templates, pages — as the studio's "publish to the
 *     dashboard" does it (src/server/dashboardPublish.ts).
 *
 * The archive is unpacked into a temporary folder and read from there.
 */
export interface ProjectToAppReport {
  published: number;
  /** Unpublished designs written with their pictures as the application's files. */
  drafts: number;
  /** Files sent to the application (its Assets folder). */
  files: number;
  templates: number;
  entries: number;
  forms: number;
  warnings: string[];
  errors: string[];
}

const ORDER = ['layout', 'component', 'template', 'page'] as const;

export async function projectToApp(remote: Remote, app: string, zip: Uint8Array): Promise<ProjectToAppReport> {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'luna-project-'));
  const report: ProjectToAppReport = { published: 0, drafts: 0, files: 0, templates: 0, entries: 0, forms: 0, warnings: [], errors: [] };
  const tryIt = async (what: string, f: () => Promise<unknown>) => {
    try {
      await f();
    } catch (e) {
      report.errors.push(`${what}: ${(e as Error).message}`);
    }
  };
  try {
    const store = new SiteStore(tmp, { saveDelay: 0 });
    await store.load();
    await importProject(store, zip);
    const content = new ContentStore(tmp);
    await content.load();
    const forms = new FormsStore(tmp);
    await forms.load();
    const pagesApi = (method: string, rest: string, opts: { body?: unknown; ifMatch?: number | null; allow?: number[] } = {}) =>
      remote.appRequest(app, 'pages', method, rest, opts);
    const enc = encodeURIComponent;
    // One set of files for the whole project: the same picture is sent once.
    const assets = new AssetFiles(tmp, appUpload(remote, app));

    // Storage: languages, templates.
    if (content.languages) await tryIt('languages', () => pagesApi('PUT', '/content/languages', { body: content.languages }));
    for (const [id, t] of content.templates) {
      await tryIt(t.name, async () => {
        await pagesApi('PUT', `/content/templates/${enc(id)}`, { body: { name: t.name, fields: t.fields, ...((t as any).data != null ? { data: (t as any).data } : {}) } });
        report.templates++;
      });
    }
    // The pages' data, under the ids their pages have there.
    const theirs = ((await pagesApi('GET', '/editor/pages')).body?.items as Array<Record<string, any>>) || [];
    const idThere = (id: string): string => {
      if (theirs.some((p) => p.id === id)) return id;
      let slug: string | undefined;
      try {
        slug = store.get('page', id).slug;
      } catch {
        /* an entry without a page here */
      }
      const same = slug !== undefined ? theirs.find((p) => p.slug === slug && !p.template_id) : undefined;
      return same ? String(same.id) : id;
    };
    for (const [id, e] of content.entries) {
      await tryIt(e.name || id, async () => {
        const rid = idThere(id);
        await pagesApi('PUT', `/content/entries/${enc(rid)}`, { body: { template_id: e.template_id, name: e.name, slug: e.slug, values: await assets.rewriteValues(e.values) } });
        if ((e as any).published) await pagesApi('POST', `/content/entries/${enc(rid)}/publish`);
        report.entries++;
      });
    }
    // Forms.
    for (const f of forms.list()) {
      await tryIt(f.name, async () => {
        await remote.appRequest(app, 'forms', 'PUT', `/forms/${enc(f.id)}`, {
          body: { name: f.name, fields: f.fields, ...((f as any).settings ? { settings: (f as any).settings } : {}), ...((f as any).attrs ? { attrs: (f as any).attrs } : {}) },
        });
        report.forms++;
      });
    }
    // What was published here: the site's CSS first, then the rest (each with what it needs).
    const site = store.records.get('site');
    if (site?.published) {
      await tryIt('site', async () => {
        const r = await publishToDashboard(store, remote, app, 'site', 'site', content, { assets });
        report.warnings.push(...r.warnings);
        report.published++;
      });
    }
    const done = new Set<string>();
    for (const kind of ORDER) {
      for (const r of store.list(kind)) {
        if (!r.published || done.has(r.id) || (kind === 'page' && r.template_id)) continue;
        await tryIt(r.name, async () => {
          const out = await publishToDashboard(store, remote, app, kind, r.id, content, { assets });
          for (const x of out.records) if (x.published) done.add(x.id);
          report.warnings.push(...out.warnings);
          report.published += out.records.filter((x) => x.published).length;
        });
      }
    }
    // What is not published: the drafts the editor imported still name the folder's
    // files (or keep pictures inside); written again with them as the application's files.
    for (const kind of ORDER) {
      for (const r of store.list(kind)) {
        if (r.published || done.has(r.id) || (kind === 'page' && r.template_id)) continue;
        const data = JSON.stringify(r.data ?? null);
        if (!/data:[a-z]+\//.test(data) && !/\.(?:png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm|pdf)\b/i.test(data)) continue; // nothing to send
        await tryIt(r.name, async () => {
          const out = await publishToDashboard(store, remote, app, kind, r.id, content, { draft: true, assets });
          report.warnings.push(...out.warnings);
          report.drafts++;
        });
      }
    }
    report.files = assets.uploaded.length;
    return report;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
