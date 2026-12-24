/**
 * Luna Studio's MCP server: lets Claude (Claude Code, Claude Desktop) build
 * and edit sites in a running Luna editor.
 *
 *   Claude ──MCP (stdio)──► this process ──WebSocket (127.0.0.1)──► the editor page (mcpBridge plugin)
 *
 * Every change goes through the GrapesJS and grapesjs-pages APIs in the
 * page, so it shows at once, autosaves like a change by hand and is undone
 * with the editor's undo. Based on grapesjs-mcp 0.1.0.
 *
 * stdout belongs to the MCP protocol: log only to stderr.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebSocketServer, type WebSocket } from 'ws';
import { projectLabel, type McpProject } from '../server/mcpPort';
import { z } from 'zod';

export interface McpOptions {
  /** WebSocket port for the editor (default `GJS_MCP_PORT` or 8765; 0: any free one). */
  port?: number;
  /** When set, the page must connect with `?token=<it>` (default `GJS_MCP_TOKEN`). */
  token?: string;
  /** Allowed page origins; an entry without a port allows any port, `*` any origin (default `GJS_MCP_ORIGINS` or localhost and 127.0.0.1). */
  origins?: string[];
  /** How long to wait for the editor's answer, ms (default `GJS_MCP_TIMEOUT_MS` or 20000). */
  timeoutMs?: number;
  /** When `port` is taken, try this many following ports, the last try being any free port (default 0: fail). */
  tryNext?: number;
  /** The project the server is for: the local site folder or a dashboard's application (in the hints and editor_status). */
  project?: McpProject;
  /** Logger (default: stderr). */
  log?: (...a: unknown[]) => void;
}

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 8765;
const DEFAULT_ORIGINS = ['http://localhost', 'http://127.0.0.1', 'http://[::1]'];

declare const __STUDIO_VERSION__: string;
const VERSION = typeof __STUDIO_VERSION__ === 'string' ? __STUDIO_VERSION__ : '0.0.0';

/** What Claude is told about the editor and how to work in it. */
export const INSTRUCTIONS = `Tools of a running Luna Studio editor (GrapesJS with Luna's plugins). Changes appear in the user's editor at once and autosave; undo works.

Start with editor_status: it says which project (the local site folder or a dashboard's application) this server is for. If it is not connected, give the user its hint (start the studio, choose that project in it, keep the tab open).

A Luna site is pages and components, each a GrapesJS project of its own; the editor shows one at a time (list_records, open_record):
- page: a page with an address (slug, "/" is the home page), a parent page, SEO and menu values. A page is its own layout: it holds its whole design, header and footer included. To make another page of the same design, create it from that page (create_record with from).
- component (a linked component): a part that repeats across pages — a header, a footer, a navigation, a sign-up form. A copy on a page is <div data-gjsp-component="<id>">; edit it once (open_record on the component, or edit the copy in place) and every page shows the change. Make one from an element of a page with save_component, put it on a page with insert_component, turn a copy back into plain elements with detach_component.
There are no layouts, templates or site-wide stylesheet to work with: never create them. Put what repeats in components and keep each page complete on its own.

Working on a page:
1. get_tree / get_page to see what is there; get_selected for what the user points at.
2. add_html (with css) to build sections, update_component / move_component / remove_component to change them, set_page to replace everything. Use semantic HTML with classes and put the rules in css or add_css; avoid inline styles. Responsive rules go in @media queries.
3. For a part that belongs on several pages, build it once on a page, save_component it, then insert_component it on the others (or create those pages from the first one).
4. screenshot (device desktop / tablet / mobile) to look at the result, then fix what is off.
5. publish when the user wants it live (in a local folder it writes body.html and index.html). A component edited after pages were published: publish those pages again.

CSS added with add_html / add_css goes to the open record. A component carries to every page it is on the rules that select its own elements by one class or #id (.site-head, .menu-link); descendant rules (.site-head a), and rules on body, :root or bare tags, stay on the page they were written on. So give every styled element of a component its own class.

Images: use absolute URLs (or data: URIs); there is no upload tool.`;

function originAllowed(origins: string[], origin: string | undefined): boolean {
  if (origins.includes('*')) return true;
  if (!origin) return false;
  let u: URL;
  try {
    u = new URL(origin);
  } catch {
    return false;
  }
  return origins.some((o) => {
    try {
      const x = new URL(o);
      return x.protocol === u.protocol && x.hostname === u.hostname && (!x.port || x.port === u.port);
    } catch {
      return false;
    }
  });
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: NodeJS.Timeout;
}

/** The editor tab on the other end of the WebSocket (one at a time: a newer tab takes over). */
export class Bridge {
  client: WebSocket | null = null;
  hello: Record<string, unknown> | null = null;
  private pending = new Map<string, Pending>();

  constructor(
    private timeoutMs: number,
    private log: (...a: unknown[]) => void,
    private hint: () => string
  ) {}

  get connected(): boolean {
    return !!this.client && this.client.readyState === 1;
  }

  attach(ws: WebSocket): void {
    if (this.client && this.client !== ws) this.client.close(1000, 'replaced by a newer editor tab');
    this.client = ws;
    this.hello = null;
    this.log('editor connected');
    ws.on('message', (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type === 'hello') {
        this.hello = msg.info || null;
        return;
      }
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error));
      else p.resolve(msg.result);
    });
    ws.on('close', () => {
      if (this.client !== ws) return;
      this.client = null;
      this.log('editor disconnected');
      for (const [id, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error('The editor disconnected.'));
        this.pending.delete(id);
      }
    });
    ws.on('error', (e) => this.log('ws error:', e.message));
  }

  call(method: string, params: unknown = {}): Promise<any> {
    if (!this.connected) return Promise.reject(new Error(`The Luna editor is not connected. ${this.hint()}`));
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`The editor did not answer "${method}" within ${this.timeoutMs} ms.`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.client!.send(JSON.stringify({ id, method, params }));
    });
  }
}

export interface Mcp {
  server: McpServer;
  bridge: Bridge;
  /** Resolves to the WebSocket port once it listens (rejects when it cannot, e.g. the port is taken). */
  listening: Promise<number>;
  close(): Promise<void>;
}

const env = process.env;

/** The MCP server and the WebSocket the editor connects to. Connect `server` to a transport. */
export function createMcp(opts: McpOptions = {}): Mcp {
  const port = opts.port ?? Number(env.GJS_MCP_PORT || DEFAULT_PORT);
  const token = opts.token ?? env.GJS_MCP_TOKEN ?? '';
  const origins = opts.origins ?? (env.GJS_MCP_ORIGINS ? env.GJS_MCP_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) : DEFAULT_ORIGINS);
  const timeoutMs = opts.timeoutMs ?? Number(env.GJS_MCP_TIMEOUT_MS || 20000);
  const log = opts.log ?? ((...a: unknown[]) => console.error('[luna-studio-mcp]', ...a));

  let actualPort = port;
  const p = opts.project;
  const hint = () =>
    p?.kind === 'app'
      ? `Start the studio (\`lunastudio start --mcp\`), choose the application "${p.name || p.app}" in its list and keep the tab open; it finds this server (ws://${HOST}:${actualPort}) by the application.`
      : p
        ? `Start the studio of this site (\`npm start\` in its project, or \`lunastudio start ${JSON.stringify(p.site)} --mcp\`), keep "Local folder" chosen and the tab open; it finds this server (ws://${HOST}:${actualPort}) by the site folder.`
        : `Start the studio (\`npm start\` in a lunastudio project, or \`lunastudio start <folder> --mcp${actualPort !== DEFAULT_PORT ? ` --mcp-port ${actualPort}` : ''}\`) and open it in the browser; the editor connects to ws://${HOST}:${actualPort}.`;
  const bridge = new Bridge(timeoutMs, log, hint);

  const http = createServer((_req, res) => {
    res.writeHead(426, { 'Content-Type': 'text/plain' });
    res.end('Luna Studio MCP: WebSocket only\n');
  });
  const wss = new WebSocketServer({
    server: http,
    maxPayload: 64 * 1024 * 1024,
    verifyClient: ({ origin, req }, cb) => {
      if (!originAllowed(origins, origin)) {
        log('rejected origin:', origin);
        return cb(false, 403, 'Origin not allowed');
      }
      if (token && new URL(req.url || '/', 'http://localhost').searchParams.get('token') !== token) return cb(false, 401, 'Bad token');
      cb(true);
    },
  });
  // The http server's errors are handled below; ws only repeats them.
  wss.on('error', () => undefined);
  wss.on('connection', (ws) => bridge.attach(ws));
  const listening = new Promise<number>((resolve, reject) => {
    let p = port;
    let left = Math.max(0, opts.tryNext ?? 0);
    const onListening = () => {
      http.off('error', onError);
      actualPort = (http.address() as AddressInfo).port;
      log(`listening on ws://${HOST}:${actualPort}${actualPort !== port ? ` (${port} is taken)` : ''}`);
      resolve(actualPort);
    };
    const onError = (e: NodeJS.ErrnoException) => {
      http.off('listening', onListening);
      if (e.code === 'EADDRINUSE' && left > 0) {
        left--;
        p = left === 0 ? 0 : p + 1;
        return attempt();
      }
      log(`WebSocket server error: ${e.message}` + (e.code === 'EADDRINUSE' ? ` (port ${p} is taken: set GJS_MCP_PORT, and --mcp-port in the studio)` : ''));
      reject(e);
    };
    const attempt = () => {
      http.once('error', onError);
      http.once('listening', onListening);
      http.listen(p, HOST);
    };
    attempt();
  });
  listening.catch(() => undefined);

  const server = new McpServer({ name: 'luna-studio', version: VERSION }, { instructions: INSTRUCTIONS });

  const text = (v: unknown) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v, null, 2) }] });
  const failure = (e: unknown) => ({ isError: true, content: [{ type: 'text' as const, text: String((e as Error)?.message || e) }] });

  const tool = (name: string, description: string, shape: z.ZodRawShape = {}, method = name) => {
    const hasInput = Object.keys(shape).length > 0;
    const run = async (args: Record<string, unknown>) => {
      try {
        const result = await bridge.call(method, args);
        if (result && typeof result === 'object' && typeof result.imageBase64 === 'string') {
          const { imageBase64, mimeType, ...rest } = result;
          return {
            content: [
              { type: 'image' as const, data: imageBase64, mimeType: mimeType || 'image/png' },
              ...(Object.keys(rest).length ? [{ type: 'text' as const, text: JSON.stringify(rest) }] : []),
            ],
          };
        }
        return text(result ?? { ok: true });
      } catch (e) {
        return failure(e);
      }
    };
    if (hasInput) server.registerTool(name, { description, inputSchema: shape }, (args: any) => run(args));
    else server.registerTool(name, { description }, () => run({}));
  };

  const id = z.string().describe('Component id from get_tree / add_html, "root" for the wrapper, or a CSS selector starting with # or .');
  const position = z.enum(['append', 'prepend', 'before', 'after']).optional().describe('Where to insert relative to the target (default append: the last child)');
  const device = z.enum(['desktop', 'tablet', 'mobile']);

  server.registerTool(
    'editor_status',
    { description: 'Is a Luna editor connected? The open record, the site, the selection, the device. Call this first.' },
    async () => {
      const mcp = { port: actualPort, url: `ws://${HOST}:${actualPort}`, ...(p ? { project: projectLabel(p) } : {}) };
      if (!bridge.connected) return text({ connected: false, mcp, hint: hint() });
      try {
        return text({ connected: true, mcp, page: bridge.hello, ...(await bridge.call('info')) });
      } catch (e) {
        return failure(e);
      }
    }
  );

  // The site's records (grapesjs-pages).
  tool('list_records', 'List the pages and the linked components (id, kind, name, slug, parent, status); marks the open one.');
  tool('open_record', 'Open a page or a component in the editor. The other tools work on the open record.', {
    id: z.string().describe('Record id from list_records'),
  });
  tool('create_record', 'Create a page and open it: empty, or as a copy of another page (its design, components and styles) with from. Optionally fill it with HTML and CSS at once.', {
    name: z.string(),
    slug: z.string().optional().describe('The address: "/" or "/about" or "/blog/post" (default: from the name)'),
    parentId: z.string().nullable().optional().describe('Parent page id'),
    from: z.string().optional().describe('A page id: the new page starts as a copy of it'),
    html: z.string().optional().describe('The content (replaces what the copy had)'),
    css: z.string().optional(),
  });
  tool('update_record', 'Change a page\'s header: name, address, parent, SEO and menu values (a component: its name).', {
    id: z.string(),
    name: z.string().optional(),
    slug: z.string().optional(),
    parentId: z.string().nullable().optional(),
    values: z
      .record(z.unknown())
      .optional()
      .describe('e.g. {"seo.title": "…", "seo.description": "…", "in_menu": true}; null deletes a key'),
  });
  tool('save_component', 'Turn an element of the open page into a linked component (with its styles); the element becomes a copy of it. Answers the component.', {
    id,
    name: z.string().describe('The component\'s name, e.g. "Header"'),
  });
  tool('insert_component', 'Put a copy of a linked component on the open page.', {
    componentId: z.string().describe('Component id from list_records'),
    target: id.optional().describe('Where (default: the page itself)'),
    position,
  });
  tool('detach_component', 'Turn a copy of a component on the open page into plain elements that no longer follow the component.', { id });
  tool('publish', 'Publish a record (default: the open one); the open record stays open. In a local folder this writes its body.html, style.css and index.html.', {
    id: z.string().optional(),
  });

  // The open record's content (GrapesJS).
  tool('get_page', 'The open record as HTML and CSS (editor.getHtml() / getCss()).');
  tool('get_tree', 'The component tree (ids, types, tags, classes, attributes, text). Use the ids to edit components.', {
    root: id.optional(),
    depth: z.number().int().min(0).max(12).optional().describe('Max depth, default 4'),
  });
  tool('add_html', 'Insert HTML (optionally with CSS) into the open record. Returns the ids of the new components.', {
    target: id.optional().describe('Default "root"'),
    html: z.string().describe('HTML to insert: semantic markup with classes'),
    css: z.string().optional().describe('CSS rules that go with it'),
    position,
  });
  tool('update_component', 'Change a component: attributes, inline style, classes, tag name or its content (HTML).', {
    id,
    attributes: z.record(z.string()).optional(),
    removeAttributes: z.array(z.string()).optional(),
    style: z.record(z.string()).optional().describe('CSS properties, e.g. {"background-color":"#fff"}; prefer classes and add_css'),
    addClasses: z.array(z.string()).optional(),
    removeClasses: z.array(z.string()).optional(),
    tagName: z.string().optional(),
    content: z.string().optional().describe("Replaces the component's children with this HTML or text"),
  });
  tool('remove_component', 'Delete a component.', { id });
  tool('move_component', 'Move a component into another one.', {
    id,
    target: id,
    index: z.number().int().min(0).optional().describe('Child index in the target (default: the end)'),
  });
  tool('set_page', "Replace the open record's whole content. Without css the CSS stays. Undoable.", {
    html: z.string(),
    css: z.string().optional(),
  });
  tool('add_css', 'Add CSS rules to the open record (media queries, pseudo-classes, keyframes, custom properties).', { css: z.string() });
  tool('select_component', 'Select a component in the editor, for the user to see.', { id });
  tool('get_selected', 'The component(s) the user has selected in the editor.');
  tool('list_blocks', "The blocks of the editor's block manager.");
  tool('add_block', 'Insert a block from the block manager.', { blockId: z.string(), target: id.optional(), position });
  tool('set_device', 'Switch the canvas to desktop, tablet (768px) or mobile (375px).', { device });
  tool('get_project_data', "The open record's GrapesJS project JSON (can be large).");
  tool('load_project_data', 'Load a GrapesJS project JSON into the open record (replaces its content).', { data: z.record(z.any()) });
  tool('undo', 'Undo the last change of the open record (its own history; switching records keeps each history).');
  tool('redo', 'Redo the last undone change.');
  tool('screenshot', 'A picture of the canvas, to check the result. JPEG by default.', {
    device: device.optional().describe('Switch to this device first (it stays switched)'),
    target: id.optional().describe('Only this component (default: the whole page)'),
    maxHeight: z.number().int().min(200).max(20000).optional().describe('Crop the page at this height, px (default 4000)'),
    format: z.enum(['jpeg', 'png']).optional(),
  });

  return {
    server,
    bridge,
    listening,
    close: async () => {
      await server.close().catch(() => undefined);
      for (const c of wss.clients) c.terminate();
      await new Promise<void>((r) => wss.close(() => r()));
      if (http.listening) await new Promise<void>((r) => http.close(() => r()));
    },
  };
}
