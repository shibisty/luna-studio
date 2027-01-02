# luna-studio

The Luna site editor on your computer: GrapesJS with every plugin and
setting luna-dashboard's editor has (grapesjs-pages, grapesjs-storage,
grapesjs-forms, grapesjs-darkreader, grapesjs-fonts, grapesjs-scripts,
sidebar-tools, the official plugins, Luna's theme), served by a small Vite server at `http://localhost:<port>`.

- **Local folder.** The site lives in a folder on disk. The folder *is* a
  grapesjs-pages site archive (see below), so you can zip it, keep it in git,
  open its HTML in other tools and import it into any Luna application.
- **Signed in to a dashboard.** Sign in to your Luna dashboard from the
  studio and pick an application: the editor then works on that
  application's site in luna-pages directly, as the dashboard's editor does
  (publishing, revisions, images in luna-files).
- **Between the two.** *Import → From the local folder* writes the folder's
  designs into the open application; *Export → To the local folder* replaces
  the folder's designs with the application's. *Export / Import → Site
  archive (ZIP)* work in both modes (also in the dashboard's own editor).

The bar has two buttons for all of this, **Export** and **Import**; their
menus list what fits the open project (the GitHub Pages export only for the
local folder, the folder ↔ application copies only for an application).

**Publish** is the bar's main button: it names the open record and where it
goes (*Publish “Install” — page · to the folder, then the dashboard*). In an
application it publishes there. With the local folder open it publishes to
the folder; signed in to a dashboard, a second dialog then asks whether to
publish the record to one of its applications too (the choice is kept in
`site/.studio/dashboard.json`). There the record is matched by id, a page
also by its address, a layout, template or component by its name, or
created; what it needs and the application lacks (its layout, parent pages)
is added and published as well; what the application has stays as it is.
It is sent with the same HTML, CSS and `<head>` as the local publish.
Entries go with their content: *Import → From the local folder*.

```
npm install -g luna-studio
lunastudio new my-site        # a project: the site, npm scripts, Claude's MCP
cd my-site
npm start                     # the editor at http://localhost:5174
```

Or without a project: `npx luna-studio ./my-site --open`.

## The command line

```
lunastudio new <name> [options]    a new site project in the folder <name>
lunastudio start [folder] [opts]   the editor (Ctrl+C stops it)
lunastudio mcp [options]           Claude's MCP server on stdio (Claude Code starts it)
lunastudio export [file.zip]       the site as an archive a Luna dashboard imports ("-": stdout)
lunastudio import <file.zip>       replace the site's designs with an archive's (entries stay)
lunastudio help [command]          the options of a command
```

`start` options: `--port <n>` (default 5174, the next free one if taken),
`--host <name>` (default 127.0.0.1), `--dashboard <url>` (default
https://dashboard.shibisty.com), `--open`, `--mcp`, `--mcp-port <n>`,
`--no-mcp`. `new` options: `--title`, `--port`, `--mcp-port`,
`--no-install`, `--git`, `--from <spec>` (the luna-studio dependency, e.g. a
.tgz while trying a build). `export` and `import` take `--site <folder>`.
`luna-studio` is the same command, and `luna-studio [folder]` still means
`start`; `luna-studio-mcp` is `lunastudio mcp`.

### Projects

`lunastudio new my-site` writes:

```
my-site/
  lunastudio.json   {"site": "site", "port": 5174, "mcp": true}  (true: the site's own MCP port)
  package.json      scripts start (lunastudio start --open), studio, mcp, export, import;
                    luna-studio in devDependencies, so the scripts and Claude use the project's version
  site/             the site (below): an empty home page
  .mcp.json         Claude Code's MCP server: node node_modules/luna-studio/bin/lunastudio.js mcp
  CLAUDE.md         how to work on the site with the MCP tools
  README.md, .gitignore
```

and runs `npm install`. Every command looks for the nearest
`lunastudio.json` upwards from the working directory and takes the site
folder, the ports, `host`, `dashboard`, `open` and `mcp` (`true`, or
`{"port", "token"}`) from it; options on the command line win. `start`
and `mcp` read the same `mcp` settings; without a fixed port each site
folder has its own, so projects run side by side (see Claude (MCP)).

While a studio runs it keeps `site/.studio/server.json` (its pid and URL):
a second `start` on the same folder and `import` refuse, `export` reads
what has been saved.

Node 20 or newer. The editor's files are in the package; nothing is fetched
from CDNs except what a site itself uses (web fonts, typed.js).

## The folder

```
my-site/
  manifest.json            the records and their header fields (format grapesjs-pages-archive, version 1)
  site/                    project.json, style.css, settings.json
  layouts/<name>/          project.json, body.html, style.css
  templates/<name>/        project.json, body.html, style.css, index.html, fields.json
  pages/<address>/         project.json, body.html, style.css, index.html   (/ → pages/index)
  components/<name>/       linked components (grapesjs-site-pages 2.10+): project.json, body.html, style.css
  content/templates/<id>.json   grapesjs-storage 1.x: a template (a group of fields)
  content/entries/<id>.json     the data of a page (the page's id) or of a standalone entry: values, published values
  content/languages.json        the site's languages { default, enabled }
  forms/<id>.json          the forms of grapesjs-forms, as the editor writes them
  .studio/                 versions, publish state, entries of templates, revisions, the forms' versions,
                           what the editor's form preview sent (submissions/, uploads/) (the studio's own)
```

`project.json` is the GrapesJS project and is what the editor loads.
`body.html` and `style.css` are what the last *Publish* produced and
`index.html` a standalone preview (the site's CSS, the page in its layout):
open it in a browser, or edit `body.html` / `style.css` in another tool.
When the studio starts (or on *reload*, `POST /studio/api/reload`), a
`body.html` or `style.css` that changed outside is taken into the record
(GrapesJS parses it; settings of components plain HTML cannot carry are
lost) and the record gets a new version.

**Content** (grapesjs-storage 1.x: templates as groups of fields, every
page's data, data records under a page, languages) is in `content/`, next to
the design and in git with it; versions in `.studio/content.json`. A data
record is a page with `data_of` (kept in `.studio/state.json`; the archive
format has no field for it); deleting the page deletes its data records.
Entries of 0.x templates (pages with `template_id`) stay in
`.studio/entries.json`, outside the archive.

**Forms** (grapesjs-forms: the *Forms* button, the *Forms* blocks) are kept in
`forms/` by the studio's own copy of luna-forms' API: versions, and the
submissions the editor's *Preview* tab sends, checked by the plugin's rules
(`.studio/submissions/<id>.json`, files in `.studio/uploads/`). *Import → From the
local folder* also writes the folder's content (templates, entries, languages,
which pages are data records) to the application's luna-pages and its forms into the application's
luna-forms (same ids, so the pages' forms keep working; luna-pages points
every published form at luna-forms); *Export → To the local folder* brings them back.

The **theme** (grapesjs-darkreader: the *Theme* tab, the *Theme toggle* block)
is published as data (`<script type="application/json" data-luna-darkreader>`):
luna-pages adds its theme script to such pages, so the site needs no custom
code for it. Dark Reader for the canvas preview comes from the bundle.

## Sign-in on the site (luna-auth)

The **Sign-in** blocks let a site's visitors sign in to luna-auth (the
project's users): drop them on a page or a layout and publish.

| Block | What it is |
|---|---|
| Sign-in button, Sign-up button | `data-luna-auth="signin"` (`data-luna-auth-tab="signup"`): opens the sign-in window — sign in, create an account (with a name), forgotten password, a new password; hidden once signed in. Trait *Then go to*: `data-luna-auth-after="/account"` |
| Sign-out button | `data-luna-auth="signout"`; hidden for guests |
| User menu | a sign-in button and, for signed-in visitors, `{{user.name}}` with a sign-out button |
| Only for signed-in, Only for guests | `data-luna-auth-show="users"` / `"guests"`: a part shown to one kind of visitor (both are shown, outlined, in the canvas) |
| Profile form | `form[data-luna-auth="profile"]`: its `profile.*` inputs are the visitor's own data in luna-auth (`PATCH /v1/me/data`); `user.email` / `user.username` inputs are read-only |
| User name, User email | `{{user.name}}`, `{{user.email}}` |

Placeholders work in text and in `href`, `src`, `alt`, `title`, `value`,
`placeholder`: `{{user.email}}`, `{{user.username}}`, `{{user.id}}`,
`{{user.name}}` (`profile.name`, else the username or the email's name) and
`{{profile.<key>}}` (any of the visitor's `profile.*` data). A guest sees them empty.

**Access of a page** — the *Access* tab of a page's properties: as the parent
page (default), everyone, **only signed-in visitors**, or only guests (a sign-in
page), and where a visitor the page is not for is sent (`access`,
`access.redirect` in the page's values). luna-pages gives the body of a page
only for signed-in visitors (and of the pages under it) only to a visitor whose
token luna-auth confirms; anyone else gets the layout with a gate, and the
runtime fetches the body once the visitor signs in (or sends a guest to the
sign-in page with `?next=`). A page only for guests sends signed-in visitors on.

**Sign-in settings** — the user icon in the options panel: luna-auth's and
luna-pages' public addresses (taken from the dashboard's when the studio is
signed in), the project's **browser key** (`pk_…`, with `auth:login` and
`pages:read`, the site's origins allowed; a server key is refused here and by
luna-pages), the window's language and accent color. They are kept in the
site's values (`auth.*`) and published on every page and layout that needs them
as `<script type="application/json" data-luna-auth-config>`, which luna-pages
keeps as data and answers with its `/runtime/auth.js`. Change them, then publish
again.

The runtime is `src/runtime` (`npm run build:runtime` → `public/runtime/luna-auth.js`;
`npm run sync:pages` copies it into luna-pages). In the studio's preview (and the
dashboard's) it sends nothing anywhere: a switch at the bottom shows the page as
a guest or as a sample visitor. *Export → For GitHub Pages* writes a page only for
signed-in visitors as its gate and adds `luna-auth.js`; its body is fetched
from luna-pages, so upload the site to its application too. On the site,
`window.lunaAuth` (`user`, `data`, `token()`, `open()`, `signOut()`, `on(fn)`) and
the `luna-auth:change` event are there for blueprints.

## Signing in

The studio uses OAuth 2.0's authorization code flow with PKCE against the
dashboard (`/studio/authorize`, `/studio/token`): the browser goes to the
dashboard, you sign in there as usual and allow the studio, and the
dashboard sends the browser back to the studio. The token stays in the
studio's server process and in `~/.luna-studio/credentials.json` (mode 600);
the browser never sees it: the editor's calls go through the studio
(`/studio/remote/<app>/pages|files/…`), which adds it. The dashboard lists
signed-in studios at *Studios* (`/studio/tokens`), where you sign them out;
a sign-in lapses after 30 days without use.

The dashboard accepts callbacks only on your own machine
(`http://localhost:<port>`, `127.0.0.1`, `[::1]`) or the desktop app's scheme
`luna-studio:` (for an Electron build).

## Claude (MCP)

Claude can build and change the site in the open editor: a page from a
description, a section moved, buttons made rounder, a layout with a header
and a footer, a mobile version checked on a screenshot. The studio comes
with an MCP server for that, `lunastudio mcp` (based on grapesjs-mcp):

```
Claude Code ──MCP (stdio)──► lunastudio mcp ──WebSocket (127.0.0.1:<the site's port>)──► the studio's editor
```

In a project made by `lunastudio new` it is all set: `npm start`, keep
the tab open, run `claude` in the project folder. Otherwise:

1. Add the server to Claude Code (in this repository `.mcp.json` already
   does, after `npm run build`):
   ```
   claude mcp add luna-studio -- lunastudio mcp
   ```
   On Windows a global npm command is a `.cmd`, so there:
   `claude mcp add luna-studio -- cmd /c lunastudio mcp`. Claude Desktop:
   the same command and arguments under `mcpServers` in
   `claude_desktop_config.json`.
2. Start the studio with `--mcp` and open it: `lunastudio start ./my-site --mcp --open`
   (in development `STUDIO_MCP=1 npm run dev`). The **MCP** chip in the bar
   turns green when Claude's server is there.
3. Ask Claude: *"make a landing page for a coffee shop: hero, three cards,
   a footer"*, *"put the prices above the reviews"*, *"check it on mobile"*.

Changes go through the GrapesJS and grapesjs-pages APIs in the page: they
show at once, autosave like changes by hand, and Ctrl+Z undoes them. It
works the same on a local folder and on a dashboard's application.

The tools: `editor_status`; the records (pages and linked components):
`list_records`, `open_record`, `create_record` (empty, or `from` another
page), `update_record`, `publish`; components: `save_component`,
`insert_component`, `detach_component`; the open record: `get_page`,
`get_tree`, `add_html`, `update_component`, `remove_component`,
`move_component`, `set_page`, `add_css`, `select_component`, `get_selected`,
`list_blocks`, `add_block`, `set_device`, `get_project_data`,
`load_project_data`, `undo`, `redo`, `screenshot` (desktop, tablet, mobile);
templates and data: `list_templates`, `save_template`, `set_page_template`,
`bind_field`, `get_page_data`, `set_page_data`, `add_data_record`; files:
`upload_file`, `list_files`; the dashboard: `list_apps`, `publish_to_dashboard`
(a local folder's published record to an application, with its files); languages and SEO: `get_site`, `set_site`,
`set_languages`, `set_translation`, `set_canvas_language`, `get_head`,
`check_seo`;
Schema.org: `schema_types`, `mark_schema`, `check_schema`; icons and files for
crawlers: `set_favicon`, `remove_favicon`, `get_site_file`.
There is no tool that runs arbitrary JavaScript.

A Luna site is **pages and components** only. A page holds its whole
design (header and footer included). Pages of one design with different
content are one page with a **template** (a group of fields, the Storage
panel) and a **data record** per item. What repeats across different pages
is a linked component, edited once for every page. The server tells Claude
so and has no tool for layouts or the site stylesheet; the pages sidebar shows pages
and components, and a page's properties have no layout field. (The
records of older sites — layouts, the site's CSS — are still stored,
published and composed in the preview, so such sites keep working.)
A component carries the rules that select its elements by one class or
`#id`, not descendant rules or rules on `body`, `:root` or tags.

**What a site says about itself.** The site's dialog (🔍 in the pages panel) has *Favicons* (made from a picture; one is the site's, the others wait under an
alias for a script, in blueprints "Set favicon") and *robots, sitemap, llms*. robots.txt,
sitemap.xml, llms.txt and llms-full.txt are made from the settings and the published pages each
time they are asked for: `/studio/local/editor/files/<name>` here, `GET /v1/files/<name>` of
luna-pages for an application — the site answers them at its own `/<name>`, and writes the `head`
of `/v1/render` into its `<head>`. What an element is for search engines (a product, its name, its
price) is in the element's settings, *Schema.org*; the blocks of that name are ready parts. Other
languages of a site are not in these files yet, because nothing serves their addresses.

`upload_file` sends files of this computer to the application's luna-files,
where they are **public** and lie in the folder **Assets** — as everything else the studio
sends with a site (the pictures of published pages, the files records name, the page editor's
uploads). It takes them only from the project's folder and
the folders you name: `lunastudio mcp --files <folder>`,
`"mcp": {"files": ["C:/Users/me/Pictures/site"]}` in `lunastudio.json`, or
`LUNA_STUDIO_FILES`; never hidden files, and only images, video, audio,
documents, subtitles, fonts and ZIP archives. A local folder keeps no files:
they go to the application it publishes to.

| | Server (environment / option) | Studio |
| --- | --- | --- |
| port | `GJS_MCP_PORT`, `--port` (default: the site's own) | `--mcp-port <n>`, `STUDIO_MCP=<n>` in dev |
| site folder | `--site <dir>` (default: the project's, or `./site`) | the one it serves |
| token | `GJS_MCP_TOKEN`, `--token` | `GJS_MCP_TOKEN` |
| page origins | `GJS_MCP_ORIGINS` (default localhost, 127.0.0.1, [::1], any port; `*` any) | |
| answer timeout | `GJS_MCP_TIMEOUT_MS` (default 20000) | |

### Several projects, several chats

Every project of the studio has its own MCP port (20000–29999): the local
site folder (from its path) and each application of the dashboard you are
signed in to (from its id). So each project can have its own Claude chat,
and nothing needs configuring:

```
claude mcp add luna-studio -- lunastudio mcp              # the site folder (the project's, or ./site)
claude mcp add luna-gmv    -- lunastudio mcp --app GMV    # an application, by name or id
```

(or `"mcp": {"app": "GMV"}` in `lunastudio.json`, or `LUNA_STUDIO_APP`). With
`--app` the server asks the dashboard for the application's id (the
studio's sign-in, `~/.luna-studio/credentials.json`); when it cannot, the
name is matched against the studio's list.

Each server registers in `~/.luna-studio/mcp/<pid>.json`
(`LUNA_STUDIO_MCP_DIR`). The editor asks the studio for the newest server
of the project the tab shows (`GET /studio/api/mcp`, `?app=<id>&name=<name>`
for an application) before every reconnect and every 3 s. When a port is
taken (a second chat on the same project, another program) the server
takes the next free one and the open editor moves to it; when it exits, the
editor goes back to the other one. A fixed port (`mcp.port` in
`lunastudio.json`, `--port` / `--mcp-port`, `GJS_MCP_PORT`) is one port for
every project, as before; without a project the port is 8765.

The ports are shown:

- by `lunastudio start --mcp`: every project's port (the folder and the
  dashboard's applications), then the open Claude chats on every change:
  ```
    mcp     a port per project (for Claude: lunastudio mcp, --app <name> for an application)
              22461  local folder C:\OSPanel6\home\luna-studio\site
              27310  CVMaker · dashboard.shibisty.com
              23871  GMV · dashboard.shibisty.com
    mcp     [13:32:14] Claude chats open:
              23871  GMV · dashboard.shibisty.com
              22461  local folder C:\OSPanel6\home\luna-studio\site
  ```
- in the editor's project list: `GMV · MCP 23871 ●` (● a chat is open);
- on the **MCP** chip: the port of the tab's project (`MCP :23871 +1` with
  two chats on it); its tooltip lists the open servers of every project;
- to Claude by `editor_status` (`mcp.port`, `mcp.project`).

The WebSocket listens on 127.0.0.1 only and checks the page's `Origin`.
One editor tab at a time is connected (a newer one takes over). The editor's
canvas shows the open record alone (a page without its layout and the
site's CSS); the preview shows them together.

In other pages the bridge is `LunaEditor.mount({ …, mcp: { url, token, onStatus } })`
or the plugin `mcpBridge(options)` from `src/editor/mcpBridge.ts`.

## Embedding and the desktop app

The server is a library too:

```js
import { start, createStudio, studioPlugin } from 'luna-studio';

const { url, close } = await start({ dir: './site', port: 0 });   // the app + the API
// or: createStudio({ dir }).handle as Connect middleware, studioPlugin({ dir }) in a Vite config
```

An Electron shell runs `start()` in its main process, opens `url` in a
`BrowserWindow`, and registers the `luna-studio:` scheme for the sign-in
callback (then it calls `studio.remote.finish(params)` itself).

The editor setup alone is `luna-studio/editor` (`dist/editor/luna-editor.js`,
global `LunaEditor`): `LunaEditor.mount({ container, pagesApi, contentApi, … })`
after the bundle's scripts. luna-dashboard serves the same file.

## The API (under `/studio/`)

| | |
| --- | --- |
| `GET api/state` | the folder, the signed-in dashboards |
| `POST api/sign-in` `{url}` → `{location}`, `GET auth/callback`, `POST api/sign-out`, `POST api/use` | signing in |
| `GET api/apps`, `GET api/me` | the dashboard's applications, the developer |
| `GET api/export.zip` | the folder as an archive |
| `POST api/import` (a ZIP) | replace the folder's designs (entries stay) |
| `POST api/reload` | read the folder again |
| `local/editor/…`, `local/content/…` | the folder as luna-pages offers it: grapesjs-pages' contract v2 and grapesjs-storage's content API |
| `local/forms/…` | the folder's forms: grapesjs-forms' REST contract (`/forms`, `/forms/{id}`, `/forms/{id}/submissions`), `/info` |
| `remote/<app>/pages/…`, `remote/<app>/files/…`, `remote/<app>/forms/…` | the dashboard's editor, files and forms APIs, with the token |
| `GET preview/<id>` | a published page in its layout (sandboxed) |
| `GET fonts/…` | the font catalogues (through the dashboard's public proxy) |

Requests that change something need the header `X-Luna-Studio: 1`, and every
request a `localhost` Host: a web page elsewhere cannot add the header
without a CORS preflight (never answered) and DNS rebinding gets 403.

## Development

```
npm install
npm run dev                 # Vite with hot reload; the site in ./site (STUDIO_DIR), STUDIO_DASHBOARD
npm test                    # vitest: the folder store, the API, the sign-in, the MCP server, the sign-in runtime
npm run build               # the bundle, the sign-in runtime, dist/editor, dist/app, dist/server
npm run build:runtime       # only the sign-in runtime: public/runtime/luna-auth.js
npm run sync:pages [path]   # the runtime into luna-pages' app/render/runtime (then rebuild luna-pages)
npm run bundle              # only the editor bundle: public/editor from node_modules
npm run sync:dashboard [path]   # try a local build in luna-dashboard's resources/editor (before publishing)
```

Every editor file comes from npm: GrapesJS, the official plugins and ours
(`grapesjs-site-pages` — grapesjs-pages' npm name —, `grapesjs-storage`,
`grapesjs-forms`, `grapesjs-darkreader`, `grapesjs-blueprints`, `grapesjs-fonts`,
`grapesjs-sidebar-tools`, `grapesjs-context-menu`, `grapesjs-ruler`,
`grapesjs-cloud-assets`), pinned in `devDependencies`. grapesjs-storage stays
1.5: the content API is the studio's own (`content/`), luna-pages' remote one
follows the same contract.
`npm run bundle` puts them in `public/editor` (git-ignored) with a
`manifest.json` of versions and hashes; see [editor/README.md](editor/README.md).
The server bundles `grapesjs-site-pages/archive` (the archive format). The
published package carries the built app, so it needs only `vite` at run time.

**Releasing the editor to luna-dashboard:** bump the version, `npm publish`,
then in luna-dashboard `go run . editor:update` (it takes the bundle and
`luna-editor.js` from npm, checks them and writes `resources/editor`; the load
order comes with the manifest), and deploy the dashboard.

## License

MIT
