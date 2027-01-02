import './style.css';
import { loadBundle, mount, previewTarget, TUI_SCRIPTS, TUI_STYLES, localized, RU, type Words } from '../editor';

/**
 * Luna Studio's page: a bar (where the site lives, sign-in, archive
 * buttons, language, theme) over the editor. The target is either the
 * local folder (the studio's own API) or an application of a dashboard
 * the studio is signed in to (through the studio's proxy, which adds the
 * token). Switching reloads the page: one editor per target.
 */

declare const window: Window & Record<string, any>;
/** package.json's version (vite.config.ts). */
declare const __STUDIO_VERSION__: string;
const VERSION = typeof __STUDIO_VERSION__ === 'string' ? __STUDIO_VERSION__ : '0.0.0';

type Target = { mode: 'local' } | { mode: 'remote'; url: string; app: string; name: string };
/** A running MCP server (a Claude chat) of any project; `mine`: of the project this tab shows. */
type McpServerInfo = { port: number; pid: number; url: string; project: string; mine: boolean };

interface State {
  dir: string;
  site: string;
  edited: string[];
  dashboard: string;
  accounts: Array<{ url: string; developer: { name?: string; email?: string } }>;
  current: string | null;
  mcp: { url: string; token: string } | null;
  mcpServers?: McpServerInfo[];
  mcpPort?: number | null;
}

const UI = {
  en: {
    local: 'Local folder',
    signIn: 'Sign in to Luna…',
    signOut: 'Sign out',
    dashboardPrompt: 'The address of your Luna dashboard:',
    exportMenu: 'Export',
    importMenu: 'Import',
    exportZip: 'Site archive (ZIP)',
    exportZipHint: 'The whole project: pages, layouts, templates, components, the site, storage templates and data, forms, images and other files. Another studio imports it; a Luna dashboard takes its designs.',
    exportZipHintApp: 'The designs: pages, layouts, templates, the site. A Luna dashboard or a studio imports it.',
    importZipHintApp: 'Replace the designs with an archive’s (Export → Site archive).',
    exportZipDone: '%s is downloaded.',
    importAppConfirm: 'Import %s into %s? Its pages, templates, storage and forms replace the application’s of the same names, and what was published in it is published here.',
    importAppDone: 'Imported: %s records, %s storage templates, %s storage entries, %s forms; %s published; %s files into Assets.',
    importZipConfirm: 'Replace this folder\u2019s site with %s? The pages, templates, storage, forms and data records are replaced; files with the same names are overwritten.',
    importZipDone: 'Imported: %s records, %s files. Opening the site again…',
    importZip: 'Site archive (ZIP)…',
    importZipHint: 'Replace the project with an archive’s (Export → Site archive): designs, storage, forms, data, files.',
    exportPages: 'For GitHub Pages…',
    exportPagesHint: 'The published pages as .html files and style.css, ready for a GitHub Pages repository.',
    pullHint: 'The application’s designs, content and forms into the local folder: work offline, keep them in git.',
    uploadHint: 'The local folder’s pages, layouts, templates, content and forms into this application.',
    exportPagesDomainPrompt: 'Custom domain for GitHub Pages (CNAME) — leave empty for none:',
    exportPagesDone: 'Downloaded: unzip it into your GitHub Pages repository.',
    exportReact: 'React app…',
    exportReactHint: 'The published pages as a React project: clean addresses, server rendering, Redux, Node or Deno, tests.',
    exportReactTitle: 'Export as a React app',
    exportReactText: 'A project you keep developing: a route per page at its own address, rendered on the server and taken over in the browser, Redux Toolkit for the content, a server for Node or Deno that talks to Luna with the project key. Only published pages are exported.',
    exportVue: 'Vue app…',
    exportVueHint: 'The published pages as a Vue project: clean addresses, server rendering, Pinia Colada, Node or Deno, tests.',
    exportVueTitle: 'Export as a Vue app',
    exportVueText: 'A project you keep developing: a route per page at its own address (vue-router), rendered on the server and taken over in the browser, Pinia with Pinia Colada for the content, a server for Node or Deno that talks to Luna with the project key. Only published pages are exported.',
    exportAngular: 'Angular app…',
    exportAngularHint: 'The published pages as an Angular project: clean addresses, server rendering, signals and HttpClient, Node or Deno, tests.',
    exportAngularTitle: 'Export as an Angular app',
    exportAngularText: 'A project you keep developing (Angular CLI): a route per page at its own address, rendered on the server and hydrated in the browser, signals and HttpClient for the content, a server for Node or Deno that talks to Luna with the project key. Only published pages are exported.',
    exportSvelte: 'Svelte app…',
    exportSvelteHint: 'The published pages as a SvelteKit project: clean addresses, server rendering, load for the content, Node or Deno, tests.',
    exportSvelteTitle: 'Export as a Svelte app',
    exportSvelteText: 'A project you keep developing (SvelteKit): every page at its own address, rendered on the server and taken over in the browser, the content through SvelteKit’s load, a server for Node or Deno that talks to Luna with the project key, browser tests to run before production. Only published pages are exported.',
    exportReactName: 'Project name',
    exportReactPwa: 'Installable app that works offline (PWA)',
    exportDesktopToo: 'Also a desktop app (Electron): Windows, macOS, Linux',
    exportDesktop: 'Desktop app…',
    exportDesktopHint: 'The published pages as a desktop app (Electron, React inside): Windows, macOS and Linux installers, offline content, deep links, updates, tests.',
    exportDesktopTitle: 'Export as a desktop app',
    exportDesktopText: 'A project you keep developing: an Electron app for Windows, macOS and Linux with the site’s pages inside (React, rendered by the app’s own server on this machine), the content cached for offline use, deep links, the menu and the tray, installers and updates (electron-builder). Only published pages are exported.',
    exportReactGo: 'Download ZIP',
    exportReactDone: 'Downloaded %s: npm install, npm run dev.',
    cancel: 'Cancel',
    preview: 'Preview',
    upload: 'From the local folder…',
    uploadConfirm: 'Write the local folder’s pages, layouts, templates and site into %s? Records with the same id or address are replaced.',
    pull: 'To the local folder…',
    pullConfirm: 'Replace the designs in the local folder with %s’s? Entries in the folder stay.',
    pulled: 'Saved to the folder: %s records.',
    uploaded: 'Uploaded: %s new, %s updated.',
    failed: 'Failed: %s',
    apps: 'Applications',
    roleView: 'view only', roleEdit: 'no publishing', rolePublish: 'no deleting',
    roleNote: 'Shared with you: %s. What your role does not let you do there is refused by the dashboard.',
    noApps: 'No applications',
    signedOutThere: 'Not signed in to that dashboard any more: back to the local folder.',
    publishWhat: 'Publish “%s”',
    publishSite: 'Publish the site’s styles',
    kindPage: 'page',
    kindEntry: 'entry',
    kindLayout: 'layout',
    kindTemplate: 'template',
    kindComponent: 'component',
    kindSite: 'every page',
    publishNothing: 'Publish',
    publishToFolder: 'to the local folder',
    publishToFolderAndDash: 'to the folder, then the dashboard',
    publishToApp: 'live in %s',
    publishTitleLocal: 'Make it live in the local folder: the preview and the GitHub Pages export use what is published.',
    publishTitleDash: 'Then you choose whether to publish it to an application of %s as well.',
    publishTitleRemote: 'Make it live in %s: the visitors of its site see it.',
    dashTitle: 'Publish to the dashboard too?',
    dashText: '“%s” is published in the local folder. Publish it to an application of %s as well? The visitors of that application’s site will see it.',
    dashApp: 'Application',
    dashNote: 'What it needs and the application lacks (its layout, parent pages) is added too; what the application has stays as it is.',
    dashSkip: 'Only the folder',
    dashGo: 'Publish to the dashboard',
    dashNoApps: 'The dashboard has no applications to publish to.',
    dashDone: 'Published to %s: %s.',
    dashAdded: 'added %s',
    dashEntry: 'An entry goes to the dashboard with its content: use Import → From the local folder in the application.',
    editedOutside: 'Taken from HTML edited outside the studio: %s.',
    working: 'Working…',
    light: 'Light',
    system: 'As in the system',
    dark: 'Dark',
    mcp: 'MCP',
    mcpOn: 'Claude is connected (MCP server at %s)',
    mcpOff: 'Waiting for the MCP server at %s: start Claude Code with lunastudio mcp',
    mcpPorts: 'Open MCP ports of this project: %s',
    mcpNone: 'No Claude chat is open on this project (lunastudio mcp, --app <name> for an application)',
    mcpOthers: 'Other projects: %s',
  },
  ru: {
    local: 'Локальная папка',
    signIn: 'Войти в Luna…',
    signOut: 'Выйти',
    dashboardPrompt: 'Адрес вашего дашборда Luna:',
    exportMenu: 'Экспорт',
    importMenu: 'Импорт',
    exportZip: 'Архив сайта (ZIP)',
    exportZipHint: 'Весь проект: страницы, макеты, шаблоны, компоненты, сайт, шаблоны и данные хранилища, формы, картинки и другие файлы. Его импортирует другая студия; дашборд Luna возьмёт дизайн.',
    exportZipHintApp: 'Дизайн: страницы, макеты, шаблоны, сайт. Его импортирует дашборд Luna или студия.',
    importZipHintApp: 'Заменить дизайн дизайном из архива (Экспорт → Архив сайта).',
    exportZipDone: '%s скачан.',
    importAppConfirm: 'Импортировать %s в %s? Страницы, шаблоны, хранилище и формы заменят одноимённые в приложении, а то, что было в архиве опубликовано, опубликуется здесь.',
    importAppDone: 'Импортировано: записей %s, шаблонов хранилища %s, записей хранилища %s, форм %s; опубликовано %s; файлов в Assets: %s.',
    importZipConfirm: 'Заменить сайт этой папки архивом %s? Страницы, шаблоны, хранилище, формы и записи данных будут заменены, файлы с теми же именами перезаписаны.',
    importZipDone: 'Импортировано: записей %s, файлов %s. Открываю сайт заново…',
    importZip: 'Архив сайта (ZIP)…',
    importZipHint: 'Заменить проект проектом из архива (Экспорт → Архив сайта): дизайн, хранилище, формы, данные, файлы.',
    exportPages: 'Для GitHub Pages…',
    exportPagesHint: 'Опубликованные страницы как файлы .html и style.css — для репозитория GitHub Pages.',
    pullHint: 'Дизайн, контент и формы приложения — в локальную папку: работать офлайн, хранить в git.',
    uploadHint: 'Страницы, макеты, шаблоны, контент и формы локальной папки — в это приложение.',
    exportPagesDomainPrompt: 'Свой домен для GitHub Pages (CNAME) — оставьте пустым, если его нет:',
    exportPagesDone: 'Скачано: распакуйте в репозиторий GitHub Pages.',
    exportReact: 'Приложение React…',
    exportReactHint: 'Опубликованные страницы как проект React: ЧПУ, рендер на сервере, Redux, Node или Deno, тесты.',
    exportReactTitle: 'Экспорт в приложение React',
    exportReactText: 'Проект, который вы дальше развиваете сами: маршрут на каждую страницу по её адресу, рендер на сервере и продолжение работы в браузере, Redux Toolkit для контента, сервер для Node или Deno, который ходит в Luna с ключом проекта. Экспортируются только опубликованные страницы.',
    exportVue: 'Приложение Vue…',
    exportVueHint: 'Опубликованные страницы как проект Vue: ЧПУ, рендер на сервере, Pinia Colada, Node или Deno, тесты.',
    exportVueTitle: 'Экспорт в приложение Vue',
    exportVueText: 'Проект, который вы дальше развиваете сами: маршрут на каждую страницу по её адресу (vue-router), рендер на сервере и продолжение работы в браузере, Pinia с Pinia Colada для контента, сервер для Node или Deno, который ходит в Luna с ключом проекта. Экспортируются только опубликованные страницы.',
    exportAngular: 'Приложение Angular…',
    exportAngularHint: 'Опубликованные страницы как проект Angular: ЧПУ, рендер на сервере, signals и HttpClient, Node или Deno, тесты.',
    exportAngularTitle: 'Экспорт в приложение Angular',
    exportAngularText: 'Проект, который вы дальше развиваете сами (Angular CLI): маршрут на каждую страницу по её адресу, рендер на сервере и гидратация в браузере, signals и HttpClient для контента, сервер для Node или Deno, который ходит в Luna с ключом проекта. Экспортируются только опубликованные страницы.',
    exportSvelte: 'Приложение Svelte…',
    exportSvelteHint: 'Опубликованные страницы как проект SvelteKit: ЧПУ, рендер на сервере, load для контента, Node или Deno, тесты.',
    exportSvelteTitle: 'Экспорт в приложение Svelte',
    exportSvelteText: 'Проект, который вы дальше развиваете сами (SvelteKit): каждая страница по своему адресу, рендер на сервере и продолжение работы в браузере, контент через load из SvelteKit, сервер для Node или Deno, который ходит в Luna с ключом проекта, браузерные тесты для проверки перед продом. Экспортируются только опубликованные страницы.',
    exportReactName: 'Название проекта',
    exportReactPwa: 'Устанавливаемое приложение, работает офлайн (PWA)',
    exportDesktopToo: 'Ещё и десктопное приложение (Electron): Windows, macOS, Linux',
    exportDesktop: 'Десктопное приложение…',
    exportDesktopHint: 'Опубликованные страницы как десктопное приложение (Electron, внутри React): установщики для Windows, macOS и Linux, контент офлайн, deep links, обновления, тесты.',
    exportDesktopTitle: 'Экспорт в десктопное приложение',
    exportDesktopText: 'Проект, который вы дальше развиваете сами: приложение Electron для Windows, macOS и Linux со страницами сайта внутри (React, рендер собственным сервером приложения на этом компьютере), контент кэшируется для работы офлайн, deep links, меню и трей, установщики и обновления (electron-builder). Экспортируются только опубликованные страницы.',
    exportReactGo: 'Скачать ZIP',
    exportReactDone: 'Скачано %s: npm install, npm run dev.',
    cancel: 'Отмена',
    preview: 'Предпросмотр',
    upload: 'Из локальной папки…',
    uploadConfirm: 'Записать страницы, макеты, шаблоны и сайт из локальной папки в %s? Записи с тем же id или адресом будут заменены.',
    pull: 'В локальную папку…',
    pullConfirm: 'Заменить дизайн в локальной папке дизайном %s? Записи в папке останутся.',
    pulled: 'Сохранено в папку: %s записей.',
    uploaded: 'Загружено: новых %s, обновлено %s.',
    failed: 'Не удалось: %s',
    apps: 'Приложения',
    roleView: 'только просмотр', roleEdit: 'без публикации', rolePublish: 'без удаления',
    roleNote: 'Проект вам открыт: %s. То, чего ваша роль там не позволяет, дашборд отклонит.',
    noApps: 'Нет приложений',
    signedOutThere: 'Вы больше не вошли в этот дашборд: открыта локальная папка.',
    publishWhat: 'Опубликовать «%s»',
    publishSite: 'Опубликовать стили сайта',
    kindPage: 'страница',
    kindEntry: 'запись',
    kindLayout: 'макет',
    kindTemplate: 'шаблон',
    kindComponent: 'компонент',
    kindSite: 'все страницы',
    publishNothing: 'Опубликовать',
    publishToFolder: 'в локальную папку',
    publishToFolderAndDash: 'в папку, затем в дашборд',
    publishToApp: 'на сайт %s',
    publishTitleLocal: 'Сделать опубликованным в локальной папке: предпросмотр и экспорт для GitHub Pages берут опубликованное.',
    publishTitleDash: 'Затем можно будет опубликовать и в приложение дашборда %s.',
    publishTitleRemote: 'Опубликовать в %s: это увидят посетители его сайта.',
    dashTitle: 'Опубликовать и в дашборд?',
    dashText: '«%s» опубликовано в локальной папке. Опубликовать и в приложение дашборда %s? Это увидят посетители сайта приложения.',
    dashApp: 'Приложение',
    dashNote: 'То, что нужно записи и чего нет в приложении (её макет, родительские страницы), тоже будет добавлено; то, что в приложении уже есть, останется как есть.',
    dashSkip: 'Только в папку',
    dashGo: 'Опубликовать в дашборд',
    dashNoApps: 'В дашборде нет приложений, куда можно опубликовать.',
    dashDone: 'Опубликовано в %s: %s.',
    dashAdded: 'добавлено: %s',
    dashEntry: 'Запись попадает в дашборд вместе с контентом: используйте «Импорт → Из локальной папки» в приложении.',
    editedOutside: 'Взято из HTML, изменённого вне студии: %s.',
    working: 'Работаем…',
    light: 'Светлая',
    system: 'Как в системе',
    dark: 'Тёмная',
    mcp: 'MCP',
    mcpOn: 'Claude подключён (MCP-сервер %s)',
    mcpOff: 'Ждём MCP-сервер %s: запустите Claude Code с lunastudio mcp',
    mcpPorts: 'Открытые MCP-порты этого проекта: %s',
    mcpNone: 'Для этого проекта чат Claude не открыт (lunastudio mcp, для приложения --app <имя>)',
    mcpOthers: 'Другие проекты: %s',
  },
};
type UiWords = (typeof UI)['en'];

const fmt = (s: string, ...a: Array<string | number>) => a.reduce<string>((r, v) => r.replace('%s', String(v)), s);
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(`luna-studio:${k}`);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(`luna-studio:${k}`, v);
    } catch {
      /* private mode */
    }
  },
};

const HEADERS = { 'X-Luna-Studio': '1' };

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method,
    headers: { Accept: 'application/json', ...HEADERS, ...(body !== undefined && !(body instanceof Uint8Array) ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
  });
  if (r.status === 204) return undefined as T;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { status: r.status });
  return j as T;
}

/** A form of grapesjs-forms as its REST API has it. */
interface FormJSON {
  id: string;
  name: string;
  fields: unknown[];
  settings?: unknown;
  attrs?: unknown;
}
const formWrite = (f: FormJSON) => ({ name: f.name, fields: f.fields, ...(f.settings ? { settings: f.settings } : {}), ...(f.attrs ? { attrs: f.attrs } : {}) });

/**
 * grapesjs-storage's content from one server to another (`<base>/content`:
 * templates, every entry with its values, published again where it was,
 * the languages) and which pages are data records (`<base>/editor`: the
 * site archive has no field for data_of). Returns what failed.
 */
async function copyContent(from: string, to: string): Promise<string[]> {
  const errs: string[] = [];
  const tryIt = async (what: string, f: () => Promise<unknown>) => {
    try {
      await f();
    } catch (e) {
      errs.push(`${what}: ${(e as Error).message}`);
    }
  };
  const enc = encodeURIComponent;
  const templates = await api<{ items: Array<{ id: string; name: string }> }>('GET', `${from}/content/templates`);
  for (const t of templates.items || []) {
    await tryIt(t.name, async () => {
      const full = await api<{ name: string; fields: unknown[]; data?: unknown }>('GET', `${from}/content/templates/${enc(t.id)}`);
      await api('PUT', `${to}/content/templates/${enc(t.id)}`, { name: full.name, fields: full.fields, ...(full.data != null ? { data: full.data } : {}) });
    });
  }
  const entries = await api<{ items: Array<{ id: string; name: string; status?: string }> }>('GET', `${from}/content/entries`);
  for (const e of entries.items || []) {
    await tryIt(e.name || e.id, async () => {
      const full = await api<{ template_id: string; name: string; slug: string; values: Record<string, unknown> }>('GET', `${from}/content/entries/${enc(e.id)}`);
      await api('PUT', `${to}/content/entries/${enc(e.id)}`, { template_id: full.template_id, name: full.name, slug: full.slug, values: full.values });
      if (e.status === 'published') await api('POST', `${to}/content/entries/${enc(e.id)}/publish`);
    });
  }
  await tryIt('languages', async () => {
    let langs: unknown = null;
    try {
      langs = await api('GET', `${from}/content/languages`);
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
    if (langs) await api('PUT', `${to}/content/languages`, langs);
  });
  const pages = await api<{ items: Array<{ id: string; name: string; data_of?: string | null }> }>('GET', `${from}/editor/pages`);
  for (const p of (pages.items || []).filter((x) => x.data_of)) {
    await tryIt(p.name, () => api('PUT', `${to}/editor/pages/${enc(p.id)}`, { name: p.name, data_of: p.data_of }));
  }
  return errs;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: Array<Node | string>) => {
  const e = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  e.append(...kids);
  return e;
};

const ICONS = {
  light: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM2 13h2a1 1 0 0 0 0-2H2a1 1 0 0 0 0 2zm18 0h2a1 1 0 0 0 0-2h-2a1 1 0 0 0 0 2zM11 2v2a1 1 0 0 0 2 0V2a1 1 0 0 0-2 0zm0 18v2a1 1 0 0 0 2 0v-2a1 1 0 0 0-2 0z',
  system: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 17.93V4.07A8 8 0 0 1 13 19.93z',
  dark: 'M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.39 5.39 0 0 1-4.4 2.26 5.4 5.4 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z',
};

async function main(): Promise<void> {
  const lang = (store.get('lang') || (navigator.language || 'en').slice(0, 2)) === 'ru' ? 'ru' : 'en';
  const theme = store.get('theme') || 'system';
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = theme;
  const w: UiWords = UI[lang];
  const ew: Words = (lang === 'ru' ? localized(RU) : localized()).words;

  const bar = document.getElementById('bar')!;
  const status = el('span', { class: 'status', role: 'status' });
  const say = (text: string, isError = false) => {
    status.textContent = text || '';
    status.title = text || '';
    status.classList.toggle('error', !!isError);
  };

  const state = await api<State>('GET', '/studio/api/state');
  let target: Target = { mode: 'local' };
  try {
    const saved = JSON.parse(store.get('target') || 'null');
    if (saved?.mode === 'remote' && saved.app && saved.url) target = saved;
  } catch {
    /* none */
  }
  if (target.mode === 'remote' && !state.accounts.some((a) => a.url === (target as any).url)) {
    target = { mode: 'local' };
    store.set('target', JSON.stringify(target));
    setTimeout(() => say(w.signedOutThere, true), 0);
  }
  if (target.mode === 'remote' && state.current !== target.url) await api('POST', '/studio/api/use', { url: target.url });

  /* ---- the bar ---- */
  const go = (t: Target) => {
    store.set('target', JSON.stringify(t));
    location.reload();
  };
  const picker = el('select', { class: 'target', 'aria-label': w.apps });
  // With Claude (--mcp) every project shows its own MCP port; ● when a Claude chat is open on it.
  const mcpTag = (m?: { port: number; open: number } | null) => (state.mcp && m ? `  ·  MCP ${m.port}${m.open ? ' ●' : ''}` : '');
  const localOpen = (state.mcpServers || []).filter((x) => x.mine).length;
  picker.append(el('option', { value: 'local' }, `${w.local}: ${state.dir}${mcpTag(state.mcpPort ? { port: state.mcpPort, open: localOpen } : null)}`));
  // `access` (a shared application): the person's level in its sections, as the dashboard says it.
  const apps: Array<{ id: string; name: string; owner?: string; access?: Record<string, string>; mcp?: { port: number; open: number } }> = [];
  /** What a member's role in the designs leaves out, in words ("" for an owner or a full role). */
  const roleTag = (a?: { access?: Record<string, string> }): string => {
    const level = a?.access?.templates;
    return level === 'view' || level === 'none' ? w.roleView : level === 'edit' ? w.roleEdit : level === 'publish' ? w.rolePublish : '';
  };
  if (state.current) {
    const group = el('optgroup', { label: `${w.apps} · ${state.current.replace(/^https?:\/\//, '')}` });
    try {
      const res = await api<{ items: typeof apps }>('GET', '/studio/api/apps');
      apps.push(...(res.items || []));
      apps.forEach((a) => group.append(el('option', { value: `app:${a.id}` }, `${a.name}${roleTag(a) ? ` — ${roleTag(a)}` : ''}${mcpTag(a.mcp)}`)));
      // The open application is one shared with less than everything: say so once.
      const open = target.mode === 'remote' ? apps.find((a) => a.id === target.app) : undefined;
      if (roleTag(open)) say(fmt(w.roleNote, roleTag(open)));
      if (!apps.length) group.append(el('option', { value: '', disabled: '' }, w.noApps));
    } catch (e) {
      say(fmt(w.failed, (e as Error).message), true);
    }
    picker.append(group);
  }
  picker.value = target.mode === 'local' ? 'local' : `app:${target.app}`;
  picker.addEventListener('change', () => {
    const v = picker.value;
    if (v === 'local') return go({ mode: 'local' });
    const a = apps.find((x) => `app:${x.id}` === v);
    if (a && state.current) go({ mode: 'remote', url: state.current, app: a.id, name: a.name });
  });

  const button = (label: string, onclick: () => void, title = '') => {
    const b = el('button', { type: 'button', ...(title ? { title } : {}) }, label);
    b.addEventListener('click', onclick);
    return b;
  };
  /**
   * A button with a menu (as MUI's Menu): click or ↓ opens it; ↑ ↓ Home End move, Enter runs,
   * Esc / Tab / a click elsewhere close it.
   */
  type MenuItem = { label: string; hint?: string; run: () => void } | 'divider';
  const menuButton = (label: string, items: MenuItem[]) => {
    const wrap = el('div', { class: 'menu-wrap' });
    const id = `menu-${label.toLowerCase().replace(/\W+/g, '-')}`;
    const btn = el('button', { type: 'button', class: 'menu-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': id }, label);
    const menu = el('div', { class: 'menu', role: 'menu', id, 'aria-label': label, hidden: '' });
    const entries: HTMLButtonElement[] = [];
    for (const it of items) {
      if (it === 'divider') {
        menu.append(el('div', { class: 'menu-divider', role: 'separator' }));
        continue;
      }
      const b = el('button', { type: 'button', role: 'menuitem', tabindex: '-1' }, el('span', { class: 'menu-label' }, it.label), ...(it.hint ? [el('span', { class: 'menu-hint' }, it.hint)] : []));
      b.addEventListener('click', () => {
        close(false);
        it.run();
      });
      entries.push(b);
      menu.append(b);
    }
    const focusAt = (i: number) => entries[(i + entries.length) % entries.length]?.focus();
    const onDoc = (e: PointerEvent) => {
      if (!wrap.contains(e.target as Node)) close(false);
    };
    function open(first = 0) {
      document.dispatchEvent(new CustomEvent('luna-menu-open', { detail: wrap }));
      menu.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      wrap.classList.add('open');
      document.addEventListener('pointerdown', onDoc, true);
      focusAt(first);
    }
    function close(refocus = true) {
      if (menu.hidden) return;
      menu.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      wrap.classList.remove('open');
      document.removeEventListener('pointerdown', onDoc, true);
      if (refocus) btn.focus();
    }
    // One menu open at a time.
    document.addEventListener('luna-menu-open', (e) => (e as CustomEvent).detail !== wrap && close(false));
    btn.addEventListener('click', () => (menu.hidden ? open() : close()));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        open(e.key === 'ArrowUp' ? -1 : 0);
      }
    });
    menu.addEventListener('keydown', (e) => {
      const i = entries.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') focusAt(i + 1);
      else if (e.key === 'ArrowUp') focusAt(i - 1);
      else if (e.key === 'Home') focusAt(0);
      else if (e.key === 'End') focusAt(-1);
      else if (e.key === 'Escape') close();
      else if (e.key === 'Tab') return close(false);
      else return;
      e.preventDefault();
    });
    wrap.append(btn, menu);
    return wrap;
  };

  const account = state.accounts.find((a) => a.url === state.current);
  const signBtn = account
    ? button(w.signOut, async () => {
        await api('POST', '/studio/api/sign-out', { url: account.url });
        go({ mode: 'local' });
      }, `${account.developer.name || ''} ${account.developer.email || ''} · ${account.url}`.trim())
    : button(w.signIn, async () => {
        const url = window.prompt(w.dashboardPrompt, state.dashboard);
        if (!url) return;
        try {
          const r = await api<{ location: string }>('POST', '/studio/api/sign-in', { url, back: '/' });
          location.href = r.location;
        } catch (e) {
          say(fmt(w.failed, (e as Error).message), true);
        }
      });

  const toggle = (items: Array<[string, string, boolean, () => void, string?]>, label: string) => {
    const nav = el('nav', { class: 'toggle', 'aria-label': label });
    items.forEach(([text, title, current, fn, icon]) => {
      const a = el('a', { href: '#', title, 'aria-label': title, 'aria-current': String(current) });
      if (icon) a.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg>`;
      else a.textContent = text;
      a.addEventListener('click', (e) => {
        e.preventDefault();
        fn();
      });
      nav.append(a);
    });
    return nav;
  };
  const setPref = (k: string, v: string) => {
    store.set(k, v);
    location.reload();
  };

  const editorBox = document.getElementById('gjs')!;
  let editor: any = null;
  const isRemote = target.mode === 'remote';
  const remoteName = isRemote ? (target as Extract<Target, { mode: 'remote' }>).name : '';

  const base = isRemote ? `/studio/remote/${encodeURIComponent((target as any).app)}` : '';
  // Forms: the folder's forms/ through the studio's own API, or luna-forms
  // through the dashboard (where published sites post comes from there).
  let forms: { api: string; submitUrl?: string | null; headers: () => Record<string, string> } | null = isRemote
    ? null
    : { api: '/studio/local/forms', headers: () => HEADERS };
  if (isRemote) {
    try {
      const info = await api<{ submit_url?: string }>('GET', `${base}/forms/info`);
      forms = { api: `${base}/forms`, submitUrl: info.submit_url || null, headers: () => HEADERS };
    } catch {
      // The dashboard has no luna-forms: forms stay in this browser.
    }
  }
  const preview = button(w.preview, async () => {
    if (!editor) return;
    const t = await previewTarget(editor, ew);
    if ('error' in t) return say(t.error, true);
    const url = isRemote
      ? `${(target as any).url}/apps/${encodeURIComponent((target as any).app)}/pages/preview?id=${encodeURIComponent(t.id)}`
      : `/studio/preview/${encodeURIComponent(t.id)}`;
    window.open(url, '_blank', 'noopener');
  });
  // A local folder moves as a whole (the server packs it: designs, content, forms, data records,
  // files); an application's designs go through the plugin's archive as before.
  const exportProject = async () => {
    say(w.working);
    try {
      const r = await fetch('/studio/api/export.zip', { headers: HEADERS });
      if (!r.ok) {
        const body = await r.json().catch(() => null);
        throw new Error((body && body.error) || `HTTP ${r.status}`);
      }
      const name = (r.headers.get('content-disposition')?.match(/filename="([^"]+)"/) || [])[1] || 'site.zip';
      const url = URL.createObjectURL(await r.blob());
      const a = el('a', { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say(fmt(w.exportZipDone, name));
    } catch (e) {
      say(fmt(w.failed, (e as Error).message), true);
    }
  };
  const importProject = () => {
    const input = el('input', { type: 'file', accept: '.zip,application/zip' }) as HTMLInputElement;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file || !window.confirm(fmt(w.importZipConfirm, file.name))) return;
      say(w.working);
      try {
        const r = await api<{ records: number; files: number; project: boolean }>('POST', '/studio/api/import', new Uint8Array(await file.arrayBuffer()));
        say(fmt(w.importZipDone, r.records, r.files));
        // Everything the editor holds came from the folder: open it again.
        setTimeout(() => window.location.reload(), 600);
      } catch (e) {
        say(fmt(w.failed, (e as Error).message), true);
      }
    });
    input.click();
  };
  // An application: a studio's project archive brings its storage, forms and published state too
  // (the editor imports the designs, the studio's server the rest); a designs-only archive goes
  // through the plugin's own dialog, as before.
  const importToApp = () => {
    const input = el('input', { type: 'file', accept: '.zip,application/zip' }) as HTMLInputElement;
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file || !editor) return;
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Zip names are stored as they are: the project marker is found without unpacking.
      if (!new TextDecoder('latin1').decode(bytes).includes('studio-project.json')) {
        editor.runCommand('pages-manager:import');
        return;
      }
      if (!window.confirm(fmt(w.importAppConfirm, file.name, remoteName))) return;
      say(w.working);
      try {
        const rep = await editor.PagesManager.importArchive(bytes, { mode: 'replace', site: true });
        const r = await api<{ published: number; files?: number; templates: number; entries: number; forms: number; warnings: string[]; errors: string[] }>(
          'POST',
          `/studio/api/app-import?app=${encodeURIComponent((target as any).app)}`,
          bytes
        );
        const errs = [...rep.errors.map((e: any) => `${e.name}: ${e.error}`), ...r.errors];
        // What luna-pages said on publishing (e.g. scripts left out without custom code), once each.
        const notes = [...new Set(r.warnings.map((x) => x.replace(/^[^:]*: /, '')))];
        say(
          fmt(w.importAppDone, rep.created + rep.updated, r.templates, r.entries, r.forms, r.published, r.files ?? 0) +
            (notes.length ? ' ' + notes.join(' ') : '') +
            (errs.length ? ' ' + fmt(w.failed, errs.join('; ')) : ''),
          !!errs.length
        );
        if (!errs.length && !notes.length) setTimeout(() => window.location.reload(), 1200);
      } catch (e) {
        say(fmt(w.failed, (e as Error).message), true);
      }
    });
    input.click();
  };
  const exportZip = () => (isRemote ? editor?.runCommand('pages-manager:export') : void exportProject());
  const importZip = () => (isRemote ? importToApp() : importProject());
  // Local folder only: the published pages as flat .html files + one style.css (and a CNAME, for
  // a custom domain) — ready to drop into a GitHub Pages repo. Unlike "Export ZIP" (the designs,
  // for working on them elsewhere), this has only what a publish already produced.
  const exportPages = isRemote
    ? null
    : async () => {
        const remembered = store.get('ghPagesDomain') || '';
        const domain = window.prompt(w.exportPagesDomainPrompt, remembered);
        if (domain === null) return;
        store.set('ghPagesDomain', domain);
        say(w.working);
        try {
          const q = domain.trim() ? `?domain=${encodeURIComponent(domain.trim())}` : '';
          const r = await fetch(`/studio/api/export-pages.zip${q}`, { headers: HEADERS });
          if (!r.ok) {
            const body = await r.json().catch(() => null);
            throw new Error((body && body.error) || `HTTP ${r.status}`);
          }
          const blob = await r.blob();
          const name = (r.headers.get('content-disposition')?.match(/filename="([^"]+)"/) || [])[1] || 'site-pages.zip';
          const url = URL.createObjectURL(blob);
          const a = el('a', { href: url, download: name });
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          say(w.exportPagesDone);
        } catch (e) {
          say(fmt(w.failed, (e as Error).message), true);
        }
      };
  let uploadFolder: (() => Promise<void>) | null = null;
  let pullFolder: (() => Promise<void>) | null = null;
  if (isRemote) {
    // The folder → this application: the plugin imports the folder's archive here.
    uploadFolder = async () => {
        if (!editor || !window.confirm(fmt(w.uploadConfirm, remoteName))) return;
        say(w.working);
        try {
          const r = await fetch('/studio/api/export.zip', { headers: HEADERS });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const rep = await editor.PagesManager.importArchive(new Uint8Array(await r.arrayBuffer()), { mode: 'replace' });
          const errs = rep.errors.map((e: any) => `${e.name}: ${e.error}`);
          // The folder's content (grapesjs-storage) and data records too.
          errs.push(...(await copyContent('/studio/local', base + '/pages')));
          // The folder's forms go to luna-forms (the same ids: the pages' forms keep working).
          if (forms) {
            const local = await api<{ items: FormJSON[] }>('GET', '/studio/local/forms/forms');
            for (const f of local.items || []) {
              try {
                await api('PUT', `${forms.api}/forms/${encodeURIComponent(f.id)}`, formWrite(f));
              } catch (e) {
                errs.push(`${f.name}: ${(e as Error).message}`);
              }
            }
            await editor.Forms?.reload();
          }
          say(fmt(w.uploaded, rep.created, rep.updated) + (errs.length ? ' ' + fmt(w.failed, errs.join('; ')) : ''), !!errs.length);
        } catch (e) {
          say(fmt(w.failed, (e as Error).message), true);
        }
    };
    // This application → the folder (work offline, keep it in git).
    pullFolder = async () => {
        if (!editor || !window.confirm(fmt(w.pullConfirm, remoteName))) return;
        say(w.working);
        try {
          const bytes: Uint8Array = await editor.PagesManager.exportArchive({ html: true });
          const r = await api<{ records: number }>('POST', '/studio/api/import', bytes);
          const errs = await copyContent(base + '/pages', '/studio/local');
          if (errs.length) throw new Error(errs.join('; '));
          // And the application's forms into forms/.
          if (forms) {
            const remote = await api<{ items: FormJSON[] }>('GET', `${forms.api}/forms`);
            for (const f of remote.items || []) await api('PUT', `/studio/local/forms/forms/${encodeURIComponent(f.id)}`, formWrite(f));
          }
          say(fmt(w.pulled, r.records));
        } catch (e) {
          say(fmt(w.failed, (e as Error).message), true);
        }
    };
  }

  // Local folder only: the published pages as an app project — React, Vue, Angular or Svelte (SSR, Node or Deno;
  // a PWA if ticked).
  const APP_WORDS = {
    react: { title: w.exportReactTitle, text: w.exportReactText },
    vue: { title: w.exportVueTitle, text: w.exportVueText },
    angular: { title: w.exportAngularTitle, text: w.exportAngularText },
    svelte: { title: w.exportSvelteTitle, text: w.exportSvelteText },
    desktop: { title: w.exportDesktopTitle, text: w.exportDesktopText },
  };
  const exportApp = isRemote
    ? null
    : async (target: 'react' | 'vue' | 'angular' | 'svelte' | 'desktop') => {
        const dlg = el('dialog', { class: 'luna-dialog', 'aria-labelledby': 'react-title' });
        const name = el('input', { id: 'react-name', type: 'text', value: store.get('reactName') || state.site || 'site', autocomplete: 'off', spellcheck: 'false' });
        const pwa = el('input', { id: 'react-pwa', type: 'checkbox' });
        pwa.checked = store.get('reactPwa') === '1';
        const desktop = el('input', { id: 'react-desktop', type: 'checkbox' });
        desktop.checked = store.get('reactDesktop') === '1';
        // The desktop app alone has neither option: it is the desktop app, without a PWA.
        const options = target === 'desktop' ? [] : [el('label', { class: 'check', for: 'react-pwa' }, pwa, el('span', {}, w.exportReactPwa)), el('label', { class: 'check', for: 'react-desktop' }, desktop, el('span', {}, w.exportDesktopToo))];
        const form = el(
          'form',
          { method: 'dialog' },
          el('h2', { id: 'react-title' }, APP_WORDS[target].title),
          el('p', { class: 'note' }, APP_WORDS[target].text),
          el('label', { for: 'react-name' }, w.exportReactName),
          name,
          ...options,
          el('div', { class: 'actions' }, el('button', { type: 'submit', value: 'cancel' }, w.cancel), el('button', { type: 'submit', value: 'go', class: 'primary', autofocus: '' }, w.exportReactGo))
        );
        dlg.append(form);
        document.body.append(dlg);
        const go = await new Promise<boolean>((resolve) => {
          dlg.addEventListener('close', () => resolve(dlg.returnValue === 'go'));
          dlg.showModal();
        });
        dlg.remove();
        if (!go) return;
        store.set('reactName', name.value.trim());
        store.set('reactPwa', pwa.checked ? '1' : '0');
        if (target !== 'desktop') store.set('reactDesktop', desktop.checked ? '1' : '0');
        say(w.working);
        try {
          const q = new URLSearchParams({ name: name.value.trim(), pwa: target !== 'desktop' && pwa.checked ? '1' : '0', desktop: target !== 'desktop' && desktop.checked ? '1' : '0' });
          const r = await fetch(`/studio/api/export-${target}.zip?${q}`, { headers: HEADERS });
          if (!r.ok) {
            const body = await r.json().catch(() => null);
            throw new Error((body && body.error) || `HTTP ${r.status}`);
          }
          const file = (r.headers.get('content-disposition')?.match(/filename="([^"]+)"/) || [])[1] || `site-${target}.zip`;
          let notes: string[] = [];
          try {
            notes = JSON.parse(decodeURIComponent(r.headers.get('x-luna-export-report') || '%5B%5D'));
          } catch {
            /* none */
          }
          const url = URL.createObjectURL(await r.blob());
          const a = el('a', { href: url, download: file });
          document.body.append(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          say(fmt(w.exportReactDone, file) + (notes.length ? ' ' + notes.join(' ') : ''));
        } catch (e) {
          say(fmt(w.failed, (e as Error).message), true);
        }
      };

  // Two buttons; what to export or import is chosen in their menus.
  const exportMenu = menuButton(w.exportMenu, [
    { label: w.exportZip, hint: isRemote ? w.exportZipHintApp : w.exportZipHint, run: exportZip },
    ...(exportPages ? [{ label: w.exportPages, hint: w.exportPagesHint, run: () => void exportPages() }] : []),
    ...(exportApp
      ? [
          { label: w.exportReact, hint: w.exportReactHint, run: () => void exportApp('react') },
          { label: w.exportVue, hint: w.exportVueHint, run: () => void exportApp('vue') },
          { label: w.exportAngular, hint: w.exportAngularHint, run: () => void exportApp('angular') },
          { label: w.exportSvelte, hint: w.exportSvelteHint, run: () => void exportApp('svelte') },
          { label: w.exportDesktop, hint: w.exportDesktopHint, run: () => void exportApp('desktop') },
        ]
      : []),
    ...(pullFolder ? (['divider', { label: w.pull, hint: w.pullHint, run: () => void pullFolder!() }] as MenuItem[]) : []),
  ]);
  const importMenu = menuButton(w.importMenu, [
    { label: w.importZip, hint: isRemote ? w.importZipHintApp : w.importZipHint, run: importZip },
    ...(uploadFolder ? (['divider', { label: w.upload, hint: w.uploadHint, run: () => void uploadFolder!() }] as MenuItem[]) : []),
  ]);

  // Claude's connection (luna-studio --mcp): a chip, green when the MCP server is there, with
  // the port of the project this tab shows; its tooltip lists the open servers of every project.
  const mcpChip = state.mcp ? el('span', { class: 'mcp', role: 'status', 'aria-live': 'polite' }, w.mcp) : null;
  let mcpOn = false;
  let mcpUrl = state.mcp?.url || '';
  let mcpList: McpServerInfo[] = state.mcpServers || [];
  let mcpProject = '';
  const portOfUrl = (u: string) => (u.match(/:(\d+)(?:[/?]|$)/) || [])[1] || '';
  const mcpPaint = () => {
    if (!mcpChip || !state.mcp) return;
    mcpChip.classList.toggle('on', mcpOn);
    const mine = mcpList.filter((x) => x.mine);
    mcpChip.textContent = `${w.mcp} :${portOfUrl(mcpUrl)}${mine.length > 1 ? ` +${mine.length - 1}` : ''}`;
    const others = mcpList.filter((x) => !x.mine);
    mcpChip.title = [
      fmt(mcpOn ? w.mcpOn : w.mcpOff, mcpUrl) + (mcpProject ? ` · ${mcpProject}` : ''),
      mine.length ? fmt(w.mcpPorts, mine.map((x) => (x.url === mcpUrl ? `${x.port} ←` : String(x.port))).join(', ')) : w.mcpNone,
      ...(others.length ? [fmt(w.mcpOthers, others.map((x) => `${x.port} ${x.project}`).join('; '))] : []),
    ].join('\n');
  };
  const mcpStatus = (on: boolean, url: string) => {
    mcpOn = on;
    mcpUrl = url;
    mcpPaint();
  };
  // Each project has its own MCP server (its Claude chat): ask the studio where this tab's is now.
  const mcpQuery = target.mode === 'remote' ? `?app=${encodeURIComponent(target.app)}&name=${encodeURIComponent(target.name)}` : '';
  const mcpWhere = async () => {
    const r = await fetch(`/studio/api/mcp${mcpQuery}`, { cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    mcpList = Array.isArray(j.servers) ? j.servers : [];
    mcpProject = j.project || '';
    if (!mcpOn && j.mcp?.url) mcpUrl = j.mcp.url;
    mcpPaint();
    return j.mcp as { url: string; token: string } | null;
  };
  mcpPaint();

  /* ---- publishing: one button in the bar for the open record ---- */
  // The local folder first; signed in to a dashboard, then (on its own confirmation) an application there.
  const dashHost = (u: string) => u.replace(/^https?:\/\//, '');
  const pubMain = el('span', { class: 'publish-main' }, w.publishNothing);
  const pubSub = el('span', { class: 'publish-sub' });
  const publishBtn = el('button', { type: 'button', class: 'publish', disabled: '' }, el('span', { class: 'publish-icon', 'aria-hidden': 'true' }), el('span', { class: 'publish-text' }, pubMain, pubSub));
  // MUI's Publish icon.
  publishBtn.querySelector('.publish-icon')!.innerHTML = '<svg viewBox="0 0 24 24"><path d="M5 4v2h14V4H5zm0 10h4v6h6v-6h4l-7-7-7 7z"/></svg>';
  publishBtn.title = isRemote
    ? fmt(w.publishTitleRemote, remoteName)
    : w.publishTitleLocal + (state.current ? ' ' + fmt(w.publishTitleDash, dashHost(state.current)) : '');
  type OpenRec = { id: string; kind: string; name: string; templateId?: string | null };
  let openRec: OpenRec | null = null;
  const where = isRemote ? fmt(w.publishToApp, remoteName) : state.current ? w.publishToFolderAndDash : w.publishToFolder;
  pubSub.textContent = where;
  const pubLabel = (r: OpenRec | null) => (!r ? w.publishNothing : r.kind === 'site' ? w.publishSite : fmt(w.publishWhat, r.name));
  const pubKind = (r: OpenRec | null) => {
    if (!r) return '';
    if (r.kind === 'page' && r.templateId) return w.kindEntry;
    return ({ site: w.kindSite, page: w.kindPage, layout: w.kindLayout, template: w.kindTemplate, component: w.kindComponent } as Record<string, string>)[r.kind] || w.kindPage;
  };
  const refreshPublish = async () => {
    const p = editor?.PagesManager;
    const id = p?.getActiveId?.();
    const r = id ? ((await p.list()) as OpenRec[]).find((x) => x.id === id) : null;
    openRec = r ? { id: r.id, kind: r.kind || 'page', name: r.name, templateId: r.templateId } : null;
    pubMain.textContent = pubLabel(openRec);
    pubSub.textContent = openRec ? `${pubKind(openRec)} · ${where}` : where;
    publishBtn.toggleAttribute('disabled', !openRec);
    publishBtn.setAttribute('aria-label', `${pubMain.textContent} — ${pubSub.textContent}`);
  };

  /** The dialog after a local publish: also to an application of the dashboard? Resolves to the app or null. */
  const askDashboard = async (r: OpenRec): Promise<{ id: string; name: string } | null> => {
    const link = await api<{ link: { app: string; name: string } | null }>('GET', '/studio/api/dashboard').catch(() => ({ link: null }));
    const dlg = el('dialog', { class: 'luna-dialog', 'aria-labelledby': 'dash-title' });
    const select = el('select', { id: 'dash-app' });
    apps.forEach((a) => select.append(el('option', { value: a.id }, a.name)));
    if (link.link && apps.some((a) => a.id === link.link!.app)) select.value = link.link.app;
    const go = el('button', { type: 'submit', value: 'go', class: 'primary' }, w.dashGo);
    if (!apps.length) go.setAttribute('disabled', '');
    const form = el(
      'form',
      { method: 'dialog' },
      el('h2', { id: 'dash-title' }, w.dashTitle),
      el('p', {}, fmt(w.dashText, r.kind === 'site' ? w.publishSite : r.name, dashHost(state.current || ''))),
      apps.length ? el('label', { for: 'dash-app' }, w.dashApp) : el('p', { class: 'note' }, w.dashNoApps),
      ...(apps.length ? [select, el('p', { class: 'note' }, w.dashNote)] : []),
      el('div', { class: 'actions' }, el('button', { type: 'submit', value: 'skip', autofocus: '' }, w.dashSkip), go)
    );
    dlg.append(form);
    document.body.append(dlg);
    return new Promise((resolve) => {
      dlg.addEventListener('close', () => {
        const app = dlg.returnValue === 'go' ? apps.find((a) => a.id === select.value) : null;
        dlg.remove();
        resolve(app ? { id: app.id, name: app.name } : null);
      });
      dlg.showModal();
    });
  };

  publishBtn.addEventListener('click', async () => {
    const p = editor?.PagesManager;
    const r = openRec;
    if (!p || !r) return;
    publishBtn.setAttribute('disabled', '');
    try {
      say(w.working);
      await p.publish(r.id);
      // Signed in to a dashboard, with the local folder open: an application there too, if confirmed.
      if (isRemote || !state.current) return;
      if (r.kind === 'page' && r.templateId) return say(w.dashEntry);
      const app = await askDashboard(r);
      if (!app) return;
      say(w.working);
      const rep = await api<{ records: Array<{ name: string; created: boolean; published: boolean }>; warnings: string[] }>('POST', '/studio/api/dashboard/publish', {
        kind: r.kind,
        id: r.id,
        app: app.id,
        name: app.name,
      });
      const added = rep.records.filter((x) => x.created).map((x) => x.name);
      say(
        fmt(w.dashDone, app.name, r.kind === 'site' ? w.publishSite : r.name) +
          (added.length ? ' ' + fmt(w.dashAdded, added.join(', ')) : '') +
          (rep.warnings.length ? ' ' + rep.warnings.join(' ') : ''),
        !!rep.warnings.length
      );
    } catch (e) {
      say(fmt(w.failed, (e as Error).message), true);
    } finally {
      publishBtn.toggleAttribute('disabled', !openRec);
    }
  });

  bar.append(
    el('span', { class: 'title' }, 'Luna Studio'),
    picker,
    el('span', { class: 'spacer' }),
    status,
    ...(mcpChip ? [mcpChip] : []),
    preview,
    publishBtn,
    exportMenu,
    importMenu,
    signBtn,
    toggle(
      (['en', 'ru'] as const).map((l) => [l.toUpperCase(), l === 'ru' ? 'Русский' : 'English', l === lang, () => setPref('lang', l)]),
      'Language'
    ),
    toggle(
      (['light', 'system', 'dark'] as const).map((t) => [t, w[t], t === theme, () => setPref('theme', t), ICONS[t]]),
      'Theme'
    )
  );
  if (state.edited.length && !isRemote) say(fmt(w.editedOutside, state.edited.length));

  /* ---- the footer: the version and where the editor works ---- */
  const foot = document.getElementById('foot');
  if (foot) {
    const where = isRemote ? `${remoteName} · ${(target as Extract<Target, { mode: 'remote' }>).url}` : state.dir;
    foot.append(
      el('span', { class: 'version', title: 'luna-studio' }, `Luna Studio ${VERSION}`),
      el('span', { class: 'spacer' }),
      el('span', { class: 'where', title: where }, where)
    );
  }

  /* ---- what Claude (MCP) may ask of this page besides the editor ---- */
  type AppItem = { id: string; name: string; owner?: boolean; access?: Record<string, string> };
  const mcpApps = async (): Promise<AppItem[]> => (state.current ? (await api<{ items?: AppItem[] }>('GET', '/studio/api/apps')).items || [] : []);
  const mcpHandlers = {
    /** The dashboard, its applications with what the role may do, and where this folder publishes to. */
    async dashboard_apps() {
      if (!state.current) return { dashboard: null, hint: 'The studio is not signed in to a dashboard: the user signs in from the studio\'s bar.' };
      const link = isRemote ? null : (await api<{ link: { app: string; name: string } | null }>('GET', '/studio/api/dashboard').catch(() => ({ link: null }))).link;
      return {
        dashboard: state.current,
        open: isRemote ? { app: (target as any).app, name: remoteName } : 'the local folder',
        ...(isRemote ? {} : { publishesTo: link ? { app: link.app, name: link.name } : null }),
        // Someone else's application shared with the user: the level per section (none, view, edit, publish, manage).
        apps: (await mcpApps()).map((a) => ({ id: a.id, name: a.name, ...(a.owner === false && a.access ? { shared: true, access: a.access } : {}) })),
      };
    },
    /** A record of the local folder, published here, goes to an application; its pictures and fonts become the application's files. */
    async publish_to_dashboard(q: { id?: string; app?: string }) {
      const p = editor?.PagesManager;
      if (!p) throw new Error('The editor is not ready.');
      if (isRemote) throw new Error('This project is the application itself: publish puts a record live there.');
      if (!state.current) throw new Error('The studio is not signed in to a dashboard: the user signs in from the studio\'s bar.');
      const id = q.id || p.getActiveId();
      const r = (await p.list()).find((x: any) => x.id === id);
      if (!r) throw new Error('No such record: ' + id);
      if ((r.kind || 'page') === 'page' && r.templateId) throw new Error('A data record goes to the dashboard with its content, not one by one: the user opens the application in the studio and chooses Import → From the local folder (it brings the pages, their data and the files).');
      const all = await mcpApps();
      const link = (await api<{ link: { app: string; name: string } | null }>('GET', '/studio/api/dashboard').catch(() => ({ link: null }))).link;
      const want = String(q.app || link?.app || '').toLowerCase();
      const app = all.find((a) => a.id.toLowerCase() === want) || all.find((a) => a.name.toLowerCase() === want);
      if (!app) throw new Error((q.app ? `No application "${q.app}" in ${state.current}.` : 'This folder has not been published to an application yet: name one (app).') + ` Applications: ${all.map((a) => `${a.name} (${a.id})`).join(', ') || 'none'}.`);
      const rep = await api<{ records: unknown[]; warnings: string[] }>('POST', '/studio/api/dashboard/publish', { kind: r.kind || 'page', id: r.id, app: app.id, name: app.name });
      return { ...rep, app: { id: app.id, name: app.name }, dashboard: state.current };
    },
  };

  /* ---- the editor ---- */
  await loadBundle('/editor');
  editor = mount({
    container: editorBox,
    pagesApi: isRemote ? `${base}/pages/editor` : '/studio/local/editor',
    contentApi: isRemote ? `${base}/pages/content` : '/studio/local/content',
    headers: () => HEADERS,
    // One cache per target, so a local folder and an application never mix.
    cacheDbName: isRemote ? `luna-studio-${(target as any).url}-${(target as any).app}` : `luna-studio-local-${state.dir}`,
    files: isRemote ? { api: `${base}/files`, max: 10 * 1024 * 1024, headers: () => HEADERS } : null,
    forms,
    darkreader: '/editor/darkreader.js',
    jodit: { js: '/editor/jodit.fat.min.js', css: '/editor/jodit.fat.min.css' },
    lang,
    fonts: '/studio/fonts',
    icons: '/editor/font-awesome.min.css',
    tui: { script: TUI_SCRIPTS.map((f) => `/editor/${f}`), style: TUI_STYLES.map((f) => `/editor/${f}`) },
    callbacks: { dropbox: '/editor/dropbox-callback.html', microsoft: '/editor/microsoft-callback.html' },
    status: say,
    pagesOptions: { archiveName: () => `${(isRemote ? remoteName : state.site) || 'site'}-${new Date().toISOString().slice(0, 10)}` },
    mcp: state.mcp ? { url: state.mcp.url, token: state.mcp.token, onStatus: mcpStatus, resolve: mcpWhere, handlers: mcpHandlers } : null,
    // The sign-in settings start from the application's Luna (its own services).
    auth: isRemote ? lunaServices((target as any).url) : {},
  });
  // The publish button lives in the bar now: follow the open record, and hide the pages panel's own ▲.
  editor.on('pages-manager:open pages-manager:change pages-manager:ready', () => void refreshPublish().catch(() => undefined));
  if (!isRemote) {
    // The pages panel's own Export / Import ZIP: the whole folder too, as the bar's menus.
    editor.Commands.add('pages-manager:export', { run: () => void exportProject() });
    editor.Commands.add('pages-manager:import', { run: () => importProject() });
  }
  editor.onReady(() => void refreshPublish().catch(() => undefined));
  const hidePanelPublish = () => {
    const b = [...document.querySelectorAll<HTMLButtonElement>('.gjsp-tools .gjsp-btn')].find((x) => x.textContent === '▲');
    if (b) b.hidden = true;
    return !!b;
  };
  if (!hidePanelPublish()) {
    const mo = new MutationObserver(() => hidePanelPublish() && mo.disconnect());
    mo.observe(document.body, { childList: true, subtree: true });
  }
}

/**
 * luna-auth's and luna-pages' public addresses next to a dashboard, the way
 * the dashboard names them itself: dashboard.example.com → auth.example.com,
 * pages.example.com; a local dashboard → its local ports.
 */
function lunaServices(dashboard: string): { auth?: string; pages?: string } {
  try {
    const u = new URL(dashboard);
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
      return { auth: `${u.protocol}//${u.hostname}:8081`, pages: `${u.protocol}//${u.hostname}:8082` };
    }
    const [first, ...rest] = u.hostname.split('.');
    if (first !== 'dashboard' || !rest.length) return {};
    const host = (name: string) => `${u.protocol}//${[name, ...rest].join('.')}${u.port ? ':' + u.port : ''}`;
    return { auth: host('auth'), pages: host('pages') };
  } catch {
    return {};
  }
}

main().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre class="fatal">${String((e as Error).message).replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</pre>`);
});
