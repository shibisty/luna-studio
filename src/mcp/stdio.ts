import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { DEFAULT_MCP_PORT, projectLabel, projectPort, registerMcpRun, unregisterMcpRun, type McpProject } from '../server/mcpPort';
import { createMcp, type McpOptions } from './index';

export interface ServeOptions extends Omit<McpOptions, 'project'> {
  /**
   * The project this server is for: the local site folder or a dashboard's
   * application. Without a fixed `port` it listens on the project's own port
   * (or the next free one) and registers in ~/.luna-studio/mcp, where the
   * studio finds it.
   */
  project?: McpProject | null;
}

/**
 * Runs the MCP server on stdio until the client goes away (`lunastudio mcp`,
 * `luna-studio-mcp`). Nothing but the protocol goes to stdout.
 */
export async function serveMcp(opts: ServeOptions = {}): Promise<void> {
  const { project, ...rest } = opts;
  const fixed = rest.port ?? (process.env.GJS_MCP_PORT ? Number(process.env.GJS_MCP_PORT) : undefined);
  const mcp = createMcp({
    ...rest,
    port: fixed ?? (project ? projectPort(project) : DEFAULT_MCP_PORT),
    // A project's own port may be taken (a second chat on it): the next free one, the studio follows.
    tryNext: project ? (rest.tryNext ?? 20) : rest.tryNext,
    project: project ?? undefined,
  });
  // A taken port is logged; the MCP side still answers (editor_status says how to fix it).
  const port = await mcp.listening.catch(() => 0);
  if (project && port) {
    try {
      registerMcpRun({ port, token: rest.token ?? process.env.GJS_MCP_TOKEN ?? '', pid: process.pid, project });
    } catch (e) {
      process.stderr.write(`[luna-studio-mcp] cannot register the server: ${(e as Error).message}\n`);
    }
  }
  await mcp.server.connect(new StdioServerTransport());
  process.stderr.write(`[luna-studio-mcp] ready on stdio${project ? ` for ${projectLabel(project)}` : ''}\n`);
  if (project) process.on('exit', () => unregisterMcpRun());
  const stop = () => void mcp.close().finally(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.stdin.on('end', stop);
}
