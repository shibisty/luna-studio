# Changelog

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
