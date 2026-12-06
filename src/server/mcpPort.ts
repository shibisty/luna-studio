/**
 * Claude's MCP port of a site folder, so that several projects (each with
 * its own Claude chat) run side by side without configuring anything:
 *
 * - every site folder has its own port, worked out from its path
 *   (20000–29999), the same in `lunastudio mcp` and `lunastudio start`;
 * - the MCP server takes the next free port when that one is taken (a
 *   second chat on the same project, another program) and writes the port
 *   it listens on to `<site>/.studio/mcp.json`;
 * - the studio hands the editor what that file says (GET /studio/api/mcp),
 *   and the editor follows it: the newest chat of a project gets the editor.
 *
 * The file lists every running server of the site (`{servers: [...]}`,
 * oldest first), so the studio can show all the open ports.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The port without a site folder (and before 0.5). */
export const DEFAULT_MCP_PORT = 8765;
export const SITE_PORT_BASE = 20000;
export const SITE_PORT_SPAN = 10000;

/** The MCP port of a site folder: the same for the same folder, different for different ones. */
export function sitePort(site: string): number {
  let key = path.resolve(site).replace(/[\\/]+$/, '');
  if (process.platform === 'win32') key = key.toLowerCase();
  let h = 0x811c9dc5; // FNV-1a
  for (const ch of key) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return SITE_PORT_BASE + (h % SITE_PORT_SPAN);
}

export interface McpRun {
  port: number;
  token: string;
  pid: number;
  /** When it started listening, ms. */
  started?: number;
}

export const mcpRunFile = (site: string): string => path.join(site, '.studio', 'mcp.json');

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function valid(r: any): r is McpRun {
  return !!r && Number.isInteger(r.port) && r.port > 0 && Number.isInteger(r.pid);
}

/** Every entry of the file, dead or alive (an older file held one server). */
function readFile(site: string): McpRun[] {
  try {
    const j = JSON.parse(readFileSync(mcpRunFile(site), 'utf8'));
    const list: unknown[] = Array.isArray(j?.servers) ? j.servers : [j];
    return list.filter(valid).map((r) => ({ port: r.port, token: typeof r.token === 'string' ? r.token : '', pid: r.pid, ...(typeof r.started === 'number' ? { started: r.started } : {}) }));
  } catch {
    return [];
  }
}

function writeFile(site: string, runs: McpRun[]): void {
  if (!runs.length) return void rmSync(mcpRunFile(site), { force: true });
  mkdirSync(path.dirname(mcpRunFile(site)), { recursive: true });
  writeFileSync(mcpRunFile(site), JSON.stringify({ servers: runs }, null, 2) + '\n');
}

/** The MCP servers running for this site now, oldest first. */
export function readMcpRuns(site: string): McpRun[] {
  return readFile(site).filter((r) => alive(r.pid));
}

/** The newest MCP server running for this site (the one the editor uses), or null. */
export function readMcpRun(site: string): McpRun | null {
  const runs = readMcpRuns(site);
  return runs.length ? runs[runs.length - 1] : null;
}

/** Adds this server to the site's list (dropping the ones that are gone). */
export function writeMcpRun(site: string, run: McpRun): void {
  const runs = readFile(site).filter((r) => r.pid !== run.pid && alive(r.pid));
  writeFile(site, [...runs, { started: Date.now(), ...run }]);
}

/** Takes this process's server off the list (the others stay). */
export function clearMcpRun(site: string, pid: number = process.pid): void {
  try {
    const all = readFile(site);
    if (!all.some((r) => r.pid === pid)) return;
    writeFile(site, all.filter((r) => r.pid !== pid && alive(r.pid)));
  } catch {
    /* none */
  }
}
