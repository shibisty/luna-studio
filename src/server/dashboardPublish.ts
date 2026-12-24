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
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { HttpError } from './http';
import { wire } from './localApi';
import type { Remote } from './remote';
import type { Kind, Rec, SiteStore } from './siteStore';

export interface DashboardLink {
  /** The dashboard. */
  url: string;
  /** The application's id and name. */
  app: string;
  name: string;
}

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
    return j && typeof j.url === 'string' && typeof j.app === 'string' ? { url: j.url, app: j.app, name: String(j.name || j.app) } : null;
  } catch {
    return null;
  }
}

export function writeDashboardLink(site: string, link: DashboardLink): void {
  mkdirSync(path.dirname(linkFile(site)), { recursive: true });
  writeFileSync(linkFile(site), JSON.stringify(link, null, 2) + '\n');
}

/** Publishes the local record `kind`/`id` to the application `app`. */
export async function publishToDashboard(store: SiteStore, remote: Remote, app: string, kind: Kind, id: string): Promise<DashboardPublishReport> {
  const api = (method: string, rest: string, opts: { body?: unknown; ifMatch?: number | null; allow?: number[] } = {}) =>
    remote.appRequest(app, 'pages', method, `/editor${rest}`, opts);
  const report: DashboardPublishReport = { app, records: [], warnings: [] };

  const local = store.get(kind, id);
  if (kind === 'page' && local.template_id) {
    throw new HttpError(422, 'An entry is published with its content: use Import → From the local folder in the application.');
  }
  if (kind !== 'site' && !local.published) throw new HttpError(422, 'Publish it here first.');

  // The site: its CSS, with its project as the draft.
  if (kind === 'site') {
    const cur = await api('GET', '/site');
    const sent = store.lastPublish.get('site:site');
    const out = await api('POST', '/site/publish', { body: { css: sent?.css ?? local.published?.css ?? '', data: local.data ?? null }, ifMatch: cur.version });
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
    const body: Record<string, unknown> = { name: w.name, data: w.data ?? null };
    if (k === 'page') Object.assign(body, { slug: w.slug, layout_id: layoutId, parent_id: parentId, data_of: dataOf, position: w.position ?? 0, values: w.values || {} });
    if (k === 'template') Object.assign(body, { fields: w.fields || [], ...(layoutId ? { layout_id: layoutId } : {}) });
    const rid = there?.id || r.id;
    const put = await api('PUT', `/${COLL[k]}/${encodeURIComponent(rid)}`, { body, ifMatch: there?.version ?? null });
    found.set(r.id, { id: rid, version: put.version });
    let published = false;
    if (publish && r.published) {
      const sent = store.lastPublish.get(`${k}:${r.id}`);
      const pub = sent?.html !== undefined ? sent : { html: r.published.html ?? '', css: r.published.css ?? '' };
      const out = await api('POST', `/${COLL[k]}/${encodeURIComponent(rid)}/publish`, { body: pub, ifMatch: put.version });
      found.set(r.id, { id: rid, version: out.version });
      published = true;
      report.warnings.push(...(((out.body?.warnings as string[]) || []).map((x) => `${r.name}: ${x}`)));
    }
    report.records.push({ kind: k, name: r.name, id: rid, created: !there, published });
    return rid;
  };

  await push(local, true, true);
  return report;
}
