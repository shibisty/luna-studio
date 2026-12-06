// vite.config.ts
import { defineConfig } from "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/node_modules/vite/dist/node/index.js";

// src/server/studio.ts
import path7 from "node:path";
import { readArchive } from "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/node_modules/grapesjs-site-pages/dist/archive.js";

// src/server/http.ts
var HttpError = class extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
};
function json(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader("Cache-Control", "no-store");
  Object.entries(headers).forEach(([k, v]) => res.setHeader(k, v));
  if (data === void 0 || status === 204) {
    res.end();
    return;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(data));
}
function fail(res, e) {
  const err = e;
  const status = typeof err?.status === "number" ? err.status : 500;
  if (status === 500) console.error("[luna-studio]", e);
  json(res, status, { error: err?.message || "Internal error", ...err?.errors ? { errors: err.errors } : {} });
}
function readBody(req, limit = 16 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, "The request body is too large."));
        req.destroy();
        return;
      }
      parts.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(parts)));
    req.on("error", reject);
  });
}
async function readJson(req) {
  const b = await readBody(req);
  if (!b.length) return void 0;
  try {
    return JSON.parse(b.toString("utf8"));
  } catch {
    throw new HttpError(400, "The body is not JSON.");
  }
}
function ifMatch(req) {
  const h = req.headers["if-match"];
  if (!h) return null;
  const v = Number(String(h).trim().replace(/^W\//, "").replace(/"/g, ""));
  if (!Number.isInteger(v) || v < 1) throw new HttpError(400, 'If-Match must be a version, e.g. "7".');
  return v;
}
var pathOf = (req) => (req.url || "/").split("?")[0];
var queryOf = (req) => new URLSearchParams((req.url || "").split("?")[1] || "");

// src/server/localApi.ts
import { compose } from "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/node_modules/grapesjs-site-pages/dist/archive.js";

// src/server/authPages.ts
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
var __vite_injected_original_import_meta_url = "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/src/server/authPages.ts";
var runtime = null;
function authRuntime() {
  if (runtime != null) return runtime;
  let dir = path.dirname(fileURLToPath(__vite_injected_original_import_meta_url));
  let file;
  for (let i = 0; i < 4 && !file; i++, dir = path.dirname(dir)) {
    file = [path.join(dir, "dist/app/runtime/luna-auth.js"), path.join(dir, "app/runtime/luna-auth.js"), path.join(dir, "public/runtime/luna-auth.js")].find((f) => existsSync(f));
  }
  if (!file) throw new Error("luna-studio: the sign-in runtime is not built (npm run build:runtime)");
  return runtime = readFileSync(file, "utf8");
}
var AUTH_RUNTIME_PATH = "/runtime/luna-auth.js";
var CONFIG_ATTR = "data-luna-auth-config";
var GATE_ATTR = "data-luna-auth-gate";
function hasAuth(html) {
  return html.includes(CONFIG_ATTR) || html.includes(GATE_ATTR + "=");
}
function accessOf(store, rec) {
  const seen = /* @__PURE__ */ new Set();
  for (let r = rec; r && !seen.has(r.id) && seen.size < 32; r = r.parent_id ? store.records.get(r.parent_id) : void 0) {
    seen.add(r.id);
    const a = r.values?.access;
    if (a === "users" || a === "guests" || a === "public") return a;
  }
  return "public";
}
function settingsElements(html) {
  const out = [];
  const re = /<script\b[^>]*\b(?:data-luna-auth-config|data-luna-darkreader)\b[^>]*>[\s\S]*?<\/script>/gi;
  let m;
  while (m = re.exec(html)) out.push(m[0]);
  return out;
}
var esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function gate(ref, body) {
  return `<div ${GATE_ATTR}="${esc(ref)}"></div>` + settingsElements(body).join("");
}

// src/server/localApi.ts
var COLL = { pages: "page", layouts: "layout", templates: "template", components: "component" };
function wire(r, full = false) {
  if (r.kind === "site") {
    return { name: r.name, settings: r.settings || {}, version: r.version, updated_at: r.updated_at, ...full ? { data: r.data ?? null } : {} };
  }
  const w = { kind: r.kind, id: r.id, name: r.name, version: r.version, created_at: r.created_at, updated_at: r.updated_at };
  if (r.kind === "page") {
    Object.assign(w, {
      slug: r.slug,
      page_kind: r.template_id ? "entry" : "free",
      status: r.status || "draft",
      published_at: r.published_at ?? null,
      layout_id: r.layout_id ?? null,
      template_id: r.template_id ?? null,
      parent_id: r.parent_id ?? null,
      data_of: r.data_of ?? null,
      position: r.position ?? 0
    });
  }
  if (r.kind === "template") w.fields = r.fields || [];
  if (full) {
    w.data = r.data ?? null;
    if (r.kind === "page") w.values = r.values || {};
  }
  return w;
}
var etag = (r) => ({ ETag: `"${r.version}"` });
async function editorApi(store, req, res, path8) {
  const method = (req.method || "GET").toUpperCase();
  try {
    if (path8 === "/site" || path8.startsWith("/site/")) {
      const rest = path8.slice("/site".length);
      if (rest === "" && method === "GET") return json(res, 200, wire(store.get("site", "site"), true), etag(store.get("site", "site")));
      if (rest === "" && method === "PUT") {
        const r = store.putSite(await readJson(req), ifMatch(req));
        return json(res, 200, wire(r, true), etag(r));
      }
      if (rest === "/publish" && method === "POST") {
        const out = store.publish("site", "site", await readJson(req) || {}, ifMatch(req));
        return json(res, 200, { record: wire(out.rec), revision: out.revision, warnings: out.warnings }, etag(out.rec));
      }
      if (rest === "/revisions" && method === "GET") return json(res, 200, { items: store.revisionList("site", "site") });
      throw new HttpError(404, "Not found.");
    }
    const m = path8.match(/^\/(pages|layouts|templates|components)(?:\/([^/]+))?(?:\/(publish|unpublish|revisions)(?:\/(\d+)\/restore)?)?\/?$/);
    if (!m) throw new HttpError(404, "Not found.");
    const kind = COLL[m[1]];
    const id = m[2] ? decodeURIComponent(m[2]) : "";
    const action = m[3];
    if (!id) {
      if (method !== "GET") throw new HttpError(405, "Method not allowed.");
      return json(res, 200, { items: store.list(kind).map((r) => wire(r)) });
    }
    if (!action) {
      if (method === "GET") {
        const r = store.get(kind, id);
        return json(res, 200, wire(r, true), etag(r));
      }
      if (method === "PUT") {
        const { rec, created } = store.put(kind, id, await readJson(req) || {}, ifMatch(req));
        return json(res, created ? 201 : 200, wire(rec, true), etag(rec));
      }
      if (method === "DELETE") {
        store.delete(kind, id, ifMatch(req));
        return json(res, 204);
      }
      throw new HttpError(405, "Method not allowed.");
    }
    if (action === "publish" && method === "POST") {
      const out = store.publish(kind, id, await readJson(req) || {}, ifMatch(req));
      return json(res, 200, { record: wire(out.rec), revision: out.revision, warnings: out.warnings }, etag(out.rec));
    }
    if (action === "unpublish" && method === "POST" && kind === "page") {
      const r = store.unpublish(id, ifMatch(req));
      return json(res, 200, wire(r), etag(r));
    }
    if (action === "revisions" && !m[4] && method === "GET") return json(res, 200, { items: store.revisionList(kind, id) });
    if (action === "revisions" && m[4] && method === "POST") {
      const r = store.restore(kind, id, Number(m[4]), ifMatch(req));
      return json(res, 200, wire(r, true), etag(r));
    }
    throw new HttpError(405, "Method not allowed.");
  } catch (e) {
    fail(res, e);
  }
}
var esc2 = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function previewHtml(store, id) {
  let page;
  try {
    page = store.get("page", id);
  } catch {
    return { status: 404, html: "<!doctype html><p>No such page.</p>" };
  }
  const design = page.template_id ? store.records.get(page.template_id) : page;
  if (!design?.published) return { status: 404, html: '<!doctype html><meta charset="utf-8"><p>Nothing to preview yet: publish it first.</p>' };
  const layout = page.layout_id ? store.records.get(page.layout_id) : void 0;
  const site = store.records.get("site");
  const css = [site?.published?.css, layout?.published?.css, design.published.css].filter(Boolean).join("\n");
  const title = String(page.values?.["seo.title"] || page.name);
  let body = compose(layout?.published?.html, design.published.html || "");
  if (hasAuth(body)) body += `
<script src="${AUTH_RUNTIME_PATH}" defer></script>`;
  return {
    status: 200,
    html: `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc2(title)}</title>
<style>${css.replace(/<\/style/gi, "<\\/style")}</style>
</head>
<body>
${body}
</body>
</html>
`
  };
}

// src/server/ghPagesExport.ts
import { zipSync } from "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/node_modules/fflate/esm/index.mjs";
import { compose as compose2 } from "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/node_modules/grapesjs-site-pages/dist/archive.js";
var esc3 = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function slugToName(slug) {
  const s = slug.replace(/^\/+|\/+$/g, "").replace(/\//g, "-");
  return s || "index";
}
var DARKREADER_CDN = "https://cdn.jsdelivr.net/npm/darkreader@4.9.135/darkreader.min.js";
var fixDarkreaderSrc = (s) => s.split("/editor/darkreader.js").join(DARKREADER_CDN);
function buildGhPagesZip(store, opts = {}) {
  const site = store.records.get("site");
  const pages = store.list("page").filter((r) => r.status === "published" && r.published).filter((r) => !r.template_id);
  if (!pages.length) throw new Error("Nothing is published yet.");
  const fileOf = /* @__PURE__ */ new Map();
  for (const p of pages) if (p.slug) fileOf.set(p.slug.replace(/\/+$/, "") || "/", `${slugToName(p.slug)}.html`);
  function internalLinks(html) {
    return html.replace(/((?:href|src)=")(\/[a-z0-9][a-z0-9\-/]*)("|\/")/gi, (m, pre, addr, post) => {
      const clean = addr.replace(/\/+$/, "") || "/";
      const file = fileOf.get(clean);
      return file ? `${pre}${file}${post.startsWith("/") ? '"' : post}` : m;
    }).replace(/(data-luna-auth-after=")(\/[a-z0-9\-/]*)"/gi, (m, pre, addr) => {
      const file = fileOf.get(addr.replace(/\/+$/, "") || "/");
      return file ? `${pre}${file}"` : m;
    }).replace(/(<script\b[^>]*\bdata-luna-auth-config\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, json2, close) => {
      try {
        const cfg = JSON.parse(json2);
        const r = cfg && cfg.page && cfg.page.redirect;
        const file = typeof r === "string" ? fileOf.get(r.split("?")[0].replace(/\/+$/, "") || "/") : void 0;
        if (!file) return m;
        cfg.page.redirect = file + (r.includes("?") ? r.slice(r.indexOf("?")) : "");
        return open + JSON.stringify(cfg).replace(/</g, "\\u003c") + close;
      } catch {
        return m;
      }
    });
  }
  const cssBlocks = [];
  const seenCss = /* @__PURE__ */ new Set();
  const addCss = (css) => {
    const t = (css || "").trim();
    if (t && !seenCss.has(t)) {
      seenCss.add(t);
      cssBlocks.push(t);
    }
  };
  addCss(site?.published?.css);
  const files = {};
  const enc = new TextEncoder();
  const layoutCache = /* @__PURE__ */ new Map();
  const layoutOf = (id) => {
    if (!id) return void 0;
    if (!layoutCache.has(id)) layoutCache.set(id, store.records.get(id));
    return layoutCache.get(id);
  };
  for (const rec of pages) {
    const layout = layoutOf(rec.layout_id);
    addCss(layout?.published?.css);
    addCss(rec.published.css);
    const own = rec.published.html || "";
    const pageBody = accessOf(store, rec) === "users" ? gate(rec.slug.replace(/\/+$/, "") || "/", own) : own;
    let body = internalLinks(fixDarkreaderSrc(compose2(layout?.published?.html, pageBody)));
    if (hasAuth(body)) {
      body += '\n<script src="luna-auth.js" defer></script>';
      files["luna-auth.js"] = enc.encode(authRuntime());
    }
    const title = esc3(String(rec.values?.["seo.title"] || rec.name));
    const description = rec.values?.["seo.description"] ? `<meta name="description" content="${esc3(String(rec.values["seo.description"]))}">
` : "";
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${description}<link rel="stylesheet" href="style.css">
</head>
<body>
${body}
</body>
</html>
`;
    files[fileOf.get(rec.slug.replace(/\/+$/, "") || "/")] = enc.encode(html);
  }
  files["style.css"] = enc.encode(fixDarkreaderSrc(cssBlocks.join("\n\n")));
  if (opts.domain?.trim()) files["CNAME"] = enc.encode(opts.domain.trim() + "\n");
  return zipSync(files, { mtime: /* @__PURE__ */ new Date() });
}

// src/server/contentStore.ts
import { promises as fs, existsSync as existsSync2 } from "node:fs";
import path2 from "node:path";
var ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
var LANG_RE = /^[a-z]{2,3}-[a-z0-9]{2,4}$/;
var ContentStore = class {
  constructor(dir) {
    this.dir = dir;
  }
  templates = /* @__PURE__ */ new Map();
  entries = /* @__PURE__ */ new Map();
  languages = null;
  state = { templates: {}, entries: {} };
  loaded = null;
  p(...parts) {
    return path2.join(this.dir, ...parts);
  }
  load() {
    if (!this.loaded) this.loaded = this.read();
    return this.loaded;
  }
  /** Read the folder again (after an import or edits outside). */
  reload() {
    this.templates.clear();
    this.entries.clear();
    this.languages = null;
    this.loaded = this.read();
    return this.loaded;
  }
  async read() {
    this.state = await readJsonFile(this.p(".studio", "content.json")) || { templates: {}, entries: {} };
    this.state.templates ||= {};
    this.state.entries ||= {};
    for (const [dir, into] of [
      ["templates", this.templates],
      ["entries", this.entries]
    ]) {
      const d = this.p("content", dir);
      if (!existsSync2(d)) continue;
      for (const f of await fs.readdir(d)) {
        const id = f.replace(/\.json$/, "");
        if (!f.endsWith(".json") || !ID_RE.test(id)) continue;
        const raw = await readJsonFile(path2.join(d, f));
        if (raw && typeof raw === "object") into.set(id, { ...raw, id });
      }
    }
    const l = await readJsonFile(this.p("content", "languages.json"));
    this.languages = l && checkLanguages(l, false) ? l : null;
  }
  meta(kind, id) {
    return this.state[kind][id] || (this.state[kind][id] = { version: 1, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
  }
  bump(m) {
    m.version++;
    m.updated_at = (/* @__PURE__ */ new Date()).toISOString();
  }
  async save(rel, value) {
    const f = this.p(...rel);
    if (value === void 0) await fs.rm(f, { force: true });
    else {
      await fs.mkdir(path2.dirname(f), { recursive: true });
      await fs.writeFile(f, JSON.stringify(value, null, 2) + "\n");
    }
    await fs.mkdir(this.p(".studio"), { recursive: true });
    await fs.writeFile(this.p(".studio", "content.json"), JSON.stringify(this.state, null, 2) + "\n");
  }
  /* ---------------- templates ---------------- */
  templateJSON(t, withData = false) {
    const m = this.meta("templates", t.id);
    return { id: t.id, name: t.name, fields: t.fields || [], version: m.version, updated_at: m.updated_at, ...withData ? { data: t.data ?? null } : {} };
  }
  getTemplate(id) {
    const t = this.templates.get(id);
    if (!t) throw new HttpError(404, "No such template.");
    return t;
  }
  async putTemplate(id, body) {
    if (!ID_RE.test(id)) throw new HttpError(422, "Invalid id.", { id: ["invalid"] });
    if (!body || typeof body !== "object" || !Array.isArray(body.fields)) throw new HttpError(422, "A template has a list of fields.", { fields: ["required"] });
    const cur = this.templates.get(id);
    const t = { id, name: String(body.name ?? cur?.name ?? "").slice(0, 200) || "Template", fields: body.fields };
    if (body.data !== void 0) t.data = body.data;
    else if (cur && cur.data !== void 0) t.data = cur.data;
    const m = this.meta("templates", id);
    if (cur) this.bump(m);
    this.templates.set(id, t);
    const { id: _id, ...file } = t;
    await this.save(["content", "templates", `${id}.json`], file);
    return { t, created: !cur };
  }
  /** Deletes a template; its entries stay (their template_id points nowhere, as the plugin allows). */
  async deleteTemplate(id) {
    this.getTemplate(id);
    this.templates.delete(id);
    delete this.state.templates[id];
    await this.save(["content", "templates", `${id}.json`], void 0);
  }
  /* ---------------- entries ---------------- */
  entryJSON(e) {
    const m = this.meta("entries", e.id);
    return {
      id: e.id,
      template_id: e.template_id,
      name: e.name,
      slug: e.slug,
      status: m.published_at ? "published" : "draft",
      values: e.values || {},
      version: m.version,
      updated_at: m.updated_at,
      published_at: m.published_at ?? null
    };
  }
  getEntry(id) {
    const e = this.entries.get(id);
    if (!e) throw new HttpError(404, "No such entry.");
    return e;
  }
  check(id, ifVersion) {
    if (ifVersion === null) return;
    if (!this.entries.has(id) || this.meta("entries", id).version !== ifVersion) throw new HttpError(412, "The entry was changed in the meantime.");
  }
  /** Values merge; null deletes a key. */
  async putEntry(id, body, ifVersion) {
    if (!ID_RE.test(id)) throw new HttpError(422, "Invalid id.", { id: ["invalid"] });
    this.check(id, ifVersion);
    const cur = this.entries.get(id);
    const template = String(body?.template_id ?? cur?.template_id ?? "");
    if (!template) throw new HttpError(422, "An entry has a template.", { template_id: ["required"] });
    const values = { ...cur?.values || {} };
    if (body?.values && typeof body.values === "object") {
      for (const [k, v] of Object.entries(body.values)) {
        if (v === null) delete values[k];
        else values[k] = v;
      }
    }
    const e = {
      id,
      template_id: template,
      name: String(body?.name ?? cur?.name ?? "").slice(0, 200),
      slug: String(body?.slug ?? cur?.slug ?? "").slice(0, 200),
      values,
      published: cur?.published ?? null
    };
    const m = this.meta("entries", id);
    if (cur) this.bump(m);
    this.entries.set(id, e);
    const { id: _id, ...file } = e;
    await this.save(["content", "entries", `${id}.json`], file);
    return { e, created: !cur };
  }
  async deleteEntry(id, ifVersion) {
    this.getEntry(id);
    this.check(id, ifVersion);
    this.entries.delete(id);
    delete this.state.entries[id];
    await this.save(["content", "entries", `${id}.json`], void 0);
  }
  async publishEntry(id, ifVersion) {
    const e = this.getEntry(id);
    this.check(id, ifVersion);
    e.published = { ...e.values };
    const m = this.meta("entries", id);
    this.bump(m);
    m.published_at = m.updated_at;
    const { id: _id, ...file } = e;
    await this.save(["content", "entries", `${id}.json`], file);
    return e;
  }
  /* ---------------- languages ---------------- */
  async putLanguages(body) {
    const b = body;
    if (!b || !b.default && (!Array.isArray(b.enabled) || !b.enabled.length)) {
      this.languages = null;
      this.state.languages = { version: (this.state.languages?.version || 0) + 1, updated_at: (/* @__PURE__ */ new Date()).toISOString() };
      await this.save(["content", "languages.json"], void 0);
      return { default: "", enabled: [] };
    }
    const l = checkLanguages(body, true);
    const out = { default: l.default, enabled: [l.default, ...l.enabled.filter((c) => c !== l.default)] };
    this.languages = out;
    this.state.languages = { version: (this.state.languages?.version || 0) + 1, updated_at: (/* @__PURE__ */ new Date()).toISOString() };
    await this.save(["content", "languages.json"], out);
    return out;
  }
};
function checkLanguages(v, strict) {
  const l = v;
  const ok = !!l && typeof l === "object" && typeof l.default === "string" && LANG_RE.test(l.default) && Array.isArray(l.enabled) && l.enabled.every((c) => typeof c === "string" && LANG_RE.test(c)) && l.enabled.length <= 200;
  if (!ok && strict) throw new HttpError(422, "Languages: { default, enabled } with codes like uk-ua.", { default: ["invalid"] });
  return ok ? l : null;
}
async function readJsonFile(f) {
  try {
    return JSON.parse(await fs.readFile(f, "utf8"));
  } catch {
    return null;
  }
}
async function contentApi(store, req, res, p) {
  try {
    await store.load();
    const method = (req.method || "GET").toUpperCase();
    if (p === "/languages" || p === "/languages/") {
      if (method === "GET") {
        if (!store.languages) throw new HttpError(404, "The site has no languages.");
        return json(res, 200, store.languages);
      }
      if (method === "PUT") return json(res, 200, await store.putLanguages(await readJson(req)));
      throw new HttpError(405, "Method not allowed.");
    }
    let m = p.match(/^\/templates(?:\/([^/]+))?\/?$/);
    if (m) {
      if (!m[1]) {
        if (method !== "GET") throw new HttpError(405, "Method not allowed.");
        return json(res, 200, { items: [...store.templates.values()].map((t) => store.templateJSON(t)) });
      }
      const id = decodeURIComponent(m[1]);
      if (method === "GET") return json(res, 200, store.templateJSON(store.getTemplate(id), true));
      if (method === "PUT") {
        const { t, created } = await store.putTemplate(id, await readJson(req));
        return json(res, created ? 201 : 200, store.templateJSON(t));
      }
      if (method === "DELETE") {
        await store.deleteTemplate(id);
        return json(res, 204);
      }
      throw new HttpError(405, "Method not allowed.");
    }
    m = p.match(/^\/entries(?:\/([^/]+))?(?:\/(publish))?\/?$/);
    if (m) {
      if (!m[1]) {
        if (method !== "GET") throw new HttpError(405, "Method not allowed.");
        const t = queryOf(req).get("template");
        return json(res, 200, { items: [...store.entries.values()].filter((e) => !t || e.template_id === t).map((e) => store.entryJSON(e)) });
      }
      const id = decodeURIComponent(m[1]);
      const tag = (e) => ({ ETag: `"${store.entryJSON(e).version}"` });
      if (m[2]) {
        if (method !== "POST") throw new HttpError(405, "Method not allowed.");
        const e = await store.publishEntry(id, ifMatch(req));
        return json(res, 200, store.entryJSON(e), tag(e));
      }
      if (method === "GET") {
        const e = store.getEntry(id);
        return json(res, 200, store.entryJSON(e), tag(e));
      }
      if (method === "PUT") {
        const { e, created } = await store.putEntry(id, await readJson(req), ifMatch(req));
        return json(res, created ? 201 : 200, store.entryJSON(e), tag(e));
      }
      if (method === "DELETE") {
        await store.deleteEntry(id, ifMatch(req));
        return json(res, 204);
      }
      throw new HttpError(405, "Method not allowed.");
    }
    throw new HttpError(404, "Not found.");
  } catch (e) {
    fail(res, e);
  }
}

// src/server/formsStore.ts
import { promises as fs2, existsSync as existsSync3 } from "node:fs";
import { randomUUID } from "node:crypto";
import path3 from "node:path";
import { normalizeForm, validateSubmission } from "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/node_modules/grapesjs-forms/dist/grapesjs-forms.js";
var ID_RE2 = /^[A-Za-z0-9_-]{1,64}$/;
var KEEP = 500;
var FormsStore = class {
  constructor(dir) {
    this.dir = dir;
  }
  forms = /* @__PURE__ */ new Map();
  loaded = null;
  get formsDir() {
    return path3.join(this.dir, "forms");
  }
  get studioDir() {
    return path3.join(this.dir, ".studio");
  }
  load() {
    if (!this.loaded) this.loaded = this.read();
    return this.loaded;
  }
  /** Read the folder again (edits outside). */
  reload() {
    this.forms.clear();
    this.loaded = this.read();
    return this.loaded;
  }
  async read() {
    const meta = await readJsonFile2(path3.join(this.studioDir, "forms.json")) || {};
    if (!existsSync3(this.formsDir)) return;
    for (const f of await fs2.readdir(this.formsDir)) {
      const id = f.replace(/\.json$/, "");
      if (!f.endsWith(".json") || !ID_RE2.test(id)) continue;
      const raw = await readJsonFile2(path3.join(this.formsDir, f));
      if (!raw || typeof raw !== "object") continue;
      const st = await fs2.stat(path3.join(this.formsDir, f));
      const m = meta[id] || { version: 1, created_at: st.birthtime.toISOString(), updated_at: st.mtime.toISOString() };
      this.forms.set(id, { ...toWrite(raw), id, ...m });
    }
  }
  list() {
    return [...this.forms.values()].sort((a, b) => a.updated_at < b.updated_at ? 1 : -1);
  }
  get(id) {
    const f = this.forms.get(id);
    if (!f) throw new HttpError(404, "No such form.");
    return f;
  }
  async put(id, body, version) {
    if (!ID_RE2.test(id)) throw new HttpError(422, 'The id may have letters, digits, "-" and "_" (64 at most).', { id: ["invalid"] });
    if (!body || typeof body !== "object" || !Array.isArray(body.fields)) throw new HttpError(422, "A form has a name and fields.", { fields: ["required"] });
    const cur = this.forms.get(id);
    if (version !== null && (!cur || cur.version !== version)) throw new HttpError(412, "The form was changed in the meantime.");
    const now2 = (/* @__PURE__ */ new Date()).toISOString();
    const form = {
      ...toWrite(body),
      id,
      version: cur ? cur.version + 1 : 1,
      created_at: cur ? cur.created_at : now2,
      updated_at: now2
    };
    this.forms.set(id, form);
    await fs2.mkdir(this.formsDir, { recursive: true });
    await fs2.writeFile(path3.join(this.formsDir, `${id}.json`), JSON.stringify(toWrite(form), null, 2) + "\n");
    await this.saveMeta();
    return { form, created: !cur };
  }
  async remove(id) {
    this.get(id);
    this.forms.delete(id);
    await fs2.rm(path3.join(this.formsDir, `${id}.json`), { force: true });
    await fs2.rm(this.submissionsFile(id), { force: true });
    await fs2.rm(path3.join(this.studioDir, "uploads", id), { recursive: true, force: true });
    await this.saveMeta();
  }
  async saveMeta() {
    const meta = {};
    for (const f of this.forms.values()) meta[f.id] = { version: f.version, created_at: f.created_at, updated_at: f.updated_at };
    await fs2.mkdir(this.studioDir, { recursive: true });
    await fs2.writeFile(path3.join(this.studioDir, "forms.json"), JSON.stringify(meta, null, 2) + "\n");
  }
  submissionsFile(id) {
    return path3.join(this.studioDir, "submissions", `${id}.json`);
  }
  async submissions(id) {
    this.get(id);
    return await readJsonFile2(this.submissionsFile(id)) || [];
  }
  /**
   * A submission, checked by the plugin's own rules. Files are kept next
   * to it; a filled honeypot is answered like a success and not kept.
   */
  async submit(id, data, meta, files) {
    const form = this.get(id);
    const def = normalizeForm(form);
    const byField = /* @__PURE__ */ new Map();
    files.forEach((f) => byField.set(f.field, [...byField.get(f.field) || [], { name: f.name, size: f.bytes.length, type: f.type }]));
    const raw = { ...data };
    byField.forEach((list2, field) => raw[field] = list2.map((x) => x.name));
    const r = validateSubmission(def, raw);
    if (r.spam) return null;
    if (!r.ok) throw new HttpError(422, "Check the highlighted fields.", r.errors);
    const sid = randomUUID();
    const clean = { ...r.data };
    byField.forEach((list2, field) => clean[field] = list2);
    if (files.length) {
      const dir = path3.join(this.studioDir, "uploads", id, sid);
      await fs2.mkdir(dir, { recursive: true });
      for (const f of files) await fs2.writeFile(path3.join(dir, path3.basename(f.name).replace(/[\\/:*?"<>|]/g, "_") || "file"), f.bytes);
    }
    const sub = { id: sid, form_id: id, data: clean, meta: { ...pick(meta, ["url", "referrer", "lang", "page_id"]), preview: true }, created_at: (/* @__PURE__ */ new Date()).toISOString() };
    const list = [sub, ...await this.submissions(id)].slice(0, KEEP);
    await fs2.mkdir(path3.dirname(this.submissionsFile(id)), { recursive: true });
    await fs2.writeFile(this.submissionsFile(id), JSON.stringify(list) + "\n");
    return sub;
  }
  async deleteSubmission(id, sid) {
    const list = await this.submissions(id);
    const next = list.filter((s) => s.id !== sid);
    if (next.length === list.length) throw new HttpError(404, "No such submission.");
    await fs2.writeFile(this.submissionsFile(id), JSON.stringify(next) + "\n");
    await fs2.rm(path3.join(this.studioDir, "uploads", id, sid), { recursive: true, force: true });
  }
};
function toWrite(raw) {
  const out = {
    name: typeof raw.name === "string" ? raw.name : "",
    fields: Array.isArray(raw.fields) ? raw.fields : []
  };
  if (raw.settings && typeof raw.settings === "object") out.settings = raw.settings;
  if (raw.attrs && typeof raw.attrs === "object") out.attrs = raw.attrs;
  return out;
}
function pick(o, keys) {
  const out = {};
  keys.forEach((k) => {
    if (typeof o[k] === "string") out[k] = String(o[k]).slice(0, 2048);
  });
  return out;
}
async function readJsonFile2(f) {
  try {
    return JSON.parse(await fs2.readFile(f, "utf8"));
  } catch {
    return null;
  }
}
async function formsApi(store, req, res, p) {
  await store.load();
  const method = (req.method || "GET").toUpperCase();
  const etag2 = (f) => ({ ETag: `"${f.version}"` });
  if (p === "/info" && method === "GET") return json(res, 200, { submit_url: "/studio/local/forms", runtime_url: "/editor/grapesjs-forms-runtime.js", files: true });
  if ((p === "/forms" || p === "/forms/") && method === "GET") return json(res, 200, { items: store.list() });
  let m = p.match(/^\/forms\/([^/]+)\/?$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (method === "GET") {
      const f = store.get(id);
      return json(res, 200, f, etag2(f));
    }
    if (method === "PUT") {
      const { form, created } = await store.put(id, await readJson(req), ifMatch(req));
      return json(res, created ? 201 : 200, form, etag2(form));
    }
    if (method === "DELETE") {
      await store.remove(id);
      return json(res, 204);
    }
    throw new HttpError(405, "Method not allowed.");
  }
  m = p.match(/^\/forms\/([^/]+)\/submissions(?:\/([^/]+))?\/?$/);
  if (m) {
    const id = decodeURIComponent(m[1]);
    if (m[2]) {
      if (method !== "DELETE") throw new HttpError(405, "Method not allowed.");
      await store.deleteSubmission(id, decodeURIComponent(m[2]));
      return json(res, 204);
    }
    if (method === "GET") {
      const q = queryOf(req);
      const limit = Math.min(Math.max(Number(q.get("limit")) || 50, 1), 200);
      const offset = Math.max(Number(q.get("offset")) || 0, 0);
      const all = await store.submissions(id);
      return json(res, 200, { items: all.slice(offset, offset + limit), total: all.length });
    }
    if (method === "POST") {
      const { data, meta, files } = await readSubmission(req);
      const sub = await store.submit(id, data, meta, files);
      return json(res, 201, { id: sub ? sub.id : randomUUID() });
    }
    throw new HttpError(405, "Method not allowed.");
  }
  throw new HttpError(404, "Not found.");
}
async function readSubmission(req) {
  const ct = String(req.headers["content-type"] || "");
  if (!/^multipart\/form-data/i.test(ct)) {
    const b = await readJson(req) || {};
    return { data: obj(b.data), meta: obj(b.meta), files: [] };
  }
  const body = await readBody(req, 64 * 1024 * 1024);
  const fd = await new Response(body, { headers: { "content-type": ct } }).formData();
  const data = {};
  const files = [];
  let meta = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string") {
      if (v.size) files.push({ field: k, name: v.name, type: v.type, bytes: Buffer.from(await v.arrayBuffer()) });
      continue;
    }
    if (k === "_meta") {
      try {
        meta = obj(JSON.parse(v));
      } catch {
        meta = {};
      }
      continue;
    }
    const prev = data[k];
    data[k] = prev === void 0 ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return { data, meta, files };
}
var obj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : {};

// src/server/remote.ts
import { createHash, randomBytes } from "node:crypto";
import { promises as fs3 } from "node:fs";
import os from "node:os";
import path4 from "node:path";
var CLIENT_ID = "luna-studio";
var b64url = (b) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var isLocalHost = (host) => /^(localhost|127\.|\[::1\]|.*\.(local|test)$)/i.test(host);
function normalizeDashboard(raw) {
  let s = String(raw || "").trim();
  if (!s) throw new HttpError(422, "Enter the dashboard address.");
  if (!/^https?:\/\//i.test(s)) s = (isLocalHost(s.split(/[/:]/)[0]) ? "http://" : "https://") + s;
  let u;
  try {
    u = new URL(s);
  } catch {
    throw new HttpError(422, "Not an address.");
  }
  if (u.protocol !== "https:" && !isLocalHost(u.hostname)) {
    throw new HttpError(422, "Use https (plain http only for localhost or *.local/*.test).");
  }
  return `${u.protocol}//${u.host}${u.pathname.replace(/\/+$/, "")}`;
}
var Remote = class {
  constructor(file = path4.join(os.homedir(), ".luna-studio", "credentials.json"), fetchImpl = globalThis.fetch.bind(globalThis)) {
    this.file = file;
    this.fetchImpl = fetchImpl;
  }
  creds = { accounts: [] };
  pending = /* @__PURE__ */ new Map();
  loaded = false;
  async load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const c = JSON.parse(await fs3.readFile(this.file, "utf8"));
      if (Array.isArray(c.accounts)) this.creds = c;
    } catch {
    }
  }
  async save() {
    await fs3.mkdir(path4.dirname(this.file), { recursive: true });
    await fs3.writeFile(this.file, JSON.stringify(this.creds, null, 2) + "\n", { mode: 384 });
  }
  async account(url) {
    await this.load();
    const u = url || this.creds.current;
    const a = this.creds.accounts.find((x) => x.url === u);
    if (a?.expires_at && Date.parse(a.expires_at) < Date.now()) return void 0;
    return a;
  }
  async accounts() {
    await this.load();
    return this.creds.accounts;
  }
  /** Starts a sign-in: the address to send the browser to. */
  async begin(dashboard, origin, back = "/") {
    const url = normalizeDashboard(dashboard);
    const verifier = b64url(randomBytes(32));
    const challenge = b64url(createHash("sha256").update(verifier).digest());
    const state = b64url(randomBytes(16));
    const redirect = `${origin.replace(/\/+$/, "")}/studio/auth/callback`;
    for (const [k, v] of this.pending) if (Date.now() - v.at > 6e5) this.pending.delete(k);
    this.pending.set(state, { url, verifier, redirect, at: Date.now(), back });
    const q = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: redirect,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      name: `Luna Studio (${os.hostname()})`
    });
    return `${url}/studio/authorize?${q}`;
  }
  /** The callback: exchanges the code; returns where to send the browser. */
  async finish(params) {
    const state = params.get("state") || "";
    const p = this.pending.get(state);
    if (!p) throw new HttpError(400, "This sign-in expired or was not started here. Try again.");
    this.pending.delete(state);
    if (params.get("error")) throw new HttpError(403, params.get("error_description") || "The dashboard did not allow the sign-in.");
    const code = params.get("code");
    if (!code) throw new HttpError(400, "No code from the dashboard.");
    const r = await this.fetchImpl(`${p.url}/studio/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ grant_type: "authorization_code", code, code_verifier: p.verifier, redirect_uri: p.redirect, client_id: CLIENT_ID })
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok || !body.access_token) throw new HttpError(502, body.error_description || body.error || `The dashboard answered ${r.status}.`);
    await this.load();
    const acc = {
      url: p.url,
      token: body.access_token,
      developer: body.developer || {},
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      expires_at: body.expires_in ? new Date(Date.now() + Number(body.expires_in) * 1e3).toISOString() : null
    };
    this.creds.accounts = [...this.creds.accounts.filter((a) => a.url !== p.url), acc];
    this.creds.current = p.url;
    await this.save();
    return p.back || "/";
  }
  /** Signs out: the dashboard revokes the token, this file forgets it. */
  async signOut(url) {
    const a = await this.account(url);
    if (!a) return;
    await this.fetchImpl(`${a.url}/studio/revoke`, { method: "POST", headers: { Authorization: `Bearer ${a.token}` } }).catch(() => void 0);
    this.creds.accounts = this.creds.accounts.filter((x) => x.url !== a.url);
    if (this.creds.current === a.url) this.creds.current = this.creds.accounts[0]?.url;
    await this.save();
  }
  async use(url) {
    await this.load();
    if (!this.creds.accounts.some((a) => a.url === url)) throw new HttpError(404, "Not signed in there.");
    this.creds.current = url;
    await this.save();
  }
  /** A JSON call to the dashboard's studio API with the token. */
  async call(pathname, url) {
    const a = await this.account(url);
    if (!a) throw new HttpError(401, "Sign in to a Luna dashboard first.");
    const r = await this.fetchImpl(`${a.url}${pathname}`, { headers: { Authorization: `Bearer ${a.token}`, Accept: "application/json" } });
    if (r.status === 401) {
      this.creds.accounts = this.creds.accounts.filter((x) => x.url !== a.url);
      await this.save();
      throw new HttpError(401, "The dashboard signed this studio out. Sign in again.");
    }
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new HttpError(r.status, body.error || `The dashboard answered ${r.status}.`);
    return body;
  }
  /**
   * Forwards an editor call to the dashboard: `service` is `pages`,
   * `files` or `forms`, `rest` the path after `/api`. Bodies are passed through as
   * bytes (JSON, multipart uploads); the validators and the version
   * headers both ways.
   */
  async proxy(req, res, app, service, rest, query) {
    const a = await this.account();
    if (!a) throw new HttpError(401, "Sign in to a Luna dashboard first.");
    if (/(^|\/)(\.|%2e){1,2}(\/|$)/i.test(rest) || /%2f|%5c|\\/i.test(rest) || !/^[a-z0-9-]{1,64}$/i.test(app)) {
      throw new HttpError(400, "Bad path.");
    }
    const method = (req.method || "GET").toUpperCase();
    const headers = { Authorization: `Bearer ${a.token}` };
    for (const h of ["content-type", "accept", "if-match", "if-none-match"]) {
      const v = req.headers[h];
      if (v) headers[h] = String(v);
    }
    const body = method === "GET" || method === "HEAD" ? void 0 : await readBody(req, 64 * 1024 * 1024);
    const target = `${a.url}/studio/v1/apps/${encodeURIComponent(app)}/${service}/api${rest}${query ? `?${query}` : ""}`;
    const r = await this.fetchImpl(target, { method, headers, body, redirect: "manual" });
    res.statusCode = r.status;
    for (const h of ["content-type", "etag", "location", "cache-control"]) {
      const v = r.headers.get(h);
      if (v) res.setHeader(h, v);
    }
    res.end(Buffer.from(await r.arrayBuffer()));
  }
};

// src/server/siteStore.ts
import { promises as fs4, existsSync as existsSync4 } from "node:fs";
import { randomUUID as randomUUID2 } from "node:crypto";
import path5 from "node:path";
import { archiveFiles, packArchive, readArchiveFiles } from "file:///sessions/rcw-013ersvyu4zd7lwfwefs58gb/mnt/luna-studio/node_modules/grapesjs-site-pages/dist/archive.js";
var KEEP_REVISIONS = 20;
var now = () => (/* @__PURE__ */ new Date()).toISOString();
var SITE_ID = "site";
var StoreError = class extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
};
var invalid = (field, msg) => new StoreError(422, "The given data was invalid.", { [field]: [msg] });
var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function normalizeSlug(raw) {
  const parts = String(raw || "").toLowerCase().split("/").map(
    (p) => p.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  ).filter(Boolean);
  return "/" + parts.join("/");
}
var OWNED = /* @__PURE__ */ new Set(["project.json", "body.html", "style.css", "index.html", "fields.json", "settings.json"]);
var SiteStore = class {
  constructor(dir, opts = {}) {
    this.dir = dir;
    this.opts = opts;
  }
  records = /* @__PURE__ */ new Map();
  revisions = /* @__PURE__ */ new Map();
  written = /* @__PURE__ */ new Map();
  timer = null;
  saving = Promise.resolve();
  dirtyRevisions = /* @__PURE__ */ new Set();
  /** Records that were taken from HTML edited outside, at the last load. */
  edited = [];
  /* ------------------------- disk ------------------------- */
  get studioDir() {
    return path5.join(this.dir, ".studio");
  }
  /** Reads the folder (creates an empty site when there is none). */
  async load() {
    await fs4.mkdir(this.dir, { recursive: true });
    this.records.clear();
    this.revisions.clear();
    this.written.clear();
    const files = {};
    const walk = async (rel) => {
      const abs = path5.join(this.dir, rel);
      for (const e of await fs4.readdir(abs, { withFileTypes: true })) {
        if (e.name.startsWith(".") || e.name === "node_modules") continue;
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await walk(r);
        else if (rel === "" ? e.name === "manifest.json" : OWNED.has(e.name)) files[r] = await fs4.readFile(path5.join(abs, e.name), "utf8");
      }
    };
    await walk("");
    const state = await this.readJson(path5.join(this.studioDir, "state.json")) || { records: {} };
    const t = now();
    if (files["manifest.json"]) {
      const arc = readArchiveFiles(files);
      this.edited = arc.edited;
      for (const a of arc.records) {
        const st = state.records[a.id] || { version: 1, created_at: t, updated_at: t };
        const rec = { kind: a.kind, id: a.id, name: a.name, version: st.version, created_at: st.created_at, updated_at: st.updated_at, data: a.data };
        if (a.kind === "page") {
          rec.slug = a.slug ? normalizeSlug(a.slug) : "/" + (a.name || "page");
          rec.parent_id = a.parentId ?? null;
          rec.layout_id = a.layoutId ?? null;
          rec.template_id = null;
          rec.position = a.position ?? 0;
          rec.values = a.values || {};
          rec.status = st.status || "draft";
          rec.published_at = st.published_at ?? null;
          rec.data_of = st.data_of ?? null;
        }
        if (a.kind === "template") rec.fields = a.fields || [];
        if (a.kind === "site") rec.settings = a.values || {};
        if (a.html != null || a.css != null) rec.published = { ...a.kind === "site" ? {} : { html: a.html ?? "" }, css: a.css ?? "" };
        if (arc.edited.includes(a.id)) rec.version++;
        this.records.set(rec.id, rec);
      }
      Object.entries(files).forEach(([p, s]) => this.written.set(p, s));
    }
    for (const e of await this.readJson(path5.join(this.studioDir, "entries.json")) || []) {
      if (e && e.id && e.template_id) this.records.set(e.id, { ...e, kind: "page" });
    }
    if (!this.records.has(SITE_ID)) {
      this.records.set(SITE_ID, { kind: "site", id: SITE_ID, name: path5.basename(path5.resolve(this.dir)), version: 1, created_at: t, updated_at: t, data: null, settings: {} });
    }
    const revDir = path5.join(this.studioDir, "revisions");
    if (existsSync4(revDir)) {
      for (const f of await fs4.readdir(revDir)) {
        if (!f.endsWith(".json")) continue;
        const list = await this.readJson(path5.join(revDir, f));
        if (Array.isArray(list)) this.revisions.set(f.slice(0, -5), list);
      }
    }
    if (!files["manifest.json"] || this.edited.length) this.changed();
  }
  async readJson(file) {
    try {
      return JSON.parse(await fs4.readFile(file, "utf8"));
    } catch {
      return void 0;
    }
  }
  /** The designs as archive records (no entries). */
  archiveRecords() {
    const out = [];
    const order = ["site", "component", "layout", "template", "page"];
    const recs = [...this.records.values()].filter((r) => !(r.kind === "page" && r.template_id)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.created_at.localeCompare(b.created_at));
    for (const r of recs) {
      const a = { id: r.id, kind: r.kind, name: r.name, data: r.data ?? null };
      if (r.kind === "page") {
        a.slug = r.slug;
        a.parentId = r.parent_id ?? null;
        a.layoutId = r.layout_id ?? null;
        a.position = r.position ?? 0;
        if (r.values && Object.keys(r.values).length) a.values = r.values;
      }
      if (r.kind === "template") a.fields = r.fields || [];
      if (r.kind === "site") a.values = r.settings || {};
      if (r.published) {
        if (r.kind !== "site") a.html = r.published.html ?? "";
        a.css = r.published.css;
      }
      out.push(a);
    }
    return out;
  }
  /** The site as a ZIP (what the folder holds, without `.studio`). */
  zip() {
    const site = this.records.get(SITE_ID);
    return packArchive(this.archiveRecords(), { generator: "luna-studio", source: "local", name: site?.name || void 0 });
  }
  /** Something changed: write soon. */
  changed() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.opts.saveDelay ?? 200);
  }
  /** Writes what changed now. */
  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.saving = this.saving.then(() => this.write()).catch((e) => console.error("[luna-studio] cannot save the site:", e));
    return this.saving;
  }
  async write() {
    const site = this.records.get(SITE_ID);
    const files = archiveFiles(this.archiveRecords(), { generator: "luna-studio", name: site?.name || void 0 });
    const prev = this.written.get("manifest.json");
    if (prev) {
      const strip = (s) => s.replace(/"createdAt": "[^"]*",/, "");
      if (strip(prev) === strip(files["manifest.json"])) files["manifest.json"] = prev;
    }
    for (const [p, s] of Object.entries(files)) {
      if (this.written.get(p) === s) continue;
      const abs = path5.join(this.dir, p);
      await fs4.mkdir(path5.dirname(abs), { recursive: true });
      await fs4.writeFile(abs, s);
      this.written.set(p, s);
    }
    for (const p of [...this.written.keys()]) {
      if (p in files) continue;
      this.written.delete(p);
      await fs4.rm(path5.join(this.dir, p), { force: true });
      let d = path5.dirname(path5.join(this.dir, p));
      while (d.startsWith(path5.resolve(this.dir) + path5.sep)) {
        try {
          await fs4.rmdir(d);
        } catch {
          break;
        }
        d = path5.dirname(d);
      }
    }
    await fs4.mkdir(path5.join(this.studioDir, "revisions"), { recursive: true });
    const state = { records: {} };
    for (const r of this.records.values()) {
      if (r.kind === "page" && r.template_id) continue;
      state.records[r.id] = {
        version: r.version,
        created_at: r.created_at,
        updated_at: r.updated_at,
        ...r.kind === "page" ? { status: r.status, published_at: r.published_at ?? null, ...r.data_of ? { data_of: r.data_of } : {} } : {}
      };
    }
    await this.writeIfChanged(".studio/state.json", JSON.stringify(state, null, 2) + "\n");
    const entries = [...this.records.values()].filter((r) => r.kind === "page" && r.template_id);
    await this.writeIfChanged(".studio/entries.json", JSON.stringify(entries, null, 2) + "\n");
    for (const id of this.dirtyRevisions) {
      const list = this.revisions.get(id);
      const f = path5.join(this.studioDir, "revisions", `${id}.json`);
      if (list && list.length) await fs4.writeFile(f, JSON.stringify(list) + "\n");
      else await fs4.rm(f, { force: true });
    }
    this.dirtyRevisions.clear();
    await this.writeIfChanged(".studio/README.txt", "luna-studio keeps versions, publish state, entries and revisions here.\nThe rest of the folder is a grapesjs-pages site archive.\n");
  }
  async writeIfChanged(rel, s) {
    if (this.written.get(rel) === s) return;
    await fs4.writeFile(path5.join(this.dir, rel), s);
    this.written.set(rel, s);
  }
  /* ------------------------- records ------------------------- */
  get(kind, id) {
    const r = this.records.get(kind === "site" ? SITE_ID : id.toLowerCase());
    if (!r || r.kind !== kind) throw new StoreError(404, "Not found.");
    return r;
  }
  list(kind) {
    return [...this.records.values()].filter((r) => r.kind === kind).sort((a, b) => (kind === "page" ? (a.position ?? 0) - (b.position ?? 0) : 0) || a.created_at.localeCompare(b.created_at));
  }
  check(rec, ifMatch2) {
    if (ifMatch2 == null) return;
    if (!rec || rec.version !== ifMatch2) throw new StoreError(412, "Changed since you loaded it (If-Match does not match the current version).");
  }
  bump(rec) {
    rec.version++;
    rec.updated_at = now();
  }
  freeSlug(base, self) {
    const taken = (s) => [...this.records.values()].some((r) => r.kind === "page" && r.id !== self && r.slug === s);
    if (!taken(base)) return base;
    for (let n = 2; n < 1e3; n++) if (!taken(`${base}-${n}`)) return `${base}-${n}`;
    throw invalid("slug", `Choose a slug: ${base} is taken.`);
  }
  ref(field, value, kind, self) {
    if (value === void 0) return void 0;
    if (value === null || value === "") return null;
    const id = String(value).toLowerCase();
    if (!UUID_RE.test(id)) throw invalid(field, "Not an id.");
    if (self && id === self) throw invalid(field, "A page cannot be its own parent.");
    const r = this.records.get(id);
    if (!r || r.kind !== kind) throw invalid(field, `No such ${kind}.`);
    return id;
  }
  /** PUT of a layout, template or page (contract v2). Returns the record and whether it was created. */
  put(kind, rawId, body, ifMatch2) {
    const id = rawId.toLowerCase();
    if (!UUID_RE.test(id)) throw invalid("id", "The id must be a UUID the editor generates.");
    const cur = this.records.get(id);
    if (cur && cur.kind !== kind) throw invalid("id", "This id belongs to another kind of record.");
    this.check(cur, ifMatch2);
    if (!cur && ifMatch2 != null) throw new StoreError(412, "Gone.");
    const name = String(body?.name ?? "").trim();
    if (!name) throw invalid("name", "The name is required.");
    if (name.length > 200) throw invalid("name", "At most 200 characters.");
    const t = now();
    const rec = cur ? { ...cur } : { kind, id, name, version: 0, created_at: t, updated_at: t, data: null };
    rec.name = name;
    if (body.data !== void 0 && body.data !== null) rec.data = body.data;
    if (kind === "template") {
      if (body.fields !== void 0) {
        if (!Array.isArray(body.fields)) throw invalid("fields", "A list of fields.");
        rec.fields = body.fields;
      } else rec.fields = rec.fields || [];
    }
    if (kind === "page") {
      const layout = this.ref("layout_id", body.layout_id, "layout");
      const template = this.ref("template_id", body.template_id, "template");
      const parent = this.ref("parent_id", body.parent_id, "page", id);
      const dataOf = this.ref("data_of", body.data_of, "page", id);
      if (dataOf !== void 0) rec.data_of = dataOf;
      rec.data_of ??= null;
      if (layout !== void 0) rec.layout_id = layout;
      if (template !== void 0) rec.template_id = template;
      if (parent !== void 0) rec.parent_id = parent;
      rec.layout_id ??= null;
      rec.template_id ??= null;
      rec.parent_id ??= null;
      if (body.position !== void 0) rec.position = Math.trunc(Number(body.position) || 0);
      rec.position ??= 0;
      if (body.slug !== void 0) {
        const s = normalizeSlug(body.slug);
        if ([...this.records.values()].some((r) => r.kind === "page" && r.id !== id && r.slug === s)) {
          throw invalid("slug", `Another page already has the slug ${s}.`);
        }
        rec.slug = s;
      } else if (!rec.slug) rec.slug = this.freeSlug(normalizeSlug(name) === "/" ? "/page" : normalizeSlug(name), id);
      rec.values = { ...rec.values || {} };
      if (body.values && typeof body.values === "object") {
        Object.entries(body.values).forEach(([k, v]) => {
          if (v === null) delete rec.values[k];
          else rec.values[k] = v;
        });
      }
      rec.status ??= "draft";
      rec.published_at ??= null;
    }
    this.bump(rec);
    this.records.set(id, rec);
    this.changed();
    return { rec, created: !cur };
  }
  putSite(body, ifMatch2) {
    const site = this.records.get(SITE_ID);
    this.check(site, ifMatch2);
    if (body?.name !== void 0) site.name = String(body.name).slice(0, 200);
    if (body?.settings && typeof body.settings === "object") site.settings = body.settings;
    if (body?.data) site.data = body.data;
    this.bump(site);
    this.changed();
    return site;
  }
  delete(kind, id, ifMatch2) {
    const rec = this.get(kind, id);
    this.check(rec, ifMatch2);
    if (kind === "template" && [...this.records.values()].some((r) => r.template_id === rec.id)) {
      throw new StoreError(409, "Pages still use this template.");
    }
    this.records.delete(rec.id);
    for (const r of [...this.records.values()]) {
      if (r.data_of === rec.id) {
        this.records.delete(r.id);
        this.revisions.delete(r.id);
        this.dirtyRevisions.add(r.id);
      }
    }
    for (const r of this.records.values()) {
      if (r.layout_id === rec.id) r.layout_id = null;
      if (r.parent_id === rec.id) r.parent_id = null;
    }
    this.revisions.delete(rec.id);
    this.dirtyRevisions.add(rec.id);
    this.changed();
  }
  /** Makes a record live: its markup (a page, layout, template), the site's CSS, an entry's values. */
  publish(kind, id, body, ifMatch2, by = "studio") {
    const rec = this.get(kind, id);
    this.check(rec, ifMatch2);
    if (body?.data) rec.data = body.data;
    const warnings = [];
    const entry = kind === "page" && !!rec.template_id;
    let revision = 0;
    if (entry) {
      rec.live_values = { ...rec.values || {} };
    } else {
      if (kind !== "site" && typeof body?.html !== "string") throw invalid("html", "Send the HTML.");
      const html = kind === "site" ? void 0 : String(body.html);
      const css = String(body?.css ?? "");
      if (kind === "layout" && !/<(page-slot|luna-slot)\b|data-(page|luna)-slot/.test(html)) throw invalid("html", "A layout needs a <page-slot> where the page goes.");
      if (kind === "template") {
        for (const f of rec.fields || []) {
          if (f?.name && !new RegExp(`data-field=["']${f.name}["']|\\{\\{\\s*${f.name}\\s*\\}\\}`).test(html)) {
            warnings.push(`The field ${f.name} has no element in the template.`);
          }
        }
      }
      rec.published = kind === "site" ? { css } : { html, css };
      const list = this.revisions.get(rec.id) || [];
      revision = (list[0]?.revision || 0) + 1;
      list.unshift({ revision, created_at: now(), created_by: by, ...html !== void 0 ? { html } : {}, css, data: rec.data });
      this.revisions.set(rec.id, list.slice(0, KEEP_REVISIONS));
      this.dirtyRevisions.add(rec.id);
    }
    if (kind === "page") {
      rec.status = "published";
      rec.published_at = now();
    }
    this.bump(rec);
    this.changed();
    return { rec, revision, warnings };
  }
  unpublish(id, ifMatch2) {
    const rec = this.get("page", id);
    this.check(rec, ifMatch2);
    rec.status = "draft";
    this.bump(rec);
    this.changed();
    return rec;
  }
  revisionList(kind, id) {
    const rec = this.get(kind, id);
    return (this.revisions.get(rec.id) || []).map((r, i) => ({ revision: r.revision, created_at: r.created_at, created_by: r.created_by, live: i === 0 }));
  }
  restore(kind, id, revision, ifMatch2) {
    const rec = this.get(kind, id);
    this.check(rec, ifMatch2);
    const r = (this.revisions.get(rec.id) || []).find((x) => x.revision === revision);
    if (!r) throw new StoreError(404, "No such revision.");
    rec.data = r.data;
    this.bump(rec);
    this.changed();
    return rec;
  }
  /* ------------------------- content API (grapesjs-storage) ------------------------- */
  /** Saves a template's fields (no new version: grapesjs-pages keeps its If-Match). */
  putTemplateFields(rawId, body) {
    const id = rawId.toLowerCase();
    const cur = this.records.get(id);
    if (!Array.isArray(body?.fields)) throw invalid("fields", "A list of fields.");
    if (!cur) {
      const { rec } = this.put("template", id, { name: body.name, fields: body.fields, data: body.data }, null);
      return { rec, created: true };
    }
    if (cur.kind !== "template") throw new StoreError(404, "Not found.");
    cur.fields = body.fields;
    if (body.name) cur.name = String(body.name).trim() || cur.name;
    if (body.data) {
      cur.data = body.data;
      this.bump(cur);
    }
    this.changed();
    return { rec: cur, created: false };
  }
  entries(template) {
    return [...this.records.values()].filter((r) => r.kind === "page" && r.template_id && (!template || r.template_id === template));
  }
  putEntry(rawId, body, ifMatch2) {
    const id = rawId.toLowerCase();
    const cur = this.records.get(id);
    if (cur && !(cur.kind === "page" && cur.template_id)) throw invalid("id", "Not an entry.");
    const values = {};
    if (body?.values && typeof body.values === "object") {
      Object.entries(body.values).forEach(([k, v]) => values[`field.${k}`] = v);
    }
    return this.put("page", id, {
      name: body?.name,
      ...body?.slug !== void 0 ? { slug: body.slug } : {},
      template_id: body?.template_id ?? cur?.template_id,
      values
    }, ifMatch2);
  }
  /**
   * Replaces the designs with an archive's (a "pull" of another site into
   * this folder). Entries stay. Versions move on, so open editors reload.
   */
  replaceAll(arc) {
    const old = this.records;
    const t = now();
    for (const [id, r] of [...old]) if (!(r.kind === "page" && r.template_id)) old.delete(id);
    for (const a of arc.records) {
      const rec = { kind: a.kind, id: a.kind === "site" ? SITE_ID : a.id.toLowerCase(), name: a.name, version: 1, created_at: t, updated_at: t, data: a.data ?? null };
      if (a.kind === "page") {
        rec.slug = a.slug ? normalizeSlug(a.slug) : normalizeSlug(a.name);
        rec.parent_id = a.parentId ?? null;
        rec.layout_id = a.layoutId ?? null;
        rec.template_id = null;
        rec.position = a.position ?? 0;
        rec.values = a.values || {};
        rec.status = a.html != null ? "published" : "draft";
        rec.published_at = a.html != null ? t : null;
      }
      if (a.kind === "template") rec.fields = a.fields || [];
      if (a.kind === "site") rec.settings = a.values || {};
      if (a.html != null || a.css != null) rec.published = { ...a.kind === "site" ? {} : { html: a.html ?? "" }, css: a.css ?? "" };
      old.set(rec.id, rec);
    }
    if (!old.has(SITE_ID)) old.set(SITE_ID, { kind: "site", id: SITE_ID, name: path5.basename(path5.resolve(this.dir)), version: 1, created_at: t, updated_at: t, data: null, settings: {} });
    const top = Math.max(0, ...[...old.values()].map((r) => r.version));
    for (const r of old.values()) if (!(r.kind === "page" && r.template_id)) r.version = top + 1;
    this.changed();
    return arc.records.length;
  }
  newId() {
    return randomUUID2();
  }
};

// src/server/mcpPort.ts
import { mkdirSync, readFileSync as readFileSync2, rmSync, writeFileSync } from "node:fs";
import path6 from "node:path";
var DEFAULT_MCP_PORT = 8765;
var SITE_PORT_BASE = 2e4;
var SITE_PORT_SPAN = 1e4;
function sitePort(site) {
  let key = path6.resolve(site).replace(/[\\/]+$/, "");
  if (process.platform === "win32") key = key.toLowerCase();
  let h = 2166136261;
  for (const ch of key) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return SITE_PORT_BASE + h % SITE_PORT_SPAN;
}
var mcpRunFile = (site) => path6.join(site, ".studio", "mcp.json");
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
function valid(r) {
  return !!r && Number.isInteger(r.port) && r.port > 0 && Number.isInteger(r.pid);
}
function readFile(site) {
  try {
    const j = JSON.parse(readFileSync2(mcpRunFile(site), "utf8"));
    const list = Array.isArray(j?.servers) ? j.servers : [j];
    return list.filter(valid).map((r) => ({ port: r.port, token: typeof r.token === "string" ? r.token : "", pid: r.pid, ...typeof r.started === "number" ? { started: r.started } : {} }));
  } catch {
    return [];
  }
}
function readMcpRuns(site) {
  return readFile(site).filter((r) => alive(r.pid));
}
function readMcpRun(site) {
  const runs = readMcpRuns(site);
  return runs.length ? runs[runs.length - 1] : null;
}

// src/server/studio.ts
function mcpConfig(o, site) {
  if (!o) return null;
  const c = o === true ? {} : o;
  const port = c.port || Number(process.env.GJS_MCP_PORT) || (site ? sitePort(site) : DEFAULT_MCP_PORT);
  return { url: `ws://127.0.0.1:${port}`, token: c.token ?? process.env.GJS_MCP_TOKEN ?? "" };
}
function currentMcp(o, site) {
  const base = mcpConfig(o, site);
  if (!base) return null;
  const run = readMcpRun(site);
  return run ? { url: `ws://127.0.0.1:${run.port}`, token: run.token || base.token } : base;
}
function mcpServers(o, site) {
  if (!o) return [];
  return readMcpRuns(site).map((r) => ({ port: r.port, pid: r.pid, url: `ws://127.0.0.1:${r.port}`, started: r.started ?? null }));
}
var DEFAULT_DASHBOARD = "https://dashboard.shibisty.com";
var STUDIO_HEADER = "x-luna-studio";
var LOCAL_HOSTS = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
function createStudio(opts) {
  const store = new SiteStore(path7.resolve(opts.dir), { saveDelay: opts.saveDelay });
  const forms = new FormsStore(path7.resolve(opts.dir));
  const content = new ContentStore(path7.resolve(opts.dir));
  const remote = new Remote(opts.credentials, opts.fetch);
  const dashboard = opts.dashboard ? normalizeDashboard(opts.dashboard) : DEFAULT_DASHBOARD;
  const doFetch = opts.fetch || globalThis.fetch.bind(globalThis);
  const ready = store.load();
  const origin = (req) => `http://${req.headers.host}`;
  const route = async (req, res, p) => {
    await ready;
    const method = (req.method || "GET").toUpperCase();
    if (!LOCAL_HOSTS.test(String(req.headers.host || ""))) throw new HttpError(403, "Open the studio at localhost.");
    if (method !== "GET" && method !== "HEAD" && req.headers[STUDIO_HEADER] !== "1") throw new HttpError(403, "Missing the X-Luna-Studio header.");
    let m;
    if (p === "/studio/api/state" && method === "GET") {
      const accounts = (await remote.accounts()).map((a) => ({ url: a.url, developer: a.developer, expires_at: a.expires_at ?? null }));
      const cur = await remote.account();
      return json(res, 200, {
        dir: store.dir,
        site: store.records.get("site")?.name || "",
        edited: store.edited,
        dashboard,
        accounts,
        current: cur?.url || null,
        mcp: currentMcp(opts.mcp, store.dir),
        mcpServers: mcpServers(opts.mcp, store.dir)
      });
    }
    if (p === "/studio/api/mcp" && method === "GET") return json(res, 200, { mcp: currentMcp(opts.mcp, store.dir), servers: mcpServers(opts.mcp, store.dir) });
    if (p === "/studio/api/sign-in" && method === "POST") {
      const b = await readJson(req) || {};
      const location = await remote.begin(b.url || dashboard, origin(req), typeof b.back === "string" && b.back.startsWith("/") ? b.back : "/");
      return json(res, 200, { location });
    }
    if (p === "/studio/auth/callback" && method === "GET") {
      try {
        const back = await remote.finish(queryOf(req));
        res.statusCode = 302;
        res.setHeader("Location", back);
        return void res.end();
      } catch (e) {
        res.statusCode = e.status || 500;
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        const msg = String(e.message).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
        return void res.end(`<!doctype html><meta charset="utf-8"><title>Luna Studio</title><p>${msg}</p><p><a href="/">Back to the studio</a></p>`);
      }
    }
    if (p === "/studio/api/sign-out" && method === "POST") {
      const b = await readJson(req) || {};
      await remote.signOut(b.url);
      return json(res, 204);
    }
    if (p === "/studio/api/use" && method === "POST") {
      const b = await readJson(req) || {};
      await remote.use(normalizeDashboard(b.url));
      return json(res, 204);
    }
    if (p === "/studio/api/apps" && method === "GET") return json(res, 200, await remote.call("/studio/v1/apps"));
    if (p === "/studio/api/me" && method === "GET") return json(res, 200, await remote.call("/studio/v1/me"));
    if (p === "/studio/api/export.zip" && method === "GET") {
      await store.flush();
      const name = (store.records.get("site")?.name || "site").replace(/[^\w.-]+/g, "-") || "site";
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${name}.zip"`);
      res.setHeader("Cache-Control", "no-store");
      return void res.end(Buffer.from(store.zip()));
    }
    if (p === "/studio/api/export-pages.zip" && method === "GET") {
      await store.flush();
      const name = (store.records.get("site")?.name || "site").replace(/[^\w.-]+/g, "-") || "site";
      const domain = queryOf(req).get("domain") || void 0;
      let bytes;
      try {
        bytes = buildGhPagesZip(store, { domain });
      } catch (e) {
        throw new HttpError(409, e.message);
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${name}-pages.zip"`);
      res.setHeader("Cache-Control", "no-store");
      return void res.end(Buffer.from(bytes));
    }
    if (p === "/studio/api/import" && method === "POST") {
      let arc;
      try {
        arc = readArchive(new Uint8Array(await readBody(req, 256 * 1024 * 1024)));
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(422, `Not a site archive: ${e.message}`);
      }
      const n = store.replaceAll(arc);
      await store.flush();
      return json(res, 200, { records: n });
    }
    if (p === "/studio/api/reload" && method === "POST") {
      await store.flush();
      await store.load();
      await content.reload();
      await forms.reload();
      return json(res, 200, { edited: store.edited });
    }
    if ((m = p.match(/^\/studio\/preview\/([^/]+)$/)) && method === "GET") {
      const out = previewHtml(store, decodeURIComponent(m[1]));
      res.statusCode = out.status;
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Security-Policy", "sandbox allow-scripts allow-popups allow-forms");
      res.setHeader("Cache-Control", "no-store");
      return void res.end(out.html);
    }
    if (p.startsWith("/studio/local/editor/") || p === "/studio/local/editor") return editorApi(store, req, res, p.slice("/studio/local/editor".length) || "/");
    if (p.startsWith("/studio/local/content/")) return contentApi(content, req, res, p.slice("/studio/local/content".length));
    if (p === "/studio/local/forms" || p.startsWith("/studio/local/forms/")) return formsApi(forms, req, res, p.slice("/studio/local/forms".length) || "/");
    if (m = p.match(/^\/studio\/remote\/([^/]+)\/(pages|files|forms)(\/.*)?$/)) {
      return remote.proxy(req, res, decodeURIComponent(m[1]), m[2], m[3] || "", (req.url || "").split("?")[1] || "");
    }
    if ((m = p.match(/^\/studio\/fonts\/(.+)$/)) && method === "GET") {
      const src = (await remote.account())?.url || dashboard;
      const q = (req.url || "").split("?")[1];
      let r;
      try {
        r = await doFetch(`${src}/editor/fonts/${m[1]}${q ? `?${q}` : ""}`, { headers: { Accept: "application/json" } });
      } catch {
        throw new HttpError(502, `The font catalogues come through ${src}, which does not answer.`);
      }
      res.statusCode = r.status;
      res.setHeader("Content-Type", r.headers.get("content-type") || "application/json");
      res.setHeader("Cache-Control", "public, max-age=3600");
      return void res.end(Buffer.from(await r.arrayBuffer()));
    }
    throw new HttpError(404, "Not found.");
  };
  return {
    store,
    forms,
    content,
    remote,
    ready,
    handle(req, res, next) {
      const p = pathOf(req);
      if (!p.startsWith("/studio/")) return next();
      route(req, res, p).catch((e) => {
        if (res.headersSent) {
          console.error("[luna-studio]", e);
          res.end();
        } else fail(res, e);
      });
    }
  };
}
function studioPlugin(opts) {
  let studio = opts.studio || null;
  const get = () => studio ||= createStudio(opts);
  return {
    name: "luna-studio",
    configureServer(server) {
      server.middlewares.use((req, res, next) => get().handle(req, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => get().handle(req, res, next));
    }
  };
}

// vite.config.ts
var mcpEnv = (v) => !v || v === "0" ? null : /^\d+$/.test(v) && v !== "1" ? { port: Number(v) } : true;
var vite_config_default = defineConfig(({ command }) => ({
  publicDir: "public",
  build: { outDir: "dist/app", emptyOutDir: true },
  server: { port: 5174, host: "127.0.0.1" },
  plugins: command === "serve" ? [studioPlugin({ dir: process.env.STUDIO_DIR || "site", dashboard: process.env.STUDIO_DASHBOARD, mcp: mcpEnv(process.env.STUDIO_MCP) })] : []
}));
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsidml0ZS5jb25maWcudHMiLCAic3JjL3NlcnZlci9zdHVkaW8udHMiLCAic3JjL3NlcnZlci9odHRwLnRzIiwgInNyYy9zZXJ2ZXIvbG9jYWxBcGkudHMiLCAic3JjL3NlcnZlci9hdXRoUGFnZXMudHMiLCAic3JjL3NlcnZlci9naFBhZ2VzRXhwb3J0LnRzIiwgInNyYy9zZXJ2ZXIvY29udGVudFN0b3JlLnRzIiwgInNyYy9zZXJ2ZXIvZm9ybXNTdG9yZS50cyIsICJzcmMvc2VydmVyL3JlbW90ZS50cyIsICJzcmMvc2VydmVyL3NpdGVTdG9yZS50cyIsICJzcmMvc2VydmVyL21jcFBvcnQudHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCIvc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW9cIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby92aXRlLmNvbmZpZy50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vdml0ZS5jb25maWcudHNcIjtpbXBvcnQgeyBkZWZpbmVDb25maWcgfSBmcm9tICd2aXRlJztcclxuaW1wb3J0IHsgc3R1ZGlvUGx1Z2luIH0gZnJvbSAnLi9zcmMvc2VydmVyL3N0dWRpbyc7XHJcblxyXG5jb25zdCBtY3BFbnYgPSAodj86IHN0cmluZykgPT4gKCF2IHx8IHYgPT09ICcwJyA/IG51bGwgOiAvXlxcZCskLy50ZXN0KHYpICYmIHYgIT09ICcxJyA/IHsgcG9ydDogTnVtYmVyKHYpIH0gOiB0cnVlKTtcclxuXHJcbi8qKlxyXG4gKiBgbnBtIHJ1biBkZXZgOiB0aGUgc3R1ZGlvIHdpdGggaG90IHJlbG9hZCwgdGhlIEFQSSBpbiB0aGUgZGV2IHNlcnZlci5cclxuICogYG5wbSBydW4gYnVpbGQ6YXBwYDogdGhlIGFwcCBpbnRvIGRpc3QvYXBwICh0aGUgQ0xJIHNlcnZlcyBpdCkuXHJcbiAqIFRoZSBzaXRlIGZvbGRlciBpbiBkZXY6IFNUVURJT19ESVIgKGRlZmF1bHQgLi9zaXRlKTsgU1RVRElPX01DUD0xICh0aGUgc2l0ZSdzIG93biBwb3J0KSBvciBhIHBvcnQgY29ubmVjdHMgdGhlIGVkaXRvciB0byBsdW5hLXN0dWRpby1tY3AuXHJcbiAqL1xyXG5leHBvcnQgZGVmYXVsdCBkZWZpbmVDb25maWcoKHsgY29tbWFuZCB9KSA9PiAoe1xyXG4gIHB1YmxpY0RpcjogJ3B1YmxpYycsXHJcbiAgYnVpbGQ6IHsgb3V0RGlyOiAnZGlzdC9hcHAnLCBlbXB0eU91dERpcjogdHJ1ZSB9LFxyXG4gIHNlcnZlcjogeyBwb3J0OiA1MTc0LCBob3N0OiAnMTI3LjAuMC4xJyB9LFxyXG4gIHBsdWdpbnM6XHJcbiAgICBjb21tYW5kID09PSAnc2VydmUnXHJcbiAgICAgID8gW3N0dWRpb1BsdWdpbih7IGRpcjogcHJvY2Vzcy5lbnYuU1RVRElPX0RJUiB8fCAnc2l0ZScsIGRhc2hib2FyZDogcHJvY2Vzcy5lbnYuU1RVRElPX0RBU0hCT0FSRCwgbWNwOiBtY3BFbnYocHJvY2Vzcy5lbnYuU1RVRElPX01DUCkgfSldXHJcbiAgICAgIDogW10sXHJcbn0pKTtcclxuIiwgImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCIvc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlclwiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9maWxlbmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvc3R1ZGlvLnRzXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ltcG9ydF9tZXRhX3VybCA9IFwiZmlsZTovLy9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby9zcmMvc2VydmVyL3N0dWRpby50c1wiO2ltcG9ydCBwYXRoIGZyb20gJ25vZGU6cGF0aCc7XG5pbXBvcnQgdHlwZSB7IFBsdWdpbiB9IGZyb20gJ3ZpdGUnO1xuaW1wb3J0IHsgcmVhZEFyY2hpdmUgfSBmcm9tICdncmFwZXNqcy1zaXRlLXBhZ2VzL2FyY2hpdmUnO1xuaW1wb3J0IHsgZmFpbCwgSHR0cEVycm9yLCBqc29uLCBwYXRoT2YsIHF1ZXJ5T2YsIHJlYWRCb2R5LCByZWFkSnNvbiwgdHlwZSBOZXh0LCB0eXBlIFJlcSwgdHlwZSBSZXMgfSBmcm9tICcuL2h0dHAnO1xuaW1wb3J0IHsgZWRpdG9yQXBpLCBwcmV2aWV3SHRtbCB9IGZyb20gJy4vbG9jYWxBcGknO1xuaW1wb3J0IHsgYnVpbGRHaFBhZ2VzWmlwIH0gZnJvbSAnLi9naFBhZ2VzRXhwb3J0JztcbmltcG9ydCB7IENvbnRlbnRTdG9yZSwgY29udGVudEFwaSB9IGZyb20gJy4vY29udGVudFN0b3JlJztcbmltcG9ydCB7IEZvcm1zU3RvcmUsIGZvcm1zQXBpIH0gZnJvbSAnLi9mb3Jtc1N0b3JlJztcbmltcG9ydCB7IG5vcm1hbGl6ZURhc2hib2FyZCwgUmVtb3RlIH0gZnJvbSAnLi9yZW1vdGUnO1xuaW1wb3J0IHsgU2l0ZVN0b3JlIH0gZnJvbSAnLi9zaXRlU3RvcmUnO1xuaW1wb3J0IHsgREVGQVVMVF9NQ1BfUE9SVCwgcmVhZE1jcFJ1biwgcmVhZE1jcFJ1bnMsIHNpdGVQb3J0IH0gZnJvbSAnLi9tY3BQb3J0JztcblxuZXhwb3J0IGludGVyZmFjZSBTdHVkaW9PcHRpb25zIHtcbiAgLyoqIFRoZSBzaXRlJ3MgZm9sZGVyIChjcmVhdGVkIHdoZW4gbWlzc2luZykuICovXG4gIGRpcjogc3RyaW5nO1xuICAvKiogVGhlIGRhc2hib2FyZCBvZmZlcmVkIGZvciBzaWduaW5nIGluLCBhbmQgdGhlIGZvbnRzIGNhdGFsb2d1ZXMnIHNvdXJjZS4gKi9cbiAgZGFzaGJvYXJkPzogc3RyaW5nO1xuICAvKiogV2hlcmUgdGhlIHNpZ24taW4gdG9rZW5zIGFyZSBrZXB0IChkZWZhdWx0IGB+Ly5sdW5hLXN0dWRpby9jcmVkZW50aWFscy5qc29uYCkuICovXG4gIGNyZWRlbnRpYWxzPzogc3RyaW5nO1xuICAvKiogYGZldGNoYCBmb3IgdGhlIGNhbGxzIHRvIHRoZSBkYXNoYm9hcmQgKHRlc3RzKS4gKi9cbiAgZmV0Y2g/OiB0eXBlb2YgZmV0Y2g7XG4gIC8qKiBEZWJvdW5jZSBvZiBmb2xkZXIgd3JpdGVzLCBtcy4gKi9cbiAgc2F2ZURlbGF5PzogbnVtYmVyO1xuICAvKipcbiAgICogQ29ubmVjdCB0aGUgZWRpdG9yIHRvIEx1bmEgU3R1ZGlvJ3MgTUNQIHNlcnZlciAoYGx1bmFzdHVkaW8gbWNwYCk6XG4gICAqIGB0cnVlYCBmb3IgdGhlIHNpdGUncyBvd24gcG9ydCAodGhlIG9uZSBgbHVuYXN0dWRpbyBtY3BgIG9mIHRoaXMgc2l0ZVxuICAgKiBsaXN0ZW5zIG9uLCBzZWUgbWNwUG9ydC50cyksIG9yIGEgZml4ZWQgcG9ydCwgYW5kIHRoZSBzZXJ2ZXIncyB0b2tlblxuICAgKiAoR0pTX01DUF9UT0tFTikgaWYgaXQgaGFzIG9uZS5cbiAgICovXG4gIG1jcD86IGJvb2xlYW4gfCB7IHBvcnQ/OiBudW1iZXI7IHRva2VuPzogc3RyaW5nIH0gfCBudWxsO1xufVxuXG4vKipcbiAqIFRoZSBlZGl0b3IncyBNQ1Agc2V0dGluZ3MgZm9yIHRoZSBwYWdlLCBvciBudWxsOiBhIGZpeGVkIHBvcnQgKHRoZVxuICogb3B0aW9uLCBHSlNfTUNQX1BPUlQpLCBlbHNlIHRoZSBzaXRlJ3Mgb3duIHBvcnQsIGVsc2UgODc2NS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG1jcENvbmZpZyhvOiBTdHVkaW9PcHRpb25zWydtY3AnXSwgc2l0ZT86IHN0cmluZyB8IG51bGwpOiB7IHVybDogc3RyaW5nOyB0b2tlbjogc3RyaW5nIH0gfCBudWxsIHtcbiAgaWYgKCFvKSByZXR1cm4gbnVsbDtcbiAgY29uc3QgYyA9IG8gPT09IHRydWUgPyB7fSA6IG87XG4gIGNvbnN0IHBvcnQgPSBjLnBvcnQgfHwgTnVtYmVyKHByb2Nlc3MuZW52LkdKU19NQ1BfUE9SVCkgfHwgKHNpdGUgPyBzaXRlUG9ydChzaXRlKSA6IERFRkFVTFRfTUNQX1BPUlQpO1xuICByZXR1cm4geyB1cmw6IGB3czovLzEyNy4wLjAuMToke3BvcnR9YCwgdG9rZW46IGMudG9rZW4gPz8gcHJvY2Vzcy5lbnYuR0pTX01DUF9UT0tFTiA/PyAnJyB9O1xufVxuXG4vKiogVGhlIE1DUCBzZXJ2ZXIgdG8gY29ubmVjdCB0byBub3c6IHRoZSBvbmUgcnVubmluZyBmb3IgdGhpcyBzaXRlIChgLnN0dWRpby9tY3AuanNvbmApLCBlbHNlIG1jcENvbmZpZydzLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGN1cnJlbnRNY3AobzogU3R1ZGlvT3B0aW9uc1snbWNwJ10sIHNpdGU6IHN0cmluZyk6IHsgdXJsOiBzdHJpbmc7IHRva2VuOiBzdHJpbmcgfSB8IG51bGwge1xuICBjb25zdCBiYXNlID0gbWNwQ29uZmlnKG8sIHNpdGUpO1xuICBpZiAoIWJhc2UpIHJldHVybiBudWxsO1xuICBjb25zdCBydW4gPSByZWFkTWNwUnVuKHNpdGUpO1xuICByZXR1cm4gcnVuID8geyB1cmw6IGB3czovLzEyNy4wLjAuMToke3J1bi5wb3J0fWAsIHRva2VuOiBydW4udG9rZW4gfHwgYmFzZS50b2tlbiB9IDogYmFzZTtcbn1cblxuLyoqIFRoZSBzaXRlJ3MgcnVubmluZyBNQ1Agc2VydmVycyAodGhlaXIgcG9ydHMpLCBvbGRlc3QgZmlyc3Q7IHRoZSBsYXN0IG9uZSBoYXMgdGhlIGVkaXRvci4gKi9cbmV4cG9ydCBmdW5jdGlvbiBtY3BTZXJ2ZXJzKG86IFN0dWRpb09wdGlvbnNbJ21jcCddLCBzaXRlOiBzdHJpbmcpOiBBcnJheTx7IHBvcnQ6IG51bWJlcjsgcGlkOiBudW1iZXI7IHVybDogc3RyaW5nOyBzdGFydGVkOiBudW1iZXIgfCBudWxsIH0+IHtcbiAgaWYgKCFvKSByZXR1cm4gW107XG4gIHJldHVybiByZWFkTWNwUnVucyhzaXRlKS5tYXAoKHIpID0+ICh7IHBvcnQ6IHIucG9ydCwgcGlkOiByLnBpZCwgdXJsOiBgd3M6Ly8xMjcuMC4wLjE6JHtyLnBvcnR9YCwgc3RhcnRlZDogci5zdGFydGVkID8/IG51bGwgfSkpO1xufVxuXG5leHBvcnQgY29uc3QgREVGQVVMVF9EQVNIQk9BUkQgPSAnaHR0cHM6Ly9kYXNoYm9hcmQuc2hpYmlzdHkuY29tJztcblxuLyoqIFJlcXVlc3RzIHRoYXQgY2hhbmdlIHNvbWV0aGluZyBtdXN0IGNhcnJ5IGl0OiBhIHBhZ2Ugb24gYW5vdGhlciBzaXRlIGNhbm5vdCBhZGQgaXQgd2l0aG91dCBhIENPUlMgcHJlZmxpZ2h0LCB3aGljaCBpcyBuZXZlciBhbnN3ZXJlZC4gKi9cbmV4cG9ydCBjb25zdCBTVFVESU9fSEVBREVSID0gJ3gtbHVuYS1zdHVkaW8nO1xuXG5jb25zdCBMT0NBTF9IT1NUUyA9IC9eKGxvY2FsaG9zdHwxMjdcXC4wXFwuMFxcLjF8XFxbOjoxXFxdKSg6XFxkKyk/JC9pO1xuXG5leHBvcnQgaW50ZXJmYWNlIFN0dWRpbyB7XG4gIHN0b3JlOiBTaXRlU3RvcmU7XG4gIGZvcm1zOiBGb3Jtc1N0b3JlO1xuICBjb250ZW50OiBDb250ZW50U3RvcmU7XG4gIHJlbW90ZTogUmVtb3RlO1xuICAvKiogQ29ubmVjdC1zdHlsZSBtaWRkbGV3YXJlIGZvciBldmVyeXRoaW5nIHVuZGVyIGAvc3R1ZGlvL2AuICovXG4gIGhhbmRsZShyZXE6IFJlcSwgcmVzOiBSZXMsIG5leHQ6IE5leHQpOiB2b2lkO1xuICByZWFkeTogUHJvbWlzZTx2b2lkPjtcbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZVN0dWRpbyhvcHRzOiBTdHVkaW9PcHRpb25zKTogU3R1ZGlvIHtcbiAgY29uc3Qgc3RvcmUgPSBuZXcgU2l0ZVN0b3JlKHBhdGgucmVzb2x2ZShvcHRzLmRpciksIHsgc2F2ZURlbGF5OiBvcHRzLnNhdmVEZWxheSB9KTtcbiAgY29uc3QgZm9ybXMgPSBuZXcgRm9ybXNTdG9yZShwYXRoLnJlc29sdmUob3B0cy5kaXIpKTtcbiAgY29uc3QgY29udGVudCA9IG5ldyBDb250ZW50U3RvcmUocGF0aC5yZXNvbHZlKG9wdHMuZGlyKSk7XG4gIGNvbnN0IHJlbW90ZSA9IG5ldyBSZW1vdGUob3B0cy5jcmVkZW50aWFscywgb3B0cy5mZXRjaCk7XG4gIGNvbnN0IGRhc2hib2FyZCA9IG9wdHMuZGFzaGJvYXJkID8gbm9ybWFsaXplRGFzaGJvYXJkKG9wdHMuZGFzaGJvYXJkKSA6IERFRkFVTFRfREFTSEJPQVJEO1xuICBjb25zdCBkb0ZldGNoID0gb3B0cy5mZXRjaCB8fCBnbG9iYWxUaGlzLmZldGNoLmJpbmQoZ2xvYmFsVGhpcyk7XG4gIGNvbnN0IHJlYWR5ID0gc3RvcmUubG9hZCgpO1xuXG4gIGNvbnN0IG9yaWdpbiA9IChyZXE6IFJlcSk6IHN0cmluZyA9PiBgaHR0cDovLyR7cmVxLmhlYWRlcnMuaG9zdH1gO1xuXG4gIGNvbnN0IHJvdXRlID0gYXN5bmMgKHJlcTogUmVxLCByZXM6IFJlcywgcDogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiA9PiB7XG4gICAgYXdhaXQgcmVhZHk7XG4gICAgY29uc3QgbWV0aG9kID0gKHJlcS5tZXRob2QgfHwgJ0dFVCcpLnRvVXBwZXJDYXNlKCk7XG4gICAgaWYgKCFMT0NBTF9IT1NUUy50ZXN0KFN0cmluZyhyZXEuaGVhZGVycy5ob3N0IHx8ICcnKSkpIHRocm93IG5ldyBIdHRwRXJyb3IoNDAzLCAnT3BlbiB0aGUgc3R1ZGlvIGF0IGxvY2FsaG9zdC4nKTtcbiAgICBpZiAobWV0aG9kICE9PSAnR0VUJyAmJiBtZXRob2QgIT09ICdIRUFEJyAmJiByZXEuaGVhZGVyc1tTVFVESU9fSEVBREVSXSAhPT0gJzEnKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQwMywgJ01pc3NpbmcgdGhlIFgtTHVuYS1TdHVkaW8gaGVhZGVyLicpO1xuICAgIGxldCBtOiBSZWdFeHBNYXRjaEFycmF5IHwgbnVsbDtcblxuICAgIGlmIChwID09PSAnL3N0dWRpby9hcGkvc3RhdGUnICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHtcbiAgICAgIGNvbnN0IGFjY291bnRzID0gKGF3YWl0IHJlbW90ZS5hY2NvdW50cygpKS5tYXAoKGEpID0+ICh7IHVybDogYS51cmwsIGRldmVsb3BlcjogYS5kZXZlbG9wZXIsIGV4cGlyZXNfYXQ6IGEuZXhwaXJlc19hdCA/PyBudWxsIH0pKTtcbiAgICAgIGNvbnN0IGN1ciA9IGF3YWl0IHJlbW90ZS5hY2NvdW50KCk7XG4gICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwge1xuICAgICAgICBkaXI6IHN0b3JlLmRpcixcbiAgICAgICAgc2l0ZTogc3RvcmUucmVjb3Jkcy5nZXQoJ3NpdGUnKT8ubmFtZSB8fCAnJyxcbiAgICAgICAgZWRpdGVkOiBzdG9yZS5lZGl0ZWQsXG4gICAgICAgIGRhc2hib2FyZCxcbiAgICAgICAgYWNjb3VudHMsXG4gICAgICAgIGN1cnJlbnQ6IGN1cj8udXJsIHx8IG51bGwsXG4gICAgICAgIG1jcDogY3VycmVudE1jcChvcHRzLm1jcCwgc3RvcmUuZGlyKSxcbiAgICAgICAgbWNwU2VydmVyczogbWNwU2VydmVycyhvcHRzLm1jcCwgc3RvcmUuZGlyKSxcbiAgICAgIH0pO1xuICAgIH1cbiAgICAvLyBUaGUgZWRpdG9yIGFza3MgYmVmb3JlIGV2ZXJ5IChyZSljb25uZWN0OiB0aGUgbmV3ZXN0IE1DUCBzZXJ2ZXIgb2YgdGhpcyBzaXRlLlxuICAgIGlmIChwID09PSAnL3N0dWRpby9hcGkvbWNwJyAmJiBtZXRob2QgPT09ICdHRVQnKSByZXR1cm4ganNvbihyZXMsIDIwMCwgeyBtY3A6IGN1cnJlbnRNY3Aob3B0cy5tY3AsIHN0b3JlLmRpciksIHNlcnZlcnM6IG1jcFNlcnZlcnMob3B0cy5tY3AsIHN0b3JlLmRpcikgfSk7XG4gICAgaWYgKHAgPT09ICcvc3R1ZGlvL2FwaS9zaWduLWluJyAmJiBtZXRob2QgPT09ICdQT1NUJykge1xuICAgICAgY29uc3QgYiA9IChhd2FpdCByZWFkSnNvbihyZXEpKSB8fCB7fTtcbiAgICAgIGNvbnN0IGxvY2F0aW9uID0gYXdhaXQgcmVtb3RlLmJlZ2luKGIudXJsIHx8IGRhc2hib2FyZCwgb3JpZ2luKHJlcSksIHR5cGVvZiBiLmJhY2sgPT09ICdzdHJpbmcnICYmIGIuYmFjay5zdGFydHNXaXRoKCcvJykgPyBiLmJhY2sgOiAnLycpO1xuICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHsgbG9jYXRpb24gfSk7XG4gICAgfVxuICAgIGlmIChwID09PSAnL3N0dWRpby9hdXRoL2NhbGxiYWNrJyAmJiBtZXRob2QgPT09ICdHRVQnKSB7XG4gICAgICB0cnkge1xuICAgICAgICBjb25zdCBiYWNrID0gYXdhaXQgcmVtb3RlLmZpbmlzaChxdWVyeU9mKHJlcSkpO1xuICAgICAgICByZXMuc3RhdHVzQ29kZSA9IDMwMjtcbiAgICAgICAgcmVzLnNldEhlYWRlcignTG9jYXRpb24nLCBiYWNrKTtcbiAgICAgICAgcmV0dXJuIHZvaWQgcmVzLmVuZCgpO1xuICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICByZXMuc3RhdHVzQ29kZSA9IChlIGFzIEh0dHBFcnJvcikuc3RhdHVzIHx8IDUwMDtcbiAgICAgICAgcmVzLnNldEhlYWRlcignQ29udGVudC1UeXBlJywgJ3RleHQvaHRtbDsgY2hhcnNldD11dGYtOCcpO1xuICAgICAgICBjb25zdCBtc2cgPSBTdHJpbmcoKGUgYXMgRXJyb3IpLm1lc3NhZ2UpLnJlcGxhY2UoL1smPD5dL2csIChjKSA9PiAoeyAnJic6ICcmYW1wOycsICc8JzogJyZsdDsnLCAnPic6ICcmZ3Q7JyB9KVtjXSEpO1xuICAgICAgICByZXR1cm4gdm9pZCByZXMuZW5kKGA8IWRvY3R5cGUgaHRtbD48bWV0YSBjaGFyc2V0PVwidXRmLThcIj48dGl0bGU+THVuYSBTdHVkaW88L3RpdGxlPjxwPiR7bXNnfTwvcD48cD48YSBocmVmPVwiL1wiPkJhY2sgdG8gdGhlIHN0dWRpbzwvYT48L3A+YCk7XG4gICAgICB9XG4gICAgfVxuICAgIGlmIChwID09PSAnL3N0dWRpby9hcGkvc2lnbi1vdXQnICYmIG1ldGhvZCA9PT0gJ1BPU1QnKSB7XG4gICAgICBjb25zdCBiID0gKGF3YWl0IHJlYWRKc29uKHJlcSkpIHx8IHt9O1xuICAgICAgYXdhaXQgcmVtb3RlLnNpZ25PdXQoYi51cmwpO1xuICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDQpO1xuICAgIH1cbiAgICBpZiAocCA9PT0gJy9zdHVkaW8vYXBpL3VzZScgJiYgbWV0aG9kID09PSAnUE9TVCcpIHtcbiAgICAgIGNvbnN0IGIgPSAoYXdhaXQgcmVhZEpzb24ocmVxKSkgfHwge307XG4gICAgICBhd2FpdCByZW1vdGUudXNlKG5vcm1hbGl6ZURhc2hib2FyZChiLnVybCkpO1xuICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDQpO1xuICAgIH1cbiAgICBpZiAocCA9PT0gJy9zdHVkaW8vYXBpL2FwcHMnICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHJldHVybiBqc29uKHJlcywgMjAwLCBhd2FpdCByZW1vdGUuY2FsbCgnL3N0dWRpby92MS9hcHBzJykpO1xuICAgIGlmIChwID09PSAnL3N0dWRpby9hcGkvbWUnICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHJldHVybiBqc29uKHJlcywgMjAwLCBhd2FpdCByZW1vdGUuY2FsbCgnL3N0dWRpby92MS9tZScpKTtcbiAgICBpZiAocCA9PT0gJy9zdHVkaW8vYXBpL2V4cG9ydC56aXAnICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHtcbiAgICAgIGF3YWl0IHN0b3JlLmZsdXNoKCk7XG4gICAgICBjb25zdCBuYW1lID0gKHN0b3JlLnJlY29yZHMuZ2V0KCdzaXRlJyk/Lm5hbWUgfHwgJ3NpdGUnKS5yZXBsYWNlKC9bXlxcdy4tXSsvZywgJy0nKSB8fCAnc2l0ZSc7XG4gICAgICByZXMuc3RhdHVzQ29kZSA9IDIwMDtcbiAgICAgIHJlcy5zZXRIZWFkZXIoJ0NvbnRlbnQtVHlwZScsICdhcHBsaWNhdGlvbi96aXAnKTtcbiAgICAgIHJlcy5zZXRIZWFkZXIoJ0NvbnRlbnQtRGlzcG9zaXRpb24nLCBgYXR0YWNobWVudDsgZmlsZW5hbWU9XCIke25hbWV9LnppcFwiYCk7XG4gICAgICByZXMuc2V0SGVhZGVyKCdDYWNoZS1Db250cm9sJywgJ25vLXN0b3JlJyk7XG4gICAgICByZXR1cm4gdm9pZCByZXMuZW5kKEJ1ZmZlci5mcm9tKHN0b3JlLnppcCgpKSk7XG4gICAgfVxuICAgIGlmIChwID09PSAnL3N0dWRpby9hcGkvZXhwb3J0LXBhZ2VzLnppcCcgJiYgbWV0aG9kID09PSAnR0VUJykge1xuICAgICAgYXdhaXQgc3RvcmUuZmx1c2goKTtcbiAgICAgIGNvbnN0IG5hbWUgPSAoc3RvcmUucmVjb3Jkcy5nZXQoJ3NpdGUnKT8ubmFtZSB8fCAnc2l0ZScpLnJlcGxhY2UoL1teXFx3Li1dKy9nLCAnLScpIHx8ICdzaXRlJztcbiAgICAgIGNvbnN0IGRvbWFpbiA9IHF1ZXJ5T2YocmVxKS5nZXQoJ2RvbWFpbicpIHx8IHVuZGVmaW5lZDtcbiAgICAgIGxldCBieXRlczogVWludDhBcnJheTtcbiAgICAgIHRyeSB7XG4gICAgICAgIGJ5dGVzID0gYnVpbGRHaFBhZ2VzWmlwKHN0b3JlLCB7IGRvbWFpbiB9KTtcbiAgICAgIH0gY2F0Y2ggKGUpIHtcbiAgICAgICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDksIChlIGFzIEVycm9yKS5tZXNzYWdlKTtcbiAgICAgIH1cbiAgICAgIHJlcy5zdGF0dXNDb2RlID0gMjAwO1xuICAgICAgcmVzLnNldEhlYWRlcignQ29udGVudC1UeXBlJywgJ2FwcGxpY2F0aW9uL3ppcCcpO1xuICAgICAgcmVzLnNldEhlYWRlcignQ29udGVudC1EaXNwb3NpdGlvbicsIGBhdHRhY2htZW50OyBmaWxlbmFtZT1cIiR7bmFtZX0tcGFnZXMuemlwXCJgKTtcbiAgICAgIHJlcy5zZXRIZWFkZXIoJ0NhY2hlLUNvbnRyb2wnLCAnbm8tc3RvcmUnKTtcbiAgICAgIHJldHVybiB2b2lkIHJlcy5lbmQoQnVmZmVyLmZyb20oYnl0ZXMpKTtcbiAgICB9XG4gICAgaWYgKHAgPT09ICcvc3R1ZGlvL2FwaS9pbXBvcnQnICYmIG1ldGhvZCA9PT0gJ1BPU1QnKSB7XG4gICAgICAvLyBBIHNpdGUgYXJjaGl2ZSByZXBsYWNlcyB0aGUgZm9sZGVyJ3MgZGVzaWducyAoZW50cmllcyBzdGF5KS5cbiAgICAgIGxldCBhcmM7XG4gICAgICB0cnkge1xuICAgICAgICBhcmMgPSByZWFkQXJjaGl2ZShuZXcgVWludDhBcnJheShhd2FpdCByZWFkQm9keShyZXEsIDI1NiAqIDEwMjQgKiAxMDI0KSkpO1xuICAgICAgfSBjYXRjaCAoZSkge1xuICAgICAgICBpZiAoZSBpbnN0YW5jZW9mIEh0dHBFcnJvcikgdGhyb3cgZTtcbiAgICAgICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MjIsIGBOb3QgYSBzaXRlIGFyY2hpdmU6ICR7KGUgYXMgRXJyb3IpLm1lc3NhZ2V9YCk7XG4gICAgICB9XG4gICAgICBjb25zdCBuID0gc3RvcmUucmVwbGFjZUFsbChhcmMpO1xuICAgICAgYXdhaXQgc3RvcmUuZmx1c2goKTtcbiAgICAgIHJldHVybiBqc29uKHJlcywgMjAwLCB7IHJlY29yZHM6IG4gfSk7XG4gICAgfVxuICAgIGlmIChwID09PSAnL3N0dWRpby9hcGkvcmVsb2FkJyAmJiBtZXRob2QgPT09ICdQT1NUJykge1xuICAgICAgYXdhaXQgc3RvcmUuZmx1c2goKTtcbiAgICAgIGF3YWl0IHN0b3JlLmxvYWQoKTtcbiAgICAgIGF3YWl0IGNvbnRlbnQucmVsb2FkKCk7XG4gICAgICBhd2FpdCBmb3Jtcy5yZWxvYWQoKTtcbiAgICAgIHJldHVybiBqc29uKHJlcywgMjAwLCB7IGVkaXRlZDogc3RvcmUuZWRpdGVkIH0pO1xuICAgIH1cbiAgICBpZiAoKG0gPSBwLm1hdGNoKC9eXFwvc3R1ZGlvXFwvcHJldmlld1xcLyhbXi9dKykkLykpICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHtcbiAgICAgIGNvbnN0IG91dCA9IHByZXZpZXdIdG1sKHN0b3JlLCBkZWNvZGVVUklDb21wb25lbnQobVsxXSkpO1xuICAgICAgcmVzLnN0YXR1c0NvZGUgPSBvdXQuc3RhdHVzO1xuICAgICAgcmVzLnNldEhlYWRlcignQ29udGVudC1UeXBlJywgJ3RleHQvaHRtbDsgY2hhcnNldD11dGYtOCcpO1xuICAgICAgLy8gVGhlIHBhZ2UncyBvd24gc2NyaXB0cyBydW4gaW4gYW4gb3BhcXVlIG9yaWdpbiwgYXdheSBmcm9tIHRoZSBzdHVkaW8ncyBBUEkuXG4gICAgICByZXMuc2V0SGVhZGVyKCdDb250ZW50LVNlY3VyaXR5LVBvbGljeScsICdzYW5kYm94IGFsbG93LXNjcmlwdHMgYWxsb3ctcG9wdXBzIGFsbG93LWZvcm1zJyk7XG4gICAgICByZXMuc2V0SGVhZGVyKCdDYWNoZS1Db250cm9sJywgJ25vLXN0b3JlJyk7XG4gICAgICByZXR1cm4gdm9pZCByZXMuZW5kKG91dC5odG1sKTtcbiAgICB9XG4gICAgaWYgKHAuc3RhcnRzV2l0aCgnL3N0dWRpby9sb2NhbC9lZGl0b3IvJykgfHwgcCA9PT0gJy9zdHVkaW8vbG9jYWwvZWRpdG9yJykgcmV0dXJuIGVkaXRvckFwaShzdG9yZSwgcmVxLCByZXMsIHAuc2xpY2UoJy9zdHVkaW8vbG9jYWwvZWRpdG9yJy5sZW5ndGgpIHx8ICcvJyk7XG4gICAgaWYgKHAuc3RhcnRzV2l0aCgnL3N0dWRpby9sb2NhbC9jb250ZW50LycpKSByZXR1cm4gY29udGVudEFwaShjb250ZW50LCByZXEsIHJlcywgcC5zbGljZSgnL3N0dWRpby9sb2NhbC9jb250ZW50Jy5sZW5ndGgpKTtcbiAgICBpZiAocCA9PT0gJy9zdHVkaW8vbG9jYWwvZm9ybXMnIHx8IHAuc3RhcnRzV2l0aCgnL3N0dWRpby9sb2NhbC9mb3Jtcy8nKSkgcmV0dXJuIGZvcm1zQXBpKGZvcm1zLCByZXEsIHJlcywgcC5zbGljZSgnL3N0dWRpby9sb2NhbC9mb3JtcycubGVuZ3RoKSB8fCAnLycpO1xuICAgIGlmICgobSA9IHAubWF0Y2goL15cXC9zdHVkaW9cXC9yZW1vdGVcXC8oW14vXSspXFwvKHBhZ2VzfGZpbGVzfGZvcm1zKShcXC8uKik/JC8pKSkge1xuICAgICAgcmV0dXJuIHJlbW90ZS5wcm94eShyZXEsIHJlcywgZGVjb2RlVVJJQ29tcG9uZW50KG1bMV0pLCBtWzJdIGFzICdwYWdlcycgfCAnZmlsZXMnIHwgJ2Zvcm1zJywgbVszXSB8fCAnJywgKHJlcS51cmwgfHwgJycpLnNwbGl0KCc/JylbMV0gfHwgJycpO1xuICAgIH1cbiAgICAvLyBUaGUgZm9udHMgY2F0YWxvZ3VlcyAoZ3JhcGVzanMtZm9udHMpOiB0aGUgZGFzaGJvYXJkJ3MgcHVibGljIHByb3h5LlxuICAgIGlmICgobSA9IHAubWF0Y2goL15cXC9zdHVkaW9cXC9mb250c1xcLyguKykkLykpICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHtcbiAgICAgIGNvbnN0IHNyYyA9IChhd2FpdCByZW1vdGUuYWNjb3VudCgpKT8udXJsIHx8IGRhc2hib2FyZDtcbiAgICAgIGNvbnN0IHEgPSAocmVxLnVybCB8fCAnJykuc3BsaXQoJz8nKVsxXTtcbiAgICAgIGxldCByOiBSZXNwb25zZTtcbiAgICAgIHRyeSB7XG4gICAgICAgIHIgPSBhd2FpdCBkb0ZldGNoKGAke3NyY30vZWRpdG9yL2ZvbnRzLyR7bVsxXX0ke3EgPyBgPyR7cX1gIDogJyd9YCwgeyBoZWFkZXJzOiB7IEFjY2VwdDogJ2FwcGxpY2F0aW9uL2pzb24nIH0gfSk7XG4gICAgICB9IGNhdGNoIHtcbiAgICAgICAgLy8gVGhlIGRhc2hib2FyZCBpcyBub3QgcmVhY2hhYmxlOiB0aGUgZm9udHMgcGFuZWwgc2hvd3MgaXRzIG93biBlcnJvci5cbiAgICAgICAgdGhyb3cgbmV3IEh0dHBFcnJvcig1MDIsIGBUaGUgZm9udCBjYXRhbG9ndWVzIGNvbWUgdGhyb3VnaCAke3NyY30sIHdoaWNoIGRvZXMgbm90IGFuc3dlci5gKTtcbiAgICAgIH1cbiAgICAgIHJlcy5zdGF0dXNDb2RlID0gci5zdGF0dXM7XG4gICAgICByZXMuc2V0SGVhZGVyKCdDb250ZW50LVR5cGUnLCByLmhlYWRlcnMuZ2V0KCdjb250ZW50LXR5cGUnKSB8fCAnYXBwbGljYXRpb24vanNvbicpO1xuICAgICAgcmVzLnNldEhlYWRlcignQ2FjaGUtQ29udHJvbCcsICdwdWJsaWMsIG1heC1hZ2U9MzYwMCcpO1xuICAgICAgcmV0dXJuIHZvaWQgcmVzLmVuZChCdWZmZXIuZnJvbShhd2FpdCByLmFycmF5QnVmZmVyKCkpKTtcbiAgICB9XG4gICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDQsICdOb3QgZm91bmQuJyk7XG4gIH07XG5cbiAgcmV0dXJuIHtcbiAgICBzdG9yZSxcbiAgICBmb3JtcyxcbiAgICBjb250ZW50LFxuICAgIHJlbW90ZSxcbiAgICByZWFkeSxcbiAgICBoYW5kbGUocmVxLCByZXMsIG5leHQpIHtcbiAgICAgIGNvbnN0IHAgPSBwYXRoT2YocmVxKTtcbiAgICAgIGlmICghcC5zdGFydHNXaXRoKCcvc3R1ZGlvLycpKSByZXR1cm4gbmV4dCgpO1xuICAgICAgcm91dGUocmVxLCByZXMsIHApLmNhdGNoKChlKSA9PiB7XG4gICAgICAgIGlmIChyZXMuaGVhZGVyc1NlbnQpIHtcbiAgICAgICAgICBjb25zb2xlLmVycm9yKCdbbHVuYS1zdHVkaW9dJywgZSk7XG4gICAgICAgICAgcmVzLmVuZCgpO1xuICAgICAgICB9IGVsc2UgZmFpbChyZXMsIGUpO1xuICAgICAgfSk7XG4gICAgfSxcbiAgfTtcbn1cblxuLyoqIFRoZSBzdHVkaW8ncyBBUEkgYXMgYSBWaXRlIHBsdWdpbiAoZGV2IHNlcnZlciBhbmQgcHJldmlldyBzZXJ2ZXIpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHN0dWRpb1BsdWdpbihvcHRzOiBTdHVkaW9PcHRpb25zICYgeyBzdHVkaW8/OiBTdHVkaW8gfSk6IFBsdWdpbiB7XG4gIGxldCBzdHVkaW86IFN0dWRpbyB8IG51bGwgPSBvcHRzLnN0dWRpbyB8fCBudWxsO1xuICBjb25zdCBnZXQgPSAoKSA9PiAoc3R1ZGlvIHx8PSBjcmVhdGVTdHVkaW8ob3B0cykpO1xuICByZXR1cm4ge1xuICAgIG5hbWU6ICdsdW5hLXN0dWRpbycsXG4gICAgY29uZmlndXJlU2VydmVyKHNlcnZlcikge1xuICAgICAgc2VydmVyLm1pZGRsZXdhcmVzLnVzZSgocmVxLCByZXMsIG5leHQpID0+IGdldCgpLmhhbmRsZShyZXEsIHJlcywgbmV4dCkpO1xuICAgIH0sXG4gICAgY29uZmlndXJlUHJldmlld1NlcnZlcihzZXJ2ZXIpIHtcbiAgICAgIHNlcnZlci5taWRkbGV3YXJlcy51c2UoKHJlcSwgcmVzLCBuZXh0KSA9PiBnZXQoKS5oYW5kbGUocmVxLCByZXMsIG5leHQpKTtcbiAgICB9LFxuICB9O1xufVxuIiwgImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCIvc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlclwiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9maWxlbmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvaHR0cC50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlci9odHRwLnRzXCI7aW1wb3J0IHR5cGUgeyBJbmNvbWluZ01lc3NhZ2UsIFNlcnZlclJlc3BvbnNlIH0gZnJvbSAnbm9kZTpodHRwJztcblxuZXhwb3J0IHR5cGUgUmVxID0gSW5jb21pbmdNZXNzYWdlO1xuZXhwb3J0IHR5cGUgUmVzID0gU2VydmVyUmVzcG9uc2U7XG5leHBvcnQgdHlwZSBOZXh0ID0gKGVycj86IHVua25vd24pID0+IHZvaWQ7XG5cbmV4cG9ydCBjbGFzcyBIdHRwRXJyb3IgZXh0ZW5kcyBFcnJvciB7XG4gIGNvbnN0cnVjdG9yKFxuICAgIHJlYWRvbmx5IHN0YXR1czogbnVtYmVyLFxuICAgIG1lc3NhZ2U6IHN0cmluZyxcbiAgICByZWFkb25seSBlcnJvcnM/OiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmdbXT5cbiAgKSB7XG4gICAgc3VwZXIobWVzc2FnZSk7XG4gIH1cbn1cblxuZXhwb3J0IGZ1bmN0aW9uIGpzb24ocmVzOiBSZXMsIHN0YXR1czogbnVtYmVyLCBkYXRhPzogdW5rbm93biwgaGVhZGVyczogUmVjb3JkPHN0cmluZywgc3RyaW5nPiA9IHt9KTogdm9pZCB7XG4gIHJlcy5zdGF0dXNDb2RlID0gc3RhdHVzO1xuICByZXMuc2V0SGVhZGVyKCdDYWNoZS1Db250cm9sJywgJ25vLXN0b3JlJyk7XG4gIE9iamVjdC5lbnRyaWVzKGhlYWRlcnMpLmZvckVhY2goKFtrLCB2XSkgPT4gcmVzLnNldEhlYWRlcihrLCB2KSk7XG4gIGlmIChkYXRhID09PSB1bmRlZmluZWQgfHwgc3RhdHVzID09PSAyMDQpIHtcbiAgICByZXMuZW5kKCk7XG4gICAgcmV0dXJuO1xuICB9XG4gIHJlcy5zZXRIZWFkZXIoJ0NvbnRlbnQtVHlwZScsICdhcHBsaWNhdGlvbi9qc29uOyBjaGFyc2V0PXV0Zi04Jyk7XG4gIHJlcy5lbmQoSlNPTi5zdHJpbmdpZnkoZGF0YSkpO1xufVxuXG5leHBvcnQgZnVuY3Rpb24gZmFpbChyZXM6IFJlcywgZTogdW5rbm93bik6IHZvaWQge1xuICBjb25zdCBlcnIgPSBlIGFzIHsgc3RhdHVzPzogbnVtYmVyOyBtZXNzYWdlPzogc3RyaW5nOyBlcnJvcnM/OiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmdbXT4gfTtcbiAgY29uc3Qgc3RhdHVzID0gdHlwZW9mIGVycj8uc3RhdHVzID09PSAnbnVtYmVyJyA/IGVyci5zdGF0dXMgOiA1MDA7XG4gIC8vIFVuZXhwZWN0ZWQgZmFpbHVyZXMgb25seTogYSA1MDIgKGEgZGFzaGJvYXJkIHRoYXQgZG9lcyBub3QgYW5zd2VyKSBpcyB0aGUgbWVzc2FnZSBpdHNlbGYuXG4gIGlmIChzdGF0dXMgPT09IDUwMCkgY29uc29sZS5lcnJvcignW2x1bmEtc3R1ZGlvXScsIGUpO1xuICBqc29uKHJlcywgc3RhdHVzLCB7IGVycm9yOiBlcnI/Lm1lc3NhZ2UgfHwgJ0ludGVybmFsIGVycm9yJywgLi4uKGVycj8uZXJyb3JzID8geyBlcnJvcnM6IGVyci5lcnJvcnMgfSA6IHt9KSB9KTtcbn1cblxuLyoqIFRoZSByZXF1ZXN0IGJvZHkgKGxpbWl0ZWQpLCBhcyBieXRlcy4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZWFkQm9keShyZXE6IFJlcSwgbGltaXQgPSAxNiAqIDEwMjQgKiAxMDI0KTogUHJvbWlzZTxCdWZmZXI+IHtcbiAgcmV0dXJuIG5ldyBQcm9taXNlKChyZXNvbHZlLCByZWplY3QpID0+IHtcbiAgICBjb25zdCBwYXJ0czogQnVmZmVyW10gPSBbXTtcbiAgICBsZXQgc2l6ZSA9IDA7XG4gICAgcmVxLm9uKCdkYXRhJywgKGM6IEJ1ZmZlcikgPT4ge1xuICAgICAgc2l6ZSArPSBjLmxlbmd0aDtcbiAgICAgIGlmIChzaXplID4gbGltaXQpIHtcbiAgICAgICAgcmVqZWN0KG5ldyBIdHRwRXJyb3IoNDEzLCAnVGhlIHJlcXVlc3QgYm9keSBpcyB0b28gbGFyZ2UuJykpO1xuICAgICAgICByZXEuZGVzdHJveSgpO1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBwYXJ0cy5wdXNoKGMpO1xuICAgIH0pO1xuICAgIHJlcS5vbignZW5kJywgKCkgPT4gcmVzb2x2ZShCdWZmZXIuY29uY2F0KHBhcnRzKSkpO1xuICAgIHJlcS5vbignZXJyb3InLCByZWplY3QpO1xuICB9KTtcbn1cblxuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHJlYWRKc29uKHJlcTogUmVxKTogUHJvbWlzZTxhbnk+IHtcbiAgY29uc3QgYiA9IGF3YWl0IHJlYWRCb2R5KHJlcSk7XG4gIGlmICghYi5sZW5ndGgpIHJldHVybiB1bmRlZmluZWQ7XG4gIHRyeSB7XG4gICAgcmV0dXJuIEpTT04ucGFyc2UoYi50b1N0cmluZygndXRmOCcpKTtcbiAgfSBjYXRjaCB7XG4gICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDAsICdUaGUgYm9keSBpcyBub3QgSlNPTi4nKTtcbiAgfVxufVxuXG4vKiogYElmLU1hdGNoOiBcIjdcImAgXHUyMTkyIDc7IG5vbmUgXHUyMTkyIG51bGw7IGFueXRoaW5nIGVsc2UgaXMgYSA0MDAuICovXG5leHBvcnQgZnVuY3Rpb24gaWZNYXRjaChyZXE6IFJlcSk6IG51bWJlciB8IG51bGwge1xuICBjb25zdCBoID0gcmVxLmhlYWRlcnNbJ2lmLW1hdGNoJ107XG4gIGlmICghaCkgcmV0dXJuIG51bGw7XG4gIGNvbnN0IHYgPSBOdW1iZXIoU3RyaW5nKGgpLnRyaW0oKS5yZXBsYWNlKC9eV1xcLy8sICcnKS5yZXBsYWNlKC9cIi9nLCAnJykpO1xuICBpZiAoIU51bWJlci5pc0ludGVnZXIodikgfHwgdiA8IDEpIHRocm93IG5ldyBIdHRwRXJyb3IoNDAwLCAnSWYtTWF0Y2ggbXVzdCBiZSBhIHZlcnNpb24sIGUuZy4gXCI3XCIuJyk7XG4gIHJldHVybiB2O1xufVxuXG5leHBvcnQgY29uc3QgcGF0aE9mID0gKHJlcTogUmVxKTogc3RyaW5nID0+IChyZXEudXJsIHx8ICcvJykuc3BsaXQoJz8nKVswXTtcbmV4cG9ydCBjb25zdCBxdWVyeU9mID0gKHJlcTogUmVxKTogVVJMU2VhcmNoUGFyYW1zID0+IG5ldyBVUkxTZWFyY2hQYXJhbXMoKHJlcS51cmwgfHwgJycpLnNwbGl0KCc/JylbMV0gfHwgJycpO1xuIiwgImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCIvc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlclwiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9maWxlbmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvbG9jYWxBcGkudHNcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfaW1wb3J0X21ldGFfdXJsID0gXCJmaWxlOi8vL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvbG9jYWxBcGkudHNcIjtpbXBvcnQgeyBjb21wb3NlIH0gZnJvbSAnZ3JhcGVzanMtc2l0ZS1wYWdlcy9hcmNoaXZlJztcbmltcG9ydCB7IGZhaWwsIEh0dHBFcnJvciwgaWZNYXRjaCwganNvbiwgcmVhZEpzb24sIHR5cGUgUmVxLCB0eXBlIFJlcyB9IGZyb20gJy4vaHR0cCc7XG5pbXBvcnQgeyB0eXBlIEtpbmQsIHR5cGUgUmVjLCBTaXRlU3RvcmUgfSBmcm9tICcuL3NpdGVTdG9yZSc7XG5pbXBvcnQgeyBBVVRIX1JVTlRJTUVfUEFUSCwgaGFzQXV0aCB9IGZyb20gJy4vYXV0aFBhZ2VzJztcblxuLyoqXG4gKiBUaGUgbG9jYWwgZm9sZGVyIG92ZXIgSFRUUCwgYXMgbHVuYS1wYWdlcyBvZmZlcnMgaXQgdG8gdGhlIGVkaXRvcjpcbiAqIHRoZSBlZGl0b3IgY29udHJhY3QgKGdyYXBlc2pzLXBhZ2VzIHJlbW90ZSBtb2RlLCBgXHUyMDI2L2VkaXRvcmApLiBUaGUgY29udGVudFxuICogQVBJIChncmFwZXNqcy1zdG9yYWdlLCBgXHUyMDI2L2NvbnRlbnRgKSBpcyBjb250ZW50U3RvcmUudHMuIE1vdW50ZWQgYXQgYC9zdHVkaW8vbG9jYWxgLlxuICovXG5cbmNvbnN0IENPTEw6IFJlY29yZDxzdHJpbmcsIEV4Y2x1ZGU8S2luZCwgJ3NpdGUnPj4gPSB7IHBhZ2VzOiAncGFnZScsIGxheW91dHM6ICdsYXlvdXQnLCB0ZW1wbGF0ZXM6ICd0ZW1wbGF0ZScsIGNvbXBvbmVudHM6ICdjb21wb25lbnQnIH07XG5cbi8qKiBBIHJlY29yZCdzIGhlYWRlciAobGlzdHMpIG9yIHRoZSB3aG9sZSByZWNvcmQgKGBmdWxsYCkuICovXG5leHBvcnQgZnVuY3Rpb24gd2lyZShyOiBSZWMsIGZ1bGwgPSBmYWxzZSk6IFJlY29yZDxzdHJpbmcsIHVua25vd24+IHtcbiAgaWYgKHIua2luZCA9PT0gJ3NpdGUnKSB7XG4gICAgcmV0dXJuIHsgbmFtZTogci5uYW1lLCBzZXR0aW5nczogci5zZXR0aW5ncyB8fCB7fSwgdmVyc2lvbjogci52ZXJzaW9uLCB1cGRhdGVkX2F0OiByLnVwZGF0ZWRfYXQsIC4uLihmdWxsID8geyBkYXRhOiByLmRhdGEgPz8gbnVsbCB9IDoge30pIH07XG4gIH1cbiAgY29uc3QgdzogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7IGtpbmQ6IHIua2luZCwgaWQ6IHIuaWQsIG5hbWU6IHIubmFtZSwgdmVyc2lvbjogci52ZXJzaW9uLCBjcmVhdGVkX2F0OiByLmNyZWF0ZWRfYXQsIHVwZGF0ZWRfYXQ6IHIudXBkYXRlZF9hdCB9O1xuICBpZiAoci5raW5kID09PSAncGFnZScpIHtcbiAgICBPYmplY3QuYXNzaWduKHcsIHtcbiAgICAgIHNsdWc6IHIuc2x1ZyxcbiAgICAgIHBhZ2Vfa2luZDogci50ZW1wbGF0ZV9pZCA/ICdlbnRyeScgOiAnZnJlZScsXG4gICAgICBzdGF0dXM6IHIuc3RhdHVzIHx8ICdkcmFmdCcsXG4gICAgICBwdWJsaXNoZWRfYXQ6IHIucHVibGlzaGVkX2F0ID8/IG51bGwsXG4gICAgICBsYXlvdXRfaWQ6IHIubGF5b3V0X2lkID8/IG51bGwsXG4gICAgICB0ZW1wbGF0ZV9pZDogci50ZW1wbGF0ZV9pZCA/PyBudWxsLFxuICAgICAgcGFyZW50X2lkOiByLnBhcmVudF9pZCA/PyBudWxsLFxuICAgICAgZGF0YV9vZjogci5kYXRhX29mID8/IG51bGwsXG4gICAgICBwb3NpdGlvbjogci5wb3NpdGlvbiA/PyAwLFxuICAgIH0pO1xuICB9XG4gIGlmIChyLmtpbmQgPT09ICd0ZW1wbGF0ZScpIHcuZmllbGRzID0gci5maWVsZHMgfHwgW107XG4gIGlmIChmdWxsKSB7XG4gICAgdy5kYXRhID0gci5kYXRhID8/IG51bGw7XG4gICAgaWYgKHIua2luZCA9PT0gJ3BhZ2UnKSB3LnZhbHVlcyA9IHIudmFsdWVzIHx8IHt9O1xuICB9XG4gIHJldHVybiB3O1xufVxuXG5jb25zdCBldGFnID0gKHI6IFJlYykgPT4gKHsgRVRhZzogYFwiJHtyLnZlcnNpb259XCJgIH0pO1xuXG4vKiogVGhlIGVkaXRvciBjb250cmFjdDogYC9zaXRlYCwgYC97cGFnZXN8bGF5b3V0c3x0ZW1wbGF0ZXN8Y29tcG9uZW50c31bL3tpZH1bL3B1Ymxpc2h8dW5wdWJsaXNofHJldmlzaW9uc1sve259L3Jlc3RvcmVdXV1gLiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGVkaXRvckFwaShzdG9yZTogU2l0ZVN0b3JlLCByZXE6IFJlcSwgcmVzOiBSZXMsIHBhdGg6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICBjb25zdCBtZXRob2QgPSAocmVxLm1ldGhvZCB8fCAnR0VUJykudG9VcHBlckNhc2UoKTtcbiAgdHJ5IHtcbiAgICBpZiAocGF0aCA9PT0gJy9zaXRlJyB8fCBwYXRoLnN0YXJ0c1dpdGgoJy9zaXRlLycpKSB7XG4gICAgICBjb25zdCByZXN0ID0gcGF0aC5zbGljZSgnL3NpdGUnLmxlbmd0aCk7XG4gICAgICBpZiAocmVzdCA9PT0gJycgJiYgbWV0aG9kID09PSAnR0VUJykgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHdpcmUoc3RvcmUuZ2V0KCdzaXRlJywgJ3NpdGUnKSwgdHJ1ZSksIGV0YWcoc3RvcmUuZ2V0KCdzaXRlJywgJ3NpdGUnKSkpO1xuICAgICAgaWYgKHJlc3QgPT09ICcnICYmIG1ldGhvZCA9PT0gJ1BVVCcpIHtcbiAgICAgICAgY29uc3QgciA9IHN0b3JlLnB1dFNpdGUoYXdhaXQgcmVhZEpzb24ocmVxKSwgaWZNYXRjaChyZXEpKTtcbiAgICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHdpcmUociwgdHJ1ZSksIGV0YWcocikpO1xuICAgICAgfVxuICAgICAgaWYgKHJlc3QgPT09ICcvcHVibGlzaCcgJiYgbWV0aG9kID09PSAnUE9TVCcpIHtcbiAgICAgICAgY29uc3Qgb3V0ID0gc3RvcmUucHVibGlzaCgnc2l0ZScsICdzaXRlJywgKGF3YWl0IHJlYWRKc29uKHJlcSkpIHx8IHt9LCBpZk1hdGNoKHJlcSkpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgeyByZWNvcmQ6IHdpcmUob3V0LnJlYyksIHJldmlzaW9uOiBvdXQucmV2aXNpb24sIHdhcm5pbmdzOiBvdXQud2FybmluZ3MgfSwgZXRhZyhvdXQucmVjKSk7XG4gICAgICB9XG4gICAgICBpZiAocmVzdCA9PT0gJy9yZXZpc2lvbnMnICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHJldHVybiBqc29uKHJlcywgMjAwLCB7IGl0ZW1zOiBzdG9yZS5yZXZpc2lvbkxpc3QoJ3NpdGUnLCAnc2l0ZScpIH0pO1xuICAgICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDQsICdOb3QgZm91bmQuJyk7XG4gICAgfVxuICAgIGNvbnN0IG0gPSBwYXRoLm1hdGNoKC9eXFwvKHBhZ2VzfGxheW91dHN8dGVtcGxhdGVzfGNvbXBvbmVudHMpKD86XFwvKFteL10rKSk/KD86XFwvKHB1Ymxpc2h8dW5wdWJsaXNofHJldmlzaW9ucykoPzpcXC8oXFxkKylcXC9yZXN0b3JlKT8pP1xcLz8kLyk7XG4gICAgaWYgKCFtKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNCwgJ05vdCBmb3VuZC4nKTtcbiAgICBjb25zdCBraW5kID0gQ09MTFttWzFdXTtcbiAgICBjb25zdCBpZCA9IG1bMl0gPyBkZWNvZGVVUklDb21wb25lbnQobVsyXSkgOiAnJztcbiAgICBjb25zdCBhY3Rpb24gPSBtWzNdO1xuICAgIGlmICghaWQpIHtcbiAgICAgIGlmIChtZXRob2QgIT09ICdHRVQnKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNSwgJ01ldGhvZCBub3QgYWxsb3dlZC4nKTtcbiAgICAgIHJldHVybiBqc29uKHJlcywgMjAwLCB7IGl0ZW1zOiBzdG9yZS5saXN0KGtpbmQpLm1hcCgocikgPT4gd2lyZShyKSkgfSk7XG4gICAgfVxuICAgIGlmICghYWN0aW9uKSB7XG4gICAgICBpZiAobWV0aG9kID09PSAnR0VUJykge1xuICAgICAgICBjb25zdCByID0gc3RvcmUuZ2V0KGtpbmQsIGlkKTtcbiAgICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHdpcmUociwgdHJ1ZSksIGV0YWcocikpO1xuICAgICAgfVxuICAgICAgaWYgKG1ldGhvZCA9PT0gJ1BVVCcpIHtcbiAgICAgICAgY29uc3QgeyByZWMsIGNyZWF0ZWQgfSA9IHN0b3JlLnB1dChraW5kLCBpZCwgKGF3YWl0IHJlYWRKc29uKHJlcSkpIHx8IHt9LCBpZk1hdGNoKHJlcSkpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIGNyZWF0ZWQgPyAyMDEgOiAyMDAsIHdpcmUocmVjLCB0cnVlKSwgZXRhZyhyZWMpKTtcbiAgICAgIH1cbiAgICAgIGlmIChtZXRob2QgPT09ICdERUxFVEUnKSB7XG4gICAgICAgIHN0b3JlLmRlbGV0ZShraW5kLCBpZCwgaWZNYXRjaChyZXEpKTtcbiAgICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDQpO1xuICAgICAgfVxuICAgICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDUsICdNZXRob2Qgbm90IGFsbG93ZWQuJyk7XG4gICAgfVxuICAgIGlmIChhY3Rpb24gPT09ICdwdWJsaXNoJyAmJiBtZXRob2QgPT09ICdQT1NUJykge1xuICAgICAgY29uc3Qgb3V0ID0gc3RvcmUucHVibGlzaChraW5kLCBpZCwgKGF3YWl0IHJlYWRKc29uKHJlcSkpIHx8IHt9LCBpZk1hdGNoKHJlcSkpO1xuICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHsgcmVjb3JkOiB3aXJlKG91dC5yZWMpLCByZXZpc2lvbjogb3V0LnJldmlzaW9uLCB3YXJuaW5nczogb3V0Lndhcm5pbmdzIH0sIGV0YWcob3V0LnJlYykpO1xuICAgIH1cbiAgICBpZiAoYWN0aW9uID09PSAndW5wdWJsaXNoJyAmJiBtZXRob2QgPT09ICdQT1NUJyAmJiBraW5kID09PSAncGFnZScpIHtcbiAgICAgIGNvbnN0IHIgPSBzdG9yZS51bnB1Ymxpc2goaWQsIGlmTWF0Y2gocmVxKSk7XG4gICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgd2lyZShyKSwgZXRhZyhyKSk7XG4gICAgfVxuICAgIGlmIChhY3Rpb24gPT09ICdyZXZpc2lvbnMnICYmICFtWzRdICYmIG1ldGhvZCA9PT0gJ0dFVCcpIHJldHVybiBqc29uKHJlcywgMjAwLCB7IGl0ZW1zOiBzdG9yZS5yZXZpc2lvbkxpc3Qoa2luZCwgaWQpIH0pO1xuICAgIGlmIChhY3Rpb24gPT09ICdyZXZpc2lvbnMnICYmIG1bNF0gJiYgbWV0aG9kID09PSAnUE9TVCcpIHtcbiAgICAgIGNvbnN0IHIgPSBzdG9yZS5yZXN0b3JlKGtpbmQsIGlkLCBOdW1iZXIobVs0XSksIGlmTWF0Y2gocmVxKSk7XG4gICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgd2lyZShyLCB0cnVlKSwgZXRhZyhyKSk7XG4gICAgfVxuICAgIHRocm93IG5ldyBIdHRwRXJyb3IoNDA1LCAnTWV0aG9kIG5vdCBhbGxvd2VkLicpO1xuICB9IGNhdGNoIChlKSB7XG4gICAgZmFpbChyZXMsIGUpO1xuICB9XG59XG5cbmNvbnN0IGVzYyA9IChzOiBzdHJpbmcpID0+IHMucmVwbGFjZSgvWyY8PlwiXS9nLCAoYykgPT4gKHsgJyYnOiAnJmFtcDsnLCAnPCc6ICcmbHQ7JywgJz4nOiAnJmd0OycsICdcIic6ICcmcXVvdDsnIH0pW2NdISk7XG5cbi8qKlxuICogQSBwYWdlIGFzIHRoZSBzaXRlIHdvdWxkIHNob3cgaXQsIGZyb20gd2hhdCB3YXMgcHVibGlzaGVkIGhlcmU6IHRoZVxuICogc2l0ZSdzIENTUywgdGhlIGxheW91dCdzLCB0aGUgcGFnZSdzOyB0aGUgcGFnZSBpbiBpdHMgbGF5b3V0J3Mgc2xvdC5cbiAqIEZpZWxkIHZhbHVlcyBvZiBlbnRyaWVzIGFyZSBub3QgZmlsbGVkIGluICh0aGF0IGlzIGx1bmEtcGFnZXMnIHdvcmspLlxuICovXG5leHBvcnQgZnVuY3Rpb24gcHJldmlld0h0bWwoc3RvcmU6IFNpdGVTdG9yZSwgaWQ6IHN0cmluZyk6IHsgc3RhdHVzOiBudW1iZXI7IGh0bWw6IHN0cmluZyB9IHtcbiAgbGV0IHBhZ2U6IFJlYztcbiAgdHJ5IHtcbiAgICBwYWdlID0gc3RvcmUuZ2V0KCdwYWdlJywgaWQpO1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4geyBzdGF0dXM6IDQwNCwgaHRtbDogJzwhZG9jdHlwZSBodG1sPjxwPk5vIHN1Y2ggcGFnZS48L3A+JyB9O1xuICB9XG4gIGNvbnN0IGRlc2lnbiA9IHBhZ2UudGVtcGxhdGVfaWQgPyBzdG9yZS5yZWNvcmRzLmdldChwYWdlLnRlbXBsYXRlX2lkKSA6IHBhZ2U7XG4gIGlmICghZGVzaWduPy5wdWJsaXNoZWQpIHJldHVybiB7IHN0YXR1czogNDA0LCBodG1sOiAnPCFkb2N0eXBlIGh0bWw+PG1ldGEgY2hhcnNldD1cInV0Zi04XCI+PHA+Tm90aGluZyB0byBwcmV2aWV3IHlldDogcHVibGlzaCBpdCBmaXJzdC48L3A+JyB9O1xuICBjb25zdCBsYXlvdXQgPSBwYWdlLmxheW91dF9pZCA/IHN0b3JlLnJlY29yZHMuZ2V0KHBhZ2UubGF5b3V0X2lkKSA6IHVuZGVmaW5lZDtcbiAgY29uc3Qgc2l0ZSA9IHN0b3JlLnJlY29yZHMuZ2V0KCdzaXRlJyk7XG4gIGNvbnN0IGNzcyA9IFtzaXRlPy5wdWJsaXNoZWQ/LmNzcywgbGF5b3V0Py5wdWJsaXNoZWQ/LmNzcywgZGVzaWduLnB1Ymxpc2hlZC5jc3NdLmZpbHRlcihCb29sZWFuKS5qb2luKCdcXG4nKTtcbiAgY29uc3QgdGl0bGUgPSBTdHJpbmcocGFnZS52YWx1ZXM/Llsnc2VvLnRpdGxlJ10gfHwgcGFnZS5uYW1lKTtcbiAgbGV0IGJvZHkgPSBjb21wb3NlKGxheW91dD8ucHVibGlzaGVkPy5odG1sLCBkZXNpZ24ucHVibGlzaGVkLmh0bWwgfHwgJycpO1xuICAvLyBTaWduLWluIGNvbXBvbmVudHM6IHRoZSBydW50aW1lLCBpbiBpdHMgcHJldmlldyBtb2RlIGhlcmUgKHRoZSBzYW5kYm94J3NcbiAgLy8gb3BhcXVlIG9yaWdpbik6IGEgc3dpdGNoIHNob3dzIHRoZSBwYWdlIHRvIGEgZ3Vlc3Qgb3IgYSBzYW1wbGUgdmlzaXRvci5cbiAgaWYgKGhhc0F1dGgoYm9keSkpIGJvZHkgKz0gYFxcbjxzY3JpcHQgc3JjPVwiJHtBVVRIX1JVTlRJTUVfUEFUSH1cIiBkZWZlcj48L3NjcmlwdD5gO1xuICByZXR1cm4ge1xuICAgIHN0YXR1czogMjAwLFxuICAgIGh0bWw6IGA8IWRvY3R5cGUgaHRtbD5cXG48aHRtbD5cXG48aGVhZD5cXG48bWV0YSBjaGFyc2V0PVwidXRmLThcIj5cXG48bWV0YSBuYW1lPVwidmlld3BvcnRcIiBjb250ZW50PVwid2lkdGg9ZGV2aWNlLXdpZHRoLCBpbml0aWFsLXNjYWxlPTFcIj5cXG48dGl0bGU+JHtlc2ModGl0bGUpfTwvdGl0bGU+XFxuPHN0eWxlPiR7Y3NzLnJlcGxhY2UoLzxcXC9zdHlsZS9naSwgJzxcXFxcL3N0eWxlJyl9PC9zdHlsZT5cXG48L2hlYWQ+XFxuPGJvZHk+XFxuJHtib2R5fVxcbjwvYm9keT5cXG48L2h0bWw+XFxuYCxcbiAgfTtcbn1cbiIsICJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXJcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby9zcmMvc2VydmVyL2F1dGhQYWdlcy50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlci9hdXRoUGFnZXMudHNcIjtpbXBvcnQgeyBleGlzdHNTeW5jLCByZWFkRmlsZVN5bmMgfSBmcm9tICdub2RlOmZzJztcbmltcG9ydCBwYXRoIGZyb20gJ25vZGU6cGF0aCc7XG5pbXBvcnQgeyBmaWxlVVJMVG9QYXRoIH0gZnJvbSAnbm9kZTp1cmwnO1xuaW1wb3J0IHR5cGUgeyBSZWMsIFNpdGVTdG9yZSB9IGZyb20gJy4vc2l0ZVN0b3JlJztcblxuLyoqXG4gKiBUaGUgc2lnbi1pbiBwYXJ0cyBvZiBhIHNpdGUgYXMgdGhlIHN0dWRpbyBzaG93cyBhbmQgZXhwb3J0cyBpdCwgdGhlIHdheVxuICogbHVuYS1wYWdlcyBkb2VzIGl0IG9uIHRoZSBzZXJ2ZXIgKGFwcC9yZW5kZXIvYXV0aC5nbyk6IHRoZSBydW50aW1lIGZvclxuICogcGFnZXMgdGhhdCBuZWVkIGl0LCBhIHBhZ2UncyBhY2Nlc3MgKGl0cyBvd24gdmFsdWUgXCJhY2Nlc3NcIiBvciB0aGVcbiAqIG5lYXJlc3QgYW5jZXN0b3IncyksIGFuZCB0aGUgZ2F0ZSBpbiBwbGFjZSBvZiB0aGUgYm9keSBvZiBhIHBhZ2Ugb25seSBmb3JcbiAqIHNpZ25lZC1pbiB2aXNpdG9ycy5cbiAqL1xubGV0IHJ1bnRpbWU6IHN0cmluZyB8IG51bGwgPSBudWxsO1xuXG4vKipcbiAqIFRoZSBydW50aW1lJ3MgY29kZSAoYG5wbSBydW4gYnVpbGQ6cnVudGltZWApOiB0aGUgYnVpbHQgYXBwJ3MgY29weSBuZXh0IHRvXG4gKiB0aGUgYnVpbHQgc2VydmVyIChkaXN0L2FwcC9ydW50aW1lKSwgb3IgcHVibGljL3J1bnRpbWUgZnJvbSB0aGUgc291cmNlcy5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGF1dGhSdW50aW1lKCk6IHN0cmluZyB7XG4gIGlmIChydW50aW1lICE9IG51bGwpIHJldHVybiBydW50aW1lO1xuICAvLyBGcm9tIHNyYy9zZXJ2ZXIsIGRpc3Qvc2VydmVyIG9yIGEgY2h1bmsgdW5kZXIgaXQ6IHRoZSBwYWNrYWdlJ3Mgcm9vdCBpcyBhIGZldyBmb2xkZXJzIHVwLlxuICBsZXQgZGlyID0gcGF0aC5kaXJuYW1lKGZpbGVVUkxUb1BhdGgoaW1wb3J0Lm1ldGEudXJsKSk7XG4gIGxldCBmaWxlOiBzdHJpbmcgfCB1bmRlZmluZWQ7XG4gIGZvciAobGV0IGkgPSAwOyBpIDwgNCAmJiAhZmlsZTsgaSsrLCBkaXIgPSBwYXRoLmRpcm5hbWUoZGlyKSkge1xuICAgIGZpbGUgPSBbcGF0aC5qb2luKGRpciwgJ2Rpc3QvYXBwL3J1bnRpbWUvbHVuYS1hdXRoLmpzJyksIHBhdGguam9pbihkaXIsICdhcHAvcnVudGltZS9sdW5hLWF1dGguanMnKSwgcGF0aC5qb2luKGRpciwgJ3B1YmxpYy9ydW50aW1lL2x1bmEtYXV0aC5qcycpXS5maW5kKChmKSA9PiBleGlzdHNTeW5jKGYpKTtcbiAgfVxuICBpZiAoIWZpbGUpIHRocm93IG5ldyBFcnJvcignbHVuYS1zdHVkaW86IHRoZSBzaWduLWluIHJ1bnRpbWUgaXMgbm90IGJ1aWx0IChucG0gcnVuIGJ1aWxkOnJ1bnRpbWUpJyk7XG4gIHJldHVybiAocnVudGltZSA9IHJlYWRGaWxlU3luYyhmaWxlLCAndXRmOCcpKTtcbn1cblxuLyoqIFdoZXJlIHRoZSBzdHVkaW8gc2VydmVzIHRoZSBydW50aW1lIChwdWJsaWMvcnVudGltZSwgdGhlIGFwcCdzIHN0YXRpYyBmaWxlcykuICovXG5leHBvcnQgY29uc3QgQVVUSF9SVU5USU1FX1BBVEggPSAnL3J1bnRpbWUvbHVuYS1hdXRoLmpzJztcblxuY29uc3QgQ09ORklHX0FUVFIgPSAnZGF0YS1sdW5hLWF1dGgtY29uZmlnJztcbmNvbnN0IEdBVEVfQVRUUiA9ICdkYXRhLWx1bmEtYXV0aC1nYXRlJztcblxuZXhwb3J0IHR5cGUgQWNjZXNzID0gJ3B1YmxpYycgfCAndXNlcnMnIHwgJ2d1ZXN0cyc7XG5cbi8qKiBXaGV0aGVyIGEgcGFnZSBuZWVkcyB0aGUgcnVudGltZTogc2lnbi1pbiBzZXR0aW5ncyBvciBhIGdhdGUuICovXG5leHBvcnQgZnVuY3Rpb24gaGFzQXV0aChodG1sOiBzdHJpbmcpOiBib29sZWFuIHtcbiAgcmV0dXJuIGh0bWwuaW5jbHVkZXMoQ09ORklHX0FUVFIpIHx8IGh0bWwuaW5jbHVkZXMoR0FURV9BVFRSICsgJz0nKTtcbn1cblxuLyoqIEEgcGFnZSdzIGFjY2VzcywgZm9sbG93aW5nIGl0cyBwYXJlbnRzIHVwIHRvIG9uZSB0aGF0IHNldHMgaXQuICovXG5leHBvcnQgZnVuY3Rpb24gYWNjZXNzT2Yoc3RvcmU6IFNpdGVTdG9yZSwgcmVjOiBSZWMpOiBBY2Nlc3Mge1xuICBjb25zdCBzZWVuID0gbmV3IFNldDxzdHJpbmc+KCk7XG4gIGZvciAobGV0IHI6IFJlYyB8IHVuZGVmaW5lZCA9IHJlYzsgciAmJiAhc2Vlbi5oYXMoci5pZCkgJiYgc2Vlbi5zaXplIDwgMzI7IHIgPSByLnBhcmVudF9pZCA/IHN0b3JlLnJlY29yZHMuZ2V0KHIucGFyZW50X2lkKSA6IHVuZGVmaW5lZCkge1xuICAgIHNlZW4uYWRkKHIuaWQpO1xuICAgIGNvbnN0IGEgPSByLnZhbHVlcz8uYWNjZXNzO1xuICAgIGlmIChhID09PSAndXNlcnMnIHx8IGEgPT09ICdndWVzdHMnIHx8IGEgPT09ICdwdWJsaWMnKSByZXR1cm4gYTtcbiAgfVxuICByZXR1cm4gJ3B1YmxpYyc7XG59XG5cbi8qKiBUaGUgc2V0dGluZ3MgZWxlbWVudHMgb2YgYSBib2R5IChzaWduLWluLCB0aGVtZSksIHdoaWNoIGl0cyBnYXRlIGtlZXBzLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHNldHRpbmdzRWxlbWVudHMoaHRtbDogc3RyaW5nKTogc3RyaW5nW10ge1xuICBjb25zdCBvdXQ6IHN0cmluZ1tdID0gW107XG4gIGNvbnN0IHJlID0gLzxzY3JpcHRcXGJbXj5dKlxcYig/OmRhdGEtbHVuYS1hdXRoLWNvbmZpZ3xkYXRhLWx1bmEtZGFya3JlYWRlcilcXGJbXj5dKj5bXFxzXFxTXSo/PFxcL3NjcmlwdD4vZ2k7XG4gIGxldCBtOiBSZWdFeHBFeGVjQXJyYXkgfCBudWxsO1xuICB3aGlsZSAoKG0gPSByZS5leGVjKGh0bWwpKSkgb3V0LnB1c2gobVswXSk7XG4gIHJldHVybiBvdXQ7XG59XG5cbmNvbnN0IGVzYyA9IChzOiBzdHJpbmcpID0+IFN0cmluZyhzKS5yZXBsYWNlKC9bJjw+XCJdL2csIChjKSA9PiAoeyAnJic6ICcmYW1wOycsICc8JzogJyZsdDsnLCAnPic6ICcmZ3Q7JywgJ1wiJzogJyZxdW90OycgfSlbY10hKTtcblxuLyoqXG4gKiBBIGJvZHkgb25seSBmb3Igc2lnbmVkLWluIHZpc2l0b3JzIGFzIGV2ZXJ5b25lIGdldHMgaXQ6IHRoZSBnYXRlIGFuZCB0aGVcbiAqIGJvZHkncyBzZXR0aW5ncy4gYHJlZmAgaXMgd2hhdCB0aGUgcnVudGltZSBhc2tzIGx1bmEtcGFnZXMgZm9yOiB0aGVcbiAqIHBhZ2UncyBhZGRyZXNzIChhIHN0YXRpYyBjb3B5OiB0aGUgaWRzIG9mIGFuIHVwbG9hZGVkIHNpdGUgbWF5IGRpZmZlcixcbiAqIGl0cyBhZGRyZXNzZXMgZG8gbm90KS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGdhdGUocmVmOiBzdHJpbmcsIGJvZHk6IHN0cmluZyk6IHN0cmluZyB7XG4gIHJldHVybiBgPGRpdiAke0dBVEVfQVRUUn09XCIke2VzYyhyZWYpfVwiPjwvZGl2PmAgKyBzZXR0aW5nc0VsZW1lbnRzKGJvZHkpLmpvaW4oJycpO1xufVxuIiwgImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCIvc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlclwiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9maWxlbmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvZ2hQYWdlc0V4cG9ydC50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlci9naFBhZ2VzRXhwb3J0LnRzXCI7aW1wb3J0IHsgemlwU3luYyB9IGZyb20gJ2ZmbGF0ZSc7XHJcbmltcG9ydCB7IGNvbXBvc2UgfSBmcm9tICdncmFwZXNqcy1zaXRlLXBhZ2VzL2FyY2hpdmUnO1xyXG5pbXBvcnQgdHlwZSB7IFJlYywgU2l0ZVN0b3JlIH0gZnJvbSAnLi9zaXRlU3RvcmUnO1xyXG5pbXBvcnQgeyBhY2Nlc3NPZiwgYXV0aFJ1bnRpbWUsIGdhdGUsIGhhc0F1dGggfSBmcm9tICcuL2F1dGhQYWdlcyc7XHJcblxyXG4vKipcclxuICogVGhlIHB1Ymxpc2hlZCBzaXRlIGFzIGEgcGxhaW4gc3RhdGljIGJ1bmRsZSwgcmVhZHkgZm9yIEdpdEh1YiBQYWdlcyAob3JcclxuICogYW55IHN0YXRpYyBob3N0KTogb25lIGZsYXQgYC5odG1sYCBmaWxlIHBlciBwYWdlIChgL2AgXHUyMTkyIGBpbmRleC5odG1sYCxcclxuICogYC9leHQtYmMtcG9saWN5YCBcdTIxOTIgYGV4dC1iYy1wb2xpY3kuaHRtbGAgXHUyMDE0IHRoZSBuYW1pbmcgR2l0SHViIFBhZ2VzIGl0c2VsZlxyXG4gKiBleHBlY3RzLCBhbmQgdGhlIG9uZSBhIHNpdGUgbWlncmF0ZWQgZnJvbSBhIGZsYXQtZmlsZSBob3N0IGFscmVhZHkgdXNlZCksXHJcbiAqIGEgc2luZ2xlIHNoYXJlZCBgc3R5bGUuY3NzYCwgYW5kIGEgYENOQU1FYCBmaWxlIHdoZW4gYSBjdXN0b20gZG9tYWluIGlzXHJcbiAqIGdpdmVuLiBVbmxpa2UgdGhlIHNpdGUgYXJjaGl2ZSAoYC9zdHVkaW8vYXBpL2V4cG9ydC56aXBgLCBmb3Igd29ya2luZyBvblxyXG4gKiB0aGUgZGVzaWducyBlbHNld2hlcmUpLCB0aGlzIGhhcyBubyBwcm9qZWN0IGRhdGEsIG5vIGRyYWZ0cywgbm8gYC5zdHVkaW8vYFxyXG4gKiBcdTIwMTQgb25seSB3aGF0IGEgcHVibGlzaCBhbHJlYWR5IHByb2R1Y2VkLCBjb21wb3NlZCB0aGUgd2F5IGEgdmlzaXRvciB3b3VsZFxyXG4gKiBzZWUgaXQuXHJcbiAqXHJcbiAqIFNpZ24taW46IGEgcGFnZSBvbmx5IGZvciBzaWduZWQtaW4gdmlzaXRvcnMgKGl0cyBhY2Nlc3MsIG9yIGl0cyBwYXJlbnQncylcclxuICogZ29lcyBvdXQgYXMgaXRzIGdhdGUgXHUyMDE0IHRoZSBsYXlvdXQgYW5kIGA8ZGl2IGRhdGEtbHVuYS1hdXRoLWdhdGU9XCIvc2x1Z1wiPmBcclxuICogaW4gcGxhY2Ugb2YgdGhlIGJvZHksIHdoaWNoIHN0YXlzIGluIEx1bmE6IHRoZSBzaWduLWluIHJ1bnRpbWUgKHRoZVxyXG4gKiBidW5kbGUncyBgbHVuYS1hdXRoLmpzYCkgZmV0Y2hlcyBpdCBmcm9tIGx1bmEtcGFnZXMgd2l0aCB0aGUgdmlzaXRvcidzXHJcbiAqIHRva2VuLiBTbyB0aGUgc2l0ZSBtdXN0IGJlIHVwbG9hZGVkIHRvIGl0cyBMdW5hIGFwcGxpY2F0aW9uIHRvbywgYW5kIGl0c1xyXG4gKiBzaWduLWluIHNldHRpbmdzIG11c3QgbmFtZSBsdW5hLXBhZ2VzIGFuZCB0aGUgcHJvamVjdCdzIGJyb3dzZXIga2V5LlxyXG4gKi9cclxuXHJcbmV4cG9ydCBpbnRlcmZhY2UgR2hQYWdlc09wdGlvbnMge1xyXG4gIC8qKiBBIGN1c3RvbSBkb21haW46IHdyaXR0ZW4gdG8gYENOQU1FYCAoR2l0SHViIFBhZ2VzIHJlYWRzIGl0IG9uIGV2ZXJ5IHB1c2gpLiAqL1xyXG4gIGRvbWFpbj86IHN0cmluZztcclxufVxyXG5cclxuY29uc3QgZXNjID0gKHM6IHN0cmluZykgPT4gU3RyaW5nKHMpLnJlcGxhY2UoL1smPD5cIl0vZywgKGMpID0+ICh7ICcmJzogJyZhbXA7JywgJzwnOiAnJmx0OycsICc+JzogJyZndDsnLCAnXCInOiAnJnF1b3Q7JyB9KVtjXSEpO1xyXG5cclxuLyoqIGAvYCBcdTIxOTIgYGluZGV4YDsgYC9leHQtYmMtcG9saWN5YCBcdTIxOTIgYGV4dC1iYy1wb2xpY3lgOyBuZXN0ZWQgYWRkcmVzc2VzIGZsYXR0ZW4gd2l0aCBgLWAuICovXHJcbmZ1bmN0aW9uIHNsdWdUb05hbWUoc2x1Zzogc3RyaW5nKTogc3RyaW5nIHtcclxuICBjb25zdCBzID0gc2x1Zy5yZXBsYWNlKC9eXFwvK3xcXC8rJC9nLCAnJykucmVwbGFjZSgvXFwvL2csICctJyk7XHJcbiAgcmV0dXJuIHMgfHwgJ2luZGV4JztcclxufVxyXG5cclxuLyoqXHJcbiAqIGdyYXBlc2pzLWRhcmtyZWFkZXIncyBvd24gXCJUaGVtZSB0b2dnbGVcIiBibG9jayBiYWtlcyBpbiwgYXQgdGhlIG1vbWVudCBpdFxyXG4gKiBpcyBkcm9wcGVkIG9uIGEgcGFnZSwgd2hhdGV2ZXIgYHNyY2AgdGhlIGVkaXRvciB3YXMgbW91bnRlZCB3aXRoIGZvciB0aGVcclxuICogZGFya3JlYWRlci5qcyBydW50aW1lIFx1MjAxNCBoZXJlIHRoYXQgaXMgYC9lZGl0b3IvZGFya3JlYWRlci5qc2AsIGEgcGF0aCB0aGlzXHJcbiAqIHN0dWRpbydzIG93biBkZXYgc2VydmVyIGFuc3dlcnMgKHNvIHRoZSBlZGl0b3IncyBjYW52YXMgYW5kIGl0cyBvd25cclxuICogcHJldmlldyB3b3JrIHdpdGhvdXQgYSBDRE4pLiBBIHBhZ2UgZXhwb3J0ZWQgb24gaXRzIG93biBoYXMgbm8gc3VjaFxyXG4gKiBzZXJ2ZXIsIHNvIGV2ZXJ5IG9jY3VycmVuY2UgaXMgcG9pbnRlZCBhdCB0aGUgc2FtZSBDRE4gY29weSB0aGUgcGx1Z2luXHJcbiAqIGl0c2VsZiBkZWZhdWx0cyB0by5cclxuICovXHJcbmNvbnN0IERBUktSRUFERVJfQ0ROID0gJ2h0dHBzOi8vY2RuLmpzZGVsaXZyLm5ldC9ucG0vZGFya3JlYWRlckA0LjkuMTM1L2RhcmtyZWFkZXIubWluLmpzJztcclxuY29uc3QgZml4RGFya3JlYWRlclNyYyA9IChzOiBzdHJpbmcpOiBzdHJpbmcgPT4gcy5zcGxpdCgnL2VkaXRvci9kYXJrcmVhZGVyLmpzJykuam9pbihEQVJLUkVBREVSX0NETik7XHJcblxyXG4vKiogQnVpbGRzIHRoZSBzdGF0aWMgYnVuZGxlIGFzIFpJUCBieXRlcy4gVGhyb3dzIGlmIG5vdGhpbmcgaXMgcHVibGlzaGVkIHlldC4gKi9cclxuZXhwb3J0IGZ1bmN0aW9uIGJ1aWxkR2hQYWdlc1ppcChzdG9yZTogU2l0ZVN0b3JlLCBvcHRzOiBHaFBhZ2VzT3B0aW9ucyA9IHt9KTogVWludDhBcnJheSB7XHJcbiAgY29uc3Qgc2l0ZSA9IHN0b3JlLnJlY29yZHMuZ2V0KCdzaXRlJyk7XHJcbiAgY29uc3QgcGFnZXMgPSBzdG9yZVxyXG4gICAgLmxpc3QoJ3BhZ2UnKVxyXG4gICAgLmZpbHRlcigocikgPT4gci5zdGF0dXMgPT09ICdwdWJsaXNoZWQnICYmIHIucHVibGlzaGVkKVxyXG4gICAgLmZpbHRlcigocikgPT4gIXIudGVtcGxhdGVfaWQpOyAvLyBhbiBlbnRyeSBvZiB0aGUgKm9sZCogdGVtcGxhdGUtYXMtZGVzaWduIGtpbmQgaGFzIG5vIGh0bWwgb2YgaXRzIG93blxyXG5cclxuICBpZiAoIXBhZ2VzLmxlbmd0aCkgdGhyb3cgbmV3IEVycm9yKCdOb3RoaW5nIGlzIHB1Ymxpc2hlZCB5ZXQuJyk7XHJcblxyXG4gIC8vIE9uZSBmaWxlIHBlciBhZGRyZXNzOyBhbHNvIHVzZWQgdG8gdHVybiBhbiBpbnRlcm5hbCBsaW5rICh0aGUgcGFnZSdzIG93biBhZGRyZXNzKSBpbnRvIHRoZVxyXG4gIC8vIG1hdGNoaW5nIGZpbGUgbmFtZSwgdGhlIHdheSBhIGZsYXQgc3RhdGljIGhvc3QgbmVlZHMgaXQuXHJcbiAgY29uc3QgZmlsZU9mID0gbmV3IE1hcDxzdHJpbmcsIHN0cmluZz4oKTtcclxuICBmb3IgKGNvbnN0IHAgb2YgcGFnZXMpIGlmIChwLnNsdWcpIGZpbGVPZi5zZXQocC5zbHVnLnJlcGxhY2UoL1xcLyskLywgJycpIHx8ICcvJywgYCR7c2x1Z1RvTmFtZShwLnNsdWcpfS5odG1sYCk7XHJcblxyXG4gIGZ1bmN0aW9uIGludGVybmFsTGlua3MoaHRtbDogc3RyaW5nKTogc3RyaW5nIHtcclxuICAgIHJldHVybiBodG1sXHJcbiAgICAgIC5yZXBsYWNlKC8oKD86aHJlZnxzcmMpPVwiKShcXC9bYS16MC05XVthLXowLTlcXC0vXSopKFwifFxcL1wiKS9naSwgKG0sIHByZSwgYWRkciwgcG9zdCkgPT4ge1xyXG4gICAgICAgIGNvbnN0IGNsZWFuID0gYWRkci5yZXBsYWNlKC9cXC8rJC8sICcnKSB8fCAnLyc7XHJcbiAgICAgICAgY29uc3QgZmlsZSA9IGZpbGVPZi5nZXQoY2xlYW4pO1xyXG4gICAgICAgIHJldHVybiBmaWxlID8gYCR7cHJlfSR7ZmlsZX0ke3Bvc3Quc3RhcnRzV2l0aCgnLycpID8gJ1wiJyA6IHBvc3R9YCA6IG07XHJcbiAgICAgIH0pXHJcbiAgICAgIC8vIFdoZXJlIGEgc2lnbi1pbiBvciBzaWduLW91dCBidXR0b24gc2VuZHMgdGhlIHZpc2l0b3IuXHJcbiAgICAgIC5yZXBsYWNlKC8oZGF0YS1sdW5hLWF1dGgtYWZ0ZXI9XCIpKFxcL1thLXowLTlcXC0vXSopXCIvZ2ksIChtLCBwcmUsIGFkZHIpID0+IHtcclxuICAgICAgICBjb25zdCBmaWxlID0gZmlsZU9mLmdldChhZGRyLnJlcGxhY2UoL1xcLyskLywgJycpIHx8ICcvJyk7XHJcbiAgICAgICAgcmV0dXJuIGZpbGUgPyBgJHtwcmV9JHtmaWxlfVwiYCA6IG07XHJcbiAgICAgIH0pXHJcbiAgICAgIC5yZXBsYWNlKC8oPHNjcmlwdFxcYltePl0qXFxiZGF0YS1sdW5hLWF1dGgtY29uZmlnXFxiW14+XSo+KShbXFxzXFxTXSo/KSg8XFwvc2NyaXB0PikvZ2ksIChtLCBvcGVuLCBqc29uLCBjbG9zZSkgPT4ge1xyXG4gICAgICAgIC8vIFdoZXJlIHRoZSBzaWduLWluIHJ1bnRpbWUgc2VuZHMgdmlzaXRvcnM6IHRoZSBmaWxlIG9mIHRoYXQgYWRkcmVzcy5cclxuICAgICAgICB0cnkge1xyXG4gICAgICAgICAgY29uc3QgY2ZnID0gSlNPTi5wYXJzZShqc29uKTtcclxuICAgICAgICAgIGNvbnN0IHIgPSBjZmcgJiYgY2ZnLnBhZ2UgJiYgY2ZnLnBhZ2UucmVkaXJlY3Q7XHJcbiAgICAgICAgICBjb25zdCBmaWxlID0gdHlwZW9mIHIgPT09ICdzdHJpbmcnID8gZmlsZU9mLmdldChyLnNwbGl0KCc/JylbMF0ucmVwbGFjZSgvXFwvKyQvLCAnJykgfHwgJy8nKSA6IHVuZGVmaW5lZDtcclxuICAgICAgICAgIGlmICghZmlsZSkgcmV0dXJuIG07XHJcbiAgICAgICAgICBjZmcucGFnZS5yZWRpcmVjdCA9IGZpbGUgKyAoci5pbmNsdWRlcygnPycpID8gci5zbGljZShyLmluZGV4T2YoJz8nKSkgOiAnJyk7XHJcbiAgICAgICAgICByZXR1cm4gb3BlbiArIEpTT04uc3RyaW5naWZ5KGNmZykucmVwbGFjZSgvPC9nLCAnXFxcXHUwMDNjJykgKyBjbG9zZTtcclxuICAgICAgICB9IGNhdGNoIHtcclxuICAgICAgICAgIHJldHVybiBtO1xyXG4gICAgICAgIH1cclxuICAgICAgfSk7XHJcbiAgfVxyXG5cclxuICBjb25zdCBjc3NCbG9ja3M6IHN0cmluZ1tdID0gW107XHJcbiAgY29uc3Qgc2VlbkNzcyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xyXG4gIGNvbnN0IGFkZENzcyA9IChjc3M6IHN0cmluZyB8IHVuZGVmaW5lZCB8IG51bGwpID0+IHtcclxuICAgIGNvbnN0IHQgPSAoY3NzIHx8ICcnKS50cmltKCk7XHJcbiAgICBpZiAodCAmJiAhc2VlbkNzcy5oYXModCkpIHtcclxuICAgICAgc2VlbkNzcy5hZGQodCk7XHJcbiAgICAgIGNzc0Jsb2Nrcy5wdXNoKHQpO1xyXG4gICAgfVxyXG4gIH07XHJcbiAgYWRkQ3NzKHNpdGU/LnB1Ymxpc2hlZD8uY3NzKTtcclxuXHJcbiAgY29uc3QgZmlsZXM6IFJlY29yZDxzdHJpbmcsIFVpbnQ4QXJyYXk+ID0ge307XHJcbiAgY29uc3QgZW5jID0gbmV3IFRleHRFbmNvZGVyKCk7XHJcbiAgY29uc3QgbGF5b3V0Q2FjaGUgPSBuZXcgTWFwPHN0cmluZywgUmVjIHwgdW5kZWZpbmVkPigpO1xyXG4gIGNvbnN0IGxheW91dE9mID0gKGlkOiBzdHJpbmcgfCBudWxsIHwgdW5kZWZpbmVkKSA9PiB7XHJcbiAgICBpZiAoIWlkKSByZXR1cm4gdW5kZWZpbmVkO1xyXG4gICAgaWYgKCFsYXlvdXRDYWNoZS5oYXMoaWQpKSBsYXlvdXRDYWNoZS5zZXQoaWQsIHN0b3JlLnJlY29yZHMuZ2V0KGlkKSk7XHJcbiAgICByZXR1cm4gbGF5b3V0Q2FjaGUuZ2V0KGlkKTtcclxuICB9O1xyXG5cclxuICBmb3IgKGNvbnN0IHJlYyBvZiBwYWdlcykge1xyXG4gICAgY29uc3QgbGF5b3V0ID0gbGF5b3V0T2YocmVjLmxheW91dF9pZCk7XHJcbiAgICBhZGRDc3MobGF5b3V0Py5wdWJsaXNoZWQ/LmNzcyk7XHJcbiAgICBhZGRDc3MocmVjLnB1Ymxpc2hlZCEuY3NzKTtcclxuICAgIC8vIE9ubHkgZm9yIHNpZ25lZC1pbiB2aXNpdG9yczogdGhlIGJvZHkgc3RheXMgaW4gTHVuYSAoc2VlIGFib3ZlKS5cclxuICAgIGNvbnN0IG93biA9IHJlYy5wdWJsaXNoZWQhLmh0bWwgfHwgJyc7XHJcbiAgICBjb25zdCBwYWdlQm9keSA9IGFjY2Vzc09mKHN0b3JlLCByZWMpID09PSAndXNlcnMnID8gZ2F0ZShyZWMuc2x1ZyEucmVwbGFjZSgvXFwvKyQvLCAnJykgfHwgJy8nLCBvd24pIDogb3duO1xyXG4gICAgbGV0IGJvZHkgPSBpbnRlcm5hbExpbmtzKGZpeERhcmtyZWFkZXJTcmMoY29tcG9zZShsYXlvdXQ/LnB1Ymxpc2hlZD8uaHRtbCwgcGFnZUJvZHkpKSk7XHJcbiAgICBpZiAoaGFzQXV0aChib2R5KSkge1xyXG4gICAgICBib2R5ICs9ICdcXG48c2NyaXB0IHNyYz1cImx1bmEtYXV0aC5qc1wiIGRlZmVyPjwvc2NyaXB0Pic7XHJcbiAgICAgIGZpbGVzWydsdW5hLWF1dGguanMnXSA9IGVuYy5lbmNvZGUoYXV0aFJ1bnRpbWUoKSk7XHJcbiAgICB9XHJcbiAgICBjb25zdCB0aXRsZSA9IGVzYyhTdHJpbmcocmVjLnZhbHVlcz8uWydzZW8udGl0bGUnXSB8fCByZWMubmFtZSkpO1xyXG4gICAgY29uc3QgZGVzY3JpcHRpb24gPSByZWMudmFsdWVzPy5bJ3Nlby5kZXNjcmlwdGlvbiddID8gYDxtZXRhIG5hbWU9XCJkZXNjcmlwdGlvblwiIGNvbnRlbnQ9XCIke2VzYyhTdHJpbmcocmVjLnZhbHVlc1snc2VvLmRlc2NyaXB0aW9uJ10pKX1cIj5cXG5gIDogJyc7XHJcbiAgICBjb25zdCBodG1sID1cclxuICAgICAgYDwhZG9jdHlwZSBodG1sPlxcbjxodG1sIGxhbmc9XCJlblwiPlxcbjxoZWFkPlxcbjxtZXRhIGNoYXJzZXQ9XCJ1dGYtOFwiPlxcbmAgK1xyXG4gICAgICBgPG1ldGEgbmFtZT1cInZpZXdwb3J0XCIgY29udGVudD1cIndpZHRoPWRldmljZS13aWR0aCwgaW5pdGlhbC1zY2FsZT0xXCI+XFxuPHRpdGxlPiR7dGl0bGV9PC90aXRsZT5cXG4ke2Rlc2NyaXB0aW9ufWAgK1xyXG4gICAgICBgPGxpbmsgcmVsPVwic3R5bGVzaGVldFwiIGhyZWY9XCJzdHlsZS5jc3NcIj5cXG48L2hlYWQ+XFxuPGJvZHk+XFxuJHtib2R5fVxcbjwvYm9keT5cXG48L2h0bWw+XFxuYDtcclxuICAgIGZpbGVzW2ZpbGVPZi5nZXQocmVjLnNsdWchLnJlcGxhY2UoL1xcLyskLywgJycpIHx8ICcvJykhXSA9IGVuYy5lbmNvZGUoaHRtbCk7XHJcbiAgfVxyXG5cclxuICBmaWxlc1snc3R5bGUuY3NzJ10gPSBlbmMuZW5jb2RlKGZpeERhcmtyZWFkZXJTcmMoY3NzQmxvY2tzLmpvaW4oJ1xcblxcbicpKSk7XHJcbiAgaWYgKG9wdHMuZG9tYWluPy50cmltKCkpIGZpbGVzWydDTkFNRSddID0gZW5jLmVuY29kZShvcHRzLmRvbWFpbi50cmltKCkgKyAnXFxuJyk7XHJcblxyXG4gIHJldHVybiB6aXBTeW5jKGZpbGVzLCB7IG10aW1lOiBuZXcgRGF0ZSgpIH0pO1xyXG59XHJcbiIsICJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXJcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby9zcmMvc2VydmVyL2NvbnRlbnRTdG9yZS50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlci9jb250ZW50U3RvcmUudHNcIjtpbXBvcnQgeyBwcm9taXNlcyBhcyBmcywgZXhpc3RzU3luYyB9IGZyb20gJ25vZGU6ZnMnO1xuaW1wb3J0IHBhdGggZnJvbSAnbm9kZTpwYXRoJztcbmltcG9ydCB7IGZhaWwsIEh0dHBFcnJvciwgaWZNYXRjaCwganNvbiwgcXVlcnlPZiwgcmVhZEpzb24sIHR5cGUgUmVxLCB0eXBlIFJlcyB9IGZyb20gJy4vaHR0cCc7XG5cbi8qKlxuICogZ3JhcGVzanMtc3RvcmFnZSAxLngncyBjb250ZW50IG92ZXIgdGhlIHNpdGUgZm9sZGVyLCBhcyBsdW5hLXBhZ2VzIGtlZXBzXG4gKiBpdCBvbiBhIHNlcnZlciAodGhlIHBsdWdpbidzIG9wZW5hcGkueWFtbCk6XG4gKlxuICogICBjb250ZW50L3RlbXBsYXRlcy88aWQ+Lmpzb24gICBhIHRlbXBsYXRlOiBhIGdyb3VwIG9mIGZpZWxkcyB7IG5hbWUsIGZpZWxkcyB9XG4gKiAgIGNvbnRlbnQvZW50cmllcy88aWQ+Lmpzb24gICAgIHRoZSBkYXRhIG9mIGEgcGFnZSAoaWQgPSB0aGUgcGFnZSdzIGlkKSBvciBvZiBhXG4gKiAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIHN0YW5kYWxvbmUgZW50cnk6IHsgdGVtcGxhdGVfaWQsIG5hbWUsIHNsdWcsIHZhbHVlcywgcHVibGlzaGVkIH1cbiAqICAgY29udGVudC9sYW5ndWFnZXMuanNvbiAgICAgICAgeyBkZWZhdWx0LCBlbmFibGVkIH1cbiAqXG4gKiBJbiBnaXQgd2l0aCB0aGUgcmVzdCBvZiB0aGUgc2l0ZTsgdmVyc2lvbnMgYW5kIHRpbWVzIGluIGAuc3R1ZGlvL2NvbnRlbnQuanNvbmAuXG4gKi9cblxuZXhwb3J0IGNvbnN0IElEX1JFID0gL15bQS1aYS16MC05Xy1dezEsNjR9JC87XG5leHBvcnQgY29uc3QgTEFOR19SRSA9IC9eW2Etel17MiwzfS1bYS16MC05XXsyLDR9JC87XG5cbmludGVyZmFjZSBNZXRhIHtcbiAgdmVyc2lvbjogbnVtYmVyO1xuICB1cGRhdGVkX2F0OiBzdHJpbmc7XG4gIHB1Ymxpc2hlZF9hdD86IHN0cmluZyB8IG51bGw7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgVGVtcGxhdGUge1xuICBpZDogc3RyaW5nO1xuICBuYW1lOiBzdHJpbmc7XG4gIGZpZWxkczogdW5rbm93bltdO1xuICBkYXRhPzogdW5rbm93bjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBFbnRyeSB7XG4gIGlkOiBzdHJpbmc7XG4gIHRlbXBsYXRlX2lkOiBzdHJpbmc7XG4gIG5hbWU6IHN0cmluZztcbiAgc2x1Zzogc3RyaW5nO1xuICB2YWx1ZXM6IFJlY29yZDxzdHJpbmcsIHVua25vd24+O1xuICAvKiogVGhlIHZhbHVlcyBhcyBsYXN0IHB1Ymxpc2hlZCAobHVuYS1wYWdlcycgcHVibGljIHJlYWQgQVBJIHNlcnZlcyB0aGVzZSkuICovXG4gIHB1Ymxpc2hlZD86IFJlY29yZDxzdHJpbmcsIHVua25vd24+IHwgbnVsbDtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBMYW5ndWFnZXMge1xuICBkZWZhdWx0OiBzdHJpbmc7XG4gIGVuYWJsZWQ6IHN0cmluZ1tdO1xufVxuXG50eXBlIFN0YXRlID0geyB0ZW1wbGF0ZXM6IFJlY29yZDxzdHJpbmcsIE1ldGE+OyBlbnRyaWVzOiBSZWNvcmQ8c3RyaW5nLCBNZXRhPjsgbGFuZ3VhZ2VzPzogTWV0YSB9O1xuXG5leHBvcnQgY2xhc3MgQ29udGVudFN0b3JlIHtcbiAgdGVtcGxhdGVzID0gbmV3IE1hcDxzdHJpbmcsIFRlbXBsYXRlPigpO1xuICBlbnRyaWVzID0gbmV3IE1hcDxzdHJpbmcsIEVudHJ5PigpO1xuICBsYW5ndWFnZXM6IExhbmd1YWdlcyB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIHN0YXRlOiBTdGF0ZSA9IHsgdGVtcGxhdGVzOiB7fSwgZW50cmllczoge30gfTtcbiAgcHJpdmF0ZSBsb2FkZWQ6IFByb21pc2U8dm9pZD4gfCBudWxsID0gbnVsbDtcblxuICBjb25zdHJ1Y3RvcihyZWFkb25seSBkaXI6IHN0cmluZykge31cblxuICBwcml2YXRlIHAoLi4ucGFydHM6IHN0cmluZ1tdKTogc3RyaW5nIHtcbiAgICByZXR1cm4gcGF0aC5qb2luKHRoaXMuZGlyLCAuLi5wYXJ0cyk7XG4gIH1cblxuICBsb2FkKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmICghdGhpcy5sb2FkZWQpIHRoaXMubG9hZGVkID0gdGhpcy5yZWFkKCk7XG4gICAgcmV0dXJuIHRoaXMubG9hZGVkO1xuICB9XG5cbiAgLyoqIFJlYWQgdGhlIGZvbGRlciBhZ2FpbiAoYWZ0ZXIgYW4gaW1wb3J0IG9yIGVkaXRzIG91dHNpZGUpLiAqL1xuICByZWxvYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdGhpcy50ZW1wbGF0ZXMuY2xlYXIoKTtcbiAgICB0aGlzLmVudHJpZXMuY2xlYXIoKTtcbiAgICB0aGlzLmxhbmd1YWdlcyA9IG51bGw7XG4gICAgdGhpcy5sb2FkZWQgPSB0aGlzLnJlYWQoKTtcbiAgICByZXR1cm4gdGhpcy5sb2FkZWQ7XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIHJlYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdGhpcy5zdGF0ZSA9IChhd2FpdCByZWFkSnNvbkZpbGU8U3RhdGU+KHRoaXMucCgnLnN0dWRpbycsICdjb250ZW50Lmpzb24nKSkpIHx8IHsgdGVtcGxhdGVzOiB7fSwgZW50cmllczoge30gfTtcbiAgICB0aGlzLnN0YXRlLnRlbXBsYXRlcyB8fD0ge307XG4gICAgdGhpcy5zdGF0ZS5lbnRyaWVzIHx8PSB7fTtcbiAgICBmb3IgKGNvbnN0IFtkaXIsIGludG9dIG9mIFtcbiAgICAgIFsndGVtcGxhdGVzJywgdGhpcy50ZW1wbGF0ZXNdLFxuICAgICAgWydlbnRyaWVzJywgdGhpcy5lbnRyaWVzXSxcbiAgICBdIGFzIGNvbnN0KSB7XG4gICAgICBjb25zdCBkID0gdGhpcy5wKCdjb250ZW50JywgZGlyKTtcbiAgICAgIGlmICghZXhpc3RzU3luYyhkKSkgY29udGludWU7XG4gICAgICBmb3IgKGNvbnN0IGYgb2YgYXdhaXQgZnMucmVhZGRpcihkKSkge1xuICAgICAgICBjb25zdCBpZCA9IGYucmVwbGFjZSgvXFwuanNvbiQvLCAnJyk7XG4gICAgICAgIGlmICghZi5lbmRzV2l0aCgnLmpzb24nKSB8fCAhSURfUkUudGVzdChpZCkpIGNvbnRpbnVlO1xuICAgICAgICBjb25zdCByYXcgPSBhd2FpdCByZWFkSnNvbkZpbGU8UmVjb3JkPHN0cmluZywgdW5rbm93bj4+KHBhdGguam9pbihkLCBmKSk7XG4gICAgICAgIGlmIChyYXcgJiYgdHlwZW9mIHJhdyA9PT0gJ29iamVjdCcpIChpbnRvIGFzIE1hcDxzdHJpbmcsIHVua25vd24+KS5zZXQoaWQsIHsgLi4ucmF3LCBpZCB9KTtcbiAgICAgIH1cbiAgICB9XG4gICAgY29uc3QgbCA9IGF3YWl0IHJlYWRKc29uRmlsZTxMYW5ndWFnZXM+KHRoaXMucCgnY29udGVudCcsICdsYW5ndWFnZXMuanNvbicpKTtcbiAgICB0aGlzLmxhbmd1YWdlcyA9IGwgJiYgY2hlY2tMYW5ndWFnZXMobCwgZmFsc2UpID8gbCA6IG51bGw7XG4gIH1cblxuICBwcml2YXRlIG1ldGEoa2luZDogJ3RlbXBsYXRlcycgfCAnZW50cmllcycsIGlkOiBzdHJpbmcpOiBNZXRhIHtcbiAgICByZXR1cm4gdGhpcy5zdGF0ZVtraW5kXVtpZF0gfHwgKHRoaXMuc3RhdGVba2luZF1baWRdID0geyB2ZXJzaW9uOiAxLCB1cGRhdGVkX2F0OiBuZXcgRGF0ZSgpLnRvSVNPU3RyaW5nKCkgfSk7XG4gIH1cblxuICBwcml2YXRlIGJ1bXAobTogTWV0YSk6IHZvaWQge1xuICAgIG0udmVyc2lvbisrO1xuICAgIG0udXBkYXRlZF9hdCA9IG5ldyBEYXRlKCkudG9JU09TdHJpbmcoKTtcbiAgfVxuXG4gIHByaXZhdGUgYXN5bmMgc2F2ZShyZWw6IHN0cmluZ1tdLCB2YWx1ZTogdW5rbm93bik6IFByb21pc2U8dm9pZD4ge1xuICAgIGNvbnN0IGYgPSB0aGlzLnAoLi4ucmVsKTtcbiAgICBpZiAodmFsdWUgPT09IHVuZGVmaW5lZCkgYXdhaXQgZnMucm0oZiwgeyBmb3JjZTogdHJ1ZSB9KTtcbiAgICBlbHNlIHtcbiAgICAgIGF3YWl0IGZzLm1rZGlyKHBhdGguZGlybmFtZShmKSwgeyByZWN1cnNpdmU6IHRydWUgfSk7XG4gICAgICBhd2FpdCBmcy53cml0ZUZpbGUoZiwgSlNPTi5zdHJpbmdpZnkodmFsdWUsIG51bGwsIDIpICsgJ1xcbicpO1xuICAgIH1cbiAgICBhd2FpdCBmcy5ta2Rpcih0aGlzLnAoJy5zdHVkaW8nKSwgeyByZWN1cnNpdmU6IHRydWUgfSk7XG4gICAgYXdhaXQgZnMud3JpdGVGaWxlKHRoaXMucCgnLnN0dWRpbycsICdjb250ZW50Lmpzb24nKSwgSlNPTi5zdHJpbmdpZnkodGhpcy5zdGF0ZSwgbnVsbCwgMikgKyAnXFxuJyk7XG4gIH1cblxuICAvKiAtLS0tLS0tLS0tLS0tLS0tIHRlbXBsYXRlcyAtLS0tLS0tLS0tLS0tLS0tICovXG5cbiAgdGVtcGxhdGVKU09OKHQ6IFRlbXBsYXRlLCB3aXRoRGF0YSA9IGZhbHNlKTogUmVjb3JkPHN0cmluZywgdW5rbm93bj4ge1xuICAgIGNvbnN0IG0gPSB0aGlzLm1ldGEoJ3RlbXBsYXRlcycsIHQuaWQpO1xuICAgIHJldHVybiB7IGlkOiB0LmlkLCBuYW1lOiB0Lm5hbWUsIGZpZWxkczogdC5maWVsZHMgfHwgW10sIHZlcnNpb246IG0udmVyc2lvbiwgdXBkYXRlZF9hdDogbS51cGRhdGVkX2F0LCAuLi4od2l0aERhdGEgPyB7IGRhdGE6IHQuZGF0YSA/PyBudWxsIH0gOiB7fSkgfTtcbiAgfVxuXG4gIGdldFRlbXBsYXRlKGlkOiBzdHJpbmcpOiBUZW1wbGF0ZSB7XG4gICAgY29uc3QgdCA9IHRoaXMudGVtcGxhdGVzLmdldChpZCk7XG4gICAgaWYgKCF0KSB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNCwgJ05vIHN1Y2ggdGVtcGxhdGUuJyk7XG4gICAgcmV0dXJuIHQ7XG4gIH1cblxuICBhc3luYyBwdXRUZW1wbGF0ZShpZDogc3RyaW5nLCBib2R5OiBhbnkpOiBQcm9taXNlPHsgdDogVGVtcGxhdGU7IGNyZWF0ZWQ6IGJvb2xlYW4gfT4ge1xuICAgIGlmICghSURfUkUudGVzdChpZCkpIHRocm93IG5ldyBIdHRwRXJyb3IoNDIyLCAnSW52YWxpZCBpZC4nLCB7IGlkOiBbJ2ludmFsaWQnXSB9KTtcbiAgICBpZiAoIWJvZHkgfHwgdHlwZW9mIGJvZHkgIT09ICdvYmplY3QnIHx8ICFBcnJheS5pc0FycmF5KGJvZHkuZmllbGRzKSkgdGhyb3cgbmV3IEh0dHBFcnJvcig0MjIsICdBIHRlbXBsYXRlIGhhcyBhIGxpc3Qgb2YgZmllbGRzLicsIHsgZmllbGRzOiBbJ3JlcXVpcmVkJ10gfSk7XG4gICAgY29uc3QgY3VyID0gdGhpcy50ZW1wbGF0ZXMuZ2V0KGlkKTtcbiAgICBjb25zdCB0OiBUZW1wbGF0ZSA9IHsgaWQsIG5hbWU6IFN0cmluZyhib2R5Lm5hbWUgPz8gY3VyPy5uYW1lID8/ICcnKS5zbGljZSgwLCAyMDApIHx8ICdUZW1wbGF0ZScsIGZpZWxkczogYm9keS5maWVsZHMgfTtcbiAgICBpZiAoYm9keS5kYXRhICE9PSB1bmRlZmluZWQpIHQuZGF0YSA9IGJvZHkuZGF0YTtcbiAgICBlbHNlIGlmIChjdXIgJiYgY3VyLmRhdGEgIT09IHVuZGVmaW5lZCkgdC5kYXRhID0gY3VyLmRhdGE7XG4gICAgY29uc3QgbSA9IHRoaXMubWV0YSgndGVtcGxhdGVzJywgaWQpO1xuICAgIGlmIChjdXIpIHRoaXMuYnVtcChtKTtcbiAgICB0aGlzLnRlbXBsYXRlcy5zZXQoaWQsIHQpO1xuICAgIGNvbnN0IHsgaWQ6IF9pZCwgLi4uZmlsZSB9ID0gdDtcbiAgICBhd2FpdCB0aGlzLnNhdmUoWydjb250ZW50JywgJ3RlbXBsYXRlcycsIGAke2lkfS5qc29uYF0sIGZpbGUpO1xuICAgIHJldHVybiB7IHQsIGNyZWF0ZWQ6ICFjdXIgfTtcbiAgfVxuXG4gIC8qKiBEZWxldGVzIGEgdGVtcGxhdGU7IGl0cyBlbnRyaWVzIHN0YXkgKHRoZWlyIHRlbXBsYXRlX2lkIHBvaW50cyBub3doZXJlLCBhcyB0aGUgcGx1Z2luIGFsbG93cykuICovXG4gIGFzeW5jIGRlbGV0ZVRlbXBsYXRlKGlkOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICB0aGlzLmdldFRlbXBsYXRlKGlkKTtcbiAgICB0aGlzLnRlbXBsYXRlcy5kZWxldGUoaWQpO1xuICAgIGRlbGV0ZSB0aGlzLnN0YXRlLnRlbXBsYXRlc1tpZF07XG4gICAgYXdhaXQgdGhpcy5zYXZlKFsnY29udGVudCcsICd0ZW1wbGF0ZXMnLCBgJHtpZH0uanNvbmBdLCB1bmRlZmluZWQpO1xuICB9XG5cbiAgLyogLS0tLS0tLS0tLS0tLS0tLSBlbnRyaWVzIC0tLS0tLS0tLS0tLS0tLS0gKi9cblxuICBlbnRyeUpTT04oZTogRW50cnkpOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiB7XG4gICAgY29uc3QgbSA9IHRoaXMubWV0YSgnZW50cmllcycsIGUuaWQpO1xuICAgIHJldHVybiB7XG4gICAgICBpZDogZS5pZCxcbiAgICAgIHRlbXBsYXRlX2lkOiBlLnRlbXBsYXRlX2lkLFxuICAgICAgbmFtZTogZS5uYW1lLFxuICAgICAgc2x1ZzogZS5zbHVnLFxuICAgICAgc3RhdHVzOiBtLnB1Ymxpc2hlZF9hdCA/ICdwdWJsaXNoZWQnIDogJ2RyYWZ0JyxcbiAgICAgIHZhbHVlczogZS52YWx1ZXMgfHwge30sXG4gICAgICB2ZXJzaW9uOiBtLnZlcnNpb24sXG4gICAgICB1cGRhdGVkX2F0OiBtLnVwZGF0ZWRfYXQsXG4gICAgICBwdWJsaXNoZWRfYXQ6IG0ucHVibGlzaGVkX2F0ID8/IG51bGwsXG4gICAgfTtcbiAgfVxuXG4gIGdldEVudHJ5KGlkOiBzdHJpbmcpOiBFbnRyeSB7XG4gICAgY29uc3QgZSA9IHRoaXMuZW50cmllcy5nZXQoaWQpO1xuICAgIGlmICghZSkgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDQsICdObyBzdWNoIGVudHJ5LicpO1xuICAgIHJldHVybiBlO1xuICB9XG5cbiAgcHJpdmF0ZSBjaGVjayhpZDogc3RyaW5nLCBpZlZlcnNpb246IG51bWJlciB8IG51bGwpOiB2b2lkIHtcbiAgICBpZiAoaWZWZXJzaW9uID09PSBudWxsKSByZXR1cm47XG4gICAgaWYgKCF0aGlzLmVudHJpZXMuaGFzKGlkKSB8fCB0aGlzLm1ldGEoJ2VudHJpZXMnLCBpZCkudmVyc2lvbiAhPT0gaWZWZXJzaW9uKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQxMiwgJ1RoZSBlbnRyeSB3YXMgY2hhbmdlZCBpbiB0aGUgbWVhbnRpbWUuJyk7XG4gIH1cblxuICAvKiogVmFsdWVzIG1lcmdlOyBudWxsIGRlbGV0ZXMgYSBrZXkuICovXG4gIGFzeW5jIHB1dEVudHJ5KGlkOiBzdHJpbmcsIGJvZHk6IGFueSwgaWZWZXJzaW9uOiBudW1iZXIgfCBudWxsKTogUHJvbWlzZTx7IGU6IEVudHJ5OyBjcmVhdGVkOiBib29sZWFuIH0+IHtcbiAgICBpZiAoIUlEX1JFLnRlc3QoaWQpKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQyMiwgJ0ludmFsaWQgaWQuJywgeyBpZDogWydpbnZhbGlkJ10gfSk7XG4gICAgdGhpcy5jaGVjayhpZCwgaWZWZXJzaW9uKTtcbiAgICBjb25zdCBjdXIgPSB0aGlzLmVudHJpZXMuZ2V0KGlkKTtcbiAgICBjb25zdCB0ZW1wbGF0ZSA9IFN0cmluZyhib2R5Py50ZW1wbGF0ZV9pZCA/PyBjdXI/LnRlbXBsYXRlX2lkID8/ICcnKTtcbiAgICBpZiAoIXRlbXBsYXRlKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQyMiwgJ0FuIGVudHJ5IGhhcyBhIHRlbXBsYXRlLicsIHsgdGVtcGxhdGVfaWQ6IFsncmVxdWlyZWQnXSB9KTtcbiAgICBjb25zdCB2YWx1ZXM6IFJlY29yZDxzdHJpbmcsIHVua25vd24+ID0geyAuLi4oY3VyPy52YWx1ZXMgfHwge30pIH07XG4gICAgaWYgKGJvZHk/LnZhbHVlcyAmJiB0eXBlb2YgYm9keS52YWx1ZXMgPT09ICdvYmplY3QnKSB7XG4gICAgICBmb3IgKGNvbnN0IFtrLCB2XSBvZiBPYmplY3QuZW50cmllcyhib2R5LnZhbHVlcyBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikpIHtcbiAgICAgICAgaWYgKHYgPT09IG51bGwpIGRlbGV0ZSB2YWx1ZXNba107XG4gICAgICAgIGVsc2UgdmFsdWVzW2tdID0gdjtcbiAgICAgIH1cbiAgICB9XG4gICAgY29uc3QgZTogRW50cnkgPSB7XG4gICAgICBpZCxcbiAgICAgIHRlbXBsYXRlX2lkOiB0ZW1wbGF0ZSxcbiAgICAgIG5hbWU6IFN0cmluZyhib2R5Py5uYW1lID8/IGN1cj8ubmFtZSA/PyAnJykuc2xpY2UoMCwgMjAwKSxcbiAgICAgIHNsdWc6IFN0cmluZyhib2R5Py5zbHVnID8/IGN1cj8uc2x1ZyA/PyAnJykuc2xpY2UoMCwgMjAwKSxcbiAgICAgIHZhbHVlcyxcbiAgICAgIHB1Ymxpc2hlZDogY3VyPy5wdWJsaXNoZWQgPz8gbnVsbCxcbiAgICB9O1xuICAgIGNvbnN0IG0gPSB0aGlzLm1ldGEoJ2VudHJpZXMnLCBpZCk7XG4gICAgaWYgKGN1cikgdGhpcy5idW1wKG0pO1xuICAgIHRoaXMuZW50cmllcy5zZXQoaWQsIGUpO1xuICAgIGNvbnN0IHsgaWQ6IF9pZCwgLi4uZmlsZSB9ID0gZTtcbiAgICBhd2FpdCB0aGlzLnNhdmUoWydjb250ZW50JywgJ2VudHJpZXMnLCBgJHtpZH0uanNvbmBdLCBmaWxlKTtcbiAgICByZXR1cm4geyBlLCBjcmVhdGVkOiAhY3VyIH07XG4gIH1cblxuICBhc3luYyBkZWxldGVFbnRyeShpZDogc3RyaW5nLCBpZlZlcnNpb246IG51bWJlciB8IG51bGwpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICB0aGlzLmdldEVudHJ5KGlkKTtcbiAgICB0aGlzLmNoZWNrKGlkLCBpZlZlcnNpb24pO1xuICAgIHRoaXMuZW50cmllcy5kZWxldGUoaWQpO1xuICAgIGRlbGV0ZSB0aGlzLnN0YXRlLmVudHJpZXNbaWRdO1xuICAgIGF3YWl0IHRoaXMuc2F2ZShbJ2NvbnRlbnQnLCAnZW50cmllcycsIGAke2lkfS5qc29uYF0sIHVuZGVmaW5lZCk7XG4gIH1cblxuICBhc3luYyBwdWJsaXNoRW50cnkoaWQ6IHN0cmluZywgaWZWZXJzaW9uOiBudW1iZXIgfCBudWxsKTogUHJvbWlzZTxFbnRyeT4ge1xuICAgIGNvbnN0IGUgPSB0aGlzLmdldEVudHJ5KGlkKTtcbiAgICB0aGlzLmNoZWNrKGlkLCBpZlZlcnNpb24pO1xuICAgIGUucHVibGlzaGVkID0geyAuLi5lLnZhbHVlcyB9O1xuICAgIGNvbnN0IG0gPSB0aGlzLm1ldGEoJ2VudHJpZXMnLCBpZCk7XG4gICAgdGhpcy5idW1wKG0pO1xuICAgIG0ucHVibGlzaGVkX2F0ID0gbS51cGRhdGVkX2F0O1xuICAgIGNvbnN0IHsgaWQ6IF9pZCwgLi4uZmlsZSB9ID0gZTtcbiAgICBhd2FpdCB0aGlzLnNhdmUoWydjb250ZW50JywgJ2VudHJpZXMnLCBgJHtpZH0uanNvbmBdLCBmaWxlKTtcbiAgICByZXR1cm4gZTtcbiAgfVxuXG4gIC8qIC0tLS0tLS0tLS0tLS0tLS0gbGFuZ3VhZ2VzIC0tLS0tLS0tLS0tLS0tLS0gKi9cblxuICBhc3luYyBwdXRMYW5ndWFnZXMoYm9keTogdW5rbm93bik6IFByb21pc2U8TGFuZ3VhZ2VzPiB7XG4gICAgLy8geyBkZWZhdWx0OiAnJywgZW5hYmxlZDogW10gfTogdGhlIHNpdGUgaGFzIG5vIGxhbmd1YWdlcyAoZ3JhcGVzanMtc3RvcmFnZSdzIHdheSB0byBjbGVhciB0aGVtKS5cbiAgICBjb25zdCBiID0gYm9keSBhcyBQYXJ0aWFsPExhbmd1YWdlcz4gfCBudWxsO1xuICAgIGlmICghYiB8fCAoIWIuZGVmYXVsdCAmJiAoIUFycmF5LmlzQXJyYXkoYi5lbmFibGVkKSB8fCAhYi5lbmFibGVkLmxlbmd0aCkpKSB7XG4gICAgICB0aGlzLmxhbmd1YWdlcyA9IG51bGw7XG4gICAgICB0aGlzLnN0YXRlLmxhbmd1YWdlcyA9IHsgdmVyc2lvbjogKHRoaXMuc3RhdGUubGFuZ3VhZ2VzPy52ZXJzaW9uIHx8IDApICsgMSwgdXBkYXRlZF9hdDogbmV3IERhdGUoKS50b0lTT1N0cmluZygpIH07XG4gICAgICBhd2FpdCB0aGlzLnNhdmUoWydjb250ZW50JywgJ2xhbmd1YWdlcy5qc29uJ10sIHVuZGVmaW5lZCk7XG4gICAgICByZXR1cm4geyBkZWZhdWx0OiAnJywgZW5hYmxlZDogW10gfTtcbiAgICB9XG4gICAgY29uc3QgbCA9IGNoZWNrTGFuZ3VhZ2VzKGJvZHksIHRydWUpIGFzIExhbmd1YWdlcztcbiAgICBjb25zdCBvdXQ6IExhbmd1YWdlcyA9IHsgZGVmYXVsdDogbC5kZWZhdWx0LCBlbmFibGVkOiBbbC5kZWZhdWx0LCAuLi5sLmVuYWJsZWQuZmlsdGVyKChjKSA9PiBjICE9PSBsLmRlZmF1bHQpXSB9O1xuICAgIHRoaXMubGFuZ3VhZ2VzID0gb3V0O1xuICAgIHRoaXMuc3RhdGUubGFuZ3VhZ2VzID0geyB2ZXJzaW9uOiAodGhpcy5zdGF0ZS5sYW5ndWFnZXM/LnZlcnNpb24gfHwgMCkgKyAxLCB1cGRhdGVkX2F0OiBuZXcgRGF0ZSgpLnRvSVNPU3RyaW5nKCkgfTtcbiAgICBhd2FpdCB0aGlzLnNhdmUoWydjb250ZW50JywgJ2xhbmd1YWdlcy5qc29uJ10sIG91dCk7XG4gICAgcmV0dXJuIG91dDtcbiAgfVxufVxuXG5mdW5jdGlvbiBjaGVja0xhbmd1YWdlcyh2OiB1bmtub3duLCBzdHJpY3Q6IGJvb2xlYW4pOiBMYW5ndWFnZXMgfCBudWxsIHtcbiAgY29uc3QgbCA9IHYgYXMgTGFuZ3VhZ2VzO1xuICBjb25zdCBvayA9ICEhbCAmJiB0eXBlb2YgbCA9PT0gJ29iamVjdCcgJiYgdHlwZW9mIGwuZGVmYXVsdCA9PT0gJ3N0cmluZycgJiYgTEFOR19SRS50ZXN0KGwuZGVmYXVsdCkgJiYgQXJyYXkuaXNBcnJheShsLmVuYWJsZWQpICYmIGwuZW5hYmxlZC5ldmVyeSgoYykgPT4gdHlwZW9mIGMgPT09ICdzdHJpbmcnICYmIExBTkdfUkUudGVzdChjKSkgJiYgbC5lbmFibGVkLmxlbmd0aCA8PSAyMDA7XG4gIGlmICghb2sgJiYgc3RyaWN0KSB0aHJvdyBuZXcgSHR0cEVycm9yKDQyMiwgJ0xhbmd1YWdlczogeyBkZWZhdWx0LCBlbmFibGVkIH0gd2l0aCBjb2RlcyBsaWtlIHVrLXVhLicsIHsgZGVmYXVsdDogWydpbnZhbGlkJ10gfSk7XG4gIHJldHVybiBvayA/IGwgOiBudWxsO1xufVxuXG5hc3luYyBmdW5jdGlvbiByZWFkSnNvbkZpbGU8VD4oZjogc3RyaW5nKTogUHJvbWlzZTxUIHwgbnVsbD4ge1xuICB0cnkge1xuICAgIHJldHVybiBKU09OLnBhcnNlKGF3YWl0IGZzLnJlYWRGaWxlKGYsICd1dGY4JykpIGFzIFQ7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBudWxsO1xuICB9XG59XG5cbi8qKlxuICogVGhlIGNvbnRlbnQgQVBJIChncmFwZXNqcy1zdG9yYWdlIDEueCdzIG9wZW5hcGkueWFtbCk6IGAvdGVtcGxhdGVzWy97aWR9XWAsXG4gKiBgL2VudHJpZXNbL3tpZH1bL3B1Ymxpc2hdXWAsIGAvbGFuZ3VhZ2VzYC4gTW91bnRlZCBhdCBgL3N0dWRpby9sb2NhbC9jb250ZW50YC5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGNvbnRlbnRBcGkoc3RvcmU6IENvbnRlbnRTdG9yZSwgcmVxOiBSZXEsIHJlczogUmVzLCBwOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+IHtcbiAgdHJ5IHtcbiAgICBhd2FpdCBzdG9yZS5sb2FkKCk7XG4gICAgY29uc3QgbWV0aG9kID0gKHJlcS5tZXRob2QgfHwgJ0dFVCcpLnRvVXBwZXJDYXNlKCk7XG4gICAgaWYgKHAgPT09ICcvbGFuZ3VhZ2VzJyB8fCBwID09PSAnL2xhbmd1YWdlcy8nKSB7XG4gICAgICBpZiAobWV0aG9kID09PSAnR0VUJykge1xuICAgICAgICBpZiAoIXN0b3JlLmxhbmd1YWdlcykgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDQsICdUaGUgc2l0ZSBoYXMgbm8gbGFuZ3VhZ2VzLicpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgc3RvcmUubGFuZ3VhZ2VzKTtcbiAgICAgIH1cbiAgICAgIGlmIChtZXRob2QgPT09ICdQVVQnKSByZXR1cm4ganNvbihyZXMsIDIwMCwgYXdhaXQgc3RvcmUucHV0TGFuZ3VhZ2VzKGF3YWl0IHJlYWRKc29uKHJlcSkpKTtcbiAgICAgIHRocm93IG5ldyBIdHRwRXJyb3IoNDA1LCAnTWV0aG9kIG5vdCBhbGxvd2VkLicpO1xuICAgIH1cbiAgICBsZXQgbSA9IHAubWF0Y2goL15cXC90ZW1wbGF0ZXMoPzpcXC8oW14vXSspKT9cXC8/JC8pO1xuICAgIGlmIChtKSB7XG4gICAgICBpZiAoIW1bMV0pIHtcbiAgICAgICAgaWYgKG1ldGhvZCAhPT0gJ0dFVCcpIHRocm93IG5ldyBIdHRwRXJyb3IoNDA1LCAnTWV0aG9kIG5vdCBhbGxvd2VkLicpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgeyBpdGVtczogWy4uLnN0b3JlLnRlbXBsYXRlcy52YWx1ZXMoKV0ubWFwKCh0KSA9PiBzdG9yZS50ZW1wbGF0ZUpTT04odCkpIH0pO1xuICAgICAgfVxuICAgICAgY29uc3QgaWQgPSBkZWNvZGVVUklDb21wb25lbnQobVsxXSk7XG4gICAgICBpZiAobWV0aG9kID09PSAnR0VUJykgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHN0b3JlLnRlbXBsYXRlSlNPTihzdG9yZS5nZXRUZW1wbGF0ZShpZCksIHRydWUpKTtcbiAgICAgIGlmIChtZXRob2QgPT09ICdQVVQnKSB7XG4gICAgICAgIGNvbnN0IHsgdCwgY3JlYXRlZCB9ID0gYXdhaXQgc3RvcmUucHV0VGVtcGxhdGUoaWQsIGF3YWl0IHJlYWRKc29uKHJlcSkpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIGNyZWF0ZWQgPyAyMDEgOiAyMDAsIHN0b3JlLnRlbXBsYXRlSlNPTih0KSk7XG4gICAgICB9XG4gICAgICBpZiAobWV0aG9kID09PSAnREVMRVRFJykge1xuICAgICAgICBhd2FpdCBzdG9yZS5kZWxldGVUZW1wbGF0ZShpZCk7XG4gICAgICAgIHJldHVybiBqc29uKHJlcywgMjA0KTtcbiAgICAgIH1cbiAgICAgIHRocm93IG5ldyBIdHRwRXJyb3IoNDA1LCAnTWV0aG9kIG5vdCBhbGxvd2VkLicpO1xuICAgIH1cbiAgICBtID0gcC5tYXRjaCgvXlxcL2VudHJpZXMoPzpcXC8oW14vXSspKT8oPzpcXC8ocHVibGlzaCkpP1xcLz8kLyk7XG4gICAgaWYgKG0pIHtcbiAgICAgIGlmICghbVsxXSkge1xuICAgICAgICBpZiAobWV0aG9kICE9PSAnR0VUJykgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDUsICdNZXRob2Qgbm90IGFsbG93ZWQuJyk7XG4gICAgICAgIGNvbnN0IHQgPSBxdWVyeU9mKHJlcSkuZ2V0KCd0ZW1wbGF0ZScpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgeyBpdGVtczogWy4uLnN0b3JlLmVudHJpZXMudmFsdWVzKCldLmZpbHRlcigoZSkgPT4gIXQgfHwgZS50ZW1wbGF0ZV9pZCA9PT0gdCkubWFwKChlKSA9PiBzdG9yZS5lbnRyeUpTT04oZSkpIH0pO1xuICAgICAgfVxuICAgICAgY29uc3QgaWQgPSBkZWNvZGVVUklDb21wb25lbnQobVsxXSk7XG4gICAgICBjb25zdCB0YWcgPSAoZTogRW50cnkpID0+ICh7IEVUYWc6IGBcIiR7c3RvcmUuZW50cnlKU09OKGUpLnZlcnNpb259XCJgIH0pO1xuICAgICAgaWYgKG1bMl0pIHtcbiAgICAgICAgaWYgKG1ldGhvZCAhPT0gJ1BPU1QnKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNSwgJ01ldGhvZCBub3QgYWxsb3dlZC4nKTtcbiAgICAgICAgY29uc3QgZSA9IGF3YWl0IHN0b3JlLnB1Ymxpc2hFbnRyeShpZCwgaWZNYXRjaChyZXEpKTtcbiAgICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHN0b3JlLmVudHJ5SlNPTihlKSwgdGFnKGUpKTtcbiAgICAgIH1cbiAgICAgIGlmIChtZXRob2QgPT09ICdHRVQnKSB7XG4gICAgICAgIGNvbnN0IGUgPSBzdG9yZS5nZXRFbnRyeShpZCk7XG4gICAgICAgIHJldHVybiBqc29uKHJlcywgMjAwLCBzdG9yZS5lbnRyeUpTT04oZSksIHRhZyhlKSk7XG4gICAgICB9XG4gICAgICBpZiAobWV0aG9kID09PSAnUFVUJykge1xuICAgICAgICBjb25zdCB7IGUsIGNyZWF0ZWQgfSA9IGF3YWl0IHN0b3JlLnB1dEVudHJ5KGlkLCBhd2FpdCByZWFkSnNvbihyZXEpLCBpZk1hdGNoKHJlcSkpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIGNyZWF0ZWQgPyAyMDEgOiAyMDAsIHN0b3JlLmVudHJ5SlNPTihlKSwgdGFnKGUpKTtcbiAgICAgIH1cbiAgICAgIGlmIChtZXRob2QgPT09ICdERUxFVEUnKSB7XG4gICAgICAgIGF3YWl0IHN0b3JlLmRlbGV0ZUVudHJ5KGlkLCBpZk1hdGNoKHJlcSkpO1xuICAgICAgICByZXR1cm4ganNvbihyZXMsIDIwNCk7XG4gICAgICB9XG4gICAgICB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNSwgJ01ldGhvZCBub3QgYWxsb3dlZC4nKTtcbiAgICB9XG4gICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDQsICdOb3QgZm91bmQuJyk7XG4gIH0gY2F0Y2ggKGUpIHtcbiAgICBmYWlsKHJlcywgZSk7XG4gIH1cbn1cbiIsICJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXJcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby9zcmMvc2VydmVyL2Zvcm1zU3RvcmUudHNcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfaW1wb3J0X21ldGFfdXJsID0gXCJmaWxlOi8vL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvZm9ybXNTdG9yZS50c1wiO2ltcG9ydCB7IHByb21pc2VzIGFzIGZzLCBleGlzdHNTeW5jIH0gZnJvbSAnbm9kZTpmcyc7XG5pbXBvcnQgeyByYW5kb21VVUlEIH0gZnJvbSAnbm9kZTpjcnlwdG8nO1xuaW1wb3J0IHBhdGggZnJvbSAnbm9kZTpwYXRoJztcbmltcG9ydCB7IG5vcm1hbGl6ZUZvcm0sIHZhbGlkYXRlU3VibWlzc2lvbiB9IGZyb20gJ2dyYXBlc2pzLWZvcm1zJztcbmltcG9ydCB7IEh0dHBFcnJvciwgaWZNYXRjaCwganNvbiwgcXVlcnlPZiwgcmVhZEJvZHksIHJlYWRKc29uLCB0eXBlIFJlcSwgdHlwZSBSZXMgfSBmcm9tICcuL2h0dHAnO1xuXG4vKipcbiAqIFRoZSBzaXRlIGZvbGRlcidzIGZvcm1zIChncmFwZXNqcy1mb3JtcyksIGFzIGx1bmEtZm9ybXMga2VlcHMgdGhlbSBvbiBhXG4gKiBzZXJ2ZXI6IGBmb3Jtcy88aWQ+Lmpzb25gICh0aGUgZm9ybSBhcyB0aGUgZWRpdG9yIHdyaXRlcyBpdCwgc28gaXQgZ29lc1xuICogaW50byBnaXQgYW5kIGlzIHVwbG9hZGVkIHdpdGggdGhlIGZvbGRlciksIHZlcnNpb25zIGluXG4gKiBgLnN0dWRpby9mb3Jtcy5qc29uYCwgYW5kIHdoYXQgdGhlIGVkaXRvcidzIHByZXZpZXcgc2VuZHMgaW5cbiAqIGAuc3R1ZGlvL3N1Ym1pc3Npb25zLzxpZD4uanNvbmAgKGZpbGVzIHVuZGVyIGAuc3R1ZGlvL3VwbG9hZHMvYCkuXG4gKi9cblxuZXhwb3J0IGNvbnN0IElEX1JFID0gL15bQS1aYS16MC05Xy1dezEsNjR9JC87XG5cbmV4cG9ydCBpbnRlcmZhY2UgRm9ybVJlYyB7XG4gIGlkOiBzdHJpbmc7XG4gIG5hbWU6IHN0cmluZztcbiAgZmllbGRzOiB1bmtub3duW107XG4gIHNldHRpbmdzPzogUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gIGF0dHJzPzogUmVjb3JkPHN0cmluZywgc3RyaW5nPjtcbiAgdmVyc2lvbjogbnVtYmVyO1xuICBjcmVhdGVkX2F0OiBzdHJpbmc7XG4gIHVwZGF0ZWRfYXQ6IHN0cmluZztcbn1cblxuaW50ZXJmYWNlIE1ldGEge1xuICB2ZXJzaW9uOiBudW1iZXI7XG4gIGNyZWF0ZWRfYXQ6IHN0cmluZztcbiAgdXBkYXRlZF9hdDogc3RyaW5nO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIFN1Ym1pc3Npb25SZWMge1xuICBpZDogc3RyaW5nO1xuICBmb3JtX2lkOiBzdHJpbmc7XG4gIGRhdGE6IFJlY29yZDxzdHJpbmcsIHVua25vd24+O1xuICBtZXRhOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcbiAgY3JlYXRlZF9hdDogc3RyaW5nO1xufVxuXG4vKiogU3VibWlzc2lvbnMga2VwdCBwZXIgZm9ybSAodGhlIHByZXZpZXcnczsgdGhlIG9sZGVzdCBnbykuICovXG5jb25zdCBLRUVQID0gNTAwO1xuXG5leHBvcnQgY2xhc3MgRm9ybXNTdG9yZSB7XG4gIHJlYWRvbmx5IGZvcm1zID0gbmV3IE1hcDxzdHJpbmcsIEZvcm1SZWM+KCk7XG4gIHByaXZhdGUgbG9hZGVkOiBQcm9taXNlPHZvaWQ+IHwgbnVsbCA9IG51bGw7XG5cbiAgY29uc3RydWN0b3IocmVhZG9ubHkgZGlyOiBzdHJpbmcpIHt9XG5cbiAgcHJpdmF0ZSBnZXQgZm9ybXNEaXIoKTogc3RyaW5nIHtcbiAgICByZXR1cm4gcGF0aC5qb2luKHRoaXMuZGlyLCAnZm9ybXMnKTtcbiAgfVxuICBwcml2YXRlIGdldCBzdHVkaW9EaXIoKTogc3RyaW5nIHtcbiAgICByZXR1cm4gcGF0aC5qb2luKHRoaXMuZGlyLCAnLnN0dWRpbycpO1xuICB9XG5cbiAgbG9hZCgpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBpZiAoIXRoaXMubG9hZGVkKSB0aGlzLmxvYWRlZCA9IHRoaXMucmVhZCgpO1xuICAgIHJldHVybiB0aGlzLmxvYWRlZDtcbiAgfVxuXG4gIC8qKiBSZWFkIHRoZSBmb2xkZXIgYWdhaW4gKGVkaXRzIG91dHNpZGUpLiAqL1xuICByZWxvYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdGhpcy5mb3Jtcy5jbGVhcigpO1xuICAgIHRoaXMubG9hZGVkID0gdGhpcy5yZWFkKCk7XG4gICAgcmV0dXJuIHRoaXMubG9hZGVkO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyByZWFkKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGNvbnN0IG1ldGE6IFJlY29yZDxzdHJpbmcsIE1ldGE+ID0gKGF3YWl0IHJlYWRKc29uRmlsZShwYXRoLmpvaW4odGhpcy5zdHVkaW9EaXIsICdmb3Jtcy5qc29uJykpKSB8fCB7fTtcbiAgICBpZiAoIWV4aXN0c1N5bmModGhpcy5mb3Jtc0RpcikpIHJldHVybjtcbiAgICBmb3IgKGNvbnN0IGYgb2YgYXdhaXQgZnMucmVhZGRpcih0aGlzLmZvcm1zRGlyKSkge1xuICAgICAgY29uc3QgaWQgPSBmLnJlcGxhY2UoL1xcLmpzb24kLywgJycpO1xuICAgICAgaWYgKCFmLmVuZHNXaXRoKCcuanNvbicpIHx8ICFJRF9SRS50ZXN0KGlkKSkgY29udGludWU7XG4gICAgICBjb25zdCByYXcgPSBhd2FpdCByZWFkSnNvbkZpbGU8UmVjb3JkPHN0cmluZywgdW5rbm93bj4+KHBhdGguam9pbih0aGlzLmZvcm1zRGlyLCBmKSk7XG4gICAgICBpZiAoIXJhdyB8fCB0eXBlb2YgcmF3ICE9PSAnb2JqZWN0JykgY29udGludWU7XG4gICAgICBjb25zdCBzdCA9IGF3YWl0IGZzLnN0YXQocGF0aC5qb2luKHRoaXMuZm9ybXNEaXIsIGYpKTtcbiAgICAgIGNvbnN0IG0gPSBtZXRhW2lkXSB8fCB7IHZlcnNpb246IDEsIGNyZWF0ZWRfYXQ6IHN0LmJpcnRodGltZS50b0lTT1N0cmluZygpLCB1cGRhdGVkX2F0OiBzdC5tdGltZS50b0lTT1N0cmluZygpIH07XG4gICAgICB0aGlzLmZvcm1zLnNldChpZCwgeyAuLi50b1dyaXRlKHJhdyksIGlkLCAuLi5tIH0pO1xuICAgIH1cbiAgfVxuXG4gIGxpc3QoKTogRm9ybVJlY1tdIHtcbiAgICByZXR1cm4gWy4uLnRoaXMuZm9ybXMudmFsdWVzKCldLnNvcnQoKGEsIGIpID0+IChhLnVwZGF0ZWRfYXQgPCBiLnVwZGF0ZWRfYXQgPyAxIDogLTEpKTtcbiAgfVxuXG4gIGdldChpZDogc3RyaW5nKTogRm9ybVJlYyB7XG4gICAgY29uc3QgZiA9IHRoaXMuZm9ybXMuZ2V0KGlkKTtcbiAgICBpZiAoIWYpIHRocm93IG5ldyBIdHRwRXJyb3IoNDA0LCAnTm8gc3VjaCBmb3JtLicpO1xuICAgIHJldHVybiBmO1xuICB9XG5cbiAgYXN5bmMgcHV0KGlkOiBzdHJpbmcsIGJvZHk6IHVua25vd24sIHZlcnNpb246IG51bWJlciB8IG51bGwpOiBQcm9taXNlPHsgZm9ybTogRm9ybVJlYzsgY3JlYXRlZDogYm9vbGVhbiB9PiB7XG4gICAgaWYgKCFJRF9SRS50ZXN0KGlkKSkgdGhyb3cgbmV3IEh0dHBFcnJvcig0MjIsICdUaGUgaWQgbWF5IGhhdmUgbGV0dGVycywgZGlnaXRzLCBcIi1cIiBhbmQgXCJfXCIgKDY0IGF0IG1vc3QpLicsIHsgaWQ6IFsnaW52YWxpZCddIH0pO1xuICAgIGlmICghYm9keSB8fCB0eXBlb2YgYm9keSAhPT0gJ29iamVjdCcgfHwgIUFycmF5LmlzQXJyYXkoKGJvZHkgYXMgYW55KS5maWVsZHMpKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQyMiwgJ0EgZm9ybSBoYXMgYSBuYW1lIGFuZCBmaWVsZHMuJywgeyBmaWVsZHM6IFsncmVxdWlyZWQnXSB9KTtcbiAgICBjb25zdCBjdXIgPSB0aGlzLmZvcm1zLmdldChpZCk7XG4gICAgaWYgKHZlcnNpb24gIT09IG51bGwgJiYgKCFjdXIgfHwgY3VyLnZlcnNpb24gIT09IHZlcnNpb24pKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQxMiwgJ1RoZSBmb3JtIHdhcyBjaGFuZ2VkIGluIHRoZSBtZWFudGltZS4nKTtcbiAgICBjb25zdCBub3cgPSBuZXcgRGF0ZSgpLnRvSVNPU3RyaW5nKCk7XG4gICAgY29uc3QgZm9ybTogRm9ybVJlYyA9IHtcbiAgICAgIC4uLnRvV3JpdGUoYm9keSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiksXG4gICAgICBpZCxcbiAgICAgIHZlcnNpb246IGN1ciA/IGN1ci52ZXJzaW9uICsgMSA6IDEsXG4gICAgICBjcmVhdGVkX2F0OiBjdXIgPyBjdXIuY3JlYXRlZF9hdCA6IG5vdyxcbiAgICAgIHVwZGF0ZWRfYXQ6IG5vdyxcbiAgICB9O1xuICAgIHRoaXMuZm9ybXMuc2V0KGlkLCBmb3JtKTtcbiAgICBhd2FpdCBmcy5ta2Rpcih0aGlzLmZvcm1zRGlyLCB7IHJlY3Vyc2l2ZTogdHJ1ZSB9KTtcbiAgICBhd2FpdCBmcy53cml0ZUZpbGUocGF0aC5qb2luKHRoaXMuZm9ybXNEaXIsIGAke2lkfS5qc29uYCksIEpTT04uc3RyaW5naWZ5KHRvV3JpdGUoZm9ybSBhcyB1bmtub3duIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KSwgbnVsbCwgMikgKyAnXFxuJyk7XG4gICAgYXdhaXQgdGhpcy5zYXZlTWV0YSgpO1xuICAgIHJldHVybiB7IGZvcm0sIGNyZWF0ZWQ6ICFjdXIgfTtcbiAgfVxuXG4gIGFzeW5jIHJlbW92ZShpZDogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdGhpcy5nZXQoaWQpO1xuICAgIHRoaXMuZm9ybXMuZGVsZXRlKGlkKTtcbiAgICBhd2FpdCBmcy5ybShwYXRoLmpvaW4odGhpcy5mb3Jtc0RpciwgYCR7aWR9Lmpzb25gKSwgeyBmb3JjZTogdHJ1ZSB9KTtcbiAgICBhd2FpdCBmcy5ybSh0aGlzLnN1Ym1pc3Npb25zRmlsZShpZCksIHsgZm9yY2U6IHRydWUgfSk7XG4gICAgYXdhaXQgZnMucm0ocGF0aC5qb2luKHRoaXMuc3R1ZGlvRGlyLCAndXBsb2FkcycsIGlkKSwgeyByZWN1cnNpdmU6IHRydWUsIGZvcmNlOiB0cnVlIH0pO1xuICAgIGF3YWl0IHRoaXMuc2F2ZU1ldGEoKTtcbiAgfVxuXG4gIHByaXZhdGUgYXN5bmMgc2F2ZU1ldGEoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgY29uc3QgbWV0YTogUmVjb3JkPHN0cmluZywgTWV0YT4gPSB7fTtcbiAgICBmb3IgKGNvbnN0IGYgb2YgdGhpcy5mb3Jtcy52YWx1ZXMoKSkgbWV0YVtmLmlkXSA9IHsgdmVyc2lvbjogZi52ZXJzaW9uLCBjcmVhdGVkX2F0OiBmLmNyZWF0ZWRfYXQsIHVwZGF0ZWRfYXQ6IGYudXBkYXRlZF9hdCB9O1xuICAgIGF3YWl0IGZzLm1rZGlyKHRoaXMuc3R1ZGlvRGlyLCB7IHJlY3Vyc2l2ZTogdHJ1ZSB9KTtcbiAgICBhd2FpdCBmcy53cml0ZUZpbGUocGF0aC5qb2luKHRoaXMuc3R1ZGlvRGlyLCAnZm9ybXMuanNvbicpLCBKU09OLnN0cmluZ2lmeShtZXRhLCBudWxsLCAyKSArICdcXG4nKTtcbiAgfVxuXG4gIHByaXZhdGUgc3VibWlzc2lvbnNGaWxlKGlkOiBzdHJpbmcpOiBzdHJpbmcge1xuICAgIHJldHVybiBwYXRoLmpvaW4odGhpcy5zdHVkaW9EaXIsICdzdWJtaXNzaW9ucycsIGAke2lkfS5qc29uYCk7XG4gIH1cblxuICBhc3luYyBzdWJtaXNzaW9ucyhpZDogc3RyaW5nKTogUHJvbWlzZTxTdWJtaXNzaW9uUmVjW10+IHtcbiAgICB0aGlzLmdldChpZCk7XG4gICAgcmV0dXJuIChhd2FpdCByZWFkSnNvbkZpbGU8U3VibWlzc2lvblJlY1tdPih0aGlzLnN1Ym1pc3Npb25zRmlsZShpZCkpKSB8fCBbXTtcbiAgfVxuXG4gIC8qKlxuICAgKiBBIHN1Ym1pc3Npb24sIGNoZWNrZWQgYnkgdGhlIHBsdWdpbidzIG93biBydWxlcy4gRmlsZXMgYXJlIGtlcHQgbmV4dFxuICAgKiB0byBpdDsgYSBmaWxsZWQgaG9uZXlwb3QgaXMgYW5zd2VyZWQgbGlrZSBhIHN1Y2Nlc3MgYW5kIG5vdCBrZXB0LlxuICAgKi9cbiAgYXN5bmMgc3VibWl0KGlkOiBzdHJpbmcsIGRhdGE6IFJlY29yZDxzdHJpbmcsIHVua25vd24+LCBtZXRhOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiwgZmlsZXM6IEFycmF5PHsgZmllbGQ6IHN0cmluZzsgbmFtZTogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IGJ5dGVzOiBCdWZmZXIgfT4pOiBQcm9taXNlPFN1Ym1pc3Npb25SZWMgfCBudWxsPiB7XG4gICAgY29uc3QgZm9ybSA9IHRoaXMuZ2V0KGlkKTtcbiAgICBjb25zdCBkZWYgPSBub3JtYWxpemVGb3JtKGZvcm0gYXMgYW55KTtcbiAgICBjb25zdCBieUZpZWxkID0gbmV3IE1hcDxzdHJpbmcsIEFycmF5PHsgbmFtZTogc3RyaW5nOyBzaXplOiBudW1iZXI7IHR5cGU6IHN0cmluZyB9Pj4oKTtcbiAgICBmaWxlcy5mb3JFYWNoKChmKSA9PiBieUZpZWxkLnNldChmLmZpZWxkLCBbLi4uKGJ5RmllbGQuZ2V0KGYuZmllbGQpIHx8IFtdKSwgeyBuYW1lOiBmLm5hbWUsIHNpemU6IGYuYnl0ZXMubGVuZ3RoLCB0eXBlOiBmLnR5cGUgfV0pKTtcbiAgICBjb25zdCByYXc6IFJlY29yZDxzdHJpbmcsIHVua25vd24+ID0geyAuLi5kYXRhIH07XG4gICAgYnlGaWVsZC5mb3JFYWNoKChsaXN0LCBmaWVsZCkgPT4gKHJhd1tmaWVsZF0gPSBsaXN0Lm1hcCgoeCkgPT4geC5uYW1lKSkpO1xuICAgIGNvbnN0IHIgPSB2YWxpZGF0ZVN1Ym1pc3Npb24oZGVmLCByYXcpO1xuICAgIGlmIChyLnNwYW0pIHJldHVybiBudWxsO1xuICAgIGlmICghci5vaykgdGhyb3cgbmV3IEh0dHBFcnJvcig0MjIsICdDaGVjayB0aGUgaGlnaGxpZ2h0ZWQgZmllbGRzLicsIHIuZXJyb3JzIGFzIFJlY29yZDxzdHJpbmcsIHN0cmluZ1tdPik7XG4gICAgY29uc3Qgc2lkID0gcmFuZG9tVVVJRCgpO1xuICAgIGNvbnN0IGNsZWFuOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiA9IHsgLi4uci5kYXRhIH07XG4gICAgYnlGaWVsZC5mb3JFYWNoKChsaXN0LCBmaWVsZCkgPT4gKGNsZWFuW2ZpZWxkXSA9IGxpc3QpKTtcbiAgICBpZiAoZmlsZXMubGVuZ3RoKSB7XG4gICAgICBjb25zdCBkaXIgPSBwYXRoLmpvaW4odGhpcy5zdHVkaW9EaXIsICd1cGxvYWRzJywgaWQsIHNpZCk7XG4gICAgICBhd2FpdCBmcy5ta2RpcihkaXIsIHsgcmVjdXJzaXZlOiB0cnVlIH0pO1xuICAgICAgZm9yIChjb25zdCBmIG9mIGZpbGVzKSBhd2FpdCBmcy53cml0ZUZpbGUocGF0aC5qb2luKGRpciwgcGF0aC5iYXNlbmFtZShmLm5hbWUpLnJlcGxhY2UoL1tcXFxcLzoqP1wiPD58XS9nLCAnXycpIHx8ICdmaWxlJyksIGYuYnl0ZXMpO1xuICAgIH1cbiAgICBjb25zdCBzdWI6IFN1Ym1pc3Npb25SZWMgPSB7IGlkOiBzaWQsIGZvcm1faWQ6IGlkLCBkYXRhOiBjbGVhbiwgbWV0YTogeyAuLi5waWNrKG1ldGEsIFsndXJsJywgJ3JlZmVycmVyJywgJ2xhbmcnLCAncGFnZV9pZCddKSwgcHJldmlldzogdHJ1ZSB9LCBjcmVhdGVkX2F0OiBuZXcgRGF0ZSgpLnRvSVNPU3RyaW5nKCkgfTtcbiAgICBjb25zdCBsaXN0ID0gW3N1YiwgLi4uKGF3YWl0IHRoaXMuc3VibWlzc2lvbnMoaWQpKV0uc2xpY2UoMCwgS0VFUCk7XG4gICAgYXdhaXQgZnMubWtkaXIocGF0aC5kaXJuYW1lKHRoaXMuc3VibWlzc2lvbnNGaWxlKGlkKSksIHsgcmVjdXJzaXZlOiB0cnVlIH0pO1xuICAgIGF3YWl0IGZzLndyaXRlRmlsZSh0aGlzLnN1Ym1pc3Npb25zRmlsZShpZCksIEpTT04uc3RyaW5naWZ5KGxpc3QpICsgJ1xcbicpO1xuICAgIHJldHVybiBzdWI7XG4gIH1cblxuICBhc3luYyBkZWxldGVTdWJtaXNzaW9uKGlkOiBzdHJpbmcsIHNpZDogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgY29uc3QgbGlzdCA9IGF3YWl0IHRoaXMuc3VibWlzc2lvbnMoaWQpO1xuICAgIGNvbnN0IG5leHQgPSBsaXN0LmZpbHRlcigocykgPT4gcy5pZCAhPT0gc2lkKTtcbiAgICBpZiAobmV4dC5sZW5ndGggPT09IGxpc3QubGVuZ3RoKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNCwgJ05vIHN1Y2ggc3VibWlzc2lvbi4nKTtcbiAgICBhd2FpdCBmcy53cml0ZUZpbGUodGhpcy5zdWJtaXNzaW9uc0ZpbGUoaWQpLCBKU09OLnN0cmluZ2lmeShuZXh0KSArICdcXG4nKTtcbiAgICBhd2FpdCBmcy5ybShwYXRoLmpvaW4odGhpcy5zdHVkaW9EaXIsICd1cGxvYWRzJywgaWQsIHNpZCksIHsgcmVjdXJzaXZlOiB0cnVlLCBmb3JjZTogdHJ1ZSB9KTtcbiAgfVxufVxuXG4vKiogV2hhdCBhIGZvcm0gZmlsZSBob2xkczogdGhlIGVkaXRvcidzIEpTT04gd2l0aG91dCB0aGUgc2VydmVyJ3MgZmllbGRzLiAqL1xuZnVuY3Rpb24gdG9Xcml0ZShyYXc6IFJlY29yZDxzdHJpbmcsIHVua25vd24+KTogUGljazxGb3JtUmVjLCAnbmFtZScgfCAnZmllbGRzJyB8ICdzZXR0aW5ncycgfCAnYXR0cnMnPiB7XG4gIGNvbnN0IG91dDogUGljazxGb3JtUmVjLCAnbmFtZScgfCAnZmllbGRzJyB8ICdzZXR0aW5ncycgfCAnYXR0cnMnPiA9IHtcbiAgICBuYW1lOiB0eXBlb2YgcmF3Lm5hbWUgPT09ICdzdHJpbmcnID8gcmF3Lm5hbWUgOiAnJyxcbiAgICBmaWVsZHM6IEFycmF5LmlzQXJyYXkocmF3LmZpZWxkcykgPyByYXcuZmllbGRzIDogW10sXG4gIH07XG4gIGlmIChyYXcuc2V0dGluZ3MgJiYgdHlwZW9mIHJhdy5zZXR0aW5ncyA9PT0gJ29iamVjdCcpIG91dC5zZXR0aW5ncyA9IHJhdy5zZXR0aW5ncyBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjtcbiAgaWYgKHJhdy5hdHRycyAmJiB0eXBlb2YgcmF3LmF0dHJzID09PSAnb2JqZWN0Jykgb3V0LmF0dHJzID0gcmF3LmF0dHJzIGFzIFJlY29yZDxzdHJpbmcsIHN0cmluZz47XG4gIHJldHVybiBvdXQ7XG59XG5cbmZ1bmN0aW9uIHBpY2sobzogUmVjb3JkPHN0cmluZywgdW5rbm93bj4sIGtleXM6IHN0cmluZ1tdKTogUmVjb3JkPHN0cmluZywgdW5rbm93bj4ge1xuICBjb25zdCBvdXQ6IFJlY29yZDxzdHJpbmcsIHVua25vd24+ID0ge307XG4gIGtleXMuZm9yRWFjaCgoaykgPT4ge1xuICAgIGlmICh0eXBlb2Ygb1trXSA9PT0gJ3N0cmluZycpIG91dFtrXSA9IFN0cmluZyhvW2tdKS5zbGljZSgwLCAyMDQ4KTtcbiAgfSk7XG4gIHJldHVybiBvdXQ7XG59XG5cbmFzeW5jIGZ1bmN0aW9uIHJlYWRKc29uRmlsZTxUPihmOiBzdHJpbmcpOiBQcm9taXNlPFQgfCBudWxsPiB7XG4gIHRyeSB7XG4gICAgcmV0dXJuIEpTT04ucGFyc2UoYXdhaXQgZnMucmVhZEZpbGUoZiwgJ3V0ZjgnKSkgYXMgVDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cbn1cblxuLyoqXG4gKiBncmFwZXNqcy1mb3JtcycgUkVTVCBjb250cmFjdCAoaXRzIG9wZW5hcGkueWFtbCkgb3ZlciB0aGUgZm9sZGVyOlxuICogYC9mb3Jtc2AsIGAvZm9ybXMve2lkfWAsIGAvZm9ybXMve2lkfS9zdWJtaXNzaW9uc1sve3NpZH1dYCwgYW5kIGAvaW5mb2AuXG4gKiBNb3VudGVkIGF0IGAvc3R1ZGlvL2xvY2FsL2Zvcm1zYC5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGZvcm1zQXBpKHN0b3JlOiBGb3Jtc1N0b3JlLCByZXE6IFJlcSwgcmVzOiBSZXMsIHA6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICBhd2FpdCBzdG9yZS5sb2FkKCk7XG4gIGNvbnN0IG1ldGhvZCA9IChyZXEubWV0aG9kIHx8ICdHRVQnKS50b1VwcGVyQ2FzZSgpO1xuICBjb25zdCBldGFnID0gKGY6IEZvcm1SZWMpID0+ICh7IEVUYWc6IGBcIiR7Zi52ZXJzaW9ufVwiYCB9KTtcbiAgaWYgKHAgPT09ICcvaW5mbycgJiYgbWV0aG9kID09PSAnR0VUJykgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHsgc3VibWl0X3VybDogJy9zdHVkaW8vbG9jYWwvZm9ybXMnLCBydW50aW1lX3VybDogJy9lZGl0b3IvZ3JhcGVzanMtZm9ybXMtcnVudGltZS5qcycsIGZpbGVzOiB0cnVlIH0pO1xuICBpZiAoKHAgPT09ICcvZm9ybXMnIHx8IHAgPT09ICcvZm9ybXMvJykgJiYgbWV0aG9kID09PSAnR0VUJykgcmV0dXJuIGpzb24ocmVzLCAyMDAsIHsgaXRlbXM6IHN0b3JlLmxpc3QoKSB9KTtcbiAgbGV0IG0gPSBwLm1hdGNoKC9eXFwvZm9ybXNcXC8oW14vXSspXFwvPyQvKTtcbiAgaWYgKG0pIHtcbiAgICBjb25zdCBpZCA9IGRlY29kZVVSSUNvbXBvbmVudChtWzFdKTtcbiAgICBpZiAobWV0aG9kID09PSAnR0VUJykge1xuICAgICAgY29uc3QgZiA9IHN0b3JlLmdldChpZCk7XG4gICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgZiwgZXRhZyhmKSk7XG4gICAgfVxuICAgIGlmIChtZXRob2QgPT09ICdQVVQnKSB7XG4gICAgICBjb25zdCB7IGZvcm0sIGNyZWF0ZWQgfSA9IGF3YWl0IHN0b3JlLnB1dChpZCwgYXdhaXQgcmVhZEpzb24ocmVxKSwgaWZNYXRjaChyZXEpKTtcbiAgICAgIHJldHVybiBqc29uKHJlcywgY3JlYXRlZCA/IDIwMSA6IDIwMCwgZm9ybSwgZXRhZyhmb3JtKSk7XG4gICAgfVxuICAgIGlmIChtZXRob2QgPT09ICdERUxFVEUnKSB7XG4gICAgICBhd2FpdCBzdG9yZS5yZW1vdmUoaWQpO1xuICAgICAgcmV0dXJuIGpzb24ocmVzLCAyMDQpO1xuICAgIH1cbiAgICB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNSwgJ01ldGhvZCBub3QgYWxsb3dlZC4nKTtcbiAgfVxuICBtID0gcC5tYXRjaCgvXlxcL2Zvcm1zXFwvKFteL10rKVxcL3N1Ym1pc3Npb25zKD86XFwvKFteL10rKSk/XFwvPyQvKTtcbiAgaWYgKG0pIHtcbiAgICBjb25zdCBpZCA9IGRlY29kZVVSSUNvbXBvbmVudChtWzFdKTtcbiAgICBpZiAobVsyXSkge1xuICAgICAgaWYgKG1ldGhvZCAhPT0gJ0RFTEVURScpIHRocm93IG5ldyBIdHRwRXJyb3IoNDA1LCAnTWV0aG9kIG5vdCBhbGxvd2VkLicpO1xuICAgICAgYXdhaXQgc3RvcmUuZGVsZXRlU3VibWlzc2lvbihpZCwgZGVjb2RlVVJJQ29tcG9uZW50KG1bMl0pKTtcbiAgICAgIHJldHVybiBqc29uKHJlcywgMjA0KTtcbiAgICB9XG4gICAgaWYgKG1ldGhvZCA9PT0gJ0dFVCcpIHtcbiAgICAgIGNvbnN0IHEgPSBxdWVyeU9mKHJlcSk7XG4gICAgICBjb25zdCBsaW1pdCA9IE1hdGgubWluKE1hdGgubWF4KE51bWJlcihxLmdldCgnbGltaXQnKSkgfHwgNTAsIDEpLCAyMDApO1xuICAgICAgY29uc3Qgb2Zmc2V0ID0gTWF0aC5tYXgoTnVtYmVyKHEuZ2V0KCdvZmZzZXQnKSkgfHwgMCwgMCk7XG4gICAgICBjb25zdCBhbGwgPSBhd2FpdCBzdG9yZS5zdWJtaXNzaW9ucyhpZCk7XG4gICAgICByZXR1cm4ganNvbihyZXMsIDIwMCwgeyBpdGVtczogYWxsLnNsaWNlKG9mZnNldCwgb2Zmc2V0ICsgbGltaXQpLCB0b3RhbDogYWxsLmxlbmd0aCB9KTtcbiAgICB9XG4gICAgaWYgKG1ldGhvZCA9PT0gJ1BPU1QnKSB7XG4gICAgICBjb25zdCB7IGRhdGEsIG1ldGEsIGZpbGVzIH0gPSBhd2FpdCByZWFkU3VibWlzc2lvbihyZXEpO1xuICAgICAgY29uc3Qgc3ViID0gYXdhaXQgc3RvcmUuc3VibWl0KGlkLCBkYXRhLCBtZXRhLCBmaWxlcyk7XG4gICAgICByZXR1cm4ganNvbihyZXMsIDIwMSwgeyBpZDogc3ViID8gc3ViLmlkIDogcmFuZG9tVVVJRCgpIH0pO1xuICAgIH1cbiAgICB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNSwgJ01ldGhvZCBub3QgYWxsb3dlZC4nKTtcbiAgfVxuICB0aHJvdyBuZXcgSHR0cEVycm9yKDQwNCwgJ05vdCBmb3VuZC4nKTtcbn1cblxuLyoqIGB7IGRhdGEsIG1ldGEgfWAgSlNPTiwgb3IgbXVsdGlwYXJ0IHdpdGggYF9tZXRhYCBhbmQgZmlsZXMuICovXG5hc3luYyBmdW5jdGlvbiByZWFkU3VibWlzc2lvbihyZXE6IFJlcSk6IFByb21pc2U8eyBkYXRhOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPjsgbWV0YTogUmVjb3JkPHN0cmluZywgdW5rbm93bj47IGZpbGVzOiBBcnJheTx7IGZpZWxkOiBzdHJpbmc7IG5hbWU6IHN0cmluZzsgdHlwZTogc3RyaW5nOyBieXRlczogQnVmZmVyIH0+IH0+IHtcbiAgY29uc3QgY3QgPSBTdHJpbmcocmVxLmhlYWRlcnNbJ2NvbnRlbnQtdHlwZSddIHx8ICcnKTtcbiAgaWYgKCEvXm11bHRpcGFydFxcL2Zvcm0tZGF0YS9pLnRlc3QoY3QpKSB7XG4gICAgY29uc3QgYiA9IChhd2FpdCByZWFkSnNvbihyZXEpKSB8fCB7fTtcbiAgICByZXR1cm4geyBkYXRhOiBvYmooYi5kYXRhKSwgbWV0YTogb2JqKGIubWV0YSksIGZpbGVzOiBbXSB9O1xuICB9XG4gIGNvbnN0IGJvZHkgPSBhd2FpdCByZWFkQm9keShyZXEsIDY0ICogMTAyNCAqIDEwMjQpO1xuICBjb25zdCBmZCA9IGF3YWl0IG5ldyBSZXNwb25zZShib2R5LCB7IGhlYWRlcnM6IHsgJ2NvbnRlbnQtdHlwZSc6IGN0IH0gfSkuZm9ybURhdGEoKTtcbiAgY29uc3QgZGF0YTogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7fTtcbiAgY29uc3QgZmlsZXM6IEFycmF5PHsgZmllbGQ6IHN0cmluZzsgbmFtZTogc3RyaW5nOyB0eXBlOiBzdHJpbmc7IGJ5dGVzOiBCdWZmZXIgfT4gPSBbXTtcbiAgbGV0IG1ldGE6IFJlY29yZDxzdHJpbmcsIHVua25vd24+ID0ge307XG4gIGZvciAoY29uc3QgW2ssIHZdIG9mIGZkLmVudHJpZXMoKSkge1xuICAgIGlmICh0eXBlb2YgdiAhPT0gJ3N0cmluZycpIHtcbiAgICAgIGlmICh2LnNpemUpIGZpbGVzLnB1c2goeyBmaWVsZDogaywgbmFtZTogdi5uYW1lLCB0eXBlOiB2LnR5cGUsIGJ5dGVzOiBCdWZmZXIuZnJvbShhd2FpdCB2LmFycmF5QnVmZmVyKCkpIH0pO1xuICAgICAgY29udGludWU7XG4gICAgfVxuICAgIGlmIChrID09PSAnX21ldGEnKSB7XG4gICAgICB0cnkge1xuICAgICAgICBtZXRhID0gb2JqKEpTT04ucGFyc2UodikpO1xuICAgICAgfSBjYXRjaCB7XG4gICAgICAgIG1ldGEgPSB7fTtcbiAgICAgIH1cbiAgICAgIGNvbnRpbnVlO1xuICAgIH1cbiAgICBjb25zdCBwcmV2ID0gZGF0YVtrXTtcbiAgICBkYXRhW2tdID0gcHJldiA9PT0gdW5kZWZpbmVkID8gdiA6IEFycmF5LmlzQXJyYXkocHJldikgPyBbLi4ucHJldiwgdl0gOiBbcHJldiwgdl07XG4gIH1cbiAgcmV0dXJuIHsgZGF0YSwgbWV0YSwgZmlsZXMgfTtcbn1cblxuY29uc3Qgb2JqID0gKHY6IHVua25vd24pOiBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPiA9PiAodiAmJiB0eXBlb2YgdiA9PT0gJ29iamVjdCcgJiYgIUFycmF5LmlzQXJyYXkodikgPyAodiBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikgOiB7fSk7XG4iLCAiY29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2Rpcm5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby9zcmMvc2VydmVyXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ZpbGVuYW1lID0gXCIvc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlci9yZW1vdGUudHNcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfaW1wb3J0X21ldGFfdXJsID0gXCJmaWxlOi8vL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvcmVtb3RlLnRzXCI7aW1wb3J0IHsgY3JlYXRlSGFzaCwgcmFuZG9tQnl0ZXMgfSBmcm9tICdub2RlOmNyeXB0byc7XHJcbmltcG9ydCB7IHByb21pc2VzIGFzIGZzIH0gZnJvbSAnbm9kZTpmcyc7XHJcbmltcG9ydCBvcyBmcm9tICdub2RlOm9zJztcclxuaW1wb3J0IHBhdGggZnJvbSAnbm9kZTpwYXRoJztcclxuaW1wb3J0IHsgSHR0cEVycm9yLCByZWFkQm9keSwgdHlwZSBSZXEsIHR5cGUgUmVzIH0gZnJvbSAnLi9odHRwJztcclxuXHJcbi8qKlxyXG4gKiBTaWduaW5nIGluIHRvIGEgTHVuYSBkYXNoYm9hcmQ6IE9BdXRoIDIuMCBhdXRob3JpemF0aW9uIGNvZGUgd2l0aCBQS0NFXHJcbiAqIChSRkMgNzYzNikuIFRoZSBicm93c2VyIGdvZXMgdG8gdGhlIGRhc2hib2FyZCdzIGAvc3R1ZGlvL2F1dGhvcml6ZWAsXHJcbiAqIHRoZSBkZXZlbG9wZXIgc2lnbnMgaW4gdGhlcmUgYW5kIGFsbG93cyB0aGUgc3R1ZGlvLCB0aGUgZGFzaGJvYXJkIHNlbmRzXHJcbiAqIHRoZSBicm93c2VyIGJhY2sgdG8gdGhpcyBzZXJ2ZXIncyBjYWxsYmFjayB3aXRoIGEgY29kZSwgYW5kIHRoZSBjb2RlIGlzXHJcbiAqIGV4Y2hhbmdlZCBoZXJlIGZvciBhIHRva2VuLiBUaGUgdG9rZW4gc3RheXMgaW4gdGhpcyBwcm9jZXNzIGFuZCBpbiB0aGVcclxuICogY3JlZGVudGlhbHMgZmlsZTsgdGhlIGJyb3dzZXIgbmV2ZXIgc2VlcyBpdDogdGhlIGVkaXRvcidzIGNhbGxzIGdvXHJcbiAqIHRocm91Z2ggYHByb3h5KClgLCB3aGljaCBhZGRzIGl0LlxyXG4gKlxyXG4gKiBEYXNoYm9hcmQgZW5kcG9pbnRzIChsdW5hLWRhc2hib2FyZCwgYXBwL3N0dWRpbyk6XHJcbiAqICAgR0VUICAvc3R1ZGlvL2F1dGhvcml6ZT9yZXNwb25zZV90eXBlPWNvZGUmY2xpZW50X2lkJnJlZGlyZWN0X3VyaSZzdGF0ZSZjb2RlX2NoYWxsZW5nZSZjb2RlX2NoYWxsZW5nZV9tZXRob2Q9UzI1NiZuYW1lXHJcbiAqICAgUE9TVCAvc3R1ZGlvL3Rva2VuICAge2dyYW50X3R5cGU6IGF1dGhvcml6YXRpb25fY29kZSwgY29kZSwgY29kZV92ZXJpZmllciwgcmVkaXJlY3RfdXJpfSBcdTIxOTIge2FjY2Vzc190b2tlbiwgZXhwaXJlc19pbiwgZGV2ZWxvcGVyfVxyXG4gKiAgIFBPU1QgL3N0dWRpby9yZXZva2UgIChCZWFyZXIpIFx1MjAxNCBzaWducyB0aGlzIHRva2VuIG91dFxyXG4gKiAgIEdFVCAgL3N0dWRpby92MS9tZSwgL3N0dWRpby92MS9hcHBzXHJcbiAqICAgQU5ZICAvc3R1ZGlvL3YxL2FwcHMve2FwcH0vcGFnZXMvYXBpL3twYXRoLi4ufSwgL3N0dWRpby92MS9hcHBzL3thcHB9L2ZpbGVzL2FwaS97cGF0aC4uLn0sXHJcbiAqICAgICAgICAvc3R1ZGlvL3YxL2FwcHMve2FwcH0vZm9ybXMvYXBpL3twYXRoLi4ufVxyXG4gKi9cclxuXHJcbmV4cG9ydCBpbnRlcmZhY2UgQWNjb3VudCB7XHJcbiAgdXJsOiBzdHJpbmc7XHJcbiAgdG9rZW46IHN0cmluZztcclxuICBkZXZlbG9wZXI6IHsgbmFtZT86IHN0cmluZzsgZW1haWw/OiBzdHJpbmcgfTtcclxuICBjcmVhdGVkX2F0OiBzdHJpbmc7XHJcbiAgZXhwaXJlc19hdD86IHN0cmluZyB8IG51bGw7XHJcbn1cclxuXHJcbmludGVyZmFjZSBDcmVkZW50aWFscyB7XHJcbiAgYWNjb3VudHM6IEFjY291bnRbXTtcclxuICAvKiogVGhlIGRhc2hib2FyZCBsYXN0IHVzZWQuICovXHJcbiAgY3VycmVudD86IHN0cmluZztcclxufVxyXG5cclxuZXhwb3J0IGNvbnN0IENMSUVOVF9JRCA9ICdsdW5hLXN0dWRpbyc7XHJcblxyXG5jb25zdCBiNjR1cmwgPSAoYjogQnVmZmVyKSA9PiBiLnRvU3RyaW5nKCdiYXNlNjQnKS5yZXBsYWNlKC9cXCsvZywgJy0nKS5yZXBsYWNlKC9cXC8vZywgJ18nKS5yZXBsYWNlKC89KyQvLCAnJyk7XHJcblxyXG4vKiogYHRydWVgIGZvciBhbiBhZGRyZXNzIHBsYWluIGh0dHAgaXMgZmluZSBmb3I6IGxvb3BiYWNrLCBvciBhIGxvY2FsIGRldiBUTEQgKE9TUGFuZWwvVmFsZXQvSGVyZC1zdHlsZSBgKi5sb2NhbGAsIGAqLnRlc3RgKS4gKi9cclxuY29uc3QgaXNMb2NhbEhvc3QgPSAoaG9zdDogc3RyaW5nKSA9PiAvXihsb2NhbGhvc3R8MTI3XFwufFxcWzo6MVxcXXwuKlxcLihsb2NhbHx0ZXN0KSQpL2kudGVzdChob3N0KTtcclxuXHJcbi8qKiBBIGRhc2hib2FyZCBVUkwgYXMgZ2l2ZW46IGh0dHBzIHVubGVzcyBpdCBpcyBhIGxvY2FsIGFkZHJlc3M7IG5vIHRyYWlsaW5nIHNsYXNoLiAqL1xyXG5leHBvcnQgZnVuY3Rpb24gbm9ybWFsaXplRGFzaGJvYXJkKHJhdzogc3RyaW5nKTogc3RyaW5nIHtcclxuICBsZXQgcyA9IFN0cmluZyhyYXcgfHwgJycpLnRyaW0oKTtcclxuICBpZiAoIXMpIHRocm93IG5ldyBIdHRwRXJyb3IoNDIyLCAnRW50ZXIgdGhlIGRhc2hib2FyZCBhZGRyZXNzLicpO1xyXG4gIGlmICghL15odHRwcz86XFwvXFwvL2kudGVzdChzKSkgcyA9IChpc0xvY2FsSG9zdChzLnNwbGl0KC9bLzpdLylbMF0pID8gJ2h0dHA6Ly8nIDogJ2h0dHBzOi8vJykgKyBzO1xyXG4gIGxldCB1OiBVUkw7XHJcbiAgdHJ5IHtcclxuICAgIHUgPSBuZXcgVVJMKHMpO1xyXG4gIH0gY2F0Y2gge1xyXG4gICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MjIsICdOb3QgYW4gYWRkcmVzcy4nKTtcclxuICB9XHJcbiAgaWYgKHUucHJvdG9jb2wgIT09ICdodHRwczonICYmICFpc0xvY2FsSG9zdCh1Lmhvc3RuYW1lKSkge1xyXG4gICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MjIsICdVc2UgaHR0cHMgKHBsYWluIGh0dHAgb25seSBmb3IgbG9jYWxob3N0IG9yICoubG9jYWwvKi50ZXN0KS4nKTtcclxuICB9XHJcbiAgcmV0dXJuIGAke3UucHJvdG9jb2x9Ly8ke3UuaG9zdH0ke3UucGF0aG5hbWUucmVwbGFjZSgvXFwvKyQvLCAnJyl9YDtcclxufVxyXG5cclxuZXhwb3J0IGNsYXNzIFJlbW90ZSB7XHJcbiAgcHJpdmF0ZSBjcmVkczogQ3JlZGVudGlhbHMgPSB7IGFjY291bnRzOiBbXSB9O1xyXG4gIHByaXZhdGUgcGVuZGluZyA9IG5ldyBNYXA8c3RyaW5nLCB7IHVybDogc3RyaW5nOyB2ZXJpZmllcjogc3RyaW5nOyByZWRpcmVjdDogc3RyaW5nOyBhdDogbnVtYmVyOyBiYWNrOiBzdHJpbmcgfT4oKTtcclxuICBwcml2YXRlIGxvYWRlZCA9IGZhbHNlO1xyXG5cclxuICBjb25zdHJ1Y3RvcihcclxuICAgIC8qKiBXaGVyZSB0aGUgdG9rZW4gaXMga2VwdCAoYH4vLmx1bmEtc3R1ZGlvL2NyZWRlbnRpYWxzLmpzb25gKS4gKi9cclxuICAgIHJlYWRvbmx5IGZpbGUgPSBwYXRoLmpvaW4ob3MuaG9tZWRpcigpLCAnLmx1bmEtc3R1ZGlvJywgJ2NyZWRlbnRpYWxzLmpzb24nKSxcclxuICAgIHByaXZhdGUgcmVhZG9ubHkgZmV0Y2hJbXBsOiB0eXBlb2YgZmV0Y2ggPSBnbG9iYWxUaGlzLmZldGNoLmJpbmQoZ2xvYmFsVGhpcylcclxuICApIHt9XHJcblxyXG4gIHByaXZhdGUgYXN5bmMgbG9hZCgpOiBQcm9taXNlPHZvaWQ+IHtcclxuICAgIGlmICh0aGlzLmxvYWRlZCkgcmV0dXJuO1xyXG4gICAgdGhpcy5sb2FkZWQgPSB0cnVlO1xyXG4gICAgdHJ5IHtcclxuICAgICAgY29uc3QgYyA9IEpTT04ucGFyc2UoYXdhaXQgZnMucmVhZEZpbGUodGhpcy5maWxlLCAndXRmOCcpKSBhcyBDcmVkZW50aWFscztcclxuICAgICAgaWYgKEFycmF5LmlzQXJyYXkoYy5hY2NvdW50cykpIHRoaXMuY3JlZHMgPSBjO1xyXG4gICAgfSBjYXRjaCB7XHJcbiAgICAgIC8qIG5vbmUgeWV0ICovXHJcbiAgICB9XHJcbiAgfVxyXG5cclxuICBwcml2YXRlIGFzeW5jIHNhdmUoKTogUHJvbWlzZTx2b2lkPiB7XHJcbiAgICBhd2FpdCBmcy5ta2RpcihwYXRoLmRpcm5hbWUodGhpcy5maWxlKSwgeyByZWN1cnNpdmU6IHRydWUgfSk7XHJcbiAgICBhd2FpdCBmcy53cml0ZUZpbGUodGhpcy5maWxlLCBKU09OLnN0cmluZ2lmeSh0aGlzLmNyZWRzLCBudWxsLCAyKSArICdcXG4nLCB7IG1vZGU6IDBvNjAwIH0pO1xyXG4gIH1cclxuXHJcbiAgYXN5bmMgYWNjb3VudCh1cmw/OiBzdHJpbmcpOiBQcm9taXNlPEFjY291bnQgfCB1bmRlZmluZWQ+IHtcclxuICAgIGF3YWl0IHRoaXMubG9hZCgpO1xyXG4gICAgY29uc3QgdSA9IHVybCB8fCB0aGlzLmNyZWRzLmN1cnJlbnQ7XHJcbiAgICBjb25zdCBhID0gdGhpcy5jcmVkcy5hY2NvdW50cy5maW5kKCh4KSA9PiB4LnVybCA9PT0gdSk7XHJcbiAgICBpZiAoYT8uZXhwaXJlc19hdCAmJiBEYXRlLnBhcnNlKGEuZXhwaXJlc19hdCkgPCBEYXRlLm5vdygpKSByZXR1cm4gdW5kZWZpbmVkO1xyXG4gICAgcmV0dXJuIGE7XHJcbiAgfVxyXG5cclxuICBhc3luYyBhY2NvdW50cygpOiBQcm9taXNlPEFjY291bnRbXT4ge1xyXG4gICAgYXdhaXQgdGhpcy5sb2FkKCk7XHJcbiAgICByZXR1cm4gdGhpcy5jcmVkcy5hY2NvdW50cztcclxuICB9XHJcblxyXG4gIC8qKiBTdGFydHMgYSBzaWduLWluOiB0aGUgYWRkcmVzcyB0byBzZW5kIHRoZSBicm93c2VyIHRvLiAqL1xyXG4gIGFzeW5jIGJlZ2luKGRhc2hib2FyZDogc3RyaW5nLCBvcmlnaW46IHN0cmluZywgYmFjayA9ICcvJyk6IFByb21pc2U8c3RyaW5nPiB7XHJcbiAgICBjb25zdCB1cmwgPSBub3JtYWxpemVEYXNoYm9hcmQoZGFzaGJvYXJkKTtcclxuICAgIGNvbnN0IHZlcmlmaWVyID0gYjY0dXJsKHJhbmRvbUJ5dGVzKDMyKSk7XHJcbiAgICBjb25zdCBjaGFsbGVuZ2UgPSBiNjR1cmwoY3JlYXRlSGFzaCgnc2hhMjU2JykudXBkYXRlKHZlcmlmaWVyKS5kaWdlc3QoKSk7XHJcbiAgICBjb25zdCBzdGF0ZSA9IGI2NHVybChyYW5kb21CeXRlcygxNikpO1xyXG4gICAgY29uc3QgcmVkaXJlY3QgPSBgJHtvcmlnaW4ucmVwbGFjZSgvXFwvKyQvLCAnJyl9L3N0dWRpby9hdXRoL2NhbGxiYWNrYDtcclxuICAgIC8vIE9sZCBhdHRlbXB0cyBleHBpcmUgYWZ0ZXIgMTAgbWludXRlcy5cclxuICAgIGZvciAoY29uc3QgW2ssIHZdIG9mIHRoaXMucGVuZGluZykgaWYgKERhdGUubm93KCkgLSB2LmF0ID4gNjAwXzAwMCkgdGhpcy5wZW5kaW5nLmRlbGV0ZShrKTtcclxuICAgIHRoaXMucGVuZGluZy5zZXQoc3RhdGUsIHsgdXJsLCB2ZXJpZmllciwgcmVkaXJlY3QsIGF0OiBEYXRlLm5vdygpLCBiYWNrIH0pO1xyXG4gICAgY29uc3QgcSA9IG5ldyBVUkxTZWFyY2hQYXJhbXMoe1xyXG4gICAgICByZXNwb25zZV90eXBlOiAnY29kZScsXHJcbiAgICAgIGNsaWVudF9pZDogQ0xJRU5UX0lELFxyXG4gICAgICByZWRpcmVjdF91cmk6IHJlZGlyZWN0LFxyXG4gICAgICBzdGF0ZSxcclxuICAgICAgY29kZV9jaGFsbGVuZ2U6IGNoYWxsZW5nZSxcclxuICAgICAgY29kZV9jaGFsbGVuZ2VfbWV0aG9kOiAnUzI1NicsXHJcbiAgICAgIG5hbWU6IGBMdW5hIFN0dWRpbyAoJHtvcy5ob3N0bmFtZSgpfSlgLFxyXG4gICAgfSk7XHJcbiAgICByZXR1cm4gYCR7dXJsfS9zdHVkaW8vYXV0aG9yaXplPyR7cX1gO1xyXG4gIH1cclxuXHJcbiAgLyoqIFRoZSBjYWxsYmFjazogZXhjaGFuZ2VzIHRoZSBjb2RlOyByZXR1cm5zIHdoZXJlIHRvIHNlbmQgdGhlIGJyb3dzZXIuICovXHJcbiAgYXN5bmMgZmluaXNoKHBhcmFtczogVVJMU2VhcmNoUGFyYW1zKTogUHJvbWlzZTxzdHJpbmc+IHtcclxuICAgIGNvbnN0IHN0YXRlID0gcGFyYW1zLmdldCgnc3RhdGUnKSB8fCAnJztcclxuICAgIGNvbnN0IHAgPSB0aGlzLnBlbmRpbmcuZ2V0KHN0YXRlKTtcclxuICAgIGlmICghcCkgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDAsICdUaGlzIHNpZ24taW4gZXhwaXJlZCBvciB3YXMgbm90IHN0YXJ0ZWQgaGVyZS4gVHJ5IGFnYWluLicpO1xyXG4gICAgdGhpcy5wZW5kaW5nLmRlbGV0ZShzdGF0ZSk7XHJcbiAgICBpZiAocGFyYW1zLmdldCgnZXJyb3InKSkgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDMsIHBhcmFtcy5nZXQoJ2Vycm9yX2Rlc2NyaXB0aW9uJykgfHwgJ1RoZSBkYXNoYm9hcmQgZGlkIG5vdCBhbGxvdyB0aGUgc2lnbi1pbi4nKTtcclxuICAgIGNvbnN0IGNvZGUgPSBwYXJhbXMuZ2V0KCdjb2RlJyk7XHJcbiAgICBpZiAoIWNvZGUpIHRocm93IG5ldyBIdHRwRXJyb3IoNDAwLCAnTm8gY29kZSBmcm9tIHRoZSBkYXNoYm9hcmQuJyk7XHJcbiAgICBjb25zdCByID0gYXdhaXQgdGhpcy5mZXRjaEltcGwoYCR7cC51cmx9L3N0dWRpby90b2tlbmAsIHtcclxuICAgICAgbWV0aG9kOiAnUE9TVCcsXHJcbiAgICAgIGhlYWRlcnM6IHsgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJywgQWNjZXB0OiAnYXBwbGljYXRpb24vanNvbicgfSxcclxuICAgICAgYm9keTogSlNPTi5zdHJpbmdpZnkoeyBncmFudF90eXBlOiAnYXV0aG9yaXphdGlvbl9jb2RlJywgY29kZSwgY29kZV92ZXJpZmllcjogcC52ZXJpZmllciwgcmVkaXJlY3RfdXJpOiBwLnJlZGlyZWN0LCBjbGllbnRfaWQ6IENMSUVOVF9JRCB9KSxcclxuICAgIH0pO1xyXG4gICAgY29uc3QgYm9keSA9IChhd2FpdCByLmpzb24oKS5jYXRjaCgoKSA9PiAoe30pKSkgYXMgYW55O1xyXG4gICAgaWYgKCFyLm9rIHx8ICFib2R5LmFjY2Vzc190b2tlbikgdGhyb3cgbmV3IEh0dHBFcnJvcig1MDIsIGJvZHkuZXJyb3JfZGVzY3JpcHRpb24gfHwgYm9keS5lcnJvciB8fCBgVGhlIGRhc2hib2FyZCBhbnN3ZXJlZCAke3Iuc3RhdHVzfS5gKTtcclxuICAgIGF3YWl0IHRoaXMubG9hZCgpO1xyXG4gICAgY29uc3QgYWNjOiBBY2NvdW50ID0ge1xyXG4gICAgICB1cmw6IHAudXJsLFxyXG4gICAgICB0b2tlbjogYm9keS5hY2Nlc3NfdG9rZW4sXHJcbiAgICAgIGRldmVsb3BlcjogYm9keS5kZXZlbG9wZXIgfHwge30sXHJcbiAgICAgIGNyZWF0ZWRfYXQ6IG5ldyBEYXRlKCkudG9JU09TdHJpbmcoKSxcclxuICAgICAgZXhwaXJlc19hdDogYm9keS5leHBpcmVzX2luID8gbmV3IERhdGUoRGF0ZS5ub3coKSArIE51bWJlcihib2R5LmV4cGlyZXNfaW4pICogMTAwMCkudG9JU09TdHJpbmcoKSA6IG51bGwsXHJcbiAgICB9O1xyXG4gICAgdGhpcy5jcmVkcy5hY2NvdW50cyA9IFsuLi50aGlzLmNyZWRzLmFjY291bnRzLmZpbHRlcigoYSkgPT4gYS51cmwgIT09IHAudXJsKSwgYWNjXTtcclxuICAgIHRoaXMuY3JlZHMuY3VycmVudCA9IHAudXJsO1xyXG4gICAgYXdhaXQgdGhpcy5zYXZlKCk7XHJcbiAgICByZXR1cm4gcC5iYWNrIHx8ICcvJztcclxuICB9XHJcblxyXG4gIC8qKiBTaWducyBvdXQ6IHRoZSBkYXNoYm9hcmQgcmV2b2tlcyB0aGUgdG9rZW4sIHRoaXMgZmlsZSBmb3JnZXRzIGl0LiAqL1xyXG4gIGFzeW5jIHNpZ25PdXQodXJsPzogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XHJcbiAgICBjb25zdCBhID0gYXdhaXQgdGhpcy5hY2NvdW50KHVybCk7XHJcbiAgICBpZiAoIWEpIHJldHVybjtcclxuICAgIGF3YWl0IHRoaXMuZmV0Y2hJbXBsKGAke2EudXJsfS9zdHVkaW8vcmV2b2tlYCwgeyBtZXRob2Q6ICdQT1NUJywgaGVhZGVyczogeyBBdXRob3JpemF0aW9uOiBgQmVhcmVyICR7YS50b2tlbn1gIH0gfSkuY2F0Y2goKCkgPT4gdW5kZWZpbmVkKTtcclxuICAgIHRoaXMuY3JlZHMuYWNjb3VudHMgPSB0aGlzLmNyZWRzLmFjY291bnRzLmZpbHRlcigoeCkgPT4geC51cmwgIT09IGEudXJsKTtcclxuICAgIGlmICh0aGlzLmNyZWRzLmN1cnJlbnQgPT09IGEudXJsKSB0aGlzLmNyZWRzLmN1cnJlbnQgPSB0aGlzLmNyZWRzLmFjY291bnRzWzBdPy51cmw7XHJcbiAgICBhd2FpdCB0aGlzLnNhdmUoKTtcclxuICB9XHJcblxyXG4gIGFzeW5jIHVzZSh1cmw6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xyXG4gICAgYXdhaXQgdGhpcy5sb2FkKCk7XHJcbiAgICBpZiAoIXRoaXMuY3JlZHMuYWNjb3VudHMuc29tZSgoYSkgPT4gYS51cmwgPT09IHVybCkpIHRocm93IG5ldyBIdHRwRXJyb3IoNDA0LCAnTm90IHNpZ25lZCBpbiB0aGVyZS4nKTtcclxuICAgIHRoaXMuY3JlZHMuY3VycmVudCA9IHVybDtcclxuICAgIGF3YWl0IHRoaXMuc2F2ZSgpO1xyXG4gIH1cclxuXHJcbiAgLyoqIEEgSlNPTiBjYWxsIHRvIHRoZSBkYXNoYm9hcmQncyBzdHVkaW8gQVBJIHdpdGggdGhlIHRva2VuLiAqL1xyXG4gIGFzeW5jIGNhbGw8VD4ocGF0aG5hbWU6IHN0cmluZywgdXJsPzogc3RyaW5nKTogUHJvbWlzZTxUPiB7XHJcbiAgICBjb25zdCBhID0gYXdhaXQgdGhpcy5hY2NvdW50KHVybCk7XHJcbiAgICBpZiAoIWEpIHRocm93IG5ldyBIdHRwRXJyb3IoNDAxLCAnU2lnbiBpbiB0byBhIEx1bmEgZGFzaGJvYXJkIGZpcnN0LicpO1xyXG4gICAgY29uc3QgciA9IGF3YWl0IHRoaXMuZmV0Y2hJbXBsKGAke2EudXJsfSR7cGF0aG5hbWV9YCwgeyBoZWFkZXJzOiB7IEF1dGhvcml6YXRpb246IGBCZWFyZXIgJHthLnRva2VufWAsIEFjY2VwdDogJ2FwcGxpY2F0aW9uL2pzb24nIH0gfSk7XHJcbiAgICBpZiAoci5zdGF0dXMgPT09IDQwMSkge1xyXG4gICAgICAvLyBSZXZva2VkIG9yIGV4cGlyZWQgdGhlcmU6IGZvcmdldCBpdCBoZXJlLlxyXG4gICAgICB0aGlzLmNyZWRzLmFjY291bnRzID0gdGhpcy5jcmVkcy5hY2NvdW50cy5maWx0ZXIoKHgpID0+IHgudXJsICE9PSBhLnVybCk7XHJcbiAgICAgIGF3YWl0IHRoaXMuc2F2ZSgpO1xyXG4gICAgICB0aHJvdyBuZXcgSHR0cEVycm9yKDQwMSwgJ1RoZSBkYXNoYm9hcmQgc2lnbmVkIHRoaXMgc3R1ZGlvIG91dC4gU2lnbiBpbiBhZ2Fpbi4nKTtcclxuICAgIH1cclxuICAgIGNvbnN0IGJvZHkgPSAoYXdhaXQgci5qc29uKCkuY2F0Y2goKCkgPT4gKHt9KSkpIGFzIGFueTtcclxuICAgIGlmICghci5vaykgdGhyb3cgbmV3IEh0dHBFcnJvcihyLnN0YXR1cywgYm9keS5lcnJvciB8fCBgVGhlIGRhc2hib2FyZCBhbnN3ZXJlZCAke3Iuc3RhdHVzfS5gKTtcclxuICAgIHJldHVybiBib2R5IGFzIFQ7XHJcbiAgfVxyXG5cclxuICAvKipcclxuICAgKiBGb3J3YXJkcyBhbiBlZGl0b3IgY2FsbCB0byB0aGUgZGFzaGJvYXJkOiBgc2VydmljZWAgaXMgYHBhZ2VzYCxcclxuICAgKiBgZmlsZXNgIG9yIGBmb3Jtc2AsIGByZXN0YCB0aGUgcGF0aCBhZnRlciBgL2FwaWAuIEJvZGllcyBhcmUgcGFzc2VkIHRocm91Z2ggYXNcclxuICAgKiBieXRlcyAoSlNPTiwgbXVsdGlwYXJ0IHVwbG9hZHMpOyB0aGUgdmFsaWRhdG9ycyBhbmQgdGhlIHZlcnNpb25cclxuICAgKiBoZWFkZXJzIGJvdGggd2F5cy5cclxuICAgKi9cclxuICBhc3luYyBwcm94eShyZXE6IFJlcSwgcmVzOiBSZXMsIGFwcDogc3RyaW5nLCBzZXJ2aWNlOiAncGFnZXMnIHwgJ2ZpbGVzJyB8ICdmb3JtcycsIHJlc3Q6IHN0cmluZywgcXVlcnk6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xyXG4gICAgY29uc3QgYSA9IGF3YWl0IHRoaXMuYWNjb3VudCgpO1xyXG4gICAgaWYgKCFhKSB0aHJvdyBuZXcgSHR0cEVycm9yKDQwMSwgJ1NpZ24gaW4gdG8gYSBMdW5hIGRhc2hib2FyZCBmaXJzdC4nKTtcclxuICAgIC8vIE9ubHkgcGF0aHMgYmVsb3cgdGhlIGFwcGxpY2F0aW9uJ3MgQVBJOiBubyBkb3Qgc2VnbWVudHMgKGZldGNoIHdvdWxkIHJlc29sdmUgdGhlbSkuXHJcbiAgICBpZiAoLyhefFxcLykoXFwufCUyZSl7MSwyfShcXC98JCkvaS50ZXN0KHJlc3QpIHx8IC8lMmZ8JTVjfFxcXFwvaS50ZXN0KHJlc3QpIHx8ICEvXlthLXowLTktXXsxLDY0fSQvaS50ZXN0KGFwcCkpIHtcclxuICAgICAgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDAsICdCYWQgcGF0aC4nKTtcclxuICAgIH1cclxuICAgIGNvbnN0IG1ldGhvZCA9IChyZXEubWV0aG9kIHx8ICdHRVQnKS50b1VwcGVyQ2FzZSgpO1xyXG4gICAgY29uc3QgaGVhZGVyczogUmVjb3JkPHN0cmluZywgc3RyaW5nPiA9IHsgQXV0aG9yaXphdGlvbjogYEJlYXJlciAke2EudG9rZW59YCB9O1xyXG4gICAgZm9yIChjb25zdCBoIG9mIFsnY29udGVudC10eXBlJywgJ2FjY2VwdCcsICdpZi1tYXRjaCcsICdpZi1ub25lLW1hdGNoJ10pIHtcclxuICAgICAgY29uc3QgdiA9IHJlcS5oZWFkZXJzW2hdO1xyXG4gICAgICBpZiAodikgaGVhZGVyc1toXSA9IFN0cmluZyh2KTtcclxuICAgIH1cclxuICAgIGNvbnN0IGJvZHkgPSBtZXRob2QgPT09ICdHRVQnIHx8IG1ldGhvZCA9PT0gJ0hFQUQnID8gdW5kZWZpbmVkIDogYXdhaXQgcmVhZEJvZHkocmVxLCA2NCAqIDEwMjQgKiAxMDI0KTtcclxuICAgIGNvbnN0IHRhcmdldCA9IGAke2EudXJsfS9zdHVkaW8vdjEvYXBwcy8ke2VuY29kZVVSSUNvbXBvbmVudChhcHApfS8ke3NlcnZpY2V9L2FwaSR7cmVzdH0ke3F1ZXJ5ID8gYD8ke3F1ZXJ5fWAgOiAnJ31gO1xyXG4gICAgY29uc3QgciA9IGF3YWl0IHRoaXMuZmV0Y2hJbXBsKHRhcmdldCwgeyBtZXRob2QsIGhlYWRlcnMsIGJvZHk6IGJvZHkgYXMgQm9keUluaXQgfCB1bmRlZmluZWQsIHJlZGlyZWN0OiAnbWFudWFsJyB9KTtcclxuICAgIHJlcy5zdGF0dXNDb2RlID0gci5zdGF0dXM7XHJcbiAgICBmb3IgKGNvbnN0IGggb2YgWydjb250ZW50LXR5cGUnLCAnZXRhZycsICdsb2NhdGlvbicsICdjYWNoZS1jb250cm9sJ10pIHtcclxuICAgICAgY29uc3QgdiA9IHIuaGVhZGVycy5nZXQoaCk7XHJcbiAgICAgIGlmICh2KSByZXMuc2V0SGVhZGVyKGgsIHYpO1xyXG4gICAgfVxyXG4gICAgcmVzLmVuZChCdWZmZXIuZnJvbShhd2FpdCByLmFycmF5QnVmZmVyKCkpKTtcclxuICB9XHJcbn1cclxuIiwgImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCIvc2Vzc2lvbnMvcmN3LTAxM2Vyc3Z5dTR6ZDdsd2Z3ZWZzNThnYi9tbnQvbHVuYS1zdHVkaW8vc3JjL3NlcnZlclwiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9maWxlbmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvc2l0ZVN0b3JlLnRzXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ltcG9ydF9tZXRhX3VybCA9IFwiZmlsZTovLy9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby9zcmMvc2VydmVyL3NpdGVTdG9yZS50c1wiO2ltcG9ydCB7IHByb21pc2VzIGFzIGZzLCBleGlzdHNTeW5jIH0gZnJvbSAnbm9kZTpmcyc7XG5pbXBvcnQgeyByYW5kb21VVUlEIH0gZnJvbSAnbm9kZTpjcnlwdG8nO1xuaW1wb3J0IHBhdGggZnJvbSAnbm9kZTpwYXRoJztcbmltcG9ydCB7IGFyY2hpdmVGaWxlcywgcGFja0FyY2hpdmUsIHJlYWRBcmNoaXZlRmlsZXMsIHR5cGUgQXJjaGl2ZVJlY29yZCB9IGZyb20gJ2dyYXBlc2pzLXNpdGUtcGFnZXMvYXJjaGl2ZSc7XG5cbi8qKlxuICogQSBzaXRlIGtlcHQgYXMgYSBmb2xkZXI6IHRoZSBsYXlvdXQgb2YgYSBncmFwZXNqcy1wYWdlcyBhcmNoaXZlXG4gKiAobWFuaWZlc3QuanNvbiwgc2l0ZS8sIGxheW91dHMvLCB0ZW1wbGF0ZXMvLCBwYWdlcy8pLCBzbyB0aGUgZm9sZGVyIGNhblxuICogYmUgemlwcGVkIGFuZCBpbXBvcnRlZCBhbnl3aGVyZSwgb3BlbmVkIGluIG90aGVyIHRvb2xzIGFuZCBwdXQgaW4gZ2l0LlxuICogV2hhdCB0aGUgYXJjaGl2ZSBoYXMgbm8gcGxhY2UgZm9yIGxpdmVzIGluIGAuc3R1ZGlvL2A6IHZlcnNpb25zIGFuZFxuICogcHVibGlzaCBzdGF0ZSAoc3RhdGUuanNvbiksIGVudHJpZXMgb2YgdGVtcGxhdGVzIChlbnRyaWVzLmpzb24pLFxuICogcHVibGlzaGVkIHJldmlzaW9ucyAocmV2aXNpb25zLzxpZD4uanNvbikuXG4gKlxuICogRXZlcnl0aGluZyBpcyBoZWxkIGluIG1lbW9yeTsgY2hhbmdlcyBhcmUgd3JpdHRlbiBiYWNrIChkZWJvdW5jZWQpLFxuICogb25seSB0aGUgZmlsZXMgd2hvc2UgY29udGVudHMgY2hhbmdlZC5cbiAqL1xuXG5leHBvcnQgdHlwZSBLaW5kID0gJ3NpdGUnIHwgJ2xheW91dCcgfCAndGVtcGxhdGUnIHwgJ3BhZ2UnIHwgJ2NvbXBvbmVudCc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgUmVjIHtcbiAga2luZDogS2luZDtcbiAgaWQ6IHN0cmluZztcbiAgbmFtZTogc3RyaW5nO1xuICB2ZXJzaW9uOiBudW1iZXI7XG4gIGNyZWF0ZWRfYXQ6IHN0cmluZztcbiAgdXBkYXRlZF9hdDogc3RyaW5nO1xuICBkYXRhOiB1bmtub3duO1xuICAvKiBwYWdlcyAqL1xuICBzbHVnPzogc3RyaW5nO1xuICBsYXlvdXRfaWQ/OiBzdHJpbmcgfCBudWxsO1xuICB0ZW1wbGF0ZV9pZD86IHN0cmluZyB8IG51bGw7XG4gIHBhcmVudF9pZD86IHN0cmluZyB8IG51bGw7XG4gIC8qKiBBIGRhdGEgcmVjb3JkIG9mIGdyYXBlc2pzLXN0b3JhZ2UgMS54OiB0aGUgcGFnZSB3aG9zZSBkZXNpZ24gaXQgdGFrZXMuICovXG4gIGRhdGFfb2Y/OiBzdHJpbmcgfCBudWxsO1xuICBwb3NpdGlvbj86IG51bWJlcjtcbiAgc3RhdHVzPzogJ2RyYWZ0JyB8ICdwdWJsaXNoZWQnIHwgJ2FyY2hpdmVkJztcbiAgcHVibGlzaGVkX2F0Pzogc3RyaW5nIHwgbnVsbDtcbiAgdmFsdWVzPzogUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gIC8qKiBBbiBlbnRyeSdzIHB1Ymxpc2hlZCB2YWx1ZXMuICovXG4gIGxpdmVfdmFsdWVzPzogUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gIC8qIHRlbXBsYXRlcyAqL1xuICBmaWVsZHM/OiB1bmtub3duW107XG4gIC8qIHRoZSBzaXRlICovXG4gIHNldHRpbmdzPzogUmVjb3JkPHN0cmluZywgdW5rbm93bj47XG4gIC8qKiBXaGF0IHRoZSBsYXN0IHB1Ymxpc2ggc2VudCAocGFnZXMsIGxheW91dHMsIHRlbXBsYXRlczogaHRtbCArIGNzczsgdGhlIHNpdGU6IGNzcykuICovXG4gIHB1Ymxpc2hlZD86IHsgaHRtbD86IHN0cmluZzsgY3NzOiBzdHJpbmcgfSB8IG51bGw7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgUmV2aXNpb24ge1xuICByZXZpc2lvbjogbnVtYmVyO1xuICBjcmVhdGVkX2F0OiBzdHJpbmc7XG4gIGNyZWF0ZWRfYnk6IHN0cmluZztcbiAgaHRtbD86IHN0cmluZztcbiAgY3NzOiBzdHJpbmc7XG4gIGRhdGE6IHVua25vd247XG59XG5cbmludGVyZmFjZSBTdGF0ZSB7XG4gIHJlY29yZHM6IFJlY29yZDxzdHJpbmcsIHsgdmVyc2lvbjogbnVtYmVyOyBjcmVhdGVkX2F0OiBzdHJpbmc7IHVwZGF0ZWRfYXQ6IHN0cmluZzsgc3RhdHVzPzogc3RyaW5nOyBwdWJsaXNoZWRfYXQ/OiBzdHJpbmcgfCBudWxsOyBkYXRhX29mPzogc3RyaW5nIHwgbnVsbCB9Pjtcbn1cblxuY29uc3QgS0VFUF9SRVZJU0lPTlMgPSAyMDtcbmNvbnN0IG5vdyA9ICgpID0+IG5ldyBEYXRlKCkudG9JU09TdHJpbmcoKTtcbmNvbnN0IFNJVEVfSUQgPSAnc2l0ZSc7XG5cbmV4cG9ydCBjbGFzcyBTdG9yZUVycm9yIGV4dGVuZHMgRXJyb3Ige1xuICBjb25zdHJ1Y3RvcihcbiAgICByZWFkb25seSBzdGF0dXM6IG51bWJlcixcbiAgICBtZXNzYWdlOiBzdHJpbmcsXG4gICAgcmVhZG9ubHkgZXJyb3JzPzogUmVjb3JkPHN0cmluZywgc3RyaW5nW10+XG4gICkge1xuICAgIHN1cGVyKG1lc3NhZ2UpO1xuICB9XG59XG5cbmNvbnN0IGludmFsaWQgPSAoZmllbGQ6IHN0cmluZywgbXNnOiBzdHJpbmcpID0+IG5ldyBTdG9yZUVycm9yKDQyMiwgJ1RoZSBnaXZlbiBkYXRhIHdhcyBpbnZhbGlkLicsIHsgW2ZpZWxkXTogW21zZ10gfSk7XG5cbmV4cG9ydCBjb25zdCBVVUlEX1JFID0gL15bMC05YS1mXXs4fS1bMC05YS1mXXs0fS1bMC05YS1mXXs0fS1bMC05YS1mXXs0fS1bMC05YS1mXXsxMn0kL2k7XG5cbi8qKiBgL2Agb3IgYC9hL2ItY2A7IHRocm93cyBvbiBhbnl0aGluZyBlbHNlLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIG5vcm1hbGl6ZVNsdWcocmF3OiBzdHJpbmcpOiBzdHJpbmcge1xuICBjb25zdCBwYXJ0cyA9IFN0cmluZyhyYXcgfHwgJycpXG4gICAgLnRvTG93ZXJDYXNlKClcbiAgICAuc3BsaXQoJy8nKVxuICAgIC5tYXAoKHApID0+XG4gICAgICBwXG4gICAgICAgIC5ub3JtYWxpemUoJ05GS0QnKVxuICAgICAgICAucmVwbGFjZSgvW1x1MDMwMC1cdTAzNkZdL2csICcnKVxuICAgICAgICAucmVwbGFjZSgvW15hLXowLTldKy9nLCAnLScpXG4gICAgICAgIC5yZXBsYWNlKC9eLSt8LSskL2csICcnKVxuICAgIClcbiAgICAuZmlsdGVyKEJvb2xlYW4pO1xuICByZXR1cm4gJy8nICsgcGFydHMuam9pbignLycpO1xufVxuXG4vKiogVGhlIGZpbGVzIGEgcmVjb3JkIG9mIHRoZSBhcmNoaXZlIGxheW91dCBvd25zIGluIGl0cyBmb2xkZXIuICovXG5jb25zdCBPV05FRCA9IG5ldyBTZXQoWydwcm9qZWN0Lmpzb24nLCAnYm9keS5odG1sJywgJ3N0eWxlLmNzcycsICdpbmRleC5odG1sJywgJ2ZpZWxkcy5qc29uJywgJ3NldHRpbmdzLmpzb24nXSk7XG5cbmV4cG9ydCBjbGFzcyBTaXRlU3RvcmUge1xuICByZWFkb25seSByZWNvcmRzID0gbmV3IE1hcDxzdHJpbmcsIFJlYz4oKTtcbiAgcHJpdmF0ZSByZXZpc2lvbnMgPSBuZXcgTWFwPHN0cmluZywgUmV2aXNpb25bXT4oKTtcbiAgcHJpdmF0ZSB3cml0dGVuID0gbmV3IE1hcDxzdHJpbmcsIHN0cmluZz4oKTtcbiAgcHJpdmF0ZSB0aW1lcjogTm9kZUpTLlRpbWVvdXQgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBzYXZpbmc6IFByb21pc2U8dm9pZD4gPSBQcm9taXNlLnJlc29sdmUoKTtcbiAgcHJpdmF0ZSBkaXJ0eVJldmlzaW9ucyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICAvKiogUmVjb3JkcyB0aGF0IHdlcmUgdGFrZW4gZnJvbSBIVE1MIGVkaXRlZCBvdXRzaWRlLCBhdCB0aGUgbGFzdCBsb2FkLiAqL1xuICBlZGl0ZWQ6IHN0cmluZ1tdID0gW107XG5cbiAgY29uc3RydWN0b3IoXG4gICAgcmVhZG9ubHkgZGlyOiBzdHJpbmcsXG4gICAgcHJpdmF0ZSByZWFkb25seSBvcHRzOiB7IHNhdmVEZWxheT86IG51bWJlciB9ID0ge31cbiAgKSB7fVxuXG4gIC8qIC0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0gZGlzayAtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tICovXG5cbiAgcHJpdmF0ZSBnZXQgc3R1ZGlvRGlyKCk6IHN0cmluZyB7XG4gICAgcmV0dXJuIHBhdGguam9pbih0aGlzLmRpciwgJy5zdHVkaW8nKTtcbiAgfVxuXG4gIC8qKiBSZWFkcyB0aGUgZm9sZGVyIChjcmVhdGVzIGFuIGVtcHR5IHNpdGUgd2hlbiB0aGVyZSBpcyBub25lKS4gKi9cbiAgYXN5bmMgbG9hZCgpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBhd2FpdCBmcy5ta2Rpcih0aGlzLmRpciwgeyByZWN1cnNpdmU6IHRydWUgfSk7XG4gICAgdGhpcy5yZWNvcmRzLmNsZWFyKCk7XG4gICAgdGhpcy5yZXZpc2lvbnMuY2xlYXIoKTtcbiAgICB0aGlzLndyaXR0ZW4uY2xlYXIoKTtcbiAgICBjb25zdCBmaWxlczogUmVjb3JkPHN0cmluZywgc3RyaW5nPiA9IHt9O1xuICAgIGNvbnN0IHdhbGsgPSBhc3luYyAocmVsOiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+ID0+IHtcbiAgICAgIGNvbnN0IGFicyA9IHBhdGguam9pbih0aGlzLmRpciwgcmVsKTtcbiAgICAgIGZvciAoY29uc3QgZSBvZiBhd2FpdCBmcy5yZWFkZGlyKGFicywgeyB3aXRoRmlsZVR5cGVzOiB0cnVlIH0pKSB7XG4gICAgICAgIGlmIChlLm5hbWUuc3RhcnRzV2l0aCgnLicpIHx8IGUubmFtZSA9PT0gJ25vZGVfbW9kdWxlcycpIGNvbnRpbnVlO1xuICAgICAgICBjb25zdCByID0gcmVsID8gYCR7cmVsfS8ke2UubmFtZX1gIDogZS5uYW1lO1xuICAgICAgICBpZiAoZS5pc0RpcmVjdG9yeSgpKSBhd2FpdCB3YWxrKHIpO1xuICAgICAgICBlbHNlIGlmIChyZWwgPT09ICcnID8gZS5uYW1lID09PSAnbWFuaWZlc3QuanNvbicgOiBPV05FRC5oYXMoZS5uYW1lKSkgZmlsZXNbcl0gPSBhd2FpdCBmcy5yZWFkRmlsZShwYXRoLmpvaW4oYWJzLCBlLm5hbWUpLCAndXRmOCcpO1xuICAgICAgfVxuICAgIH07XG4gICAgYXdhaXQgd2FsaygnJyk7XG4gICAgY29uc3Qgc3RhdGUgPSAoYXdhaXQgdGhpcy5yZWFkSnNvbjxTdGF0ZT4ocGF0aC5qb2luKHRoaXMuc3R1ZGlvRGlyLCAnc3RhdGUuanNvbicpKSkgfHwgeyByZWNvcmRzOiB7fSB9O1xuICAgIGNvbnN0IHQgPSBub3coKTtcbiAgICBpZiAoZmlsZXNbJ21hbmlmZXN0Lmpzb24nXSkge1xuICAgICAgY29uc3QgYXJjID0gcmVhZEFyY2hpdmVGaWxlcyhmaWxlcyk7XG4gICAgICB0aGlzLmVkaXRlZCA9IGFyYy5lZGl0ZWQ7XG4gICAgICBmb3IgKGNvbnN0IGEgb2YgYXJjLnJlY29yZHMpIHtcbiAgICAgICAgY29uc3Qgc3QgPSBzdGF0ZS5yZWNvcmRzW2EuaWRdIHx8IHsgdmVyc2lvbjogMSwgY3JlYXRlZF9hdDogdCwgdXBkYXRlZF9hdDogdCB9O1xuICAgICAgICBjb25zdCByZWM6IFJlYyA9IHsga2luZDogYS5raW5kLCBpZDogYS5pZCwgbmFtZTogYS5uYW1lLCB2ZXJzaW9uOiBzdC52ZXJzaW9uLCBjcmVhdGVkX2F0OiBzdC5jcmVhdGVkX2F0LCB1cGRhdGVkX2F0OiBzdC51cGRhdGVkX2F0LCBkYXRhOiBhLmRhdGEgfTtcbiAgICAgICAgaWYgKGEua2luZCA9PT0gJ3BhZ2UnKSB7XG4gICAgICAgICAgcmVjLnNsdWcgPSBhLnNsdWcgPyBub3JtYWxpemVTbHVnKGEuc2x1ZykgOiAnLycgKyAoYS5uYW1lIHx8ICdwYWdlJyk7XG4gICAgICAgICAgcmVjLnBhcmVudF9pZCA9IGEucGFyZW50SWQgPz8gbnVsbDtcbiAgICAgICAgICByZWMubGF5b3V0X2lkID0gYS5sYXlvdXRJZCA/PyBudWxsO1xuICAgICAgICAgIHJlYy50ZW1wbGF0ZV9pZCA9IG51bGw7XG4gICAgICAgICAgcmVjLnBvc2l0aW9uID0gYS5wb3NpdGlvbiA/PyAwO1xuICAgICAgICAgIHJlYy52YWx1ZXMgPSBhLnZhbHVlcyB8fCB7fTtcbiAgICAgICAgICByZWMuc3RhdHVzID0gKHN0LnN0YXR1cyBhcyBSZWNbJ3N0YXR1cyddKSB8fCAnZHJhZnQnO1xuICAgICAgICAgIHJlYy5wdWJsaXNoZWRfYXQgPSBzdC5wdWJsaXNoZWRfYXQgPz8gbnVsbDtcbiAgICAgICAgICByZWMuZGF0YV9vZiA9IHN0LmRhdGFfb2YgPz8gbnVsbDtcbiAgICAgICAgfVxuICAgICAgICBpZiAoYS5raW5kID09PSAndGVtcGxhdGUnKSByZWMuZmllbGRzID0gYS5maWVsZHMgfHwgW107XG4gICAgICAgIGlmIChhLmtpbmQgPT09ICdzaXRlJykgcmVjLnNldHRpbmdzID0gYS52YWx1ZXMgfHwge307XG4gICAgICAgIGlmIChhLmh0bWwgIT0gbnVsbCB8fCBhLmNzcyAhPSBudWxsKSByZWMucHVibGlzaGVkID0geyAuLi4oYS5raW5kID09PSAnc2l0ZScgPyB7fSA6IHsgaHRtbDogYS5odG1sID8/ICcnIH0pLCBjc3M6IGEuY3NzID8/ICcnIH07XG4gICAgICAgIC8vIEVkaXRlZCBvdXRzaWRlOiBhIG5ldyB2ZXJzaW9uLCBzbyBvcGVuIGVkaXRvcnMgdGFrZSBpdC5cbiAgICAgICAgaWYgKGFyYy5lZGl0ZWQuaW5jbHVkZXMoYS5pZCkpIHJlYy52ZXJzaW9uKys7XG4gICAgICAgIHRoaXMucmVjb3Jkcy5zZXQocmVjLmlkLCByZWMpO1xuICAgICAgfVxuICAgICAgLy8gV2hhdCBpcyBvbiBkaXNrIG5vdyBpcyB3aGF0IHdhcyB3cml0dGVuLlxuICAgICAgT2JqZWN0LmVudHJpZXMoZmlsZXMpLmZvckVhY2goKFtwLCBzXSkgPT4gdGhpcy53cml0dGVuLnNldChwLCBzKSk7XG4gICAgfVxuICAgIGZvciAoY29uc3QgZSBvZiAoYXdhaXQgdGhpcy5yZWFkSnNvbjxSZWNbXT4ocGF0aC5qb2luKHRoaXMuc3R1ZGlvRGlyLCAnZW50cmllcy5qc29uJykpKSB8fCBbXSkge1xuICAgICAgaWYgKGUgJiYgZS5pZCAmJiBlLnRlbXBsYXRlX2lkKSB0aGlzLnJlY29yZHMuc2V0KGUuaWQsIHsgLi4uZSwga2luZDogJ3BhZ2UnIH0pO1xuICAgIH1cbiAgICBpZiAoIXRoaXMucmVjb3Jkcy5oYXMoU0lURV9JRCkpIHtcbiAgICAgIHRoaXMucmVjb3Jkcy5zZXQoU0lURV9JRCwgeyBraW5kOiAnc2l0ZScsIGlkOiBTSVRFX0lELCBuYW1lOiBwYXRoLmJhc2VuYW1lKHBhdGgucmVzb2x2ZSh0aGlzLmRpcikpLCB2ZXJzaW9uOiAxLCBjcmVhdGVkX2F0OiB0LCB1cGRhdGVkX2F0OiB0LCBkYXRhOiBudWxsLCBzZXR0aW5nczoge30gfSk7XG4gICAgfVxuICAgIGNvbnN0IHJldkRpciA9IHBhdGguam9pbih0aGlzLnN0dWRpb0RpciwgJ3JldmlzaW9ucycpO1xuICAgIGlmIChleGlzdHNTeW5jKHJldkRpcikpIHtcbiAgICAgIGZvciAoY29uc3QgZiBvZiBhd2FpdCBmcy5yZWFkZGlyKHJldkRpcikpIHtcbiAgICAgICAgaWYgKCFmLmVuZHNXaXRoKCcuanNvbicpKSBjb250aW51ZTtcbiAgICAgICAgY29uc3QgbGlzdCA9IGF3YWl0IHRoaXMucmVhZEpzb248UmV2aXNpb25bXT4ocGF0aC5qb2luKHJldkRpciwgZikpO1xuICAgICAgICBpZiAoQXJyYXkuaXNBcnJheShsaXN0KSkgdGhpcy5yZXZpc2lvbnMuc2V0KGYuc2xpY2UoMCwgLTUpLCBsaXN0KTtcbiAgICAgIH1cbiAgICB9XG4gICAgaWYgKCFmaWxlc1snbWFuaWZlc3QuanNvbiddIHx8IHRoaXMuZWRpdGVkLmxlbmd0aCkgdGhpcy5jaGFuZ2VkKCk7XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIHJlYWRKc29uPFQ+KGZpbGU6IHN0cmluZyk6IFByb21pc2U8VCB8IHVuZGVmaW5lZD4ge1xuICAgIHRyeSB7XG4gICAgICByZXR1cm4gSlNPTi5wYXJzZShhd2FpdCBmcy5yZWFkRmlsZShmaWxlLCAndXRmOCcpKSBhcyBUO1xuICAgIH0gY2F0Y2gge1xuICAgICAgcmV0dXJuIHVuZGVmaW5lZDtcbiAgICB9XG4gIH1cblxuICAvKiogVGhlIGRlc2lnbnMgYXMgYXJjaGl2ZSByZWNvcmRzIChubyBlbnRyaWVzKS4gKi9cbiAgYXJjaGl2ZVJlY29yZHMoKTogQXJjaGl2ZVJlY29yZFtdIHtcbiAgICBjb25zdCBvdXQ6IEFyY2hpdmVSZWNvcmRbXSA9IFtdO1xuICAgIC8vIENvbXBvbmVudHMgZmlyc3Q6IHBhZ2VzIGFuZCBsYXlvdXRzIGhvbGQgY29waWVzIG9mIHRoZW0uXG4gICAgY29uc3Qgb3JkZXI6IEtpbmRbXSA9IFsnc2l0ZScsICdjb21wb25lbnQnLCAnbGF5b3V0JywgJ3RlbXBsYXRlJywgJ3BhZ2UnXTtcbiAgICBjb25zdCByZWNzID0gWy4uLnRoaXMucmVjb3Jkcy52YWx1ZXMoKV1cbiAgICAgIC5maWx0ZXIoKHIpID0+ICEoci5raW5kID09PSAncGFnZScgJiYgci50ZW1wbGF0ZV9pZCkpXG4gICAgICAuc29ydCgoYSwgYikgPT4gb3JkZXIuaW5kZXhPZihhLmtpbmQpIC0gb3JkZXIuaW5kZXhPZihiLmtpbmQpIHx8IGEuY3JlYXRlZF9hdC5sb2NhbGVDb21wYXJlKGIuY3JlYXRlZF9hdCkpO1xuICAgIGZvciAoY29uc3QgciBvZiByZWNzKSB7XG4gICAgICBjb25zdCBhOiBBcmNoaXZlUmVjb3JkID0geyBpZDogci5pZCwga2luZDogci5raW5kLCBuYW1lOiByLm5hbWUsIGRhdGE6IChyLmRhdGEgPz8gbnVsbCkgYXMgYW55IH07XG4gICAgICBpZiAoci5raW5kID09PSAncGFnZScpIHtcbiAgICAgICAgYS5zbHVnID0gci5zbHVnO1xuICAgICAgICBhLnBhcmVudElkID0gci5wYXJlbnRfaWQgPz8gbnVsbDtcbiAgICAgICAgYS5sYXlvdXRJZCA9IHIubGF5b3V0X2lkID8/IG51bGw7XG4gICAgICAgIGEucG9zaXRpb24gPSByLnBvc2l0aW9uID8/IDA7XG4gICAgICAgIGlmIChyLnZhbHVlcyAmJiBPYmplY3Qua2V5cyhyLnZhbHVlcykubGVuZ3RoKSBhLnZhbHVlcyA9IHIudmFsdWVzO1xuICAgICAgfVxuICAgICAgaWYgKHIua2luZCA9PT0gJ3RlbXBsYXRlJykgYS5maWVsZHMgPSByLmZpZWxkcyB8fCBbXTtcbiAgICAgIGlmIChyLmtpbmQgPT09ICdzaXRlJykgYS52YWx1ZXMgPSByLnNldHRpbmdzIHx8IHt9O1xuICAgICAgaWYgKHIucHVibGlzaGVkKSB7XG4gICAgICAgIGlmIChyLmtpbmQgIT09ICdzaXRlJykgYS5odG1sID0gci5wdWJsaXNoZWQuaHRtbCA/PyAnJztcbiAgICAgICAgYS5jc3MgPSByLnB1Ymxpc2hlZC5jc3M7XG4gICAgICB9XG4gICAgICBvdXQucHVzaChhKTtcbiAgICB9XG4gICAgcmV0dXJuIG91dDtcbiAgfVxuXG4gIC8qKiBUaGUgc2l0ZSBhcyBhIFpJUCAod2hhdCB0aGUgZm9sZGVyIGhvbGRzLCB3aXRob3V0IGAuc3R1ZGlvYCkuICovXG4gIHppcCgpOiBVaW50OEFycmF5IHtcbiAgICBjb25zdCBzaXRlID0gdGhpcy5yZWNvcmRzLmdldChTSVRFX0lEKTtcbiAgICByZXR1cm4gcGFja0FyY2hpdmUodGhpcy5hcmNoaXZlUmVjb3JkcygpLCB7IGdlbmVyYXRvcjogJ2x1bmEtc3R1ZGlvJywgc291cmNlOiAnbG9jYWwnLCBuYW1lOiBzaXRlPy5uYW1lIHx8IHVuZGVmaW5lZCB9KTtcbiAgfVxuXG4gIC8qKiBTb21ldGhpbmcgY2hhbmdlZDogd3JpdGUgc29vbi4gKi9cbiAgY2hhbmdlZCgpOiB2b2lkIHtcbiAgICBpZiAodGhpcy50aW1lcikgY2xlYXJUaW1lb3V0KHRoaXMudGltZXIpO1xuICAgIHRoaXMudGltZXIgPSBzZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgIHRoaXMudGltZXIgPSBudWxsO1xuICAgICAgdm9pZCB0aGlzLmZsdXNoKCk7XG4gICAgfSwgdGhpcy5vcHRzLnNhdmVEZWxheSA/PyAyMDApO1xuICB9XG5cbiAgLyoqIFdyaXRlcyB3aGF0IGNoYW5nZWQgbm93LiAqL1xuICBmbHVzaCgpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICBpZiAodGhpcy50aW1lcikge1xuICAgICAgY2xlYXJUaW1lb3V0KHRoaXMudGltZXIpO1xuICAgICAgdGhpcy50aW1lciA9IG51bGw7XG4gICAgfVxuICAgIHRoaXMuc2F2aW5nID0gdGhpcy5zYXZpbmcudGhlbigoKSA9PiB0aGlzLndyaXRlKCkpLmNhdGNoKChlKSA9PiBjb25zb2xlLmVycm9yKCdbbHVuYS1zdHVkaW9dIGNhbm5vdCBzYXZlIHRoZSBzaXRlOicsIGUpKTtcbiAgICByZXR1cm4gdGhpcy5zYXZpbmc7XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIHdyaXRlKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGNvbnN0IHNpdGUgPSB0aGlzLnJlY29yZHMuZ2V0KFNJVEVfSUQpO1xuICAgIGNvbnN0IGZpbGVzID0gYXJjaGl2ZUZpbGVzKHRoaXMuYXJjaGl2ZVJlY29yZHMoKSwgeyBnZW5lcmF0b3I6ICdsdW5hLXN0dWRpbycsIG5hbWU6IHNpdGU/Lm5hbWUgfHwgdW5kZWZpbmVkIH0pO1xuICAgIC8vIGNyZWF0ZWRBdCBjaGFuZ2VzIGV2ZXJ5IHRpbWU6IGtlZXAgdGhlIG1hbmlmZXN0J3MgZGF0ZSB1bmxlc3Mgc29tZXRoaW5nIGVsc2UgY2hhbmdlZC5cbiAgICBjb25zdCBwcmV2ID0gdGhpcy53cml0dGVuLmdldCgnbWFuaWZlc3QuanNvbicpO1xuICAgIGlmIChwcmV2KSB7XG4gICAgICBjb25zdCBzdHJpcCA9IChzOiBzdHJpbmcpID0+IHMucmVwbGFjZSgvXCJjcmVhdGVkQXRcIjogXCJbXlwiXSpcIiwvLCAnJyk7XG4gICAgICBpZiAoc3RyaXAocHJldikgPT09IHN0cmlwKGZpbGVzWydtYW5pZmVzdC5qc29uJ10pKSBmaWxlc1snbWFuaWZlc3QuanNvbiddID0gcHJldjtcbiAgICB9XG4gICAgZm9yIChjb25zdCBbcCwgc10gb2YgT2JqZWN0LmVudHJpZXMoZmlsZXMpKSB7XG4gICAgICBpZiAodGhpcy53cml0dGVuLmdldChwKSA9PT0gcykgY29udGludWU7XG4gICAgICBjb25zdCBhYnMgPSBwYXRoLmpvaW4odGhpcy5kaXIsIHApO1xuICAgICAgYXdhaXQgZnMubWtkaXIocGF0aC5kaXJuYW1lKGFicyksIHsgcmVjdXJzaXZlOiB0cnVlIH0pO1xuICAgICAgYXdhaXQgZnMud3JpdGVGaWxlKGFicywgcyk7XG4gICAgICB0aGlzLndyaXR0ZW4uc2V0KHAsIHMpO1xuICAgIH1cbiAgICAvLyBGaWxlcyBvZiByZWNvcmRzIHRoYXQgbW92ZWQgb3IgYXJlIGdvbmU7IHRoZW4gdGhlaXIgZm9sZGVycywgd2hlbiBlbXB0eS5cbiAgICBmb3IgKGNvbnN0IHAgb2YgWy4uLnRoaXMud3JpdHRlbi5rZXlzKCldKSB7XG4gICAgICBpZiAocCBpbiBmaWxlcykgY29udGludWU7XG4gICAgICB0aGlzLndyaXR0ZW4uZGVsZXRlKHApO1xuICAgICAgYXdhaXQgZnMucm0ocGF0aC5qb2luKHRoaXMuZGlyLCBwKSwgeyBmb3JjZTogdHJ1ZSB9KTtcbiAgICAgIGxldCBkID0gcGF0aC5kaXJuYW1lKHBhdGguam9pbih0aGlzLmRpciwgcCkpO1xuICAgICAgd2hpbGUgKGQuc3RhcnRzV2l0aChwYXRoLnJlc29sdmUodGhpcy5kaXIpICsgcGF0aC5zZXApKSB7XG4gICAgICAgIHRyeSB7XG4gICAgICAgICAgYXdhaXQgZnMucm1kaXIoZCk7XG4gICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgIGJyZWFrOyAvLyBub3QgZW1wdHlcbiAgICAgICAgfVxuICAgICAgICBkID0gcGF0aC5kaXJuYW1lKGQpO1xuICAgICAgfVxuICAgIH1cbiAgICBhd2FpdCBmcy5ta2RpcihwYXRoLmpvaW4odGhpcy5zdHVkaW9EaXIsICdyZXZpc2lvbnMnKSwgeyByZWN1cnNpdmU6IHRydWUgfSk7XG4gICAgY29uc3Qgc3RhdGU6IFN0YXRlID0geyByZWNvcmRzOiB7fSB9O1xuICAgIGZvciAoY29uc3QgciBvZiB0aGlzLnJlY29yZHMudmFsdWVzKCkpIHtcbiAgICAgIGlmIChyLmtpbmQgPT09ICdwYWdlJyAmJiByLnRlbXBsYXRlX2lkKSBjb250aW51ZTtcbiAgICAgIHN0YXRlLnJlY29yZHNbci5pZF0gPSB7XG4gICAgICAgIHZlcnNpb246IHIudmVyc2lvbixcbiAgICAgICAgY3JlYXRlZF9hdDogci5jcmVhdGVkX2F0LFxuICAgICAgICB1cGRhdGVkX2F0OiByLnVwZGF0ZWRfYXQsXG4gICAgICAgIC4uLihyLmtpbmQgPT09ICdwYWdlJyA/IHsgc3RhdHVzOiByLnN0YXR1cywgcHVibGlzaGVkX2F0OiByLnB1Ymxpc2hlZF9hdCA/PyBudWxsLCAuLi4oci5kYXRhX29mID8geyBkYXRhX29mOiByLmRhdGFfb2YgfSA6IHt9KSB9IDoge30pLFxuICAgICAgfTtcbiAgICB9XG4gICAgYXdhaXQgdGhpcy53cml0ZUlmQ2hhbmdlZCgnLnN0dWRpby9zdGF0ZS5qc29uJywgSlNPTi5zdHJpbmdpZnkoc3RhdGUsIG51bGwsIDIpICsgJ1xcbicpO1xuICAgIGNvbnN0IGVudHJpZXMgPSBbLi4udGhpcy5yZWNvcmRzLnZhbHVlcygpXS5maWx0ZXIoKHIpID0+IHIua2luZCA9PT0gJ3BhZ2UnICYmIHIudGVtcGxhdGVfaWQpO1xuICAgIGF3YWl0IHRoaXMud3JpdGVJZkNoYW5nZWQoJy5zdHVkaW8vZW50cmllcy5qc29uJywgSlNPTi5zdHJpbmdpZnkoZW50cmllcywgbnVsbCwgMikgKyAnXFxuJyk7XG4gICAgZm9yIChjb25zdCBpZCBvZiB0aGlzLmRpcnR5UmV2aXNpb25zKSB7XG4gICAgICBjb25zdCBsaXN0ID0gdGhpcy5yZXZpc2lvbnMuZ2V0KGlkKTtcbiAgICAgIGNvbnN0IGYgPSBwYXRoLmpvaW4odGhpcy5zdHVkaW9EaXIsICdyZXZpc2lvbnMnLCBgJHtpZH0uanNvbmApO1xuICAgICAgaWYgKGxpc3QgJiYgbGlzdC5sZW5ndGgpIGF3YWl0IGZzLndyaXRlRmlsZShmLCBKU09OLnN0cmluZ2lmeShsaXN0KSArICdcXG4nKTtcbiAgICAgIGVsc2UgYXdhaXQgZnMucm0oZiwgeyBmb3JjZTogdHJ1ZSB9KTtcbiAgICB9XG4gICAgdGhpcy5kaXJ0eVJldmlzaW9ucy5jbGVhcigpO1xuICAgIGF3YWl0IHRoaXMud3JpdGVJZkNoYW5nZWQoJy5zdHVkaW8vUkVBRE1FLnR4dCcsICdsdW5hLXN0dWRpbyBrZWVwcyB2ZXJzaW9ucywgcHVibGlzaCBzdGF0ZSwgZW50cmllcyBhbmQgcmV2aXNpb25zIGhlcmUuXFxuVGhlIHJlc3Qgb2YgdGhlIGZvbGRlciBpcyBhIGdyYXBlc2pzLXBhZ2VzIHNpdGUgYXJjaGl2ZS5cXG4nKTtcbiAgfVxuXG4gIHByaXZhdGUgYXN5bmMgd3JpdGVJZkNoYW5nZWQocmVsOiBzdHJpbmcsIHM6IHN0cmluZyk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmICh0aGlzLndyaXR0ZW4uZ2V0KHJlbCkgPT09IHMpIHJldHVybjtcbiAgICBhd2FpdCBmcy53cml0ZUZpbGUocGF0aC5qb2luKHRoaXMuZGlyLCByZWwpLCBzKTtcbiAgICB0aGlzLndyaXR0ZW4uc2V0KHJlbCwgcyk7XG4gIH1cblxuICAvKiAtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tIHJlY29yZHMgLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLSAqL1xuXG4gIGdldChraW5kOiBLaW5kLCBpZDogc3RyaW5nKTogUmVjIHtcbiAgICBjb25zdCByID0gdGhpcy5yZWNvcmRzLmdldChraW5kID09PSAnc2l0ZScgPyBTSVRFX0lEIDogaWQudG9Mb3dlckNhc2UoKSk7XG4gICAgaWYgKCFyIHx8IHIua2luZCAhPT0ga2luZCkgdGhyb3cgbmV3IFN0b3JlRXJyb3IoNDA0LCAnTm90IGZvdW5kLicpO1xuICAgIHJldHVybiByO1xuICB9XG5cbiAgbGlzdChraW5kOiBFeGNsdWRlPEtpbmQsICdzaXRlJz4pOiBSZWNbXSB7XG4gICAgcmV0dXJuIFsuLi50aGlzLnJlY29yZHMudmFsdWVzKCldXG4gICAgICAuZmlsdGVyKChyKSA9PiByLmtpbmQgPT09IGtpbmQpXG4gICAgICAuc29ydCgoYSwgYikgPT4gKGtpbmQgPT09ICdwYWdlJyA/IChhLnBvc2l0aW9uID8/IDApIC0gKGIucG9zaXRpb24gPz8gMCkgOiAwKSB8fCBhLmNyZWF0ZWRfYXQubG9jYWxlQ29tcGFyZShiLmNyZWF0ZWRfYXQpKTtcbiAgfVxuXG4gIHByaXZhdGUgY2hlY2socmVjOiBSZWMgfCB1bmRlZmluZWQsIGlmTWF0Y2g6IG51bWJlciB8IG51bGwpOiB2b2lkIHtcbiAgICBpZiAoaWZNYXRjaCA9PSBudWxsKSByZXR1cm47XG4gICAgaWYgKCFyZWMgfHwgcmVjLnZlcnNpb24gIT09IGlmTWF0Y2gpIHRocm93IG5ldyBTdG9yZUVycm9yKDQxMiwgJ0NoYW5nZWQgc2luY2UgeW91IGxvYWRlZCBpdCAoSWYtTWF0Y2ggZG9lcyBub3QgbWF0Y2ggdGhlIGN1cnJlbnQgdmVyc2lvbikuJyk7XG4gIH1cblxuICBwcml2YXRlIGJ1bXAocmVjOiBSZWMpOiB2b2lkIHtcbiAgICByZWMudmVyc2lvbisrO1xuICAgIHJlYy51cGRhdGVkX2F0ID0gbm93KCk7XG4gIH1cblxuICBwcml2YXRlIGZyZWVTbHVnKGJhc2U6IHN0cmluZywgc2VsZjogc3RyaW5nKTogc3RyaW5nIHtcbiAgICBjb25zdCB0YWtlbiA9IChzOiBzdHJpbmcpID0+IFsuLi50aGlzLnJlY29yZHMudmFsdWVzKCldLnNvbWUoKHIpID0+IHIua2luZCA9PT0gJ3BhZ2UnICYmIHIuaWQgIT09IHNlbGYgJiYgci5zbHVnID09PSBzKTtcbiAgICBpZiAoIXRha2VuKGJhc2UpKSByZXR1cm4gYmFzZTtcbiAgICBmb3IgKGxldCBuID0gMjsgbiA8IDEwMDA7IG4rKykgaWYgKCF0YWtlbihgJHtiYXNlfS0ke259YCkpIHJldHVybiBgJHtiYXNlfS0ke259YDtcbiAgICB0aHJvdyBpbnZhbGlkKCdzbHVnJywgYENob29zZSBhIHNsdWc6ICR7YmFzZX0gaXMgdGFrZW4uYCk7XG4gIH1cblxuICBwcml2YXRlIHJlZihmaWVsZDogc3RyaW5nLCB2YWx1ZTogdW5rbm93biwga2luZDogS2luZCwgc2VsZj86IHN0cmluZyk6IHN0cmluZyB8IG51bGwgfCB1bmRlZmluZWQge1xuICAgIGlmICh2YWx1ZSA9PT0gdW5kZWZpbmVkKSByZXR1cm4gdW5kZWZpbmVkO1xuICAgIGlmICh2YWx1ZSA9PT0gbnVsbCB8fCB2YWx1ZSA9PT0gJycpIHJldHVybiBudWxsO1xuICAgIGNvbnN0IGlkID0gU3RyaW5nKHZhbHVlKS50b0xvd2VyQ2FzZSgpO1xuICAgIGlmICghVVVJRF9SRS50ZXN0KGlkKSkgdGhyb3cgaW52YWxpZChmaWVsZCwgJ05vdCBhbiBpZC4nKTtcbiAgICBpZiAoc2VsZiAmJiBpZCA9PT0gc2VsZikgdGhyb3cgaW52YWxpZChmaWVsZCwgJ0EgcGFnZSBjYW5ub3QgYmUgaXRzIG93biBwYXJlbnQuJyk7XG4gICAgY29uc3QgciA9IHRoaXMucmVjb3Jkcy5nZXQoaWQpO1xuICAgIGlmICghciB8fCByLmtpbmQgIT09IGtpbmQpIHRocm93IGludmFsaWQoZmllbGQsIGBObyBzdWNoICR7a2luZH0uYCk7XG4gICAgcmV0dXJuIGlkO1xuICB9XG5cbiAgLyoqIFBVVCBvZiBhIGxheW91dCwgdGVtcGxhdGUgb3IgcGFnZSAoY29udHJhY3QgdjIpLiBSZXR1cm5zIHRoZSByZWNvcmQgYW5kIHdoZXRoZXIgaXQgd2FzIGNyZWF0ZWQuICovXG4gIHB1dChraW5kOiBFeGNsdWRlPEtpbmQsICdzaXRlJz4sIHJhd0lkOiBzdHJpbmcsIGJvZHk6IGFueSwgaWZNYXRjaDogbnVtYmVyIHwgbnVsbCk6IHsgcmVjOiBSZWM7IGNyZWF0ZWQ6IGJvb2xlYW4gfSB7XG4gICAgY29uc3QgaWQgPSByYXdJZC50b0xvd2VyQ2FzZSgpO1xuICAgIGlmICghVVVJRF9SRS50ZXN0KGlkKSkgdGhyb3cgaW52YWxpZCgnaWQnLCAnVGhlIGlkIG11c3QgYmUgYSBVVUlEIHRoZSBlZGl0b3IgZ2VuZXJhdGVzLicpO1xuICAgIGNvbnN0IGN1ciA9IHRoaXMucmVjb3Jkcy5nZXQoaWQpO1xuICAgIGlmIChjdXIgJiYgY3VyLmtpbmQgIT09IGtpbmQpIHRocm93IGludmFsaWQoJ2lkJywgJ1RoaXMgaWQgYmVsb25ncyB0byBhbm90aGVyIGtpbmQgb2YgcmVjb3JkLicpO1xuICAgIHRoaXMuY2hlY2soY3VyLCBpZk1hdGNoKTtcbiAgICBpZiAoIWN1ciAmJiBpZk1hdGNoICE9IG51bGwpIHRocm93IG5ldyBTdG9yZUVycm9yKDQxMiwgJ0dvbmUuJyk7XG4gICAgY29uc3QgbmFtZSA9IFN0cmluZyhib2R5Py5uYW1lID8/ICcnKS50cmltKCk7XG4gICAgaWYgKCFuYW1lKSB0aHJvdyBpbnZhbGlkKCduYW1lJywgJ1RoZSBuYW1lIGlzIHJlcXVpcmVkLicpO1xuICAgIGlmIChuYW1lLmxlbmd0aCA+IDIwMCkgdGhyb3cgaW52YWxpZCgnbmFtZScsICdBdCBtb3N0IDIwMCBjaGFyYWN0ZXJzLicpO1xuICAgIGNvbnN0IHQgPSBub3coKTtcbiAgICBjb25zdCByZWM6IFJlYyA9IGN1ciA/IHsgLi4uY3VyIH0gOiB7IGtpbmQsIGlkLCBuYW1lLCB2ZXJzaW9uOiAwLCBjcmVhdGVkX2F0OiB0LCB1cGRhdGVkX2F0OiB0LCBkYXRhOiBudWxsIH07XG4gICAgcmVjLm5hbWUgPSBuYW1lO1xuICAgIGlmIChib2R5LmRhdGEgIT09IHVuZGVmaW5lZCAmJiBib2R5LmRhdGEgIT09IG51bGwpIHJlYy5kYXRhID0gYm9keS5kYXRhO1xuICAgIGlmIChraW5kID09PSAndGVtcGxhdGUnKSB7XG4gICAgICBpZiAoYm9keS5maWVsZHMgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICBpZiAoIUFycmF5LmlzQXJyYXkoYm9keS5maWVsZHMpKSB0aHJvdyBpbnZhbGlkKCdmaWVsZHMnLCAnQSBsaXN0IG9mIGZpZWxkcy4nKTtcbiAgICAgICAgcmVjLmZpZWxkcyA9IGJvZHkuZmllbGRzO1xuICAgICAgfSBlbHNlIHJlYy5maWVsZHMgPSByZWMuZmllbGRzIHx8IFtdO1xuICAgIH1cbiAgICBpZiAoa2luZCA9PT0gJ3BhZ2UnKSB7XG4gICAgICBjb25zdCBsYXlvdXQgPSB0aGlzLnJlZignbGF5b3V0X2lkJywgYm9keS5sYXlvdXRfaWQsICdsYXlvdXQnKTtcbiAgICAgIGNvbnN0IHRlbXBsYXRlID0gdGhpcy5yZWYoJ3RlbXBsYXRlX2lkJywgYm9keS50ZW1wbGF0ZV9pZCwgJ3RlbXBsYXRlJyk7XG4gICAgICBjb25zdCBwYXJlbnQgPSB0aGlzLnJlZigncGFyZW50X2lkJywgYm9keS5wYXJlbnRfaWQsICdwYWdlJywgaWQpO1xuICAgICAgY29uc3QgZGF0YU9mID0gdGhpcy5yZWYoJ2RhdGFfb2YnLCBib2R5LmRhdGFfb2YsICdwYWdlJywgaWQpO1xuICAgICAgaWYgKGRhdGFPZiAhPT0gdW5kZWZpbmVkKSByZWMuZGF0YV9vZiA9IGRhdGFPZjtcbiAgICAgIHJlYy5kYXRhX29mID8/PSBudWxsO1xuICAgICAgaWYgKGxheW91dCAhPT0gdW5kZWZpbmVkKSByZWMubGF5b3V0X2lkID0gbGF5b3V0O1xuICAgICAgaWYgKHRlbXBsYXRlICE9PSB1bmRlZmluZWQpIHJlYy50ZW1wbGF0ZV9pZCA9IHRlbXBsYXRlO1xuICAgICAgaWYgKHBhcmVudCAhPT0gdW5kZWZpbmVkKSByZWMucGFyZW50X2lkID0gcGFyZW50O1xuICAgICAgcmVjLmxheW91dF9pZCA/Pz0gbnVsbDtcbiAgICAgIHJlYy50ZW1wbGF0ZV9pZCA/Pz0gbnVsbDtcbiAgICAgIHJlYy5wYXJlbnRfaWQgPz89IG51bGw7XG4gICAgICBpZiAoYm9keS5wb3NpdGlvbiAhPT0gdW5kZWZpbmVkKSByZWMucG9zaXRpb24gPSBNYXRoLnRydW5jKE51bWJlcihib2R5LnBvc2l0aW9uKSB8fCAwKTtcbiAgICAgIHJlYy5wb3NpdGlvbiA/Pz0gMDtcbiAgICAgIGlmIChib2R5LnNsdWcgIT09IHVuZGVmaW5lZCkge1xuICAgICAgICBjb25zdCBzID0gbm9ybWFsaXplU2x1Zyhib2R5LnNsdWcpO1xuICAgICAgICBpZiAoWy4uLnRoaXMucmVjb3Jkcy52YWx1ZXMoKV0uc29tZSgocikgPT4gci5raW5kID09PSAncGFnZScgJiYgci5pZCAhPT0gaWQgJiYgci5zbHVnID09PSBzKSkge1xuICAgICAgICAgIHRocm93IGludmFsaWQoJ3NsdWcnLCBgQW5vdGhlciBwYWdlIGFscmVhZHkgaGFzIHRoZSBzbHVnICR7c30uYCk7XG4gICAgICAgIH1cbiAgICAgICAgcmVjLnNsdWcgPSBzO1xuICAgICAgfSBlbHNlIGlmICghcmVjLnNsdWcpIHJlYy5zbHVnID0gdGhpcy5mcmVlU2x1Zyhub3JtYWxpemVTbHVnKG5hbWUpID09PSAnLycgPyAnL3BhZ2UnIDogbm9ybWFsaXplU2x1ZyhuYW1lKSwgaWQpO1xuICAgICAgcmVjLnZhbHVlcyA9IHsgLi4uKHJlYy52YWx1ZXMgfHwge30pIH07XG4gICAgICBpZiAoYm9keS52YWx1ZXMgJiYgdHlwZW9mIGJvZHkudmFsdWVzID09PSAnb2JqZWN0Jykge1xuICAgICAgICBPYmplY3QuZW50cmllcyhib2R5LnZhbHVlcyBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikuZm9yRWFjaCgoW2ssIHZdKSA9PiB7XG4gICAgICAgICAgaWYgKHYgPT09IG51bGwpIGRlbGV0ZSByZWMudmFsdWVzIVtrXTtcbiAgICAgICAgICBlbHNlIHJlYy52YWx1ZXMhW2tdID0gdjtcbiAgICAgICAgfSk7XG4gICAgICB9XG4gICAgICByZWMuc3RhdHVzID8/PSAnZHJhZnQnO1xuICAgICAgcmVjLnB1Ymxpc2hlZF9hdCA/Pz0gbnVsbDtcbiAgICB9XG4gICAgdGhpcy5idW1wKHJlYyk7XG4gICAgdGhpcy5yZWNvcmRzLnNldChpZCwgcmVjKTtcbiAgICB0aGlzLmNoYW5nZWQoKTtcbiAgICByZXR1cm4geyByZWMsIGNyZWF0ZWQ6ICFjdXIgfTtcbiAgfVxuXG4gIHB1dFNpdGUoYm9keTogYW55LCBpZk1hdGNoOiBudW1iZXIgfCBudWxsKTogUmVjIHtcbiAgICBjb25zdCBzaXRlID0gdGhpcy5yZWNvcmRzLmdldChTSVRFX0lEKSE7XG4gICAgdGhpcy5jaGVjayhzaXRlLCBpZk1hdGNoKTtcbiAgICBpZiAoYm9keT8ubmFtZSAhPT0gdW5kZWZpbmVkKSBzaXRlLm5hbWUgPSBTdHJpbmcoYm9keS5uYW1lKS5zbGljZSgwLCAyMDApO1xuICAgIGlmIChib2R5Py5zZXR0aW5ncyAmJiB0eXBlb2YgYm9keS5zZXR0aW5ncyA9PT0gJ29iamVjdCcpIHNpdGUuc2V0dGluZ3MgPSBib2R5LnNldHRpbmdzO1xuICAgIGlmIChib2R5Py5kYXRhKSBzaXRlLmRhdGEgPSBib2R5LmRhdGE7XG4gICAgdGhpcy5idW1wKHNpdGUpO1xuICAgIHRoaXMuY2hhbmdlZCgpO1xuICAgIHJldHVybiBzaXRlO1xuICB9XG5cbiAgZGVsZXRlKGtpbmQ6IEV4Y2x1ZGU8S2luZCwgJ3NpdGUnPiwgaWQ6IHN0cmluZywgaWZNYXRjaDogbnVtYmVyIHwgbnVsbCk6IHZvaWQge1xuICAgIGNvbnN0IHJlYyA9IHRoaXMuZ2V0KGtpbmQsIGlkKTtcbiAgICB0aGlzLmNoZWNrKHJlYywgaWZNYXRjaCk7XG4gICAgaWYgKGtpbmQgPT09ICd0ZW1wbGF0ZScgJiYgWy4uLnRoaXMucmVjb3Jkcy52YWx1ZXMoKV0uc29tZSgocikgPT4gci50ZW1wbGF0ZV9pZCA9PT0gcmVjLmlkKSkge1xuICAgICAgdGhyb3cgbmV3IFN0b3JlRXJyb3IoNDA5LCAnUGFnZXMgc3RpbGwgdXNlIHRoaXMgdGVtcGxhdGUuJyk7XG4gICAgfVxuICAgIHRoaXMucmVjb3Jkcy5kZWxldGUocmVjLmlkKTtcbiAgICAvLyBBIHBhZ2UncyBkYXRhIHJlY29yZHMgZ28gd2l0aCBpdCAoZ3JhcGVzanMtc3RvcmFnZSAxLngpLlxuICAgIGZvciAoY29uc3QgciBvZiBbLi4udGhpcy5yZWNvcmRzLnZhbHVlcygpXSkge1xuICAgICAgaWYgKHIuZGF0YV9vZiA9PT0gcmVjLmlkKSB7XG4gICAgICAgIHRoaXMucmVjb3Jkcy5kZWxldGUoci5pZCk7XG4gICAgICAgIHRoaXMucmV2aXNpb25zLmRlbGV0ZShyLmlkKTtcbiAgICAgICAgdGhpcy5kaXJ0eVJldmlzaW9ucy5hZGQoci5pZCk7XG4gICAgICB9XG4gICAgfVxuICAgIGZvciAoY29uc3QgciBvZiB0aGlzLnJlY29yZHMudmFsdWVzKCkpIHtcbiAgICAgIGlmIChyLmxheW91dF9pZCA9PT0gcmVjLmlkKSByLmxheW91dF9pZCA9IG51bGw7XG4gICAgICBpZiAoci5wYXJlbnRfaWQgPT09IHJlYy5pZCkgci5wYXJlbnRfaWQgPSBudWxsO1xuICAgIH1cbiAgICB0aGlzLnJldmlzaW9ucy5kZWxldGUocmVjLmlkKTtcbiAgICB0aGlzLmRpcnR5UmV2aXNpb25zLmFkZChyZWMuaWQpO1xuICAgIHRoaXMuY2hhbmdlZCgpO1xuICB9XG5cbiAgLyoqIE1ha2VzIGEgcmVjb3JkIGxpdmU6IGl0cyBtYXJrdXAgKGEgcGFnZSwgbGF5b3V0LCB0ZW1wbGF0ZSksIHRoZSBzaXRlJ3MgQ1NTLCBhbiBlbnRyeSdzIHZhbHVlcy4gKi9cbiAgcHVibGlzaChraW5kOiBLaW5kLCBpZDogc3RyaW5nLCBib2R5OiBhbnksIGlmTWF0Y2g6IG51bWJlciB8IG51bGwsIGJ5ID0gJ3N0dWRpbycpOiB7IHJlYzogUmVjOyByZXZpc2lvbjogbnVtYmVyOyB3YXJuaW5nczogc3RyaW5nW10gfSB7XG4gICAgY29uc3QgcmVjID0gdGhpcy5nZXQoa2luZCwgaWQpO1xuICAgIHRoaXMuY2hlY2socmVjLCBpZk1hdGNoKTtcbiAgICBpZiAoYm9keT8uZGF0YSkgcmVjLmRhdGEgPSBib2R5LmRhdGE7XG4gICAgY29uc3Qgd2FybmluZ3M6IHN0cmluZ1tdID0gW107XG4gICAgY29uc3QgZW50cnkgPSBraW5kID09PSAncGFnZScgJiYgISFyZWMudGVtcGxhdGVfaWQ7XG4gICAgbGV0IHJldmlzaW9uID0gMDtcbiAgICBpZiAoZW50cnkpIHtcbiAgICAgIHJlYy5saXZlX3ZhbHVlcyA9IHsgLi4uKHJlYy52YWx1ZXMgfHwge30pIH07XG4gICAgfSBlbHNlIHtcbiAgICAgIGlmIChraW5kICE9PSAnc2l0ZScgJiYgdHlwZW9mIGJvZHk/Lmh0bWwgIT09ICdzdHJpbmcnKSB0aHJvdyBpbnZhbGlkKCdodG1sJywgJ1NlbmQgdGhlIEhUTUwuJyk7XG4gICAgICBjb25zdCBodG1sID0ga2luZCA9PT0gJ3NpdGUnID8gdW5kZWZpbmVkIDogU3RyaW5nKGJvZHkuaHRtbCk7XG4gICAgICBjb25zdCBjc3MgPSBTdHJpbmcoYm9keT8uY3NzID8/ICcnKTtcbiAgICAgIGlmIChraW5kID09PSAnbGF5b3V0JyAmJiAhLzwocGFnZS1zbG90fGx1bmEtc2xvdClcXGJ8ZGF0YS0ocGFnZXxsdW5hKS1zbG90Ly50ZXN0KGh0bWwhKSkgdGhyb3cgaW52YWxpZCgnaHRtbCcsICdBIGxheW91dCBuZWVkcyBhIDxwYWdlLXNsb3Q+IHdoZXJlIHRoZSBwYWdlIGdvZXMuJyk7XG4gICAgICBpZiAoa2luZCA9PT0gJ3RlbXBsYXRlJykge1xuICAgICAgICBmb3IgKGNvbnN0IGYgb2YgKHJlYy5maWVsZHMgfHwgW10pIGFzIEFycmF5PHsgbmFtZT86IHN0cmluZyB9Pikge1xuICAgICAgICAgIGlmIChmPy5uYW1lICYmICFuZXcgUmVnRXhwKGBkYXRhLWZpZWxkPVtcIiddJHtmLm5hbWV9W1wiJ118XFxcXHtcXFxce1xcXFxzKiR7Zi5uYW1lfVxcXFxzKlxcXFx9XFxcXH1gKS50ZXN0KGh0bWwhKSkge1xuICAgICAgICAgICAgd2FybmluZ3MucHVzaChgVGhlIGZpZWxkICR7Zi5uYW1lfSBoYXMgbm8gZWxlbWVudCBpbiB0aGUgdGVtcGxhdGUuYCk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG4gICAgICByZWMucHVibGlzaGVkID0ga2luZCA9PT0gJ3NpdGUnID8geyBjc3MgfSA6IHsgaHRtbCwgY3NzIH07XG4gICAgICBjb25zdCBsaXN0ID0gdGhpcy5yZXZpc2lvbnMuZ2V0KHJlYy5pZCkgfHwgW107XG4gICAgICByZXZpc2lvbiA9IChsaXN0WzBdPy5yZXZpc2lvbiB8fCAwKSArIDE7XG4gICAgICBsaXN0LnVuc2hpZnQoeyByZXZpc2lvbiwgY3JlYXRlZF9hdDogbm93KCksIGNyZWF0ZWRfYnk6IGJ5LCAuLi4oaHRtbCAhPT0gdW5kZWZpbmVkID8geyBodG1sIH0gOiB7fSksIGNzcywgZGF0YTogcmVjLmRhdGEgfSk7XG4gICAgICB0aGlzLnJldmlzaW9ucy5zZXQocmVjLmlkLCBsaXN0LnNsaWNlKDAsIEtFRVBfUkVWSVNJT05TKSk7XG4gICAgICB0aGlzLmRpcnR5UmV2aXNpb25zLmFkZChyZWMuaWQpO1xuICAgIH1cbiAgICBpZiAoa2luZCA9PT0gJ3BhZ2UnKSB7XG4gICAgICByZWMuc3RhdHVzID0gJ3B1Ymxpc2hlZCc7XG4gICAgICByZWMucHVibGlzaGVkX2F0ID0gbm93KCk7XG4gICAgfVxuICAgIHRoaXMuYnVtcChyZWMpO1xuICAgIHRoaXMuY2hhbmdlZCgpO1xuICAgIHJldHVybiB7IHJlYywgcmV2aXNpb24sIHdhcm5pbmdzIH07XG4gIH1cblxuICB1bnB1Ymxpc2goaWQ6IHN0cmluZywgaWZNYXRjaDogbnVtYmVyIHwgbnVsbCk6IFJlYyB7XG4gICAgY29uc3QgcmVjID0gdGhpcy5nZXQoJ3BhZ2UnLCBpZCk7XG4gICAgdGhpcy5jaGVjayhyZWMsIGlmTWF0Y2gpO1xuICAgIHJlYy5zdGF0dXMgPSAnZHJhZnQnO1xuICAgIHRoaXMuYnVtcChyZWMpO1xuICAgIHRoaXMuY2hhbmdlZCgpO1xuICAgIHJldHVybiByZWM7XG4gIH1cblxuICByZXZpc2lvbkxpc3Qoa2luZDogS2luZCwgaWQ6IHN0cmluZyk6IEFycmF5PHsgcmV2aXNpb246IG51bWJlcjsgY3JlYXRlZF9hdDogc3RyaW5nOyBjcmVhdGVkX2J5OiBzdHJpbmc7IGxpdmU6IGJvb2xlYW4gfT4ge1xuICAgIGNvbnN0IHJlYyA9IHRoaXMuZ2V0KGtpbmQsIGlkKTtcbiAgICByZXR1cm4gKHRoaXMucmV2aXNpb25zLmdldChyZWMuaWQpIHx8IFtdKS5tYXAoKHIsIGkpID0+ICh7IHJldmlzaW9uOiByLnJldmlzaW9uLCBjcmVhdGVkX2F0OiByLmNyZWF0ZWRfYXQsIGNyZWF0ZWRfYnk6IHIuY3JlYXRlZF9ieSwgbGl2ZTogaSA9PT0gMCB9KSk7XG4gIH1cblxuICByZXN0b3JlKGtpbmQ6IEV4Y2x1ZGU8S2luZCwgJ3NpdGUnPiwgaWQ6IHN0cmluZywgcmV2aXNpb246IG51bWJlciwgaWZNYXRjaDogbnVtYmVyIHwgbnVsbCk6IFJlYyB7XG4gICAgY29uc3QgcmVjID0gdGhpcy5nZXQoa2luZCwgaWQpO1xuICAgIHRoaXMuY2hlY2socmVjLCBpZk1hdGNoKTtcbiAgICBjb25zdCByID0gKHRoaXMucmV2aXNpb25zLmdldChyZWMuaWQpIHx8IFtdKS5maW5kKCh4KSA9PiB4LnJldmlzaW9uID09PSByZXZpc2lvbik7XG4gICAgaWYgKCFyKSB0aHJvdyBuZXcgU3RvcmVFcnJvcig0MDQsICdObyBzdWNoIHJldmlzaW9uLicpO1xuICAgIHJlYy5kYXRhID0gci5kYXRhO1xuICAgIHRoaXMuYnVtcChyZWMpO1xuICAgIHRoaXMuY2hhbmdlZCgpO1xuICAgIHJldHVybiByZWM7XG4gIH1cblxuICAvKiAtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tIGNvbnRlbnQgQVBJIChncmFwZXNqcy1zdG9yYWdlKSAtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tICovXG5cbiAgLyoqIFNhdmVzIGEgdGVtcGxhdGUncyBmaWVsZHMgKG5vIG5ldyB2ZXJzaW9uOiBncmFwZXNqcy1wYWdlcyBrZWVwcyBpdHMgSWYtTWF0Y2gpLiAqL1xuICBwdXRUZW1wbGF0ZUZpZWxkcyhyYXdJZDogc3RyaW5nLCBib2R5OiBhbnkpOiB7IHJlYzogUmVjOyBjcmVhdGVkOiBib29sZWFuIH0ge1xuICAgIGNvbnN0IGlkID0gcmF3SWQudG9Mb3dlckNhc2UoKTtcbiAgICBjb25zdCBjdXIgPSB0aGlzLnJlY29yZHMuZ2V0KGlkKTtcbiAgICBpZiAoIUFycmF5LmlzQXJyYXkoYm9keT8uZmllbGRzKSkgdGhyb3cgaW52YWxpZCgnZmllbGRzJywgJ0EgbGlzdCBvZiBmaWVsZHMuJyk7XG4gICAgaWYgKCFjdXIpIHtcbiAgICAgIGNvbnN0IHsgcmVjIH0gPSB0aGlzLnB1dCgndGVtcGxhdGUnLCBpZCwgeyBuYW1lOiBib2R5Lm5hbWUsIGZpZWxkczogYm9keS5maWVsZHMsIGRhdGE6IGJvZHkuZGF0YSB9LCBudWxsKTtcbiAgICAgIHJldHVybiB7IHJlYywgY3JlYXRlZDogdHJ1ZSB9O1xuICAgIH1cbiAgICBpZiAoY3VyLmtpbmQgIT09ICd0ZW1wbGF0ZScpIHRocm93IG5ldyBTdG9yZUVycm9yKDQwNCwgJ05vdCBmb3VuZC4nKTtcbiAgICBjdXIuZmllbGRzID0gYm9keS5maWVsZHM7XG4gICAgaWYgKGJvZHkubmFtZSkgY3VyLm5hbWUgPSBTdHJpbmcoYm9keS5uYW1lKS50cmltKCkgfHwgY3VyLm5hbWU7XG4gICAgaWYgKGJvZHkuZGF0YSkge1xuICAgICAgY3VyLmRhdGEgPSBib2R5LmRhdGE7XG4gICAgICB0aGlzLmJ1bXAoY3VyKTtcbiAgICB9XG4gICAgdGhpcy5jaGFuZ2VkKCk7XG4gICAgcmV0dXJuIHsgcmVjOiBjdXIsIGNyZWF0ZWQ6IGZhbHNlIH07XG4gIH1cblxuICBlbnRyaWVzKHRlbXBsYXRlPzogc3RyaW5nKTogUmVjW10ge1xuICAgIHJldHVybiBbLi4udGhpcy5yZWNvcmRzLnZhbHVlcygpXS5maWx0ZXIoKHIpID0+IHIua2luZCA9PT0gJ3BhZ2UnICYmIHIudGVtcGxhdGVfaWQgJiYgKCF0ZW1wbGF0ZSB8fCByLnRlbXBsYXRlX2lkID09PSB0ZW1wbGF0ZSkpO1xuICB9XG5cbiAgcHV0RW50cnkocmF3SWQ6IHN0cmluZywgYm9keTogYW55LCBpZk1hdGNoOiBudW1iZXIgfCBudWxsKTogeyByZWM6IFJlYzsgY3JlYXRlZDogYm9vbGVhbiB9IHtcbiAgICBjb25zdCBpZCA9IHJhd0lkLnRvTG93ZXJDYXNlKCk7XG4gICAgY29uc3QgY3VyID0gdGhpcy5yZWNvcmRzLmdldChpZCk7XG4gICAgaWYgKGN1ciAmJiAhKGN1ci5raW5kID09PSAncGFnZScgJiYgY3VyLnRlbXBsYXRlX2lkKSkgdGhyb3cgaW52YWxpZCgnaWQnLCAnTm90IGFuIGVudHJ5LicpO1xuICAgIGNvbnN0IHZhbHVlczogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gPSB7fTtcbiAgICBpZiAoYm9keT8udmFsdWVzICYmIHR5cGVvZiBib2R5LnZhbHVlcyA9PT0gJ29iamVjdCcpIHtcbiAgICAgIE9iamVjdC5lbnRyaWVzKGJvZHkudmFsdWVzIGFzIFJlY29yZDxzdHJpbmcsIHVua25vd24+KS5mb3JFYWNoKChbaywgdl0pID0+ICh2YWx1ZXNbYGZpZWxkLiR7a31gXSA9IHYpKTtcbiAgICB9XG4gICAgcmV0dXJuIHRoaXMucHV0KCdwYWdlJywgaWQsIHtcbiAgICAgIG5hbWU6IGJvZHk/Lm5hbWUsXG4gICAgICAuLi4oYm9keT8uc2x1ZyAhPT0gdW5kZWZpbmVkID8geyBzbHVnOiBib2R5LnNsdWcgfSA6IHt9KSxcbiAgICAgIHRlbXBsYXRlX2lkOiBib2R5Py50ZW1wbGF0ZV9pZCA/PyBjdXI/LnRlbXBsYXRlX2lkLFxuICAgICAgdmFsdWVzLFxuICAgIH0sIGlmTWF0Y2gpO1xuICB9XG5cbiAgLyoqXG4gICAqIFJlcGxhY2VzIHRoZSBkZXNpZ25zIHdpdGggYW4gYXJjaGl2ZSdzIChhIFwicHVsbFwiIG9mIGFub3RoZXIgc2l0ZSBpbnRvXG4gICAqIHRoaXMgZm9sZGVyKS4gRW50cmllcyBzdGF5LiBWZXJzaW9ucyBtb3ZlIG9uLCBzbyBvcGVuIGVkaXRvcnMgcmVsb2FkLlxuICAgKi9cbiAgcmVwbGFjZUFsbChhcmM6IHsgcmVjb3JkczogQXJjaGl2ZVJlY29yZFtdIH0pOiBudW1iZXIge1xuICAgIGNvbnN0IG9sZCA9IHRoaXMucmVjb3JkcztcbiAgICBjb25zdCB0ID0gbm93KCk7XG4gICAgZm9yIChjb25zdCBbaWQsIHJdIG9mIFsuLi5vbGRdKSBpZiAoIShyLmtpbmQgPT09ICdwYWdlJyAmJiByLnRlbXBsYXRlX2lkKSkgb2xkLmRlbGV0ZShpZCk7XG4gICAgZm9yIChjb25zdCBhIG9mIGFyYy5yZWNvcmRzKSB7XG4gICAgICBjb25zdCByZWM6IFJlYyA9IHsga2luZDogYS5raW5kLCBpZDogYS5raW5kID09PSAnc2l0ZScgPyBTSVRFX0lEIDogYS5pZC50b0xvd2VyQ2FzZSgpLCBuYW1lOiBhLm5hbWUsIHZlcnNpb246IDEsIGNyZWF0ZWRfYXQ6IHQsIHVwZGF0ZWRfYXQ6IHQsIGRhdGE6IGEuZGF0YSA/PyBudWxsIH07XG4gICAgICBpZiAoYS5raW5kID09PSAncGFnZScpIHtcbiAgICAgICAgcmVjLnNsdWcgPSBhLnNsdWcgPyBub3JtYWxpemVTbHVnKGEuc2x1ZykgOiBub3JtYWxpemVTbHVnKGEubmFtZSk7XG4gICAgICAgIHJlYy5wYXJlbnRfaWQgPSBhLnBhcmVudElkID8/IG51bGw7XG4gICAgICAgIHJlYy5sYXlvdXRfaWQgPSBhLmxheW91dElkID8/IG51bGw7XG4gICAgICAgIHJlYy50ZW1wbGF0ZV9pZCA9IG51bGw7XG4gICAgICAgIHJlYy5wb3NpdGlvbiA9IGEucG9zaXRpb24gPz8gMDtcbiAgICAgICAgcmVjLnZhbHVlcyA9IGEudmFsdWVzIHx8IHt9O1xuICAgICAgICByZWMuc3RhdHVzID0gYS5odG1sICE9IG51bGwgPyAncHVibGlzaGVkJyA6ICdkcmFmdCc7XG4gICAgICAgIHJlYy5wdWJsaXNoZWRfYXQgPSBhLmh0bWwgIT0gbnVsbCA/IHQgOiBudWxsO1xuICAgICAgfVxuICAgICAgaWYgKGEua2luZCA9PT0gJ3RlbXBsYXRlJykgcmVjLmZpZWxkcyA9IGEuZmllbGRzIHx8IFtdO1xuICAgICAgaWYgKGEua2luZCA9PT0gJ3NpdGUnKSByZWMuc2V0dGluZ3MgPSBhLnZhbHVlcyB8fCB7fTtcbiAgICAgIGlmIChhLmh0bWwgIT0gbnVsbCB8fCBhLmNzcyAhPSBudWxsKSByZWMucHVibGlzaGVkID0geyAuLi4oYS5raW5kID09PSAnc2l0ZScgPyB7fSA6IHsgaHRtbDogYS5odG1sID8/ICcnIH0pLCBjc3M6IGEuY3NzID8/ICcnIH07XG4gICAgICBvbGQuc2V0KHJlYy5pZCwgcmVjKTtcbiAgICB9XG4gICAgaWYgKCFvbGQuaGFzKFNJVEVfSUQpKSBvbGQuc2V0KFNJVEVfSUQsIHsga2luZDogJ3NpdGUnLCBpZDogU0lURV9JRCwgbmFtZTogcGF0aC5iYXNlbmFtZShwYXRoLnJlc29sdmUodGhpcy5kaXIpKSwgdmVyc2lvbjogMSwgY3JlYXRlZF9hdDogdCwgdXBkYXRlZF9hdDogdCwgZGF0YTogbnVsbCwgc2V0dGluZ3M6IHt9IH0pO1xuICAgIC8vIFZlcnNpb25zIGFib3ZlIGFueXRoaW5nIGFuIG9wZW4gZWRpdG9yIGhhcyBzZWVuLlxuICAgIGNvbnN0IHRvcCA9IE1hdGgubWF4KDAsIC4uLlsuLi5vbGQudmFsdWVzKCldLm1hcCgocikgPT4gci52ZXJzaW9uKSk7XG4gICAgZm9yIChjb25zdCByIG9mIG9sZC52YWx1ZXMoKSkgaWYgKCEoci5raW5kID09PSAncGFnZScgJiYgci50ZW1wbGF0ZV9pZCkpIHIudmVyc2lvbiA9IHRvcCArIDE7XG4gICAgdGhpcy5jaGFuZ2VkKCk7XG4gICAgcmV0dXJuIGFyYy5yZWNvcmRzLmxlbmd0aDtcbiAgfVxuXG4gIG5ld0lkKCk6IHN0cmluZyB7XG4gICAgcmV0dXJuIHJhbmRvbVVVSUQoKTtcbiAgfVxufVxuXG4vKiogQW4gZW50cnkgYXMgdGhlIGNvbnRlbnQgQVBJIHNob3dzIGl0IChwbGFpbiB2YWx1ZSBrZXlzKS4gKi9cbmV4cG9ydCBmdW5jdGlvbiBlbnRyeUpTT04ocjogUmVjLCBsaXZlID0gZmFsc2UpIHtcbiAgY29uc3Qgc3JjID0gKGxpdmUgPyByLmxpdmVfdmFsdWVzIDogci52YWx1ZXMpIHx8IHt9O1xuICBjb25zdCB2YWx1ZXM6IFJlY29yZDxzdHJpbmcsIHVua25vd24+ID0ge307XG4gIE9iamVjdC5lbnRyaWVzKHNyYykuZm9yRWFjaCgoW2ssIHZdKSA9PiB7XG4gICAgaWYgKGsuc3RhcnRzV2l0aCgnZmllbGQuJykpIHZhbHVlc1trLnNsaWNlKDYpXSA9IHY7XG4gIH0pO1xuICByZXR1cm4geyBpZDogci5pZCwgdGVtcGxhdGVfaWQ6IHIudGVtcGxhdGVfaWQsIG5hbWU6IHIubmFtZSwgc2x1Zzogci5zbHVnLCBzdGF0dXM6IHIuc3RhdHVzLCB2YWx1ZXMsIHZlcnNpb246IHIudmVyc2lvbiwgdXBkYXRlZF9hdDogci51cGRhdGVkX2F0LCBwdWJsaXNoZWRfYXQ6IHIucHVibGlzaGVkX2F0ID8/IG51bGwgfTtcbn1cbiIsICJjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZGlybmFtZSA9IFwiL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXJcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfZmlsZW5hbWUgPSBcIi9zZXNzaW9ucy9yY3ctMDEzZXJzdnl1NHpkN2x3ZndlZnM1OGdiL21udC9sdW5hLXN0dWRpby9zcmMvc2VydmVyL21jcFBvcnQudHNcIjtjb25zdCBfX3ZpdGVfaW5qZWN0ZWRfb3JpZ2luYWxfaW1wb3J0X21ldGFfdXJsID0gXCJmaWxlOi8vL3Nlc3Npb25zL3Jjdy0wMTNlcnN2eXU0emQ3bHdmd2VmczU4Z2IvbW50L2x1bmEtc3R1ZGlvL3NyYy9zZXJ2ZXIvbWNwUG9ydC50c1wiOy8qKlxuICogQ2xhdWRlJ3MgTUNQIHBvcnQgb2YgYSBzaXRlIGZvbGRlciwgc28gdGhhdCBzZXZlcmFsIHByb2plY3RzIChlYWNoIHdpdGhcbiAqIGl0cyBvd24gQ2xhdWRlIGNoYXQpIHJ1biBzaWRlIGJ5IHNpZGUgd2l0aG91dCBjb25maWd1cmluZyBhbnl0aGluZzpcbiAqXG4gKiAtIGV2ZXJ5IHNpdGUgZm9sZGVyIGhhcyBpdHMgb3duIHBvcnQsIHdvcmtlZCBvdXQgZnJvbSBpdHMgcGF0aFxuICogICAoMjAwMDBcdTIwMTMyOTk5OSksIHRoZSBzYW1lIGluIGBsdW5hc3R1ZGlvIG1jcGAgYW5kIGBsdW5hc3R1ZGlvIHN0YXJ0YDtcbiAqIC0gdGhlIE1DUCBzZXJ2ZXIgdGFrZXMgdGhlIG5leHQgZnJlZSBwb3J0IHdoZW4gdGhhdCBvbmUgaXMgdGFrZW4gKGFcbiAqICAgc2Vjb25kIGNoYXQgb24gdGhlIHNhbWUgcHJvamVjdCwgYW5vdGhlciBwcm9ncmFtKSBhbmQgd3JpdGVzIHRoZSBwb3J0XG4gKiAgIGl0IGxpc3RlbnMgb24gdG8gYDxzaXRlPi8uc3R1ZGlvL21jcC5qc29uYDtcbiAqIC0gdGhlIHN0dWRpbyBoYW5kcyB0aGUgZWRpdG9yIHdoYXQgdGhhdCBmaWxlIHNheXMgKEdFVCAvc3R1ZGlvL2FwaS9tY3ApLFxuICogICBhbmQgdGhlIGVkaXRvciBmb2xsb3dzIGl0OiB0aGUgbmV3ZXN0IGNoYXQgb2YgYSBwcm9qZWN0IGdldHMgdGhlIGVkaXRvci5cbiAqXG4gKiBUaGUgZmlsZSBsaXN0cyBldmVyeSBydW5uaW5nIHNlcnZlciBvZiB0aGUgc2l0ZSAoYHtzZXJ2ZXJzOiBbLi4uXX1gLFxuICogb2xkZXN0IGZpcnN0KSwgc28gdGhlIHN0dWRpbyBjYW4gc2hvdyBhbGwgdGhlIG9wZW4gcG9ydHMuXG4gKi9cbmltcG9ydCB7IG1rZGlyU3luYywgcmVhZEZpbGVTeW5jLCBybVN5bmMsIHdyaXRlRmlsZVN5bmMgfSBmcm9tICdub2RlOmZzJztcbmltcG9ydCBwYXRoIGZyb20gJ25vZGU6cGF0aCc7XG5cbi8qKiBUaGUgcG9ydCB3aXRob3V0IGEgc2l0ZSBmb2xkZXIgKGFuZCBiZWZvcmUgMC41KS4gKi9cbmV4cG9ydCBjb25zdCBERUZBVUxUX01DUF9QT1JUID0gODc2NTtcbmV4cG9ydCBjb25zdCBTSVRFX1BPUlRfQkFTRSA9IDIwMDAwO1xuZXhwb3J0IGNvbnN0IFNJVEVfUE9SVF9TUEFOID0gMTAwMDA7XG5cbi8qKiBUaGUgTUNQIHBvcnQgb2YgYSBzaXRlIGZvbGRlcjogdGhlIHNhbWUgZm9yIHRoZSBzYW1lIGZvbGRlciwgZGlmZmVyZW50IGZvciBkaWZmZXJlbnQgb25lcy4gKi9cbmV4cG9ydCBmdW5jdGlvbiBzaXRlUG9ydChzaXRlOiBzdHJpbmcpOiBudW1iZXIge1xuICBsZXQga2V5ID0gcGF0aC5yZXNvbHZlKHNpdGUpLnJlcGxhY2UoL1tcXFxcL10rJC8sICcnKTtcbiAgaWYgKHByb2Nlc3MucGxhdGZvcm0gPT09ICd3aW4zMicpIGtleSA9IGtleS50b0xvd2VyQ2FzZSgpO1xuICBsZXQgaCA9IDB4ODExYzlkYzU7IC8vIEZOVi0xYVxuICBmb3IgKGNvbnN0IGNoIG9mIGtleSkge1xuICAgIGggXj0gY2guY29kZVBvaW50QXQoMCkhO1xuICAgIGggPSBNYXRoLmltdWwoaCwgMHgwMTAwMDE5MykgPj4+IDA7XG4gIH1cbiAgcmV0dXJuIFNJVEVfUE9SVF9CQVNFICsgKGggJSBTSVRFX1BPUlRfU1BBTik7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgTWNwUnVuIHtcbiAgcG9ydDogbnVtYmVyO1xuICB0b2tlbjogc3RyaW5nO1xuICBwaWQ6IG51bWJlcjtcbiAgLyoqIFdoZW4gaXQgc3RhcnRlZCBsaXN0ZW5pbmcsIG1zLiAqL1xuICBzdGFydGVkPzogbnVtYmVyO1xufVxuXG5leHBvcnQgY29uc3QgbWNwUnVuRmlsZSA9IChzaXRlOiBzdHJpbmcpOiBzdHJpbmcgPT4gcGF0aC5qb2luKHNpdGUsICcuc3R1ZGlvJywgJ21jcC5qc29uJyk7XG5cbmZ1bmN0aW9uIGFsaXZlKHBpZDogbnVtYmVyKTogYm9vbGVhbiB7XG4gIHRyeSB7XG4gICAgcHJvY2Vzcy5raWxsKHBpZCwgMCk7XG4gICAgcmV0dXJuIHRydWU7XG4gIH0gY2F0Y2ggKGUpIHtcbiAgICByZXR1cm4gKGUgYXMgTm9kZUpTLkVycm5vRXhjZXB0aW9uKS5jb2RlID09PSAnRVBFUk0nO1xuICB9XG59XG5cbmZ1bmN0aW9uIHZhbGlkKHI6IGFueSk6IHIgaXMgTWNwUnVuIHtcbiAgcmV0dXJuICEhciAmJiBOdW1iZXIuaXNJbnRlZ2VyKHIucG9ydCkgJiYgci5wb3J0ID4gMCAmJiBOdW1iZXIuaXNJbnRlZ2VyKHIucGlkKTtcbn1cblxuLyoqIEV2ZXJ5IGVudHJ5IG9mIHRoZSBmaWxlLCBkZWFkIG9yIGFsaXZlIChhbiBvbGRlciBmaWxlIGhlbGQgb25lIHNlcnZlcikuICovXG5mdW5jdGlvbiByZWFkRmlsZShzaXRlOiBzdHJpbmcpOiBNY3BSdW5bXSB7XG4gIHRyeSB7XG4gICAgY29uc3QgaiA9IEpTT04ucGFyc2UocmVhZEZpbGVTeW5jKG1jcFJ1bkZpbGUoc2l0ZSksICd1dGY4JykpO1xuICAgIGNvbnN0IGxpc3Q6IHVua25vd25bXSA9IEFycmF5LmlzQXJyYXkoaj8uc2VydmVycykgPyBqLnNlcnZlcnMgOiBbal07XG4gICAgcmV0dXJuIGxpc3QuZmlsdGVyKHZhbGlkKS5tYXAoKHIpID0+ICh7IHBvcnQ6IHIucG9ydCwgdG9rZW46IHR5cGVvZiByLnRva2VuID09PSAnc3RyaW5nJyA/IHIudG9rZW4gOiAnJywgcGlkOiByLnBpZCwgLi4uKHR5cGVvZiByLnN0YXJ0ZWQgPT09ICdudW1iZXInID8geyBzdGFydGVkOiByLnN0YXJ0ZWQgfSA6IHt9KSB9KSk7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBbXTtcbiAgfVxufVxuXG5mdW5jdGlvbiB3cml0ZUZpbGUoc2l0ZTogc3RyaW5nLCBydW5zOiBNY3BSdW5bXSk6IHZvaWQge1xuICBpZiAoIXJ1bnMubGVuZ3RoKSByZXR1cm4gdm9pZCBybVN5bmMobWNwUnVuRmlsZShzaXRlKSwgeyBmb3JjZTogdHJ1ZSB9KTtcbiAgbWtkaXJTeW5jKHBhdGguZGlybmFtZShtY3BSdW5GaWxlKHNpdGUpKSwgeyByZWN1cnNpdmU6IHRydWUgfSk7XG4gIHdyaXRlRmlsZVN5bmMobWNwUnVuRmlsZShzaXRlKSwgSlNPTi5zdHJpbmdpZnkoeyBzZXJ2ZXJzOiBydW5zIH0sIG51bGwsIDIpICsgJ1xcbicpO1xufVxuXG4vKiogVGhlIE1DUCBzZXJ2ZXJzIHJ1bm5pbmcgZm9yIHRoaXMgc2l0ZSBub3csIG9sZGVzdCBmaXJzdC4gKi9cbmV4cG9ydCBmdW5jdGlvbiByZWFkTWNwUnVucyhzaXRlOiBzdHJpbmcpOiBNY3BSdW5bXSB7XG4gIHJldHVybiByZWFkRmlsZShzaXRlKS5maWx0ZXIoKHIpID0+IGFsaXZlKHIucGlkKSk7XG59XG5cbi8qKiBUaGUgbmV3ZXN0IE1DUCBzZXJ2ZXIgcnVubmluZyBmb3IgdGhpcyBzaXRlICh0aGUgb25lIHRoZSBlZGl0b3IgdXNlcyksIG9yIG51bGwuICovXG5leHBvcnQgZnVuY3Rpb24gcmVhZE1jcFJ1bihzaXRlOiBzdHJpbmcpOiBNY3BSdW4gfCBudWxsIHtcbiAgY29uc3QgcnVucyA9IHJlYWRNY3BSdW5zKHNpdGUpO1xuICByZXR1cm4gcnVucy5sZW5ndGggPyBydW5zW3J1bnMubGVuZ3RoIC0gMV0gOiBudWxsO1xufVxuXG4vKiogQWRkcyB0aGlzIHNlcnZlciB0byB0aGUgc2l0ZSdzIGxpc3QgKGRyb3BwaW5nIHRoZSBvbmVzIHRoYXQgYXJlIGdvbmUpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHdyaXRlTWNwUnVuKHNpdGU6IHN0cmluZywgcnVuOiBNY3BSdW4pOiB2b2lkIHtcbiAgY29uc3QgcnVucyA9IHJlYWRGaWxlKHNpdGUpLmZpbHRlcigocikgPT4gci5waWQgIT09IHJ1bi5waWQgJiYgYWxpdmUoci5waWQpKTtcbiAgd3JpdGVGaWxlKHNpdGUsIFsuLi5ydW5zLCB7IHN0YXJ0ZWQ6IERhdGUubm93KCksIC4uLnJ1biB9XSk7XG59XG5cbi8qKiBUYWtlcyB0aGlzIHByb2Nlc3MncyBzZXJ2ZXIgb2ZmIHRoZSBsaXN0ICh0aGUgb3RoZXJzIHN0YXkpLiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNsZWFyTWNwUnVuKHNpdGU6IHN0cmluZywgcGlkOiBudW1iZXIgPSBwcm9jZXNzLnBpZCk6IHZvaWQge1xuICB0cnkge1xuICAgIGNvbnN0IGFsbCA9IHJlYWRGaWxlKHNpdGUpO1xuICAgIGlmICghYWxsLnNvbWUoKHIpID0+IHIucGlkID09PSBwaWQpKSByZXR1cm47XG4gICAgd3JpdGVGaWxlKHNpdGUsIGFsbC5maWx0ZXIoKHIpID0+IHIucGlkICE9PSBwaWQgJiYgYWxpdmUoci5waWQpKSk7XG4gIH0gY2F0Y2gge1xuICAgIC8qIG5vbmUgKi9cbiAgfVxufVxuIl0sCiAgIm1hcHBpbmdzIjogIjtBQUFvVixTQUFTLG9CQUFvQjs7O0FDQU4sT0FBT0EsV0FBVTtBQUU1WCxTQUFTLG1CQUFtQjs7O0FDSXJCLElBQU0sWUFBTixjQUF3QixNQUFNO0FBQUEsRUFDbkMsWUFDVyxRQUNULFNBQ1MsUUFDVDtBQUNBLFVBQU0sT0FBTztBQUpKO0FBRUE7QUFBQSxFQUdYO0FBQ0Y7QUFFTyxTQUFTLEtBQUssS0FBVSxRQUFnQixNQUFnQixVQUFrQyxDQUFDLEdBQVM7QUFDekcsTUFBSSxhQUFhO0FBQ2pCLE1BQUksVUFBVSxpQkFBaUIsVUFBVTtBQUN6QyxTQUFPLFFBQVEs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UyxJQUFJLEVBQUUsT0FBTyxLQUFLLEtBQUssSUFBSSxDQUFDO0FBQUEsSUFDekU7QUFBQSxFQUNGO0FBQ0Y7OztBRHRQQSxJQUFNLFNBQVMsQ0FBQyxNQUFnQixDQUFDLEtBQUssTUFBTSxNQUFNLE9BQU8sUUFBUSxLQUFLLENBQUMsS0FBSyxNQUFNLE1BQU0sRUFBRSxNQUFNLE9BQU8sQ0FBQyxFQUFFLElBQUk7QUFPOUcsSUFBTyxzQkFBUSxhQUFhLENBQUMsRUFBRSxRQUFRLE9BQU87QUFBQSxFQUM1QyxXQUFXO0FBQUEsRUFDWCxPQUFPLEVBQUUsUUFBUSxZQUFZLGFBQWEsS0FBSztBQUFBLEVBQy9DLFFBQVEsRUFBRSxNQUFNLE1BQU0sTUFBTSxZQUFZO0FBQUEsRUFDeEMsU0FDRSxZQUFZLFVBQ1IsQ0FBQyxhQUFhLEVBQUUsS0FBSyxRQUFRLElBQUksY0FBYyxRQUFRLFdBQVcsUUFBUSxJQUFJLGtCQUFrQixLQUFLLE9BQU8sUUFBUSxJQUFJLFVBQVUsRUFBRSxDQUFDLENBQUMsSUFDdEksQ0FBQztBQUNULEVBQUU7IiwKICAibmFtZXMiOiBbInBhdGgiLCAicGF0aCIsICJlc2MiLCAiY29tcG9zZSIsICJlc2MiLCAianNvbiIsICJjb21wb3NlIiwgImV4aXN0c1N5bmMiLCAicGF0aCIsICJwYXRoIiwgImV4aXN0c1N5bmMiLCAiZnMiLCAiZXhpc3RzU3luYyIsICJwYXRoIiwgIklEX1JFIiwgInBhdGgiLCAicmVhZEpzb25GaWxlIiwgImV4aXN0c1N5bmMiLCAiZnMiLCAibm93IiwgImxpc3QiLCAiZXRhZyIsICJmcyIsICJwYXRoIiwgInBhdGgiLCAiZnMiLCAiZnMiLCAiZXhpc3RzU3luYyIsICJyYW5kb21VVUlEIiwgInBhdGgiLCAicGF0aCIsICJmcyIsICJleGlzdHNTeW5jIiwgImlmTWF0Y2giLCAicmFuZG9tVVVJRCIsICJyZWFkRmlsZVN5bmMiLCAicGF0aCIsICJwYXRoIiwgInJlYWRGaWxlU3luYyIsICJwYXRoIl0KfQo=
