import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { clearMcpRun, DEFAULT_MCP_PORT, sitePort, writeMcpRun } from '../server/mcpPort';
import { createMcp, type McpOptions } from './index';

export interface ServeOptions extends Omit<McpOptions, 'site'> {
  /**
   * The site folder this server is for. Without a fixed `port` it listens
   * on the site's own port (or the next free one) and writes it to
   * `<site>/.studio/mcp.json`, where the studio finds it.
   */
  site?: string | null;
}

/**
 * Runs the MCP server on stdio until the client goes away (`lunastudio mcp`,
 * `luna-studio-mcp`). Nothing but the protocol goes to stdout.
 */
export async function serveMcp(opts: ServeOptions = {}): Promise<void> {
  const { site, ...rest } = opts;
  const fixed = rest.port ?? (process.env.GJS_MCP_PORT ? Number(process.env.GJS_MCP_PORT) : undefined);
  const mcp = createMcp({
    ...rest,
    port: fixed ?? (site ? sitePort(site) : DEFAULT_MCP_PORT),
    // A site's own port may be taken (a second chat on it): the next free one, the studio follows.
    tryNext: site ? (rest.tryNext ?? 20) : rest.tryNext,
    site: site ?? undefined,
  });
  // A taken port is logged; the MCP side still answers (editor_status says how to fix it).
  const port = await mcp.listening.catch(() => 0);
  if (site && port) {
    try {
      writeMcpRun(site, { port, token: rest.token ?? process.env.GJS_MCP_TOKEN ?? '', pid: process.pid });
    } catch (e) {
      process.stderr.write(`[luna-studio-mcp] cannot write ${site}/.studio/mcp.json: ${(e as Error).message}\n`);
    }
  }
  await mcp.server.connect(new StdioServerTransport());
  process.stderr.write(`[luna-studio-mcp] ready on stdio${site ? ` for ${site}` : ''}\n`);
  if (site) process.on('exit', () => clearMcpRun(site));
  const stop = () => void mcp.close().finally(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.stdin.on('end', stop);
}
