/**
 * A Luna Studio project: a folder with `lunastudio.json` (where the site
 * is, the port, Claude's MCP), a `package.json` whose scripts call
 * `lunastudio`, and the site folder. `lunastudio new` makes one; the other
 * commands find the nearest `lunastudio.json` upwards from the working
 * directory.
 */
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { SiteStore } from './siteStore';

export const CONFIG_FILE = 'lunastudio.json';

export interface ProjectConfig {
  /** The site folder, relative to the config (default `site`). */
  site?: string;
  /** The studio's port (default 5174; the next free one if taken). */
  port?: number;
  /** The interface to listen on (default 127.0.0.1). */
  host?: string;
  /** The dashboard to sign in to. */
  dashboard?: string;
  /** Open the browser on `start`. */
  open?: boolean;
  /**
   * Claude's MCP server: `true` for each project's own port, or a fixed port
   * and a token; `app`: `lunastudio mcp` works on this application of the
   * dashboard (name or id) instead of the site folder. Both `start` and `mcp` read it.
   * `files`: more folders Claude may upload files from (the project's own is always allowed).
   */
  mcp?: boolean | { port?: number; token?: string; app?: string; files?: string[] };
}

export interface Project {
  /** The folder of `lunastudio.json`. */
  root: string;
  file: string;
  config: ProjectConfig;
}

/** The nearest `lunastudio.json` from `dir` upwards, or null. */
export async function findProject(dir: string = process.cwd()): Promise<Project | null> {
  let d = path.resolve(dir);
  for (;;) {
    const file = path.join(d, CONFIG_FILE);
    if (existsSync(file)) {
      let config: ProjectConfig;
      try {
        config = JSON.parse(await fs.readFile(file, 'utf8'));
      } catch (e) {
        throw new Error(`${file}: ${(e as Error).message}`);
      }
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error(`${file}: an object is expected`);
      return { root: d, file, config };
    }
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

/** The site folder of a project. */
export const siteDir = (p: Project): string => path.resolve(p.root, p.config.site || 'site');

/**
 * The site folder a given folder stands for: a project's folder (it has
 * lunastudio.json) means the project's site folder, when that has a site
 * or the given folder has none (an empty site made there by an older
 * studio must not hide the project's); any other folder is itself.
 */
export function siteFolder(dir: string): string {
  const a = path.resolve(dir);
  const file = path.join(a, CONFIG_FILE);
  if (!existsSync(file)) return a;
  try {
    const config = JSON.parse(readFileSync(file, 'utf8')) as ProjectConfig;
    const site = path.resolve(a, (config && typeof config.site === 'string' && config.site) || 'site');
    if (site !== a && (existsSync(path.join(site, 'manifest.json')) || !existsSync(path.join(a, 'manifest.json')))) return site;
  } catch {
    /* a broken lunastudio.json: the folder itself */
  }
  return a;
}

/** An npm package name from a folder name. */
export function packageName(name: string): string {
  const n = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|[-]+$/g, '')
    .slice(0, 214);
  return n || 'luna-site';
}

export interface NewOptions {
  /** The site's name (default: the folder's). */
  title?: string;
  /** The luna-studio range in devDependencies (default `^<this version>`). */
  version: string;
  /** A fixed MCP port (default: none, the site's own). */
  mcpPort?: number;
  /** The studio's port (default 5174). */
  port?: number;
}

const BIN = 'node_modules/luna-studio/bin/lunastudio.js';

/** Writes a new project into `dir` (which must be missing or empty). Returns the files written. */
export async function createProject(dir: string, opts: NewOptions): Promise<string[]> {
  const root = path.resolve(dir);
  if (existsSync(root)) {
    const st = await fs.stat(root);
    if (!st.isDirectory()) throw new Error(`${root} is a file`);
    const left = (await fs.readdir(root)).filter((f) => f !== '.git');
    if (left.length) throw new Error(`${root} is not empty`);
  }
  const folder = path.basename(root);
  const title = (opts.title || folder).trim() || 'Site';
  const written: string[] = [];
  const write = async (rel: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await fs.writeFile(path.join(root, rel), text);
    written.push(rel);
  };

  const config: ProjectConfig = { site: 'site', port: opts.port ?? 5174, mcp: opts.mcpPort ? { port: opts.mcpPort } : true };
  await write(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');
  await write(
    'package.json',
    JSON.stringify(
      {
        name: packageName(folder),
        version: '0.1.0',
        private: true,
        description: `${title}: a site made with Luna Studio`,
        scripts: {
          start: 'lunastudio start --open',
          studio: 'lunastudio start',
          mcp: 'lunastudio mcp',
          export: 'lunastudio export',
          import: 'lunastudio import',
        },
        devDependencies: { 'luna-studio': opts.version },
      },
      null,
      2
    ) + '\n'
  );
  // Claude Code starts the MCP server itself: node and a path work the same on every OS (npx needs `cmd /c` on Windows).
  await write('.mcp.json', JSON.stringify({ mcpServers: { 'luna-studio': { command: 'node', args: [BIN, 'mcp'] } } }, null, 2) + '\n');
  await write('.gitignore', 'node_modules/\n*.zip\n*.log\n**/.studio/server.json\n**/.studio/mcp.json\n');
  await write(
    'CLAUDE.md',
    `# ${title}

A site made with Luna Studio. The site lives in \`site/\`: a grapesjs-pages
site archive (\`manifest.json\`, \`pages/\`, \`components/\`) plus the
studio's own \`.studio/\`.

- Build and change the site through the \`luna-studio\` MCP tools, in the
  running editor (\`npm start\`), not by editing files under \`site/\`: the
  studio holds the site in memory and writes those files itself.
- Start with \`editor_status\`; if the editor is not connected, ask the user
  to run \`npm start\` and keep the studio's tab open.
- Pages of one design with different content (articles, products,
  services…) are one page with a template: \`save_template\` (its fields),
  \`set_page_template\`, the fields in the design (\`bind_field\` or the
  markup \`save_template\` answers), then \`add_data_record\` per item.
  Do not copy the page for every item.
- What repeats across different pages (header, footer, navigation) is a
  linked component: \`save_component\`, then \`insert_component\` on
  other pages; edit it once and every page follows. Give every styled
  element its own class: a component carries the rules that select its
  elements by one class or #id, not descendant rules (\`.site-head a\`) or
  rules on body, :root or tags.
- No layouts and no site stylesheet: a page holds its whole design.
- Images, video and files: \`upload_file\` (from this folder, or from
  folders in \`"mcp": {"files": [...]}\` of \`lunastudio.json\`); they
  become public.
- Say what a page is about in Schema.org's words as you build it
  (\`itemscope\` / \`itemprop\`, \`mark_schema\`): an article, a product
  with its offer, an event, contacts, questions and answers. The same tag
  is another property in another item. \`check_schema\` when it is done.
- robots.txt, sitemap.xml, llms.txt and llms-full.txt make themselves from
  the settings (\`set_site\`) and the published pages; look with
  \`get_site_file\`. Icons: \`set_favicon\`.
- Every page gets the accessibility widget (All in One Accessibility®) from
  the site's settings: keep it on, give its button the brand colour and a
  free corner (\`set_accessibility\`); never put its script into a page.
- A carbon footprint badge (\`<div data-gjs-co2 class="gjs-co2"></div>\`, CO2.js)
  goes into the shared footer of a new site unless the user does not want it;
  its runtime comes with luna-pages and the exports (\`get_co2_estimate\` for
  the page's weight).
- One language unless the user asks for more; \`check_seo\` before a site
  goes live.
- Check pages with \`screenshot\` on desktop and mobile; \`publish\` writes the HTML.
- \`npm run export\` packs the site as a ZIP that a Luna dashboard imports.
`
  );
  await write(
    'README.md',
    `# ${title}

A site made with [Luna Studio](https://www.npmjs.com/package/luna-studio).

\`\`\`
npm install
npm start               # the editor at http://localhost:${config.port}
npm run export          # the site as a ZIP for a Luna dashboard
\`\`\`

With Claude Code: run \`claude\` in this folder while the studio is open
and ask for a page; it works in the editor through the \`luna-studio\` MCP
server (\`.mcp.json\`).
`
  );

  // The site: its name and an empty home page.
  const store = new SiteStore(path.join(root, config.site!), { saveDelay: 0 });
  await store.load();
  store.putSite({ name: title }, null);
  store.put('page', randomUUID(), { name: 'Home', slug: '/', data: { assets: [], styles: [], pages: [{ frames: [{ component: { type: 'wrapper', components: [] } }] }] } }, null);
  await store.flush();
  written.push(`${config.site}/`);
  return written;
}
