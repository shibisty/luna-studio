# Changelog

## 0.11.0 (2027-01-02)

### A site's files in the application
- What the studio sends to a dashboard application — pictures kept in the pages (`data:` URLs), files
  of the folder the pages name (`images/logo.png`, fonts, a PDF) — are public files of the
  application **in its Assets folder** (`origin: assets`; luna-files makes the folder, public for new
  files, when it is not there). The page editor's asset manager uploads there too. Before, they
  lay at the top of the application's files.
- **Values of records** that name a file of the folder (an image, file or gallery field of
  grapesjs-storage, also inside lists and objects) are sent the same way and name the file's
  address there — on "publish to the dashboard" and on the import of a project archive.
- **Import → Site archive into an application**: designs that were not published in the folder are
  written again with their pictures as the application's files (before, a draft kept the folder's
  paths, which the application cannot show). The status line says how many files went to Assets.
- Needs luna-files with `origin` (Luna of 2027-01-02): an older one answers 400 to a large file's
  reservation and leaves small files at the top.

### Shared applications
- The applications' list marks the ones shared with less than everything — "view only", "no
  publishing", "no deleting" (the `access` the dashboard gives since sharing and roles) — and says
  so once when such an application is opened. The rule stays the dashboard's: what the role does not
  allow is refused there.

### Claude (MCP)
- **`list_apps`**: the dashboard the studio is signed in to, its applications (for one shared with
  you, the access per section) and the application the local folder publishes to.
- **`publish_to_dashboard`**: a record of the local folder that is published here goes to an
  application and is published there — what "Publish → to the dashboard" does by hand; the
  folder's pictures, fonts and `data:` URLs become files of the application's Assets. Data records
  still go with Import → From the local folder.
- The instructions say where a site's files live (the public folder Assets; `upload_file` puts
  them there), that a publish to the dashboard uploads the folder's files by itself, in which order
  to publish (components and the site's styles, then pages), and what a role's refusal means.
- `mcpBridge({ handlers })`: the page an editor lives in can add commands of its own.

### Fixed
- A publish to the dashboard that did not go through (the record is a draft here, the dashboard
  refused) no longer changes the application the folder publishes to.

## 0.10.0 (2026-12-31)

### Export → desktop app (Electron)
- **Desktop app…** in Export ▾ (and `lunastudio export --desktop`): the site as a desktop app for
  Windows, macOS and Linux, React inside. The React, Vue, Angular and Svelte dialogs get a
  checkbox **Also a desktop app (Electron)** (`--desktop` next to `--react | --vue | --angular |
  --svelte`): the same project, with `electron/` added.
- The app's own built server runs inside the app (Electron's `utilityProcess`) on 127.0.0.1 only,
  on a port derived from the name so the window's storage survives restarts; the window, with
  context isolation and the sandbox, opens it. Links to other sites open in the system browser.
- Offline: the server reaches luna-pages through a small cache in the main process
  (`electron/lunaCache.mjs`); what Luna answered is kept on disk and answered again without a network.
- Deep links `<name>://about` (one instance of the app), the menu (Home, Back/Forward, zoom), the
  tray, the window's size and place remembered.
- Installers with electron-builder (NSIS, dmg, AppImage; `npm run desktop:dist`), updates with
  electron-updater when built with `LUNA_UPDATE_URL`. A generated placeholder icon.
- `npm run test:desktop`: Playwright drives Electron — the window, the menu, a link without reload,
  a deep link, the content still there when Luna is gone.
- The built servers take `HOST` (React, Vue, Angular; Svelte already did); Angular's starts when
  `LUNA_SERVE=1`.

### Fixed
- React export: `rows`, `tabIndex`, `maxLength`… are written as numbers (`rows={2}`): the project
  type-checks with forms that have them.

## 0.9.0 (2026-12-31)

### Export → Svelte app
- A new entry in Export ▾, **Svelte app…** (and `lunastudio export --svelte [folder | file.zip]`),
  with the same requirements as React, Vue and Angular: every page at its own address, rendered
  on the server and taken over in the browser, the content API through the app's server with the
  project's key, TypeScript (svelte-check), tests in the project, a PWA as an option.
- A SvelteKit project (Svelte 5, SvelteKit 3): one catch-all route (`src/routes/[...path]`) shows
  the pages of `src/luna/routes.ts`, each page and linked component a `.svelte` file loaded when
  first shown; the fields come from SvelteKit's `load` (fetched on the server, reused in the
  browser); `src/hooks.server.ts` forwards `/api/luna/*` to luna-pages; adapter-node builds a
  server that runs on Node and on Deno (`npm run start:deno`); `$app/env/private` for
  LUNA_PAGES_URL and LUNA_KEY. The PWA is SvelteKit's own service worker (no plugin).
- Checked on a real site: every page pixel-identical to the studio's published page, as in the
  other three targets.

### Browser tests before production, in every exported app
- React, Vue, Angular and Svelte projects carry Playwright tests (`e2e/`, `playwright.config.ts`):
  every page opens with status 200, its title and `data-luna-page`, without uncaught errors,
  console errors, hydration mismatches, failed requests or broken images; links between the pages
  navigate in the app without reloading; fields come from Luna rendered on the server and the key
  is not in the page; the content API is read only; unknown addresses answer 404; the site's files
  (robots.txt, sitemap.xml, llms.txt) are served; the PWA's manifest and service worker.
- `npm run test:e2e` builds the app and starts it with a fake Luna (which also checks the key);
  `BASE_URL=https://staging… npx playwright test` runs the same tests against a deployed app and
  its real Luna. `npm run e2e:install` once for the browser; `E2E_START="npm run start:deno"` for Deno.
- The site map (`src/luna/site.ts`) also lists the site's files and the PWA option; a page's test
  text is no longer a field's placeholder.

## 0.8.0 (2026-12-31)

### Export → Vue app and Angular app
- Two new entries in Export ▾ (and `lunastudio export --vue | --angular [folder | file.zip]`),
  next to the React app, with the same requirements: a route per page at its own address, the
  pages rendered on the server and taken over in the browser, a server for Node or Deno (Hono)
  that forwards the content API to Luna with the project's key, TypeScript, tests in the
  project (`npm test`: the server, every page, the fields, every link), a PWA as an option.
- **Vue:** Vue 3, vue-router, Pinia with Pinia Colada (the page fields fetched on the server and
  handed over), Vite, vue-tsc; the pages and linked components as SFCs (`src/luna/`).
- **Angular:** an Angular CLI project (Angular 22, @angular/build); SSR with AngularAppEngine
  inside the Hono server (one `server.mjs` for Node and Deno); signals and HttpClient
  (`httpResource`, the server's answers reused on hydration); the service worker for the PWA.
  Linked components keep their wrapper as their host, so the markup stays as published.
- What every target takes from the site (pages, components, CSS split, heads, site files,
  images, runtimes) is shared (`src/export/model.ts`). Checked on a real site: every page
  pixel-identical to the studio's published page in all three, client navigation without
  reloads, no hydration errors.

### Fixed
- React export: copies of linked components keep their wrapper as published (it shows its
  content, `display: contents`). Dropping it changed pages whose CSS counts children or names
  the wrapper's class.

## 0.7.5 (2026-12-27)

### Publishing to a dashboard: images and icon fonts
- Images kept in the pages (`data:` URLs — luna-pages drops SVG ones) and the folder's images
  named by a relative path (`images/logo.png`) become public files of the application
  (luna-files) on publishing, and the pages and their projects name those addresses; the same
  content is uploaded once. Publish to the dashboard and Import of a project archive both do it.
- The site's style libraries (grapesjs-scripts: fonts, Font Awesome…) go into the site's CSS as
  `@import`: luna-pages keeps a page's `<link>`s only with custom code. Font Awesome needs
  luna-pages 0.5.2, which lets its stylesheets be imported.

## 0.7.4 (2026-12-27)

### Import of a project archive into an application
- Import → Site archive (ZIP) in an application (signed in to a dashboard) with a studio's project
  archive now brings everything, not only the designs as drafts: the storage (templates,
  languages, the pages' data — under the ids the pages have there), the forms, and it publishes
  what was published in the archive (the site's CSS first, then layouts, components, templates,
  pages), as Publish to the dashboard does. The editor imports the designs, the studio's server
  the rest (`POST /studio/api/app-import`). What luna-pages says on publishing (scripts left
  out without custom code) is shown. A designs-only archive goes through the old dialog.

## 0.7.3 (2026-12-27)

### Fixed
- The studio itself takes a project's folder for its site folder, not only the CLI: `npm run dev`
  of luna-studio (`STUDIO_DIR`, `./site` by default), scripts that call `start()` /
  `createStudio()` and the CLI all open the project's `site/`.

## 0.7.2 (2026-12-27)

### Fixed
- A project's folder opens the project's site even when an empty site was made in that folder by
  a start of an older version (its `manifest.json` no longer hides `site/`).

## 0.7.1 (2026-12-27)

### Fixed
- `lunastudio start <folder>` with a project's folder (the one with `lunastudio.json`) opened an
  empty new site there instead of the project's site (`site/`); `--site <folder>` of `export`,
  `import` and the other commands too. A project's folder now means its site folder, with the
  project's port and MCP settings.

## 0.7.0 (2026-12-27)

### Site archive: the whole project

- Export → **Site archive (ZIP)** of a local folder now has the whole project, not only the designs:
  storage templates, entries and languages (`content/`), forms (`forms/`), data records of
  templates, and the other files of the folder (images, fonts, documents). It is still a design
  archive: a Luna dashboard imports its designs and ignores the rest. Hidden files (other than
  the records), `node_modules`, revisions, form submissions and the dashboard link stay out.
- Import → **Site archive (ZIP)** brings all of it into another studio: designs, storage and forms
  are replaced, files are written; the editor opens the site again. A designs-only archive (from a
  dashboard) changes only the designs, as before. The pages panel's own Export / Import ZIP do
  the same. `lunastudio export` / `import` too.
- The Export and Import menus open above the editor (they were under its toolbar).

### Carbon footprint badge (grapesjs-co2)

- A new block, **Carbon footprint** (Extra): a badge with the CO₂e of a page view,
  calculated with CO2.js (Sustainable Web Design model) and rated A+…F. In the editor it shows
  the estimate of the page in the canvas; on the published page it measures what the visitor's
  browser loaded and redraws itself. Green hosting is checked with the Green Web Foundation
  (automatically by the site's domain, or set to yes / no per badge). Texts are templates:
  `{co2}`, `{size}`, `{requests}`, `{rating}`; a card variant has a second line.
- Badges are published without a script: luna-pages adds its `/runtime/co2.js` to pages that have
  one; the preview, the GitHub Pages export (`co2.js` next to the pages) and the React export
  (`src/luna/Co2.tsx`, the runtime loaded on the client, the badge kept as markup React does not
  own) add the runtime the same way.
- Claude (MCP): puts a badge into the shared footer of the sites it builds, unless you do not want
  it; `get_co2_estimate` tells what the open page weighs and emits.

### Accessibility widget on every site
- grapesjs-accessibility 0.1 (our fork of grapesjs-all-in-one-accessibility):
  the All in One Accessibility® widget, on by default. The universal-access
  button opens its settings (on/off, button colour and position, US or EU
  servers, licence key); they are the site's values `a11y.*`, the canvas
  shows the widget as visitors get it. The visitor's country is never looked
  up (the original asked ipapi.co).
- The widget's script goes on every page: luna-pages adds it to published
  pages (needs luna-pages with `app/render/a11y.go`), the studio to the
  preview, the GitHub Pages export and the React export; publishing to the
  dashboard takes the settings along.
- Claude: `get_accessibility`, `set_accessibility`; the instructions and
  `CLAUDE.md` of `lunastudio new` say to keep it on and match its colour to
  the brand.

### Export → React app
- The published pages as a React project to keep developing: a route per page
  at its own address, rendered on the server (SSR) and taken over in the
  browser (SPA), React Router, Redux Toolkit with RTK Query for the content,
  Vite and TypeScript, a Hono server for Node and Deno that forwards the
  content API to luna-pages with the project's key (the key never reaches the
  browser), tests (Vitest: every page renders, every link leads to a page,
  the fields are filled on the server). "PWA" makes it installable and
  offline (vite-plugin-pwa).
- Pages compiled to JSX, linked components to shared components, fields
  (`data-field`) to bindings loaded before the page renders, `<head>` (SEO,
  Open Graph, Schema.org) per route, robots/sitemap/llms files; CSS every page
  shares is global, the rest scoped to its page (`<html data-luna-page>`).
- Not yet: pages only for signed-in visitors (a notice; their content stays in
  Luna), data records, forms' runtime, scripts — listed in the export's notes.
- Export ▾ → React app… (a dialog: name, PWA), and
  `lunastudio export --react [folder|file.zip] [--pwa]`; into a folder a
  second export rewrites `src/luna/` only.

## 0.6.0 (2026-12-26)

Needs luna-pages with `app/seo` for the same on published sites; with an older
one the editor works as before, the site gets neither the marks nor the files.

### Schema.org, Open Graph, icons, files for crawlers and AI
- grapesjs-site-pages 2.17: semantic components (blocks "Schema.org"; in the
  settings of any element: what it is and which property of the item around
  it), favicons made from a picture, robots.txt, sitemap.xml, llms.txt and
  llms-full.txt with their settings in the site's dialog, the rest of Open
  Graph (video, author, article section and tags, images per language).
- grapesjs-blueprints 0.7: "Set favicon" by the alias, "Restore favicon".
- Claude: `schema_types`, `mark_schema`, `check_schema`, `set_favicon`,
  `remove_favicon`, `get_site_file`; `publish` says what the page's Schema.org
  lacks, `check_seo` also looks at the icon, the social image and robots.
- The local folder: `/studio/local/editor/files/<name>`; the preview has the
  page's whole `<head>`; the export for GitHub Pages too, with robots.txt,
  sitemap.xml, llms.txt, llms-full.txt, the manifest and the icons as files.
- Publishing to the dashboard takes the site's SEO settings along (address,
  name, icons, robots…); a setting changed in the application is kept, with a
  warning. Icons kept in the folder are uploaded to luna-files.

## 0.5.1 (2026-12-25)

### Claude (MCP): templates, data, files, languages
- Pages of one design with different content are a template (a group of
  fields) with data records, not copies: `list_templates`, `save_template`,
  `set_page_template`, `bind_field`, `get_page_data`, `set_page_data`,
  `add_data_record`. The instructions and the `CLAUDE.md` of
  `lunastudio new` said "no templates" and are rewritten.
- `upload_file` and `list_files`: images, video, audio and documents of this
  computer into the application's luna-files (big ones straight to the
  storage). Only from the project's folder and the ones named in `--files`,
  `mcp.files` or `LUNA_STUDIO_FILES`; hidden files and other types are
  refused. A local folder uses the application it publishes to.
- `get_site`, `set_site`, `set_languages`, `set_translation`,
  `set_canvas_language`, `get_head`, `check_seo`.

### Fixed
- `publish` from Claude waits for the page's data: a data record could go out
  with the data of the page that was open before.
- Publishing to the dashboard from the local folder takes the page's data and
  its template along (they stayed behind).

## 0.5.0 (2026-12-24)

### A site is pages and components
- Claude's MCP server knows pages and linked components only: no layouts,
  templates or site stylesheet. `create_record` makes a page, empty or as a
  copy of another (`from`); new tools `save_component`, `insert_component`,
  `detach_component`. The instructions and the `CLAUDE.md` of
  `lunastudio new` say the same.
- A page's properties have no Layout field (when the sidebar hides layouts).
- A copy of a linked component (`<div data-gjsp-component>`) takes no box:
  `[data-gjsp-component]{display:contents}` goes with every publish that
  has copies and into the canvas, so sticky headers and flex/grid items
  behave as on the page itself.
- Older sites with layouts and a site stylesheet still open, publish and
  preview as before.

### Publishing
- **Publish** is the bar's main button: it names the open record and where it
  goes (the local folder, then the dashboard; or the open application).
- From the local folder, signed in to a dashboard, a second confirmation
  publishes the record to one of its applications too (the choice is kept
  in `site/.studio/dashboard.json`). What the record needs and the
  application lacks (its layout, parent pages) is added; the same HTML, CSS
  and `<head>` as the local publish are sent.
- **Export ▾ / Import ▾** menus instead of a row of buttons: site archive
  (ZIP), GitHub Pages export, to / from the local folder.
- GitHub Pages export of the local folder.

### Claude (MCP)
- A port per project: the local folder and every application of the
  dashboard (`lunastudio mcp --app <name|id>`), so several Claude chats work
  at once. Servers register in `~/.luna-studio/mcp`; `lunastudio start`
  prints every project's port and the open chats; the editor's project list
  and the MCP chip show them; `editor_status` says the chat's port.

### Editor
- A footer under the editor: the luna-studio version, and the folder or the
  application (and its dashboard) the editor works on.
- Every control of the bar has the same height.
- Native lists (`<select>`) in the dark theme: the plugins coloured their
  options dark on the dark popup; they now take the theme's colours.
- The canvas shows the site's and the layout's CSS of the open page
  (live preview); preview of the open page.

### Fixes
- The server bundles `grapesjs-forms` (a global install failed with
  `ERR_MODULE_NOT_FOUND`).
