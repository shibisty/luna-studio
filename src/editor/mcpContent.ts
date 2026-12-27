/**
 * The MCP bridge's methods for what a page shows and says: the templates
 * and data of grapesjs-storage, and the site's languages and SEO
 * (grapesjs-site-pages). See mcpBridge.ts for the connection.
 */

type AnyEditor = any;
type V = Record<string, any>;

export interface ContentDeps {
  editor: AnyEditor;
  /** A component by id or selector; throws when there is none. */
  findComp(id?: string): any;
  /** grapesjs-site-pages; throws when it is not there. */
  needPages(): any;
  record(id: string): Promise<any>;
  summary(r: any): V;
  historySettled(p: any): Promise<void>;
  /** The open page's data is on the canvas. */
  dataSettled(): Promise<void>;
}

/** Where a page keeps its storage template. */
export const TEMPLATE_KEY = 'storage.template';
const ATTR = { name: 'data-storage-field', type: 'data-storage-type', template: 'data-storage-template' };
const IMG = ['image'];
const TEXT_TAGS = ['div', 'span', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'small', 'blockquote', 'time', 'address'];
const NO_VALUE = ['tab', 'accordion', 'message'];

const isLink = (f: V) => ['link', 'url', 'email', 'file'].includes(f.type) || (f.type === 'page_link' && !f.multiple);

/** The HTML that puts a field into a design (what the plugin's block gives), for Claude to write into its markup. */
export function fieldMarkup(f: V, templateId: string | null): string {
  const at = `${ATTR.name}="${f.name}" ${ATTR.type}="${f.type}"${templateId ? ` ${ATTR.template}="${templateId}"` : ''}`;
  if (f.type === 'gallery') return `<div ${at}><img ${ATTR.name}="." ${ATTR.type}="image"></div>`;
  if (f.type === 'group' || f.type === 'repeater') {
    return `<div ${at}>${(f.fields || []).filter((x: V) => !NO_VALUE.includes(x.type)).map((x: V) => fieldMarkup(x, null)).join('')}</div>`;
  }
  if (IMG.includes(f.type)) return `<img ${at}>`;
  if (isLink(f)) return `<a ${at}></a>`;
  return `<div ${at}></div>`;
}

export function contentHandlers(d: ContentDeps): Record<string, (q: any) => unknown> {
  const { editor, findComp, needPages, record, summary, historySettled, dataSettled } = d;
  const lib = (): any => (window as any).grapesjsStorage || {};
  const pagesLib = (): any => (window as any).grapesjsPages || {};
  const storage = (): any => {
    const s = editor.ContentStorage;
    if (!s) throw new Error('grapesjs-storage is not in this editor.');
    return s;
  };
  const template = (id: string) => {
    const t = storage().templates().find((x: any) => x.id === id);
    if (!t) throw new Error('Template not found: ' + id + ' (see list_templates)');
    return t;
  };
  const isPage = (r: any) => (r.kind || 'page') === 'page' && !r.templateId;
  const page = async (id: string) => {
    const r = await record(id);
    if (!isPage(r)) throw new Error('Not a page: ' + id);
    return r;
  };
  /** The page whose design (and template) a record shows: itself, or the page of a data record. */
  const owner = async (r: any) => (r.dataOf && needPages().designOf ? (await needPages().designOf(r.id)) || r : r);
  const show = (t: any) => ({
    id: t.id,
    name: t.name,
    fields: t.fields,
    markup: Object.fromEntries(t.fields.filter((f: V) => !NO_VALUE.includes(f.type)).map((f: V) => [f.name, fieldMarkup(f, t.id)])),
  });

  /** Refuses what the plugin would quietly turn into something else (an unknown type → text, a taken name → name_2). */
  const checkFields = (fields: V[], where = ''): void => {
    const types: string[] = lib().SCHEMA_TYPES || [];
    const seen = new Set<string>();
    fields.forEach((f) => {
      const at = where + (f?.name ?? '?');
      if (!f || typeof f.name !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(f.name)) throw new Error(`Bad field name "${at}": lower case latin letters, digits and _, starting with a letter.`);
      if (seen.has(f.name)) throw new Error(`Two fields are called "${at}".`);
      seen.add(f.name);
      if (types.length && !types.includes(f.type)) throw new Error(`Unknown type "${f.type}" of the field "${at}". Types: ${types.join(', ')}.`);
      if (f.type === 'group' || f.type === 'repeater') {
        if (!Array.isArray(f.fields) || !f.fields.length) throw new Error(`"${at}" is a ${f.type}: give its fields.`);
        checkFields(f.fields, at + '.');
      }
    });
  };

  /** Writes a record's data; answers what is still wrong with it (it is saved all the same, like in the form). */
  const writeData = async (r: any, values: V) => {
    const own = await owner(r);
    const id = own.values?.[TEMPLATE_KEY];
    if (!id) throw new Error(`The page "${own.name}" has no template: set_page_template first.`);
    const t = template(id);
    const known = t.fields.filter((f: V) => !NO_VALUE.includes(f.type)).map((f: V) => f.name);
    const odd = Object.keys(values).filter((k) => !known.includes(k));
    if (odd.length) throw new Error(`The template "${t.name}" has no field ${odd.map((x) => `"${x}"`).join(', ')}. Its fields: ${known.join(', ')}.`);
    await storage().setData(r.id, values);
    const saved = await storage().getData(r.id);
    const def = storage().languages?.get?.()?.default;
    const problems = lib().checkData ? lib().checkData(t.fields, saved, [], [], def).map((p: any) => ({ field: p.path, problem: p.code })) : [];
    return { values: saved, ...(problems.length ? { problems } : {}) };
  };

  /* ---------------- languages and SEO ---------------- */

  const siteRecord = async () => (await needPages().list()).find((r: any) => r.kind === 'site');
  const languages = async () => {
    const l = needPages().languages;
    return l ? { settings: await l.get(), prefixes: await l.prefixes() } : { settings: null, prefixes: {} };
  };
  const pages = async (): Promise<any[]> => (await needPages().list()).filter((r: any) => !r.deleted && isPage(r));
  /** An icon without the bytes of a `data:` address. */
  const brief = (x: any): V => ({ ...x, url: x.url.startsWith('data:') ? 'data:…' : x.url });
  /** The icons are listed on their own: their data is long. */
  const short = (v: V): V => Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'favicon.icons'));
  const inLang = async (lang: string) => {
    const { settings } = await languages();
    if (!settings) throw new Error('The site is in one language: set_languages first.');
    if (!settings.enabled.includes(lang)) throw new Error(`The site is not in "${lang}". Its languages: ${settings.enabled.join(', ')}.`);
    return settings;
  };

  const semantic = (): any => {
    const s = needPages().semantic;
    if (!s) throw new Error('This editor has no semantic components (grapesjs-site-pages 2.17+).');
    return s;
  };

  return {
    /* ---------------- templates (groups of fields) ---------------- */

    async list_templates() {
      const ts = await storage().reload();
      const all = await pages();
      return ts.map((t: any) => ({
        ...show(t),
        pages: all.filter((p) => !p.dataOf && p.values?.[TEMPLATE_KEY] === t.id).map((p) => ({ id: p.id, name: p.name, records: all.filter((r) => r.dataOf === p.id).length })),
      }));
    },
    async save_template(q) {
      const s = storage();
      if (q.fields) checkFields(q.fields);
      if (!q.id) {
        if (!q.name || !q.fields?.length) throw new Error('A new template needs a name and fields.');
        const same = s.templates().find((t: any) => t.name.toLowerCase() === String(q.name).trim().toLowerCase());
        if (same) throw new Error(`There is a template "${same.name}" already (${same.id}): change it with its id.`);
        return show(await s.createTemplate({ name: String(q.name).trim(), fields: q.fields }));
      }
      const old = template(q.id);
      const gone = q.fields ? old.fields.filter((f: V) => !q.fields.some((x: V) => x.name === f.name)).map((f: V) => f.name) : [];
      if (gone.length && !q.removeFields) throw new Error(`This would remove the fields ${gone.join(', ')} (fields is the whole list). Send them too, or removeFields: true if that is what the user wants.`);
      const patch: V = {};
      if (q.name) patch.name = String(q.name).trim();
      if (q.fields) patch.fields = q.fields;
      return show(await s.updateTemplate(q.id, patch));
    },
    async set_page_template(q) {
      const p = needPages();
      const r = await page(q.pageId);
      if (r.dataOf) throw new Error('A data record takes the template of its page: set it there.');
      if (q.templateId) template(q.templateId);
      await p.update(r.id, { values: { [TEMPLATE_KEY]: q.templateId || null } });
      await dataSettled();
      return summary(await record(r.id));
    },
    async bind_field(q) {
      const c = findComp(q.id);
      const coll = c.collection;
      if (!coll || !c.parent()) throw new Error('Choose an element of the page (not the page itself).');
      await dataSettled();
      const cur = storage().current();
      if (!cur?.templateId) throw new Error('The open page has no template: set_page_template first.');
      const t = template(cur.templateId);
      // A name inside a group or a repeater is written with dots; the element must stand inside that container.
      const path = String(q.field).split('.');
      let list: V[] = t.fields;
      let f: V | undefined;
      for (const [i, n] of path.entries()) {
        f = list.find((x) => x.name === n);
        if (!f) throw new Error(`The template "${t.name}" has no field "${path.slice(0, i + 1).join('.')}".`);
        list = f.fields || [];
      }
      if (!f || NO_VALUE.includes(f.type)) throw new Error(`"${q.field}" has no value to show.`);
      const around: string[] = [];
      for (let x = c.parent(); x; x = x.parent()) {
        const n = ['storage-group', 'storage-repeater'].includes(x.get('type')) ? x.getAttributes()[ATTR.name] : '';
        if (n) around.unshift(n);
      }
      if (around.join('.') !== path.slice(0, -1).join('.')) {
        throw new Error(path.length > 1 ? `The element is not inside "${path.slice(0, -1).join('.')}": bind that container first.` : `The element is inside "${around.join('.')}": name the field "${around.join('.')}.…".`);
      }
      const tag = String(c.get('tagName') || 'div').toLowerCase();
      const rich = f.type === 'group' || f.type === 'repeater' || f.type === 'gallery';
      if (IMG.includes(f.type) && tag !== 'img') throw new Error(`"${q.field}" is an image: bind an <img>.`);
      if (isLink(f) && tag !== 'a') throw new Error(`"${q.field}" is a link: bind an <a>.`);
      if (!rich && !IMG.includes(f.type) && !isLink(f) && !TEXT_TAGS.includes(tag)) throw new Error(`"${q.field}" is shown in one of ${TEXT_TAGS.join(', ')}, not in <${tag}>: bind a text element, or put one inside.`);

      const attrs: V = { ...c.getAttributes() };
      const was: V = {};
      if (tag === 'img') Object.assign(was, { url: attrs.src || c.get('src') || '', alt: attrs.alt || '' });
      else if (isLink(f)) Object.assign(was, { url: attrs.href || '', title: String(c.getEl?.()?.textContent || '').trim() });
      else if (!rich) was.html = String(c.getInnerHTML?.() || '');
      // These come from the data now.
      for (const k of ['src', 'srcset', 'alt', 'href', 'target', 'rel']) if (!rich) delete attrs[k];
      Object.assign(attrs, { [ATTR.name]: f.name, [ATTR.type]: f.type });
      if (path.length === 1) attrs[ATTR.template] = t.id;

      const json: V = JSON.parse(JSON.stringify(c.toJSON()));
      let kids = rich ? json.components || [] : [];
      if (!Array.isArray(kids)) kids = [kids];
      let dropped = 0;
      if (f.type === 'repeater' || f.type === 'gallery') {
        // The container holds the design of one row.
        const first = kids.findIndex((x: V) => x.type !== 'textnode' && x.type !== 'comment');
        dropped = first < 0 ? 0 : kids.filter((x: V, i: number) => i !== first && x.type !== 'textnode' && x.type !== 'comment').length;
        if (dropped && !q.firstRow) throw new Error(`The element has ${dropped + 1} children; a ${f.type} keeps the first as the design of every row. Save what the others say into the data, then repeat with firstRow: true.`);
        kids = first < 0 ? [] : [kids[first]];
        if (f.type === 'gallery') kids = [{ tagName: 'img', type: 'storage-field', void: true, classes: kids[0]?.classes || [], attributes: { [ATTR.name]: '.', [ATTR.type]: 'image' } }];
      }
      const id = c.getId();
      const def = {
        type: f.type === 'group' ? 'storage-group' : f.type === 'repeater' || f.type === 'gallery' ? 'storage-repeater' : 'storage-field',
        tagName: tag,
        ...(tag === 'img' ? { void: true } : {}),
        classes: json.classes || [],
        attributes: { ...attrs, id },
        components: kids,
      };
      const at = coll.indexOf(c);
      // keepIds: the #id rules (the element's styles) stay with the new component.
      coll.remove(c, { keepIds: [id] });
      const added = coll.add(def, { at, keepIds: [id] });
      const now = Array.isArray(added) ? added[0] : added;
      return { id: now.getId(), field: q.field, type: f.type, ...(Object.keys(was).length ? { was } : {}), ...(dropped ? { removedRows: dropped } : {}) };
    },

    /* ---------------- data ---------------- */

    async get_page_data(q) {
      const r = await page(q.id);
      await storage().flush();
      const own = await owner(r);
      const id = own.values?.[TEMPLATE_KEY] || null;
      return { page: summary(r), templateId: id, values: await storage().getData(r.id) };
    },
    async set_page_data(q) {
      const r = await page(q.id);
      return { id: r.id, name: r.name, ...(await writeData(r, q.values)) };
    },
    async add_data_record(q) {
      const p = needPages();
      const r = await page(q.pageId);
      const own = await owner(r);
      const id = own.values?.[TEMPLATE_KEY];
      if (!id) throw new Error(`The page "${own.name}" has no template: set_page_template first.`);
      template(id);
      if (q.parentId) await page(q.parentId);
      if (q.slug && (await pages()).some((x) => x.slug === q.slug)) throw new Error(`The address ${q.slug} is taken.`);
      const was = p.getActiveId();
      await historySettled(p);
      const rec = await storage().addData(own.id, { name: q.name });
      try {
        const patch: V = {};
        if (q.slug != null) patch.slug = q.slug;
        if (q.parentId !== undefined) patch.parentId = q.parentId;
        if (q.seo && Object.keys(q.seo).length) patch.values = q.seo;
        if (Object.keys(patch).length && p.isRemote?.()) await p.update(rec.id, patch);
        const data = q.values && Object.keys(q.values).length ? await writeData(await record(rec.id), q.values) : {};
        return { record: summary(await record(rec.id)), ...data };
      } catch (e) {
        throw new Error(`The record "${rec.name}" (${rec.id}) was made, but not filled: ${(e as Error).message}`);
      } finally {
        // Adding many records should not walk the user through them.
        if (was && p.getActiveId() !== was) await p.open(was).then(dataSettled).catch(() => undefined);
      }
    },

    /** Files the MCP server has uploaded: into the asset manager, so the user finds them there too. */
    add_assets(q) {
      const am = editor.AssetManager;
      const have = new Set(am.getAll().map((a: any) => a.get('src')));
      am.add((q.assets || []).filter((a: any) => a?.src && !have.has(a.src)));
      return { ok: true };
    },

    /* ---------------- Schema.org in the markup ---------------- */

    async mark_schema(q) {
      const sem = semantic();
      const c = findComp(q.id);
      if (!c.parent()) throw new Error('Choose an element of the page (not the page itself).');
      if (q.type === undefined && q.prop === undefined && q.value === undefined && !q.hidden) throw new Error('Say what to mark: type, prop, value or hidden.');
      const m: V = {};
      for (const k of ['type', 'prop', 'value']) if (q[k] !== undefined) m[k] = q[k];
      const state = Object.keys(m).length ? sem.mark(c, m) : sem.read(c);
      Object.entries(q.hidden || {}).forEach(([k, v]) => sem.setHidden(c, k, v === null || v === '' ? null : String(v)));
      return { id: c.getId(), ...state };
    },
    async check_schema() {
      await dataSettled();
      const { items, problems } = semantic().check();
      return { items, problems, ...(items.length ? {} : { hint: 'The page says nothing in Schema.org’s words. An article, a product, an event, contacts, questions and answers…: mark them (mark_schema, or itemscope/itemtype/itemprop in the HTML).' }) };
    },

    /* ---------------- icons and files for crawlers ---------------- */

    async set_favicon(q) {
      const f = needPages().favicons;
      if (!f) throw new Error('This editor has no favicons (grapesjs-site-pages 2.17+).');
      const bin = atob(q.data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const made = await f.set(new Blob([bytes], { type: q.mime }), { alias: q.alias, label: q.label, main: q.main, keep: q.keep });
      return { icon: brief(made), icons: f.list().map(brief) };
    },
    async remove_favicon(q) {
      const f = needPages().favicons;
      if (!f?.list().some((x: any) => x.alias === q.alias)) throw new Error(`No icon "${q.alias}". There are: ${(f?.list() || []).map((x: any) => x.alias).join(', ') || 'none'}.`);
      await f.remove(q.alias);
      return { icons: f.list().map(brief) };
    },
    async get_site_file(q) {
      const f = needPages().files;
      if (!f) throw new Error('This editor does not make them (grapesjs-site-pages 2.17+).');
      const text = String(await f.get(q.name));
      if (!text) return { name: q.name, missing: true, why: 'Switched off in the site’s settings, or nothing to say: a sitemap needs site.url, llms-full.txt published pages, the manifest a main favicon.' };
      const max = q.max || 20000;
      return { name: q.name, length: text.length, text: text.slice(0, max), ...(text.length > max ? { cut: true } : {}) };
    },

    /* ---------------- the site: languages and SEO ---------------- */

    async get_site() {
      const site = await siteRecord();
      const l = await languages();
      const seo = needPages().seo;
      return { name: site?.name, languages: l.settings, prefixes: l.prefixes, values: short(seo ? await seo.site() : site?.values || {}), favicons: (needPages().favicons?.list() || []).map(brief) };
    },
    async set_site(q) {
      const seo = needPages().seo;
      if (!seo) throw new Error('This editor has no site SEO (grapesjs-site-pages 2.10+).');
      if ('site.languages' in q.values) throw new Error('Change the languages with set_languages.');
      if ('favicon.icons' in q.values) throw new Error('Icons are made with set_favicon.');
      await seo.setSite(q.values);
      return { values: short(await seo.site()) };
    },
    /* ---------------- the accessibility widget (grapesjs-accessibility) ---------------- */

    async get_accessibility() {
      const a = editor.Accessibility;
      if (!a) throw new Error('This editor has no accessibility widget (grapesjs-accessibility).');
      return { settings: await a.reload(), script: a.scriptUrl() };
    },
    async set_accessibility(q) {
      const a = editor.Accessibility;
      if (!a) throw new Error('This editor has no accessibility widget (grapesjs-accessibility).');
      await a.reload();
      const next = await a.setSettings(q.settings || {});
      return { settings: next, script: next.enabled ? a.scriptUrl() : null };
    },
    async get_co2_estimate() {
      const c = editor.Co2;
      if (!c) throw new Error('This editor has no carbon footprint badge (grapesjs-co2).');
      const e = await c.estimate();
      const fp = c.getFootprint({ green: false });
      return { estimate: e, footprint: fp, badges: (editor.getWrapper() as any)?.findType?.('co2-badge')?.length ?? 0 };
    },
    async set_languages(q) {
      const l = needPages().languages;
      if (!l) throw new Error('This editor has no languages (grapesjs-site-pages 2.16+).');
      const next = q.languages;
      if (next) {
        const clean = pagesLib().normalizeLanguages?.(next);
        const bad = [next.default, ...next.enabled].filter((c: string) => !/^[a-z]{2,3}-[a-z0-9]{2,4}$/.test(c));
        if (bad.length || !clean) throw new Error(`Not a language with its region: ${bad.join(', ')} (e.g. uk-ua, en-gb, pl-pl).`);
        const old = await l.get();
        if (old && old.default !== clean.default && !q.changeDefault)
          throw new Error(`The default language is ${old.default}: pages' own names, addresses and untranslated texts are in it. Changing it does not translate or move them. Repeat with changeDefault: true only if the user asked for that.`);
        await l.set(clean);
      } else await l.set(null);
      return languages();
    },
    async set_translation(q) {
      const p = needPages();
      const settings = await inLang(q.lang);
      if (q.lang === settings.default) throw new Error(`${q.lang} is the default language: its name, address and SEO are the page's own (update_record).`);
      const r = q.id === 'site' ? await siteRecord() : await page(q.id);
      if (!r) throw new Error('The site has no record.');
      const key = 'i18n.' + q.lang;
      const next: V = { ...((r.values?.[key] as V) || {}) };
      const put = (k: string, v: unknown) => (v === null || v === '' ? delete next[k] : v !== undefined && (next[k] = v));
      if (r.kind !== 'site') {
        if (typeof q.slug === 'string' && q.slug && !/^\/[^\s?#]*$/.test(q.slug)) throw new Error('An address starts with / and is given without the language prefix, e.g. /about-us.');
        put('name', q.name);
        put('slug', q.slug);
        put('hidden', q.hidden === false ? null : q.hidden);
      }
      Object.entries(q.values || {}).forEach(([k, v]) => put(k, v));
      const clash = pagesLib().slugClashes;
      if (clash && r.kind !== 'site') {
        const all = (await pages()).map((x) => (x.id === r.id ? { ...x, values: { ...x.values, [key]: next } } : x));
        const hit = clash(all, settings).find((x: any) => x.lang === q.lang && x.ids.includes(r.id));
        if (hit) throw new Error(`The address ${hit.slug} is taken in ${q.lang} by another page.`);
      }
      await p.update(r.id, { values: { [key]: Object.keys(next).length ? next : null } });
      return { id: r.id, lang: q.lang, translation: next, ...(r.kind !== 'site' && p.languages?.pathIn ? { path: await p.languages.pathIn(r.id, q.lang) } : {}) };
    },
    async set_canvas_language(q) {
      await inLang(q.lang);
      storage().languages.setCurrent(q.lang);
      return { language: storage().languages.current() };
    },
    async get_head(q) {
      const r = await page(q.id || needPages().getActiveId());
      const { settings } = await languages();
      if (q.lang) await inLang(q.lang);
      const P = pagesLib();
      const seo = needPages().seo;
      if (!seo || !P.seoHead) throw new Error('This editor has no SEO (grapesjs-site-pages 2.10+).');
      if (!q.lang || q.lang === settings?.default) return { head: await seo.head(r.id) };
      if (P.inLanguage && !P.inLanguage(r.values, q.lang, settings)) throw new Error(`The page is not in ${q.lang} (hidden there).`);
      return { head: P.seoHead({ page: r, site: await seo.site(), pages: await pages(), lang: q.lang }, { title: true }) };
    },
    async check_seo() {
      const P = pagesLib();
      const { settings, prefixes } = await languages();
      const site = needPages().seo ? await needPages().seo.site() : {};
      const all = await pages();
      const langs: string[] = settings ? settings.enabled : [''];
      const siteIssues: string[] = [];
      if (!site['site.url']) siteIssues.push('No site.url: canonical, hreflang, Open Graph and sitemap.xml need absolute addresses.');
      if (!site['site.name']) siteIssues.push('No site.name (Open Graph, llms.txt).');
      if (!site['seo.description']) siteIssues.push('No seo.description of the site (llms.txt, pages without their own).');
      if (site['robots.mode'] === 'closed') siteIssues.push('robots.txt closes the whole site (robots.mode: closed): fine for a draft, not for a live site.');
      if (needPages().favicons && !needPages().favicons.list().length) siteIssues.push('No favicon (set_favicon).');
      const out = all.map((p) => {
        const issues: string[] = [];
        if (!p.values?.['og.image'] && !site['og.image']) issues.push('no social image (og.image), and the site has no default one');
        for (const lang of langs) {
          const other = !!settings && lang !== settings.default;
          const at = lang ? `${lang}: ` : '';
          if (other && P.inLanguage && !P.inLanguage(p.values, lang, settings)) continue;
          // Of another language only its own texts count: a fallback to the default language is an untranslated page.
          const v: V = other ? p.values?.['i18n.' + lang] || {} : p.values || {};
          if (other && !Object.keys(v).length) {
            issues.push(at + 'not translated (translate it, or hide it in this language)');
            continue;
          }
          if (other && !v.name) issues.push(at + 'no translated name');
          if (!v['seo.title'] && (other || !p.name)) issues.push(at + 'no title');
          const desc = String(v['seo.description'] || '');
          if (!desc) issues.push(at + 'no description');
          else if (desc.length > 170) issues.push(at + `description is ${desc.length} characters (about 160 are shown)`);
          if (String(v['seo.title'] || '').length > 65) issues.push(at + `title is ${String(v['seo.title']).length} characters (about 60 are shown)`);
        }
        const paths = settings && P.pathIn ? Object.fromEntries(langs.filter((l) => !P.inLanguage || P.inLanguage(p.values, l, settings)).map((l) => [l, P.pathIn(p, l, settings)])) : p.slug;
        return { id: p.id, name: p.name, paths, ...(p.values?.['seo.noindex'] ? { noindex: true } : {}), issues };
      });
      // The same title twice in a language.
      for (const lang of langs) {
        const by = new Map<string, any[]>();
        out.forEach((o, i) => {
          const v: V = settings && lang !== settings.default ? all[i].values?.['i18n.' + lang] || {} : all[i].values || {};
          const t = String(v['seo.title'] || '').trim();
          if (t) by.set(t, [...(by.get(t) || []), o]);
        });
        by.forEach((list, t) => list.length > 1 && list.forEach((o) => o.issues.push(`${lang ? lang + ': ' : ''}the title "${t}" is on ${list.length} pages`)));
      }
      const clashes = P.slugClashes && settings ? P.slugClashes(all, settings) : [];
      return { languages: settings, prefixes, site: siteIssues, clashes, pages: out.filter((o) => o.issues.length), ok: out.filter((o) => !o.issues.length).length };
    },
  };
}
