/**
 * Claude's MCP ports: one per project of the studio, so that several
 * projects, each with its own Claude chat, run side by side without
 * configuring anything. A project is the local site folder or an
 * application of a Luna dashboard.
 *
 * - every project has its own port (20000–29999), worked out from the site
 *   folder's path or from the dashboard's address and the application's id;
 * - `lunastudio mcp` (`--app <name or id>` for an application) listens on
 *   it, or on the next free port when it is taken (a second chat on the same
 *   project, another program), and registers itself in
 *   `~/.luna-studio/mcp/<pid>.json` (LUNA_STUDIO_MCP_DIR);
 * - the studio hands the editor the newest server of the project the editor
 *   shows (GET /studio/api/mcp), prints the open ones and shows them in the
 *   editor.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The port without a project (and before 0.5). */
export const DEFAULT_MCP_PORT = 8765;
export const SITE_PORT_BASE = 20000;
export const SITE_PORT_SPAN = 10000;

export type McpProject =
  | { kind: 'site'; site: string }
  /** `app` is the application's id, or what was given (a name) when the dashboard could not be asked. */
  | { kind: 'app'; url?: string; app: string; name?: string };

function hashPort(key: string): number {
  let h = 0x811c9dc5; // FNV-1a
  for (const ch of key) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return SITE_PORT_BASE + (h % SITE_PORT_SPAN);
}

const sitePath = (site: string): string => {
  const p = path.resolve(site).replace(/[\\/]+$/, '');
  return process.platform === 'win32' ? p.toLowerCase() : p;
};
const dashboardKey = (url?: string): string => String(url || '').replace(/\/+$/, '').toLowerCase();

/** The MCP port of a site folder: the same for the same folder, different for different ones. */
export function sitePort(site: string): number {
  return hashPort(sitePath(site));
}

/** The MCP port of a dashboard's application. */
export function appPort(url: string | undefined, app: string): number {
  return hashPort(`app:${dashboardKey(url)}#${app}`);
}

export function projectPort(p: McpProject): number {
  return p.kind === 'site' ? sitePort(p.site) : appPort(p.url, p.app);
}

/** "local folder C:\…\site", "GMV · dashboard.example.com". */
export function projectLabel(p: McpProject): string {
  if (p.kind === 'site') return `local folder ${p.site}`;
  const host = p.url ? ` · ${p.url.replace(/^https?:\/\//, '')}` : '';
  return `${p.name || p.app}${host}`;
}

/** Is a server of `a` one for the project `b`? An application matches by id or, when the server only knew a name, by name. */
export function sameProject(a: McpProject | undefined, b: McpProject): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === 'site') return sitePath(a.site) === sitePath((b as typeof a).site);
  const x = b as Extract<McpProject, { kind: 'app' }>;
  if (a.url && x.url && dashboardKey(a.url) !== dashboardKey(x.url)) return false;
  if (a.app === x.app) return true;
  // A server started with a name the dashboard could not resolve: match the names.
  const names = (q: typeof a) => [q.app, q.name].filter(Boolean).map((v) => v!.toLowerCase());
  const an = names(a);
  return names(x).some((v) => an.includes(v));
}

export interface McpRun {
  port: number;
  token: string;
  pid: number;
  /** When it started listening, ms. */
  started: number;
  /** The project it works on (none: the old single server). */
  project?: McpProject;
}

/** Where the running servers register: `~/.luna-studio/mcp` (LUNA_STUDIO_MCP_DIR). */
export const mcpDir = (): string => process.env.LUNA_STUDIO_MCP_DIR || path.join(os.homedir(), '.luna-studio', 'mcp');

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Every MCP server running now, oldest first (the files of the gone ones are removed). */
export function listMcpRuns(): McpRun[] {
  let names: string[];
  try {
    names = readdirSync(mcpDir()).filter((n) => /^\d+\.json$/.test(n));
  } catch {
    return [];
  }
  const runs: McpRun[] = [];
  for (const n of names) {
    const file = path.join(mcpDir(), n);
    try {
      const r = JSON.parse(readFileSync(file, 'utf8'));
      if (!r || !Number.isInteger(r.port) || r.port <= 0 || !Number.isInteger(r.pid)) continue;
      if (!alive(r.pid)) {
        rmSync(file, { force: true });
        continue;
      }
      runs.push({ port: r.port, token: typeof r.token === 'string' ? r.token : '', pid: r.pid, started: Number(r.started) || 0, ...(r.project ? { project: r.project } : {}) });
    } catch {
      /* being written, or not ours */
    }
  }
  return runs.sort((a, b) => a.started - b.started || a.pid - b.pid);
}

/** The servers of one project, oldest first. */
export function projectRuns(p: McpProject): McpRun[] {
  return listMcpRuns().filter((r) => sameProject(r.project, p));
}

/** Registers this server (one file per process: no two servers write the same file). */
export function registerMcpRun(run: Omit<McpRun, 'started'> & { started?: number }): void {
  mkdirSync(mcpDir(), { recursive: true });
  writeFileSync(path.join(mcpDir(), `${run.pid}.json`), JSON.stringify({ started: Date.now(), ...run }, null, 2) + '\n');
}

export function unregisterMcpRun(pid: number = process.pid): void {
  rmSync(path.join(mcpDir(), `${pid}.json`), { force: true });
}
