import path from 'node:path';
import type { Plugin } from 'vite';
import { importProject, packProject, projectInfo } from './projectArchive';
import { projectToApp } from './projectToApp';
import { siteFolder } from './project';
import { fail, HttpError, json, pathOf, queryOf, readBody, readJson, type Next, type Req, type Res } from './http';
import { editorApi, previewHtml } from './localApi';
import { publishToDashboard, readDashboardLink, restoreDashboardLink, writeDashboardLink } from './dashboardPublish';
import { buildGhPagesZip } from './ghPagesExport';
import { exportReactZip } from '../export/react';
import { exportVueZip } from '../export/vue';
import { exportAngularZip } from '../export/angular';
import { exportSvelteZip } from '../export/svelte';
import { exportDesktopZip } from '../export/desktop';
import { ContentStore, contentApi } from './contentStore';
import { FormsStore, formsApi } from './formsStore';
import { normalizeDashboard, Remote } from './remote';
import { SiteStore } from './siteStore';
import { DEFAULT_MCP_PORT, listMcpRuns, projectLabel, projectPort, projectRuns, sameProject, type McpProject } from './mcpPort';

declare const __STUDIO_VERSION__: string;
const STUDIO_VERSION = typeof __STUDIO_VERSION__ === 'string' ? __STUDIO_VERSION__ : '0.0.0';

export interface StudioOptions {
  /** The site's folder (created when missing). */
  dir: string;
  /** The dashboard offered for signing in, and the fonts catalogues' source. */
  dashboard?: string;
  /** Where the sign-in tokens are kept (default `~/.luna-studio/credentials.json`). */
  credentials?: string;
  /** `fetch` for the calls to the dashboard (tests). */
  fetch?: typeof fetch;
  /** Debounce of folder writes, ms. */
  saveDelay?: number;
  /**
   * Connect the editor to Luna Studio's MCP server (`lunastudio mcp`):
   * `true` for each project's own port (the site folder's, each
   * application's: see mcpPort.ts), or a fixed port, and the server's token
   * (GJS_MCP_TOKEN) if it has one.
   */
  mcp?: boolean | { port?: number; token?: string } | null;
}

const asProject = (p: McpProject | string | null | undefined): McpProject | null => (typeof p === 'string' ? { kind: 'site', site: p } : p || null);
const fixedPort = (o: StudioOptions['mcp']): number => (o && o !== true && o.port) || Number(process.env.GJS_MCP_PORT) || 0;

/**
 * The editor's MCP settings for the page, or null: a fixed port (the
 * option, GJS_MCP_PORT), else the project's own port (a site folder given
 * as a string, or an application), else 8765.
 */
export function mcpConfig(o: StudioOptions['mcp'], project?: McpProject | string | null): { url: string; token: string } | null {
  if (!o) return null;
  const c = o === true ? {} : o;
  const p = asProject(project);
  const port = fixedPort(o) || (p ? projectPort(p) : DEFAULT_MCP_PORT);
  return { url: `ws://127.0.0.1:${port}`, token: c.token ?? process.env.GJS_MCP_TOKEN ?? '' };
}

/** The MCP server to connect to now: the newest one running for the project, else mcpConfig's. */
export function currentMcp(o: StudioOptions['mcp'], project: McpProject | string): { url: string; token: string } | null {
  const base = mcpConfig(o, project);
  if (!base) return null;
  const runs = projectRuns(asProject(project)!);
  const run = runs[runs.length - 1];
  return run ? { url: `ws://127.0.0.1:${run.port}`, token: run.token || base.token } : base;
}

export interface McpServerInfo {
  port: number;
  pid: number;
  url: string;
  started: number | null;
  /** "local folder …", "GMV · dashboard…". */
  project: string;
  /** A server of the given project. */
  mine: boolean;
}

/** Every running MCP server (all projects), oldest first; `mine` marks the given project's. */
export function mcpServers(o: StudioOptions['mcp'], project?: McpProject | string | null): McpServerInfo[] {
  if (!o) return [];
  const p = asProject(project);
  return listMcpRuns().map((r) => ({
    port: r.port,
    pid: r.pid,
    url: `ws://127.0.0.1:${r.port}`,
    started: r.started || null,
    project: r.project ? projectLabel(r.project) : '',
    mine: !!p && sameProject(r.project, p),
  }));
}

export const DEFAULT_DASHBOARD = 'https://dashboard.shibisty.com';

/** Requests that change something must carry it: a page on another site cannot add it without a CORS preflight, which is never answered. */
export const STUDIO_HEADER = 'x-luna-studio';

const LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

export interface Studio {
  store: SiteStore;
  forms: FormsStore;
  content: ContentStore;
  remote: Remote;
  /** Connect-style middleware for everything under `/studio/`. */
  handle(req: Req, res: Res, next: Next): void;
  ready: Promise<void>;
}

export function createStudio(opts: StudioOptions): Studio {
  // A project's folder means its site folder (a dev server, a script or the CLI given the project).
  const dir = siteFolder(opts.dir);
  const store = new SiteStore(dir, { saveDelay: opts.saveDelay });
  const forms = new FormsStore(dir);
  const content = new ContentStore(dir);
  const remote = new Remote(opts.credentials, opts.fetch);
  const dashboard = opts.dashboard ? normalizeDashboard(opts.dashboard) : DEFAULT_DASHBOARD;
  const doFetch = opts.fetch || globalThis.fetch.bind(globalThis);
  const ready = store.load();

  const origin = (req: Req): string => `http://${req.headers.host}`;

  const route = async (req: Req, res: Res, p: string): Promise<void> => {
    await ready;
    const method = (req.method || 'GET').toUpperCase();
    if (!LOCAL_HOSTS.test(String(req.headers.host || ''))) throw new HttpError(403, 'Open the studio at localhost.');
    if (method !== 'GET' && method !== 'HEAD' && req.headers[STUDIO_HEADER] !== '1') throw new HttpError(403, 'Missing the X-Luna-Studio header.');
    let m: RegExpMatchArray | null;

    if (p === '/studio/api/state' && method === 'GET') {
      const accounts = (await remote.accounts()).map((a) => ({ url: a.url, developer: a.developer, expires_at: a.expires_at ?? null }));
      const cur = await remote.account();
      return json(res, 200, {
        dir: store.dir,
        site: store.records.get('site')?.name || '',
        edited: store.edited,
        dashboard,
        accounts,
        current: cur?.url || null,
        mcp: currentMcp(opts.mcp, store.dir),
        mcpServers: mcpServers(opts.mcp, store.dir),
        mcpPort: opts.mcp ? Number(mcpConfig(opts.mcp, store.dir)!.url.split(':').pop()) : null,
      });
    }
    // The editor asks before every (re)connect: the newest MCP server of this site.
    // The editor asks before every (re)connect: the newest MCP server of the project it shows
    // (?app=<id>&name=<name> for an application, nothing for the site folder), and all the open ones.
    if (p === '/studio/api/mcp' && method === 'GET') {
      const q = queryOf(req);
      const app = q.get('app');
      const project: McpProject = app ? { kind: 'app', url: (await remote.account())?.url, app, name: q.get('name') || undefined } : { kind: 'site', site: store.dir };
      const base = mcpConfig(opts.mcp, project);
      return json(res, 200, {
        mcp: currentMcp(opts.mcp, project),
        port: base ? Number(base.url.split(':').pop()) : null,
        project: projectLabel(project),
        servers: mcpServers(opts.mcp, project),
      });
    }
    if (p === '/studio/api/sign-in' && method === 'POST') {
      const b = (await readJson(req)) || {};
      const location = await remote.begin(b.url || dashboard, origin(req), typeof b.back === 'string' && b.back.startsWith('/') ? b.back : '/');
      return json(res, 200, { location });
    }
    if (p === '/studio/auth/callback' && method === 'GET') {
      try {
        const back = await remote.finish(queryOf(req));
        res.statusCode = 302;
        res.setHeader('Location', back);
        return void res.end();
      } catch (e) {
        res.statusCode = (e as HttpError).status || 500;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        const msg = String((e as Error).message).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
        return void res.end(`<!doctype html><meta charset="utf-8"><title>Luna Studio</title><p>${msg}</p><p><a href="/">Back to the studio</a></p>`);
      }
    }
    if (p === '/studio/api/sign-out' && method === 'POST') {
      const b = (await readJson(req)) || {};
      await remote.signOut(b.url);
      return json(res, 204);
    }
    if (p === '/studio/api/use' && method === 'POST') {
      const b = (await readJson(req)) || {};
      await remote.use(normalizeDashboard(b.url));
      return json(res, 204);
    }
    if (p === '/studio/api/apps' && method === 'GET') {
      const body = await remote.call<{ items?: Array<{ id: string; name: string }> }>('/studio/v1/apps');
      // Each application's own MCP port, and how many Claude chats are open on it.
      if (opts.mcp && Array.isArray(body.items)) {
        const url = (await remote.account())?.url;
        const runs = listMcpRuns();
        body.items = body.items.map((a) => {
          const pr: McpProject = { kind: 'app', url, app: a.id, name: a.name };
          return { ...a, mcp: { port: Number(mcpConfig(opts.mcp, pr)!.url.split(':').pop()), open: runs.filter((r) => sameProject(r.project, pr)).length } };
        });
      }
      return json(res, 200, body);
    }
    if (p === '/studio/api/me' && method === 'GET') return json(res, 200, await remote.call('/studio/v1/me'));
    // The application of the signed-in dashboard this folder publishes to (asked after a local publish).
    if (p === '/studio/api/dashboard' && method === 'GET') {
      const cur = await remote.account();
      const link = readDashboardLink(store.dir);
      return json(res, 200, { current: cur?.url || null, link: link && cur && link.url === cur.url ? link : null });
    }
    if (p === '/studio/api/dashboard/publish' && method === 'POST') {
      const b = (await readJson(req)) || {};
      const cur = await remote.account();
      if (!cur) throw new HttpError(401, 'Sign in to a Luna dashboard first.');
      const kinds = ['site', 'layout', 'template', 'page', 'component'];
      if (!kinds.includes(b.kind) || typeof b.id !== 'string' || !b.id) throw new HttpError(400, 'Send the record: kind and id.');
      if (typeof b.app !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(b.app)) throw new HttpError(400, 'Choose the application.');
      const old = readDashboardLink(store.dir);
      const name = typeof b.name === 'string' && b.name ? b.name : b.app;
      writeDashboardLink(store.dir, { url: cur.url, app: b.app, name, ...(old && old.url === cur.url && old.app === b.app && old.settings ? { settings: old.settings, ...(old.icons ? { icons: old.icons } : {}) } : {}) });
      try {
        return json(res, 200, await publishToDashboard(store, remote, b.app, b.kind, b.kind === 'site' ? 'site' : b.id, content));
      } catch (e) {
        // Nothing went there: the folder still publishes where it did before (or nowhere).
        restoreDashboardLink(store.dir, old);
        throw e;
      }
    }
    // A project archive into an application, after the editor imported its designs there:
    // its storage, forms, and publishing what was published (src/server/projectToApp.ts).
    if (p === '/studio/api/app-import' && method === 'POST') {
      const app = new URLSearchParams((req.url || '').split('?')[1] || '').get('app') || '';
      if (!/^[a-z0-9-]{1,64}$/i.test(app)) throw new HttpError(400, 'Choose the application.');
      if (!(await remote.account())) throw new HttpError(401, 'Sign in to a Luna dashboard first.');
      const bytes = new Uint8Array(await readBody(req, 256 * 1024 * 1024));
      if (!projectInfo(bytes)) throw new HttpError(422, 'Not a project archive (Export → Site archive of a studio).');
      return json(res, 200, await projectToApp(remote, app, bytes));
    }
    if (p === '/studio/api/export.zip' && method === 'GET') {
      await store.flush();
      const name = (store.records.get('site')?.name || 'site').replace(/[^\w.-]+/g, '-') || 'site';
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${name}.zip"`);
      res.setHeader('Cache-Control', 'no-store');
      // The whole folder: designs, content, forms, records, files (src/server/projectArchive.ts).
      let bytes: Uint8Array;
      try {
        bytes = await packProject(store, `luna-studio ${STUDIO_VERSION}`);
      } catch (e) {
        throw new HttpError(413, (e as Error).message);
      }
      return void res.end(Buffer.from(bytes));
    }
    if (p === '/studio/api/export-pages.zip' && method === 'GET') {
      await store.flush();
      const name = (store.records.get('site')?.name || 'site').replace(/[^\w.-]+/g, '-') || 'site';
      const domain = queryOf(req).get('domain') || undefined;
      let bytes: Uint8Array;
      try {
        bytes = await buildGhPagesZip(store, { domain });
      } catch (e) {
        throw new HttpError(409, (e as Error).message);
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${name}-pages.zip"`);
      res.setHeader('Cache-Control', 'no-store');
      return void res.end(Buffer.from(bytes));
    }
    const appExport = /^\/studio\/api\/export-(react|vue|angular|svelte|desktop)\.zip$/.exec(p);
    if (appExport && method === 'GET') {
      // The published pages as an app project (src/export/<react|vue|angular|svelte>, desktop: Electron around React): SSR, a server for Node or Deno,
      // the content through it, tests; optionally a PWA.
      await store.flush();
      const q = queryOf(req);
      const target = appExport[1] as 'react' | 'vue' | 'angular' | 'svelte' | 'desktop';
      const zipOf = { react: exportReactZip, vue: exportVueZip, angular: exportAngularZip, svelte: exportSvelteZip, desktop: exportDesktopZip }[target];
      const desktop = target !== 'desktop' && q.get('desktop') === '1';
      let out: { zip: Uint8Array; name: string; report: string[] };
      try {
        out = await zipOf(store, {
          name: q.get('name') || undefined,
          pwa: q.get('pwa') === '1',
          desktop,
          pagesUrl: q.get('pagesUrl') || undefined,
          key: q.get('key') || undefined,
          studioVersion: STUDIO_VERSION,
        });
      } catch (e) {
        throw new HttpError(409, (e as Error).message);
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${out.name}-${target}${desktop ? '-desktop' : ''}.zip"`);
      res.setHeader('Cache-Control', 'no-store');
      // The notes (what was left out) for the status line, as JSON in a header (URI-encoded).
      res.setHeader('X-Luna-Export-Report', encodeURIComponent(JSON.stringify(out.report)));
      return void res.end(Buffer.from(out.zip));
    }
    if (p === '/studio/api/import' && method === 'POST') {
      // A site archive replaces the folder's designs; a project archive (Export → Site archive of
      // a studio) its content, forms and records too, and brings its files.
      const bytes = new Uint8Array(await readBody(req, 256 * 1024 * 1024));
      let r;
      try {
        r = await importProject(store, bytes);
      } catch (e) {
        throw new HttpError(422, (e as Error).message);
      }
      if (r.project) {
        await content.reload();
        await forms.reload();
      }
      return json(res, 200, r);
    }
    if (p === '/studio/api/reload' && method === 'POST') {
      await store.flush();
      await store.load();
      await content.reload();
      await forms.reload();
      return json(res, 200, { edited: store.edited });
    }
    if ((m = p.match(/^\/studio\/preview\/([^/]+)$/)) && method === 'GET') {
      const out = previewHtml(store, decodeURIComponent(m[1]));
      res.statusCode = out.status;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      // The page's own scripts run in an opaque origin, away from the studio's API.
      res.setHeader('Content-Security-Policy', 'sandbox allow-scripts allow-popups allow-forms');
      res.setHeader('Cache-Control', 'no-store');
      return void res.end(out.html);
    }
    if (p.startsWith('/studio/local/editor/') || p === '/studio/local/editor') return editorApi(store, req, res, p.slice('/studio/local/editor'.length) || '/');
    if (p.startsWith('/studio/local/content/')) return contentApi(content, req, res, p.slice('/studio/local/content'.length));
    if (p === '/studio/local/forms' || p.startsWith('/studio/local/forms/')) return formsApi(forms, req, res, p.slice('/studio/local/forms'.length) || '/');
    if ((m = p.match(/^\/studio\/remote\/([^/]+)\/(pages|files|forms)(\/.*)?$/))) {
      return remote.proxy(req, res, decodeURIComponent(m[1]), m[2] as 'pages' | 'files' | 'forms', m[3] || '', (req.url || '').split('?')[1] || '');
    }
    // The fonts catalogues (grapesjs-fonts): the dashboard's public proxy.
    if ((m = p.match(/^\/studio\/fonts\/(.+)$/)) && method === 'GET') {
      const src = (await remote.account())?.url || dashboard;
      const q = (req.url || '').split('?')[1];
      let r: Response;
      try {
        r = await doFetch(`${src}/editor/fonts/${m[1]}${q ? `?${q}` : ''}`, { headers: { Accept: 'application/json' } });
      } catch {
        // The dashboard is not reachable: the fonts panel shows its own error.
        throw new HttpError(502, `The font catalogues come through ${src}, which does not answer.`);
      }
      res.statusCode = r.status;
      res.setHeader('Content-Type', r.headers.get('content-type') || 'application/json');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return void res.end(Buffer.from(await r.arrayBuffer()));
    }
    throw new HttpError(404, 'Not found.');
  };

  return {
    store,
    forms,
    content,
    remote,
    ready,
    handle(req, res, next) {
      const p = pathOf(req);
      if (!p.startsWith('/studio/')) return next();
      route(req, res, p).catch((e) => {
        if (res.headersSent) {
          console.error('[luna-studio]', e);
          res.end();
        } else fail(res, e);
      });
    },
  };
}

/** The studio's API as a Vite plugin (dev server and preview server). */
export function studioPlugin(opts: StudioOptions & { studio?: Studio }): Plugin {
  let studio: Studio | null = opts.studio || null;
  const get = () => (studio ||= createStudio(opts));
  return {
    name: 'luna-studio',
    configureServer(server) {
      server.middlewares.use((req, res, next) => get().handle(req, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => get().handle(req, res, next));
    },
  };
}
