/**
 * Publishing a record of the local folder to an application of the
 * dashboard the studio is signed in to: the studio's publish button asks for
 * it, after the local publish, on a separate confirmation.
 *
 * The record goes through the application's editor API (the same contract
 * the local folder implements, `/studio/v1/apps/<app>/pages/api/editor`):
 * its design and properties are written (PUT), then it is published with
 * what the editor sent to the local publish (HTML, CSS, `head`, `heads`).
 *
 * A record is matched in the application by its id, then a page by its
 * address and a layout, template or component by its name (as the
 * archive's import does), else created with the local id. What the record
 * needs and the application lacks (its layout, its parent pages, the page
 * of a data record) is added first, and published there if it is published
 * here; what the application already has is left as it is.
 *
 * Which application a folder publishes to is kept in `.studio/dashboard.json`.
 */
import { readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ContentStore } from './contentStore';
import { HttpError } from './http';
import { wire } from './localApi';
import type { Remote } from './remote';
import { iconsToFiles } from './siteFiles';
import { AssetFiles, libraryImports, withImports, type Upload } from './publishAssets';
import type { Kind, Rec, SiteStore } from './siteStore';

export interface DashboardLink {
  /** The dashboard. */
  url: string;
  /** The application's id and name. */
  app: string;
  name: string;
  /** The site's settings (SEO, icons, robots…) as they were last sent there: tells our change from theirs. */
  settings?: Record<string, unknown>;
  /** The folder's icons the sent ones were made from (a hash): the same are not uploaded again. */
  icons?: string;
}

/** Settings of the site a folder may send: what it says to search engines and AI, and its accessibility widget (a11y.*). Others (custom code, sign-in) stay each side's own. */
const SEO_SETTING = /^(site|seo|og|twitter|org|favicon|robots|sitemap|llms|i18n|a11y)\./;

export interface DashboardPublishReport {
  app: string;
  /** Every record written, the published one last. */
  records: Array<{ kind: Kind; name: string; id: string; created: boolean; published: boolean }>;
  warnings: string[];
}

const COLL: Record<Exclude<Kind, 'site'>, string> = { page: 'pages', layout: 'layouts', template: 'templates', component: 'components' };

const linkFile = (site: string) => path.join(site, '.studio', 'dashboard.json');

export function readDashboardLink(site: string): DashboardLink | null {
  try {
    const j = JSON.parse(readFileSync(linkFile(site), 'utf8'));
    return j && typeof j.url === 'string' && typeof j.app === 'string' ? { url: j.url, app: j.app, name: String(j.name || j.app), ...(j.settings && typeof j.settings === 'object' ? { settings: j.settings } : {}), ...(typeof j.icons === 'string' ? { icons: j.icons } : {}) } : null;
  } catch {
    return null;
  }
}

/** Puts back what readDashboardLink gave before a publish that failed (null: the folder published nowhere). */
export function restoreDashboardLink(site: string, link: DashboardLink | null): void {
  if (link) return writeDashboardLink(site, link);
  try {
    rmSync(linkFile(site), { force: true });
  } catch {
    /* nothing to take back */
  }
}

export function writeDashboardLink(site: string, link: DashboardLink): void {
  mkdirSync(path.dirname(linkFile(site)), { recursive: true });
  writeFileSync(linkFile(site), JSON.stringify(link, null, 2) + '\n');
}

/**
 * How the folder's files get into an application: a public file of its
 * luna-files, in the folder Assets (`origin: assets` — luna-files makes the
 * folder, public for new files, when it is not there); the same content is
 * found there, not uploaded again.
 */
export function appUpload(remote: Remote, app: string): Upload {
  return async (name, bytes, mime) => {
    const fd = new FormData();
    fd.append('visibility', 'public');
    fd.append('origin', 'assets');
    fd.append('rename', '1');
    fd.append('dedupe', '1');
    fd.append('file', new Blob([new Uint8Array(bytes)], { type: mime }), name);
    const r = await remote.appRequest(app, 'files', 'POST', '/files', { body: fd });
    if (!r.body?.url) throw new HttpError(502, `The application did not keep ${name}.`);
    return String(r.body.url);
  };
}

/**
 * Publishes the local record `kind`/`id` to the application `app`. With
 * `draft`, a record that is not published here is written there as a draft
 * (its design, with its pictures as the application's files) and nothing is
 * published — what an imported project's unpublished pages need.
 */
export async function publishToDashboard(
  store: SiteStore,
  remote: Remote,
  app: string,
  kind: Kind,
  id: string,
  content?: ContentStore,
  opts: { draft?: boolean; assets?: AssetFiles } = {}
): Promise<DashboardPublishReport> {
  const api = (method: string, rest: string, opts: { body?: unknown; ifMatch?: number | null; allow?: number[] } = {}) =>
    remote.appRequest(app, 'pages', method, `/editor${rest}`, opts);
  const report: DashboardPublishReport = { app, records: [], warnings: [] };

  const local = store.get(kind, id);
  if (kind === 'page' && local.template_id) {
    throw new HttpError(422, 'An entry is published with its content: use Import → From the local folder in the application.');
  }
  if (kind !== 'site' && !local.published && !opts.draft) throw new HttpError(422, 'Publish it here first.');

  const upload = appUpload(remote, app);
  // Images in the pages (data: URLs, the folder's files) become the application's files.
  const assets = opts.assets ?? new AssetFiles(store.dir, upload);

  /**
   * The site's SEO settings go along with whatever is published: the pages'
   * head, robots.txt and the sitemap there are made from them. A setting
   * changed in the application since is kept, with a warning.
   */
  const pushSettings = async (): Promise<void> => {
    const mine = Object.fromEntries(Object.entries((store.records.get('site')?.settings as Record<string, unknown>) || {}).filter(([k]) => SEO_SETTING.test(k)));
    const link = readDashboardLink(store.dir);
    const last = (link?.app === app && link.settings) || {};
    if (!Object.keys(mine).length && !Object.keys(last).length) return;
    const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
    const cur = await api('GET', '/site');
    const theirs = (cur.body?.settings as Record<string, unknown>) || {};
    const next = { ...theirs };
    const sent: Record<string, unknown> = {};
    const kept: string[] = [];
    // Icons kept in the folder become files of the application; the ones already there are found by their content.
    const hash = createHash('sha256').update(JSON.stringify(mine['favicon.icons'] ?? null)).digest('hex').slice(0, 24);
    if (link?.icons === hash && last['favicon.icons']) mine['favicon.icons'] = last['favicon.icons'];
    const ready = await iconsToFiles(mine, upload);
    for (const k of new Set([...Object.keys(ready), ...Object.keys(last)])) {
      const v = ready[k];
      if (same(v, theirs[k])) {
        if (v !== undefined) sent[k] = v;
        continue;
      }
      if (theirs[k] !== undefined && !same(theirs[k], last[k])) {
        // Changed there (or never ours).
        if (v !== undefined && !same(v, last[k])) kept.push(k);
        if (last[k] !== undefined) sent[k] = last[k];
        continue;
      }
      if (v === undefined) delete next[k];
      else {
        next[k] = v;
        sent[k] = v;
      }
    }
    if (kept.length) report.warnings.push(`The application has its own ${kept.join(', ')}; kept. Change them there, or clear them there to take the folder's.`);
    if (!same(next, theirs)) await api('PUT', '/site', { body: { name: cur.body?.name || store.records.get('site')?.name || 'site', settings: next }, ifMatch: cur.version });
    if (link) writeDashboardLink(store.dir, { ...link, settings: sent, icons: hash });
  };
  await pushSettings();

  // The site: its CSS, with its project as the draft.
  if (kind === 'site') {
    const cur = await api('GET', '/site');
    const sent = store.lastPublish.get('site:site');
    // The site's style libraries (fonts, icons) as @import: luna-pages keeps <link>s only with custom code.
    const css = withImports(await assets.rewrite(sent?.css ?? local.published?.css ?? ''), libraryImports(local.data));
    const out = await api('POST', '/site/publish', { body: { css, data: await assets.rewriteData(local.data ?? null) }, ifMatch: cur.version });
    report.records.push({ kind, name: local.name || 'site', id: 'site', created: false, published: true });
    report.warnings.push(...((out.body?.warnings as string[]) || []));
    return report;
  }

  // The application's records, read once per kind when a match by address or name is needed.
  const lists = new Map<string, Array<Record<string, any>>>();
  const listOf = async (k: Exclude<Kind, 'site'>) => {
    if (!lists.has(k)) lists.set(k, ((await api('GET', `/${COLL[k]}`)).body?.items as Array<Record<string, any>>) || []);
    return lists.get(k)!;
  };
  /** Local id → the application's record (id and version), or null when it has none. */
  const found = new Map<string, { id: string; version: number | null } | null>();
  const match = async (r: Rec): Promise<{ id: string; version: number | null } | null> => {
    if (found.has(r.id)) return found.get(r.id)!;
    const k = r.kind as Exclude<Kind, 'site'>;
    const byId = await api('GET', `/${COLL[k]}/${encodeURIComponent(r.id)}`, { allow: [404] });
    let hit: { id: string; version: number | null } | null = byId.status === 404 ? null : { id: r.id, version: byId.version };
    if (!hit) {
      const items = await listOf(k);
      const same = k === 'page' ? items.find((x) => x.slug === r.slug && !x.template_id) : items.find((x) => x.name === r.name);
      if (same) hit = { id: String(same.id), version: typeof same.version === 'number' ? same.version : null };
    }
    found.set(r.id, hit);
    return hit;
  };
  const exists = (k: Kind, rid: string | null | undefined): Rec | null => {
    if (!rid) return null;
    try {
      return store.get(k, rid);
    } catch {
      return null;
    }
  };

  const contentCall = (method: string, rest: string, opts: { body?: unknown; ifMatch?: number | null; allow?: number[] } = {}) =>
    remote.appRequest(app, 'pages', method, `/content${rest}`, opts);
  /**
   * A page's data (grapesjs-storage) and the template it is of go before the
   * page: publishing a page publishes its data. A template the application
   * has keeps the fields only it has.
   */
  const pushContent = async (r: Rec, rid: string): Promise<void> => {
    if (!content) return;
    await content.load();
    const entry = content.entries.get(r.id);
    const own = r.data_of ? exists('page', r.data_of) : r;
    const tid = String(own?.values?.['storage.template'] || entry?.template_id || '');
    const t = tid ? content.templates.get(tid) : undefined;
    if (t) {
      const cur = await contentCall('GET', `/templates/${encodeURIComponent(tid)}`, { allow: [404] });
      const names = new Set(t.fields.map((f: any) => f?.name));
      const theirs = cur.status === 404 ? [] : ((cur.body?.fields as any[]) || []).filter((f) => !names.has(f?.name));
      const fields = [...t.fields, ...theirs];
      if (cur.status === 404 || JSON.stringify(cur.body?.fields) !== JSON.stringify(fields)) await contentCall('PUT', `/templates/${encodeURIComponent(tid)}`, { body: { name: t.name, fields } });
      if (theirs.length) report.warnings.push(`${t.name}: the application's template also has ${theirs.map((f) => f.name).join(', ')}; kept.`);
    }
    if (entry) {
      const cur = await contentCall('GET', `/entries/${encodeURIComponent(rid)}`, { allow: [404] });
      // Values merge there: what is not here any more is deleted.
      const values: Record<string, unknown> = { ...entry.values };
      for (const k of Object.keys((cur.status !== 404 && cur.body?.values) || {})) if (!(k in values)) values[k] = null;
      // A value that names a file of the folder (an image field) names the application's file.
      await contentCall('PUT', `/entries/${encodeURIComponent(rid)}`, { body: { template_id: entry.template_id || tid, name: r.name, slug: r.slug, values: await assets.rewriteValues(values) } });
    }
  };

  const seen = new Set<string>();
  /** Writes `r` (and first what it needs) to the application; publishes it when `publish`. Answers its id there. */
  const push = async (r: Rec, publish: boolean, isTarget: boolean): Promise<string> => {
    const k = r.kind as Exclude<Kind, 'site'>;
    if (seen.has(r.id)) return (found.get(r.id)?.id as string) || r.id;
    seen.add(r.id);
    const there = await match(r);
    // A record the application already has is used as it is, unless it is the one being published.
    if (there && !isTarget) return there.id;

    // What it points to, there.
    const ref = async (kk: Kind, rid: string | null | undefined): Promise<string | null> => {
      const dep = exists(kk, rid);
      if (!rid) return null;
      if (!dep) {
        report.warnings.push(`${r.name}: ${kk} ${rid} is not in the local folder; left out.`);
        return null;
      }
      return push(dep, !!dep.published || dep.status === 'published', false);
    };
    const layoutId = await ref('layout', r.layout_id);
    const parentId = k === 'page' ? await ref('page', r.parent_id) : null;
    const dataOf = k === 'page' ? await ref('page', r.data_of) : null;

    const w = wire(r, true) as Record<string, any>;
    const body: Record<string, unknown> = { name: w.name, data: await assets.rewriteData(w.data ?? null) };
    if (k === 'page') Object.assign(body, { slug: w.slug, layout_id: layoutId, parent_id: parentId, data_of: dataOf, position: w.position ?? 0, values: w.values || {} });
    if (k === 'template') Object.assign(body, { fields: w.fields || [], ...(layoutId ? { layout_id: layoutId } : {}) });
    const rid = there?.id || r.id;
    const put = await api('PUT', `/${COLL[k]}/${encodeURIComponent(rid)}`, { body, ifMatch: there?.version ?? null });
    found.set(r.id, { id: rid, version: put.version });
    if (k === 'page') await pushContent(r, rid);
    let published = false;
    if (publish && r.published) {
      const sent = store.lastPublish.get(`${k}:${r.id}`);
      const raw = sent?.html !== undefined ? sent : { html: r.published.html ?? '', css: r.published.css ?? '' };
      const pub = { ...raw, html: await assets.rewrite(raw.html ?? ''), css: await assets.rewrite(raw.css ?? '') };
      const out = await api('POST', `/${COLL[k]}/${encodeURIComponent(rid)}/publish`, { body: pub, ifMatch: put.version });
      found.set(r.id, { id: rid, version: out.version });
      published = true;
      report.warnings.push(...(((out.body?.warnings as string[]) || []).map((x) => `${r.name}: ${x}`)));
    }
    report.records.push({ kind: k, name: r.name, id: rid, created: !there, published });
    return rid;
  };

  await push(local, !opts.draft, true);
  return report;
}
