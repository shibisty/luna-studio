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
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SCHEMA_VOCAB } from 'grapesjs-site-pages/archive';
import { WebSocketServer, type WebSocket } from 'ws';
import { projectLabel, type McpProject } from '../server/mcpPort';
import { allowedFile, fileMarkup, filesClient } from '../server/upload';
import type { Remote } from '../server/remote';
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
  /** Folders `upload_file` may take files from (default: none). */
  fileRoots?: string[];
  /** The dashboard client for files (tests). */
  remote?: () => Remote;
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
- page: a page with an address (slug, "/" is the home page), a parent page, SEO and menu values. A page holds its whole design, header and footer included.
- component (a linked component): a part that repeats across pages — a header, a footer, a navigation, a sign-up form. A copy on a page is <div data-gjsp-component="<id>">; edit it once (open_record on the component, or edit the copy in place) and every page shows the change. Make one from an element of a page with save_component, put it on a page with insert_component, turn a copy back into plain elements with detach_component.
- data record: a page (dataOf) that shows another page's design with its own data and its own address.

Decide first how pages relate:
- Same design, different content (articles, products, services, team members, cases, docs — two or more such pages, or a list that will grow): ONE page with the design, a template of its fields, and a data record per item. Never copy the page for each item, and never write an item's text into the design.
- Same header, footer or block, otherwise different pages: linked components.
- A one-off page of its own (create_record; from = a copy to start a different page from).

Templates and data (the Storage panel). A template is a group of fields (title, price, cover, a repeater of specs…), not a design:
1. list_templates; save_template with a name and fields. Take the fields from what differs between the items. Types: text, textarea, wysiwyg (long formatted text), number, date, image, gallery, file, link, page_link, select, true_false, group, repeater (a list of rows with fields)…
2. Build one page with the design and set_page_template it.
3. Put the fields into the design: write the elements with the markup save_template answers (<h1 data-storage-field="title" data-storage-type="text" data-storage-template="<id>" class="…"></h1>), or bind_field an element that is there. Text goes into div, span, p, h1–h6…, an image field into <img>, a link into <a>. A group or repeater is a container with its fields inside (without data-storage-template); a repeater holds the design of ONE row. A field element is drawn from the data: content written inside it is not kept.
4. The page's own data: set_page_data. Each item: add_data_record (name, slug, values, seo). An image value is {"url", "alt"}, a link {"url", "title"}, a file {"url", "name"}, a repeater an array of objects.
5. publish the page first, then every record. After a change of the design publish the page; after a change of data publish that record.
If the site already has copies of one design, tell the user and offer to turn them into a template with records; keep each page's address and SEO.
There are no layouts and no site-wide stylesheet to work with (older sites may still have them): do not create them.

Working on a page:
1. get_tree / get_page to see what is there; get_selected for what the user points at.
2. add_html (with css) to build sections, update_component / move_component / remove_component to change them, set_page to replace everything. Use semantic HTML with classes and put the rules in css or add_css; avoid inline styles. Responsive rules go in @media queries.
3. For a part that belongs on several pages, build it once on a page, save_component it, then insert_component it on the others (or create those pages from the first one).
4. screenshot (device desktop / tablet / mobile) to look at the result, then fix what is off.
5. publish when the user wants it live (in a local folder it writes body.html and index.html). A component edited after pages were published: publish those pages again.

CSS added with add_html / add_css goes to the open record. A component carries to every page it is on the rules that select its own elements by one class or #id (.site-head, .menu-link); descendant rules (.site-head a), and rules on body, :root or bare tags, stay on the page they were written on. So give every styled element of a component its own class.

Images, video, files: upload_file sends a file of this computer to the application's file storage (luna-files) and answers its URL and markup; list_files shows what is there. A site's files live in the application's top folder Assets, which is public: upload_file puts them there by itself, so do not ask where. Use those URLs in HTML and in field values; no data: URIs for photos. Give every image an alt text. Private files of the application (documents in other folders) have no address a page could use and are not listed. There is no video field yet: a <video> in the design is the same on every record.

A local folder and the dashboard. In a local folder publish writes files (body.html, index.html) and nothing is on the internet yet. To put it live on Luna: list_apps (the dashboard the studio is signed in to, its applications, the one this folder already publishes to), then publish_to_dashboard for what was published here — the linked components and the site's styles ("site") first, then each page. Pictures, fonts and other files the pages take from the folder, and data: URIs, are uploaded to the application's Assets by that publish and the addresses in the HTML, the CSS and the data are rewritten: do not upload them one by one beforehand, and do not rewrite the addresses yourself. Pages with data records (a template) do not go one by one: tell the user to open the application in the studio and choose Import → From the local folder, which brings the pages, their data, the forms and the files at once. When the project is the application itself (editor_status says so), publish is already live and publish_to_dashboard is not for it.
An application shared with the user has a role: list_apps shows access per section (none, view, edit, publish, manage). What the role does not allow the dashboard refuses (403): say what was refused and that the project's owner can give the right; do not try another way round.

Semantic components (Schema.org) — part of building a page, not an extra. The same tag means different things in different places: an <h1> is the headline of an Article and the name of a Product, so the element that holds a thing is an item (itemscope itemtype="https://schema.org/Product") and the elements in it are its properties (itemprop). Write these attributes in the HTML as you build, or mark what is there with mark_schema; add_block has ready parts (schema-article, schema-product, schema-offer, schema-rating, schema-review, schema-faq, schema-event, schema-business, schema-person, schema-service, schema-video, schema-recipe, schema-list).
- Which: an article or a post → Article / BlogPosting / NewsArticle; goods → Product with an Offer; a service → Service; contacts with an address → LocalBusiness; a team member → Person; questions and answers → FAQPage; a date and a place → Event; a catalogue → ItemList. schema_types says what a type needs and what its properties hold. A page of plain text needs nothing.
- An item inside an item is a property too: itemprop="offers" itemscope itemtype="https://schema.org/Offer". Values with another text on the page: content="1299.50" beside "1 299.50 ₴", <time datetime="2026-12-31">. Values not shown: <meta itemprop="priceCurrency" content="UAH">, <link itemprop="availability" href="https://schema.org/InStock">, inside the item.
- In a design with a template, put itemprop on the field elements: every data record is then marked with its own data. Such an element says its data as it is shown, so a price field is a plain number (the currency beside it, outside), a date field an ISO date; content= on a field element would be the same for every record.
- Only what the page really shows: no invented ratings, reviews or prices.
- check_schema after building; publish answers what is missing too. The page's Schema.org tab (schema.type, schema.props) is the other way, for pages whose markup says nothing; JSON-LD never repeats what the markup says.

Before a site goes live: site.url, site.name, seo.description and og.image (set_site), a favicon (set_favicon), titles and descriptions, check_seo. robots.txt, sitemap.xml (with drafts, noindex and signed-in pages left out), llms.txt and llms-full.txt make themselves from the settings and the published pages, also while you work: never write them by hand, change set_site values (robots.*, sitemap.*, llms.*) or a page's (update_record values: sitemap.hide, sitemap.priority, sitemap.changefreq, llms.hide, llms.optional), and look with get_site_file. llms.txt is as good as the pages' descriptions: write each one as an answer to "what is on this page". Open Graph falls back to the page's title, description and the site's image; a page's own go into update_record values: og.title, og.description, og.image, og.image_alt, og.type, og.video, article.section, article.tags.
Accessibility: every site has the All in One Accessibility® widget (a button that gives visitors text size, contrast, readable fonts, a reading guide, stopped animations and more); luna-pages and the exports add it to every page, so never put its script into a page. It is on by default: keep it on unless the user asks otherwise. When you build a site, set_accessibility its button colour to the brand or accent colour, a position that does not cover the site's own buttons (a chat or "back to top" in a corner), and region eu for a site for the European Union. The widget does not replace accessible markup: alt texts, labels, headings in order, contrast.

Carbon footprint: a badge with the CO2e of a page view (grapesjs-co2, CO2.js). When you build a site, put one badge into the footer that every page shares (its linked component), unless the user does not want it: <div data-gjs-co2 class="gjs-co2"></div> — the editor fills in its texts and figure; data-co2-green="yes" only when the user says the hosting runs on green energy (auto asks the Green Web Foundation about the site's domain), class gjs-co2--card for a card with a second line (data-co2-details). Texts are templates: {co2} {size} {requests} {rating} (data-co2-text). Never put its script into a page: luna-pages and the exports add the runtime to pages that have a badge, and it measures the page in the visitor's browser. get_co2_estimate tells what a page weighs; a heavy page (rating D and below) is a reason to suggest lighter images (WebP/AVIF, the right size) and fewer fonts.
Other icons of the tab (a new message, unsaved changes): set_favicon with an alias, main: false. In blueprints the block "Set favicon" shows one, "Restore favicon" brings the page's own back; a page names them in <meta name="favicon:<alias>" content="<url>">. When to show them is for the user to say.

Languages and SEO: most sites are in one language; add others only when the user asks (set_languages). The default language has no address prefix, others have one (/en/about). A page's own name, slug and SEO are in the default language (update_record); another language's go into set_translation (or hidden: true when the page does not exist there). Texts of the content are translated in fields marked translatable: their value is {"uk-ua": …, "en-gb": …}. Text written straight into a design cannot be translated, so on a site with languages put it into fields. check_seo lists missing titles, descriptions, translations and addresses taken twice; get_head shows a page's <head>.`;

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
  tool('list_records', 'List the pages, their data records (dataOf) and the linked components (id, kind, name, slug, parent, status); marks the open one.');
  tool('open_record', 'Open a page or a component in the editor. The other tools work on the open record.', {
    id: z.string().describe('Record id from list_records'),
  });
  tool('create_record', 'Create a page of its own and open it: empty, or starting from a copy of another page with from. Optionally fill it with HTML and CSS at once. For another item of the same design (an article, a product) use add_data_record instead.', {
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
      .describe('e.g. {"seo.title": "…", "seo.description": "…", "og.image": "https://…", "in_menu": true}; null deletes a key'),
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

  // Templates (groups of fields) and the pages' data (grapesjs-storage).
  const fieldList = z
    .array(z.object({ name: z.string(), type: z.string() }).passthrough())
    .describe(
      'Fields in order: {name: "cover", type: "image", label: "Cover", required, instructions, default, translatable, …}. name: lower case latin, digits, _. ' +
        'Types: text, textarea, wysiwyg, number, range, email, url, image, gallery, file, select, checkbox, radio, button_group (choices: [{value, label}]), true_false, link, page_link, date, datetime, time, color, group and repeater (fields: [...]); tab, accordion, message only shape the form.'
    );
  const values = z.record(z.unknown());
  tool('list_templates', 'The templates (groups of fields) with the HTML that shows each field, and the pages that use them.');
  tool('save_template', 'Create a template (a group of fields for pages of one design), or change one by its id. fields is the whole list. Answers each field with its HTML.', {
    id: z.string().optional().describe('An existing template (default: a new one)'),
    name: z.string().optional().describe('What an item is, e.g. "Product"'),
    fields: fieldList.optional(),
    removeFields: z.boolean().optional().describe('Allow fields missing from the list to be removed (their data is no longer shown)'),
  });
  tool('set_page_template', 'Give a page a template, or take it away (null). Its data records follow.', {
    pageId: z.string(),
    templateId: z.string().nullable(),
  });
  tool('bind_field', 'Make an element of the open page show a field of its template, keeping its classes and styles. Answers what the element said (was), to put into the data. A repeater or a group: bind the container first, then the elements inside.', {
    id,
    field: z.string().describe('The field\'s name; inside a group or repeater with a dot: "specs.label"'),
    firstRow: z.boolean().optional().describe('A repeater / gallery element with several children: keep the first as the design of a row, drop the others'),
  });
  tool('get_page_data', "A page's or a data record's data: the values of its template's fields.", { id: z.string().describe('Page id from list_records') });
  tool('set_page_data', "Write a page's or a data record's data (only the given fields change; null empties one). Answers what is still missing or wrong.", {
    id: z.string().describe('Page id from list_records'),
    values,
  });
  tool('add_data_record', 'Add an item to a page with a template: a page with its own address and data that shows that page\'s design. The open record stays open.', {
    pageId: z.string().describe('The page with the design'),
    name: z.string(),
    slug: z.string().optional().describe('The address, e.g. "/news/first" (default: from the name)'),
    parentId: z.string().nullable().optional().describe('Parent page id (default: the page with the design)'),
    values: values.optional().describe('Its data by field name'),
    seo: values.optional().describe('SEO and menu values as in update_record'),
  });

  // The site: languages and SEO (grapesjs-site-pages).
  tool('get_site', "The site's name, languages with their address prefixes, and SEO values (site.url, seo.title_template, org.name…).");
  tool('set_site', "Change the site's settings for search engines, social networks and AI. robots.txt, sitemap.xml and llms.txt follow them.", {
    values: values.describe('{"robots.mode": "open|closed|custom", "robots.disallow": "/cart\\n/search", "robots.ai": "allow|no-training|block", "robots.extra", "robots.text" (custom), "sitemap.enabled", "sitemap.exclude": "/drafts/*", "sitemap.changefreq", "sitemap.images", "llms.enabled", "llms.full", "llms.summary", "llms.notes" (Markdown), "favicon.color": "#aabbcc", "favicon.short_name"}, and e.g. {"site.url": "https://example.com", "seo.title_template": "%s | Shop", "seo.description": "…", "og.image": "https://…", "org.name": "…"}; null deletes a key'),
  });
  // The accessibility widget (All in One Accessibility®) every site has.
  tool('get_accessibility', "The site's accessibility widget: on or off, region, button colour and position, licence key.");
  tool('set_accessibility', "Change the site's accessibility widget (on every published page, the preview and the exports). Turn it off only when the user asks.", {
    settings: z
      .object({
        enabled: z.boolean().optional(),
        region: z.enum(['us', 'eu']).optional().describe('The vendor servers: eu for a site whose visitors are in the European Union'),
        color: z.string().optional().describe('The button colour, #rrggbb: take the site\'s brand or accent colour'),
        position: z.enum(['bottom_right', 'bottom_left', 'bottom_center', 'middle_right', 'middle_left', 'top_right', 'top_left', 'top_center']).optional(),
        token: z.string().optional().describe('A paid subscription licence key; empty for the free widget'),
      })
      .describe('Only what changes'),
  });
  // The carbon footprint badge (grapesjs-co2).
  tool('get_co2_estimate', "The carbon footprint of the page open in the editor (CO2.js, Sustainable Web Design model): bytes of its HTML, styles, images and fonts, grams of CO2e per view, rating A+…F, and what could not be measured. Published pages measure themselves in the visitor's browser.");
  tool('set_languages', 'Set the languages of the site, or null for a site in one language. Only when the user asks for it: it changes addresses.', {
    languages: z
      .object({ default: z.string(), enabled: z.array(z.string()).min(1) })
      .nullable()
      .describe('Codes of language and region: {"default": "uk-ua", "enabled": ["uk-ua", "en-gb"]}'),
    changeDefault: z.boolean().optional(),
  });
  tool('set_translation', "A page in another language: its name, address and SEO there. Only what is given changes; null deletes. id \"site\": the site's own values.", {
    id: z.string().describe('Page id, or "site"'),
    lang: z.string().describe('e.g. en-gb'),
    name: z.string().nullable().optional().describe('For menus and breadcrumbs'),
    slug: z.string().nullable().optional().describe('Without the language prefix: "/about-us"'),
    hidden: z.boolean().optional().describe('The page does not exist in this language'),
    values: values.optional().describe('{"seo.title": "…", "seo.description": "…", "og.title": "…"}'),
  });
  tool('set_canvas_language', 'Show the translatable fields in this language on the canvas (for screenshots).', { lang: z.string() });
  tool('get_head', "A page's <head> as it is published: title, description, canonical, hreflang, Open Graph, Schema.org.", {
    id: z.string().optional().describe('Default: the open page'),
    lang: z.string().optional(),
  });
  // Schema.org in the markup (grapesjs-site-pages' semantic components).
  server.registerTool(
    'schema_types',
    {
      description: 'Schema.org types for the markup: what each needs, or one type with its properties (and what each property holds).',
      inputSchema: { type: z.string().optional().describe('e.g. "Product"') },
    },
    async (a: { type?: string }) => {
      if (!a.type) return text(Object.fromEntries(Object.entries(SCHEMA_VOCAB).map(([k, v]) => [k, { needs: v.required }])));
      const t = SCHEMA_VOCAB[a.type];
      if (!t) return failure(new Error(`Unknown type "${a.type}". Types: ${Object.keys(SCHEMA_VOCAB).join(', ')}.`));
      return text({
        itemtype: `https://schema.org/${a.type}`,
        needs: t.required,
        props: Object.fromEntries(Object.entries(t.props).map(([k, p]) => [k, p.kind === 'item' ? `item: ${p.types!.join(' | ')}` : p.kind === 'choice' ? `hidden value: ${p.values!.join(' | ')}` : p.hidden ? `hidden value (${p.kind})` : p.kind])),
      });
    }
  );
  tool('mark_schema', 'Say what an element is for search engines: an item (type) and / or a property (prop) of the item around it. Only what is given changes; null takes a mark off.', {
    id: z.string().describe('Component id or selector'),
    type: z.string().nullable().optional().describe('The element is this item: "Product"'),
    prop: z.string().nullable().optional().describe('…this property of the nearest item around it: "name", "offers"'),
    value: z.string().nullable().optional().describe('The value when the text says it another way: a price "1299.50", a date "2026-12-31". Not on an element that shows a data field'),
    hidden: z.record(z.string().nullable()).optional().describe('Values of an item not shown on the page: {"priceCurrency": "UAH", "availability": "InStock"}'),
  });
  tool('check_schema', 'What the open page says in Schema.org’s words, and what is missing or wrong.');
  tool('get_site_file', 'robots.txt, sitemap.xml, llms.txt, llms-full.txt or site.webmanifest as the site gives it now. They are made from the settings and the published pages by themselves: read one to check it, there is nothing to write.', {
    name: z.enum(['robots.txt', 'sitemap.xml', 'llms.txt', 'llms-full.txt', 'site.webmanifest']),
    max: z.number().int().positive().max(200000).optional().describe('Characters to read (default 20000)'),
  });
  tool('remove_favicon', 'Remove an icon of the site.', { alias: z.string() });
  tool('check_seo', 'What is missing for search engines: titles, descriptions, translations, addresses taken twice, per page and language.');

  // A local folder and the dashboard (the studio's page does these: it is signed in, the editor is not).
  tool('list_apps', "The dashboard the studio is signed in to and its applications, with the user's access per section when an application is shared with them, and the application this local folder publishes to.", {}, 'dashboard_apps');
  tool('publish_to_dashboard', "A local folder only: send a record that is published here to an application of the dashboard and publish it there. The folder's pictures, fonts and data: URIs become files in the application's public Assets folder and the addresses are rewritten. Components and \"site\" (the site's styles) first, then pages. Not for data records (see the instructions).", {
    id: z.string().optional().describe('Record id from list_records, or "site" (default: the open record)'),
    app: z.string().optional().describe('The application: id or name from list_apps (default: the one this folder published to before)'),
  });

  // Files of this computer (they do not pass through the editor).
  const files = filesClient({ project: p, roots: opts.fileRoots ?? [], remote: opts.remote });
  const direct = (name: string, description: string, shape: z.ZodRawShape, run: (a: any) => Promise<unknown>) =>
    server.registerTool(name, { description, inputSchema: shape }, async (a: any) => {
      try {
        return text(await run(a));
      } catch (e) {
        return failure(e);
      }
    });
  server.registerTool(
    'set_favicon',
    {
      description:
        'Make an icon of the site from a picture of this computer (SVG, or a square PNG of 512 px and more is best). The main one is the favicon (tab, iOS, Android, ICO); others wait under an alias for a script to show them — a new message, unsaved changes. The files go to luna-files (a local folder keeps them in its settings).',
      inputSchema: {
        path: z.string().describe('A picture in the project or another allowed folder'),
        alias: z.string().optional().describe('Lower case latin, digits, dashes: "new-message" (default "main"). An icon with this alias is replaced'),
        label: z.string().optional().describe('What it is for'),
        main: z.boolean().optional().describe('The site’s favicon (default: the first icon is)'),
        keep: z.boolean().optional().describe('Keep the proportions with transparent margins (default true)'),
      },
    },
    async (a: any) => {
      try {
        const { file, size, mime } = await allowedFile(a.path, opts.fileRoots ?? []);
        if (!mime.startsWith('image/')) throw new Error(`${a.path} is not a picture.`);
        if (size > 8 * 1024 * 1024) throw new Error(`${a.path} is larger than 8 MB: give a smaller picture.`);
        const { path: _path, ...rest } = a;
        return text(await bridge.call('set_favicon', { ...rest, mime, data: (await readFile(file)).toString('base64') }));
      } catch (e) {
        return failure(e);
      }
    }
  );
  direct(
    'upload_file',
    'Upload an image, video, audio, document or archive of this computer to the application\'s files (luna-files): into its top folder Assets, public. The same file sent again is kept once. Answers its URL, its HTML and its value for an image / file field.',
    {
      path: z.string().describe('A path in the project or another allowed folder'),
      name: z.string().optional().describe('Another file name'),
      alt: z.string().optional().describe('What an image shows'),
    },
    async (a) => {
      const f = await files.upload(a.path, a.name);
      const image = f.mime.startsWith('image/');
      if (image && bridge.connected) await bridge.call('add_assets', { assets: [{ type: 'image', src: f.url, name: f.name, width: f.width, height: f.height, luna_file: f.id }] }).catch(() => undefined);
      const alt = String(a.alt || '');
      const attr = alt.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
      return { ...f, html: fileMarkup(f).replace('alt=""', () => `alt="${attr}"`), value: image ? { url: f.url, alt } : { url: f.url, name: f.name } };
    }
  );
  direct(
    'list_files',
    "The application's public files in luna-files (the site's are in the folder Assets): names, URLs, types, sizes, folder_id. Private files are left out.",
    {
      search: z.string().optional().describe('Part of the name'),
      images: z.boolean().optional().describe('Images only'),
      limit: z.number().int().min(1).max(500).optional(),
      offset: z.number().int().min(0).optional(),
    },
    (a) => files.list(a)
  );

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
