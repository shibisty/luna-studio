/**
 * `lunastudio`: the command line. `lunastudio <command> [options]`; a first
 * argument that is no command is a folder for `start` (as `luna-studio
 * <folder>` always worked).
 */
import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readArchive } from 'grapesjs-site-pages/archive';
import { importProject, packProject } from './projectArchive';
import { SiteStore } from './siteStore';
import { exportReact, writeReactProject } from '../export/react';
import { exportVue, writeVueProject } from '../export/vue';
import { exportAngular, writeAngularProject } from '../export/angular';
import { exportSvelte, writeSvelteProject } from '../export/svelte';
import { exportDesktop, writeDesktopProject } from '../export/desktop';
import { zipExport } from '../export/model';
import { mcpConfig, type StudioOptions } from './studio';
import { listMcpRuns, projectLabel, projectPort, sameProject, type McpProject, type McpRun } from './mcpPort';
import { createProject, findProject, siteDir, type Project, CONFIG_FILE } from './project';

declare const __STUDIO_VERSION__: string;
export const VERSION = typeof __STUDIO_VERSION__ === 'string' ? __STUDIO_VERSION__ : '0.0.0';

const out = (s: string) => process.stdout.write(s);

const HELP = `lunastudio ${VERSION}: the Luna site editor on your computer

Usage
  lunastudio new <name> [options]    a new site project in the folder <name>
  lunastudio start [folder] [opts]   the editor at http://localhost:5174
  lunastudio mcp [options]           Claude's MCP server on stdio (Claude Code starts it)
  lunastudio export [file.zip]       the site as an archive a Luna dashboard imports
  lunastudio export --react [folder] the site as a React app (SSR, Redux, Node or Deno)
  lunastudio export --vue [folder]   the site as a Vue app (SSR, Pinia Colada, Node or Deno)
  lunastudio export --angular [folder] the site as an Angular app (SSR, signals, Node or Deno)
  lunastudio export --svelte [folder] the site as a SvelteKit app (SSR, load, Node or Deno)
  lunastudio export --desktop [folder] the site as a desktop app (Electron: Windows, macOS, Linux)
  lunastudio import <file.zip>       replace the site's designs with an archive's
  lunastudio help [command]          more about a command

In a project (a folder with ${CONFIG_FILE}, upwards from here) the
commands use its site folder, ports and settings; elsewhere the site is
./site, or the folder given. Options on the command line win.

  -v, --version   the version
  -h, --help      this help
`;

const COMMAND_HELP: Record<string, string> = {
  new: `lunastudio new <name> [options]

Makes the folder <name> (missing or empty) with:
  ${CONFIG_FILE}   the site folder, the port, Claude's MCP
  package.json      scripts start, studio, mcp, export, import; luna-studio in devDependencies
  site/             the site: an empty home page
  .mcp.json         the MCP server for Claude Code; CLAUDE.md, README.md, .gitignore
then runs npm install.

Options
  --title <text>       the site's name (default: <name>)
  --port <n>           the studio's port (default 5174)
  --mcp-port <n>       a fixed MCP port (default: none, each site folder has its own)
  --no-install         do not run npm install
  --git                git init and a first commit
  --from <spec>        the luna-studio dependency (default ^${VERSION}; a .tgz path or a git URL works too)
`,
  start: `lunastudio start [folder] [options]

Edits the site in the browser. The folder is a grapesjs-pages site archive
(created when missing). Sign in to a Luna dashboard from the studio to edit
an application's site directly. Stops with Ctrl+C.

Options
  --port <n>          port (default 5174; the next free one if taken)
  --host <name>       interface to listen on (default 127.0.0.1)
  --dashboard <url>   the Luna dashboard to sign in to (default https://dashboard.shibisty.com)
  --open              open the browser
  --mcp               connect the editor to Claude's MCP server (lunastudio mcp)
  --mcp-port <n>      a fixed port for every project (default: each its own); implies --mcp
  --no-mcp            not even when ${CONFIG_FILE} says so
`,
  mcp: `lunastudio mcp [options]

The MCP server on stdio, for Claude Code or Claude Desktop to start:
  claude mcp add luna-studio -- lunastudio mcp
(a project made by lunastudio new has it in .mcp.json). The editor of
\`lunastudio start --mcp\` connects to it over ws://127.0.0.1:<port>.

Every project of the studio has its own port (20000-29999): the local site
folder (from its path) and each application of the dashboard (from its
id), so each can have its own Claude chat:
  lunastudio mcp                 the site folder (the project's, or ./site)
  lunastudio mcp --app GMV       an application, by name or id
When the port is taken (a second chat on the same project) the server takes
the next free one. Servers register in ~/.luna-studio/mcp; the studio shows
them and its editor connects to the newest one of the project it shows.

Options
  --app <name|id>    an application of the dashboard signed in to (or mcp.app
                     in ${CONFIG_FILE}, LUNA_STUDIO_APP)
  --dashboard <url>  its dashboard (default: the one the studio uses now)
  --site <dir>   the site folder (default: the project's, or ./site)
  --port <n>     a fixed WebSocket port (default: the project's, GJS_MCP_PORT, or the site's own)
  --token <t>    a token the editor must send (default: the project's or GJS_MCP_TOKEN)
  --files <dirs> more folders upload_file may take files from (several: as in PATH;
                 or mcp.files in ${CONFIG_FILE}, LUNA_STUDIO_FILES). The project's
                 folder is always allowed. Uploaded files are public.
`,
  export: `lunastudio export [file.zip] [--site <folder>]
lunastudio export --react | --vue | --angular | --svelte [--desktop] [folder | file.zip] [options]
lunastudio export --desktop [folder | file.zip] [options]

Writes the site as a grapesjs-pages archive (default <site name>-<date>.zip
here); "-" writes it to stdout. A Luna dashboard imports it (Export / Import
ZIP in the editor), and so does lunastudio import.

With --react: the published pages as a React project — a route per page at
its own address, rendered on the server (SSR) and taken over in the browser,
Redux Toolkit with RTK Query for the content, a server for Node or Deno that
forwards the content API to Luna with the project's key, Vite, TypeScript and
tests (npm test). Into a folder (default ./<name>-react): a second export
rewrites src/luna/ only and keeps your own files; or a .zip.

With --vue: the same as a Vue project — vue-router, Pinia with Pinia Colada
for the content (fetched on the server too), Vite, vue-tsc. With --angular:
an Angular CLI project — the router, signals and HttpClient (httpResource),
SSR with AngularAppEngine in the same Hono server for Node or Deno. With
--svelte: a SvelteKit project — the pages through one route, their fields
from SvelteKit's load (on the server, reused in the browser), adapter-node
for Node or Deno, svelte-check.

With --desktop: a desktop app (Electron) as well — the app's server inside
it on 127.0.0.1, an offline cache of the content, deep links (<name>://page),
the menu, the tray, installers (electron-builder) and updates
(electron-updater); npm run desktop, npm run test:desktop, npm run
desktop:dist. Alone, --desktop exports the desktop app on React.

Every app has browser tests too (Playwright, e2e/): npm run test:e2e builds
it and checks every page, the links, the fields, 404 and the PWA with a
fake Luna; BASE_URL=https://… npx playwright test checks a deployed one.

Options (--react, --vue, --angular, --svelte, --desktop)
  --pwa              installable, works offline (vite-plugin-pwa; @angular/service-worker;
                     SvelteKit's service worker)
  --name <name>      the npm package's name (default: the site's)
  --pages-url <url>  luna-pages for .env.example (default: the dashboard's)
  --key <pk_...>     the project's browser key for .env.example
`,
  import: `lunastudio import <file.zip> [--site <folder>]

Replaces the site's designs (site, layouts, templates, pages) with the
archive's; entries of templates stay. Stop the studio first.
`,
};

/* ---------------- arguments ---------------- */

interface Parsed {
  args: string[];
  opts: Record<string, string | boolean>;
}

/** `--x v`, `--x=v`, `--flag`, `--no-flag`; `values` lists the options that take a value. */
export function parseArgs(argv: string[], values: string[], flags: string[]): Parsed {
  const args: string[] = [];
  const opts: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      args.push(...argv.slice(i + 1));
      break;
    }
    if (a === '-h') opts.help = true;
    else if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const name = a.slice(2, eq < 0 ? undefined : eq);
      if (values.includes(name)) {
        const v = eq < 0 ? argv[++i] : a.slice(eq + 1);
        if (v == null || (eq < 0 && v.startsWith('--'))) throw new Error(`--${name} needs a value`);
        opts[name] = v;
      } else if (flags.includes(name) && eq < 0) opts[name] = true;
      else if (name.startsWith('no-') && flags.includes(name.slice(3)) && eq < 0) opts[name.slice(3)] = false;
      else if (name === 'help') opts.help = true;
      else throw new Error(`unknown option ${a} (see lunastudio help)`);
    } else if (a.startsWith('-') && a !== '-') throw new Error(`unknown option ${a} (see lunastudio help)`);
    else args.push(a);
  }
  return { args, opts };
}

const portOf = (v: unknown, name: string, min = 0): number | undefined => {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > 65535) throw new Error(`--${name}: a port number`);
  return n;
};

/* ---------------- the running studio ---------------- */

const serverFile = (site: string) => path.join(site, '.studio', 'server.json');

/** The studio serving this site folder now, if any. */
export async function runningStudio(site: string): Promise<{ pid: number; url: string } | null> {
  try {
    const s = JSON.parse(await fs.readFile(serverFile(site), 'utf8'));
    process.kill(s.pid, 0);
    return s;
  } catch {
    return null;
  }
}

/* ---------------- commands ---------------- */

/**
 * A folder given on the command line: a project's folder (lunastudio.json)
 * means its site folder, so `start C:\\sites\\shop` opens the
 * site instead of making an empty one next to it.
 */
export async function siteFolderOf(arg: string, project: Project | null): Promise<{ dir: string; project: Project | null }> {
  const a = path.resolve(arg);
  if (existsSync(path.join(a, CONFIG_FILE))) {
    const p = await findProject(a);
    // The project's site wins when it has one, even if an empty site was made here by mistake
    // (a start on this folder before 0.7.1); a project folder without a site yet gets its site folder.
    if (p && (existsSync(path.join(siteDir(p), 'manifest.json')) || !existsSync(path.join(a, 'manifest.json')))) return { dir: siteDir(p), project: p };
  }
  return { dir: a, project };
}

async function cmdStart(argv: string[], project: Project | null): Promise<void> {
  const { args, opts } = parseArgs(argv, ['port', 'host', 'dashboard', 'mcp-port'], ['open', 'mcp']);
  if (opts.help) return void out(COMMAND_HELP.start);
  if (args.length > 1) throw new Error('start takes one folder');
  const given = args[0] ? await siteFolderOf(args[0], project) : null;
  if (given) project = given.project;
  const c = project?.config || {};
  const dir = given ? given.dir : project ? siteDir(project) : path.resolve('site');
  let mcp: StudioOptions['mcp'] = c.mcp ?? null;
  if (opts['mcp-port'] !== undefined) mcp = { ...(typeof mcp === 'object' && mcp ? mcp : {}), port: portOf(opts['mcp-port'], 'mcp-port', 1) };
  else if (opts.mcp === true) mcp = mcp || true;
  if (opts.mcp === false) mcp = null;

  const other = await runningStudio(dir);
  if (other) throw new Error(`a studio already serves ${dir} at ${other.url} (pid ${other.pid})`);

  const { start } = await import('./index');
  const s = await start({
    dir,
    port: portOf(opts.port, 'port') ?? c.port,
    host: (opts.host as string) ?? c.host,
    dashboard: (opts.dashboard as string) ?? c.dashboard,
    open: (opts.open as boolean | undefined) ?? c.open ?? false,
    mcp,
  });
  await fs.mkdir(path.dirname(serverFile(dir)), { recursive: true });
  await fs.writeFile(serverFile(dir), JSON.stringify({ pid: process.pid, url: s.url }) + '\n');
  const m = mcpConfig(mcp, dir);
  out(`luna-studio ${VERSION}\n  site    ${dir}\n  editor  ${s.url}\n`);
  if (m) void showMcp(dir, typeof mcp === 'object' && mcp?.port ? m.url : null);
  // Vite's preview server exits on SIGTERM by itself: forget the server file on any exit.
  process.on('exit', () => rmSync(serverFile(dir), { force: true }));
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void s.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGHUP', stop);
}

/** The open MCP servers (Claude chats) of every project, newest of a project marked when it has several. */
export function describeMcp(runs: McpRun[]): string {
  if (!runs.length) return 'no Claude chat is open (lunastudio mcp in a project, --app <name> for an application)';
  const lines = runs.map((r, i) => {
    const same = runs.filter((x) => (r.project && x.project ? sameProject(x.project, r.project) : x === r));
    const editor = same.length > 1 && same[same.length - 1] === r ? '  (the editor)' : '';
    return `            ${r.port}  ${r.project ? projectLabel(r.project) : 'no project'}${editor}`;
  });
  return `Claude chat${runs.length > 1 ? 's' : ''} open:\n${lines.join('\n')}`;
}

/** The ports of the studio's projects (the site folder, the applications of the dashboard signed in to), then the open servers on every change. */
async function showMcp(site: string, fixed: string | null): Promise<void> {
  const rows: Array<[number | string, string]> = [];
  if (fixed) rows.push([fixed, 'every project (a fixed port)']);
  else {
    rows.push([projectPort({ kind: 'site', site }), projectLabel({ kind: 'site', site })]);
    try {
      const { Remote } = await import('./remote');
      const remote = new Remote();
      const acc = await remote.account();
      if (acc) {
        const r = await Promise.race([
          remote.call<{ items?: Array<{ id: string; name: string }> }>('/studio/v1/apps', acc.url),
          new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 8000).unref()),
        ]);
        for (const a of r.items || []) {
          const p: McpProject = { kind: 'app', url: acc.url, app: a.id, name: a.name };
          rows.push([projectPort(p), projectLabel(p)]);
        }
      }
    } catch {
      /* not signed in, offline: the folder alone */
    }
  }
  out(`  mcp     a port per project (for Claude: lunastudio mcp, --app <name> for an application)\n${rows.map(([port, label]) => `            ${port}  ${label}\n`).join('')}`);
  let last: string | null = null;
  const tick = () => {
    const runs = listMcpRuns();
    const key = runs.map((r) => `${r.pid}:${r.port}`).join(',');
    if (key === last) return;
    last = key;
    out(`  mcp     [${new Date().toTimeString().slice(0, 8)}] ${describeMcp(runs)}\n`);
  };
  tick();
  setInterval(tick, 2000).unref();
}

/** An application of the dashboard by id or name; what was given when the dashboard cannot be asked. */
async function appProject(given: string, dashboard?: string): Promise<McpProject> {
  const { Remote, normalizeDashboard } = await import('./remote');
  const remote = new Remote();
  const url = dashboard ? normalizeDashboard(dashboard) : (await remote.account())?.url;
  let items: Array<{ id: string; name: string }>;
  try {
    const r = await Promise.race([
      remote.call<{ items?: Array<{ id: string; name: string }> }>('/studio/v1/apps', url),
      new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 8000).unref()),
    ]);
    items = r.items || [];
  } catch (e) {
    process.stderr.write(`[luna-studio-mcp] cannot list the applications (${(e as Error).message}): "${given}" is taken as it is\n`);
    return { kind: 'app', ...(url ? { url } : {}), app: given, name: given };
  }
  const low = given.toLowerCase();
  const a = items.find((x) => x.id === given) || items.find((x) => String(x.name).toLowerCase() === low);
  if (!a) throw new Error(`no application "${given}" at ${url}; there are: ${items.map((x) => x.name).join(', ') || 'none'}`);
  return { kind: 'app', url, app: a.id, name: a.name };
}

async function cmdMcp(argv: string[], project: Project | null): Promise<void> {
  const { opts } = parseArgs(argv, ['port', 'token', 'site', 'app', 'dashboard', 'files'], []);
  if (opts.help) return void process.stderr.write(COMMAND_HELP.mcp);
  const pm = project?.config.mcp;
  const fromProject = typeof pm === 'object' && pm ? pm : {};
  // The project this chat works on: an application of the dashboard, or the site folder.
  const app = (opts.app as string) ?? fromProject.app ?? process.env.LUNA_STUDIO_APP;
  let target: McpProject | null;
  if (app) target = await appProject(String(app), (opts.dashboard as string) ?? project?.config.dashboard);
  else {
    const site = typeof opts.site === 'string' ? (await siteFolderOf(opts.site, project)).dir : project ? siteDir(project) : existsSync(path.resolve('site')) ? path.resolve('site') : null;
    target = site ? { kind: 'site', site } : null;
  }
  const { serveMcp } = await import('../mcp/stdio');
  await serveMcp({
    port: portOf(opts.port, 'port') ?? fromProject.port ?? undefined,
    token: (opts.token as string) ?? fromProject.token ?? undefined,
    project: target,
    // Files are uploaded only from the project's folder and the ones the user named.
    fileRoots: [
      ...(project ? [project.root] : []),
      ...(target?.kind === 'site' ? [target.site] : []),
      ...(fromProject.files ?? []).map((f) => path.resolve(project!.root, f)),
      ...[opts.files as string | undefined, process.env.LUNA_STUDIO_FILES].flatMap((s) => (s ? s.split(path.delimiter).filter(Boolean).map((f) => path.resolve(f)) : [])),
    ].filter((f, i, a) => a.indexOf(f) === i),
  });
}

async function siteFor(opts: Record<string, string | boolean>, project: Project | null): Promise<string> {
  const dir = typeof opts.site === 'string' ? (await siteFolderOf(opts.site, project)).dir : project ? siteDir(project) : path.resolve('site');
  if (!existsSync(path.join(dir, 'manifest.json'))) throw new Error(`${dir} is not a site folder (no manifest.json)`);
  return dir;
}

async function cmdExport(argv: string[], project: Project | null): Promise<void> {
  const { args, opts } = parseArgs(argv, ['site', 'name', 'pages-url', 'key'], ['react', 'vue', 'angular', 'svelte', 'desktop', 'pwa']);
  if (opts.help) return void out(COMMAND_HELP.export);
  const targets = (['react', 'vue', 'angular', 'svelte'] as const).filter((t) => opts[t]);
  if (targets.length > 1) throw new Error('choose one of --react, --vue, --angular, --svelte');
  const store = new SiteStore(await siteFor(opts, project));
  await store.load();
  if (targets.length || opts.desktop) return exportAppCommand(targets[0] || 'desktop', store, args, opts, project);
  if (opts.pwa || opts.name || opts['pages-url'] || opts.key) throw new Error('--pwa, --name, --pages-url and --key go with --react, --vue, --angular, --svelte or --desktop');
  const bytes = await packProject(store, `luna-studio ${VERSION}`);
  if (args[0] === '-') return void process.stdout.write(Buffer.from(bytes));
  const name = (store.records.get('site')?.name || 'site').replace(/[^\p{L}\p{N}._-]+/gu, '-') || 'site';
  const file = path.resolve(args[0] || `${name}-${new Date().toISOString().slice(0, 10)}.zip`);
  await fs.writeFile(file, bytes);
  out(`${file} (${store.archiveRecords().length} records and the folder's content, forms and files; ${bytes.length} bytes)\n`);
}

const APP_EXPORTS = {
  react: { make: exportReact, write: writeReactProject, dev: 'npm run dev     # http://localhost:3000' },
  vue: { make: exportVue, write: writeVueProject, dev: 'npm run dev     # http://localhost:3000' },
  angular: { make: exportAngular, write: writeAngularProject, dev: 'npm run dev     # ng serve, http://localhost:3000' },
  svelte: { make: exportSvelte, write: writeSvelteProject, dev: 'npm run dev     # vite dev, http://localhost:3000' },
  desktop: { make: exportDesktop, write: writeDesktopProject, dev: 'npm run desktop # builds and opens the app' },
};

/** `lunastudio export --react | --vue | --angular | --svelte`: the app project into a folder or a ZIP. */
async function exportAppCommand(target: keyof typeof APP_EXPORTS, store: SiteStore, args: string[], opts: Record<string, string | boolean>, project: Project | null): Promise<void> {
  const t = APP_EXPORTS[target];
  const siteName = store.records.get('site')?.name;
  const name = typeof opts.name === 'string' ? opts.name : siteName && siteName !== 'site' ? siteName : project ? path.basename(project.root) : path.basename(path.dirname(store.dir));
  const dashboard = project?.config.dashboard;
  const pagesUrl = typeof opts['pages-url'] === 'string' ? opts['pages-url'] : dashboard && /\/\/dashboard\./.test(dashboard) ? dashboard.replace('//dashboard.', '//pages.') : undefined;
  const desktop = target !== 'desktop' && !!opts.desktop;
  const o = { name, pwa: !!opts.pwa, desktop, pagesUrl, key: typeof opts.key === 'string' ? opts.key : undefined, studioVersion: VERSION };
  const file = args[0];
  if (file && file.toLowerCase().endsWith('.zip')) {
    const { zip, report } = zipExport(await t.make(store, o));
    await fs.writeFile(path.resolve(file), zip);
    out(`${path.resolve(file)} (${zip.length} bytes)\n`);
    return void printReport(report);
  }
  const r = await t.make(store, o);
  const pkg = JSON.parse(r.files['package.json'] as string).name as string;
  const dir = path.resolve(args[0] || `${pkg}-${target}${desktop ? '-desktop' : ''}`);
  const { written, kept } = await t.write(dir, r);
  out(`${dir}: ${r.pages} pages, ${written.length} files written${kept.length ? `, ${kept.length} of yours kept (${kept.slice(0, 4).join(', ')}${kept.length > 4 ? ', …' : ''})` : ''}\n`);
  printReport(r.report);
  if (!kept.length) out(`\nNext:\n  cd ${path.relative(process.cwd(), dir) || '.'}\n  npm install\n  ${t.dev}\n  npm test\n  npm run e2e:install   # once: the browser for the tests below\n  npm run test:e2e      # in a browser, before production\n${desktop ? '  npm run desktop       # the desktop app\n' : ''}${desktop || target === 'desktop' ? '  npm run test:desktop  # the desktop app, tested in Electron\n' : ''}`);
}

function printReport(report: string[]): void {
  if (report.length) out(`\nNotes:\n${report.map((r) => `  - ${r}`).join('\n')}\n`);
}

async function cmdImport(argv: string[], project: Project | null): Promise<void> {
  const { args, opts } = parseArgs(argv, ['site'], []);
  if (opts.help) return void out(COMMAND_HELP.import);
  if (args.length !== 1) throw new Error('import takes one archive (see lunastudio help import)');
  const dir = typeof opts.site === 'string' ? (await siteFolderOf(opts.site, project)).dir : project ? siteDir(project) : path.resolve('site');
  const running = await runningStudio(dir);
  if (running) throw new Error(`the studio at ${running.url} has this site open: stop it first, or use Import ZIP in the editor`);
  const bytes = new Uint8Array(await fs.readFile(args[0]));
  try {
    readArchive(bytes);
  } catch (e) {
    throw new Error(`${args[0]}: not a site archive (${(e as Error).message})`);
  }
  const store = new SiteStore(dir, { saveDelay: 0 });
  await store.load();
  const r = await importProject(store, bytes);
  const n = r.records;
  out(`${dir}: ${n} records${r.files ? `, ${r.files} files (content, forms, records, images…)` : ''} from ${path.basename(args[0])}\n`);
}

function run(cmd: string, args: string[], cwd: string): Promise<number> {
  return new Promise((resolve) => {
    // npm is npm.cmd on Windows: through the shell there.
    const p = spawn(cmd, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
    p.on('error', () => resolve(-1));
    p.on('exit', (code) => resolve(code ?? 1));
  });
}

async function cmdNew(argv: string[]): Promise<void> {
  const { args, opts } = parseArgs(argv, ['title', 'port', 'mcp-port', 'from'], ['install', 'git']);
  if (opts.help) return void out(COMMAND_HELP.new);
  if (args.length !== 1) throw new Error('new takes the project name (see lunastudio help new)');
  const dir = path.resolve(args[0]);
  const shown = path.relative(process.cwd(), dir) || '.';
  const files = await createProject(dir, {
    title: opts.title as string | undefined,
    version: (opts.from as string) || `^${VERSION}`,
    port: portOf(opts.port, 'port', 1),
    mcpPort: portOf(opts['mcp-port'], 'mcp-port', 1),
  });
  out(`Created ${dir}\n${files.map((f) => `  ${f}\n`).join('')}`);
  let installed = opts.install !== false;
  if (installed) {
    out('\nnpm install\n');
    installed = (await run('npm', ['install'], dir)) === 0;
    if (!installed) out('npm install failed: run it in the folder yourself.\n');
  }
  if (opts.git) {
    const ok = (await run('git', ['init', '-q'], dir)) === 0 && (await run('git', ['add', '-A'], dir)) === 0 && (await run('git', ['commit', '-q', '-m', 'A new Luna Studio site'], dir)) === 0;
    if (!ok) out('git: could not make the first commit (is git installed and your name set?).\n');
  }
  out(`
Next:
  cd ${shown.includes(' ') ? JSON.stringify(shown) : shown}
${installed ? '' : '  npm install\n'}  npm start            the editor
  claude               Claude Code, with the luna-studio MCP server of .mcp.json
`);
}

const COMMANDS: Record<string, (argv: string[], project: Project | null) => Promise<void>> = {
  start: cmdStart,
  mcp: cmdMcp,
  export: cmdExport,
  import: cmdImport,
  new: (argv) => cmdNew(argv),
};

export async function main(argv: string[]): Promise<void> {
  const [first, ...rest] = argv;
  if (first === '-v' || first === '--version' || first === 'version') return void out(`${VERSION}\n`);
  // Bare `lunastudio`: start a project or ./site as before; elsewhere the help.
  if (first === undefined && !(await findProject()) && !existsSync(path.resolve('site'))) return void out(HELP);
  if (first === '-h' || first === '--help' || first === 'help') {
    const c = rest[0];
    return void out(c && COMMAND_HELP[c] ? COMMAND_HELP[c] : HELP);
  }
  const cmd = first && COMMANDS[first] ? first : 'start';
  const cmdArgs = first && COMMANDS[first] ? rest : argv;
  const project = cmd === 'new' ? null : await findProject();
  await COMMANDS[cmd](cmdArgs, project);
}
