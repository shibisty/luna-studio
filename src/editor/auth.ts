/**
 * Sign-in components for the editor: a button that opens the sign-in
 * window, a sign-out button, parts of a page only for signed-in visitors or
 * only for guests, a user menu, a profile form and the visitor's name and
 * email (`{{user.name}}`, `{{profile.city}}`…). Dropped on a page or a
 * layout and published, they work on the site through the sign-in runtime
 * (`src/runtime/auth.ts`, which luna-pages serves), with luna-auth.
 *
 * Also:
 * - the *Access* tab of a page's properties: everyone, only signed-in
 *   visitors (luna-pages then gives the body only with a visitor's token),
 *   only guests (a sign-in page), or as the parent page; and where a
 *   visitor the page is not for is sent;
 * - the site's sign-in settings (a button in the options panel): luna-auth's
 *   and luna-pages' public addresses, the project's browser key (`pk_…`),
 *   the window's language and look; kept in the site's values (`auth.*`);
 * - on publish, those settings go on every page and layout that needs them
 *   as `<script type="application/json" data-luna-auth-config>` (data, which
 *   luna-pages keeps without custom code).
 */

type AnyEditor = any;

export const CONFIG_ATTR = 'data-luna-auth-config';

/** The site values the settings are kept in. */
export const SITE_KEYS = {
  auth: 'auth.url',
  pages: 'auth.pages',
  key: 'auth.key',
  lang: 'auth.lang',
  accent: 'auth.theme.accent',
  radius: 'auth.theme.radius',
} as const;

const EN = {
  category: 'Sign-in',
  signIn: 'Sign in',
  signOut: 'Sign out',
  signInButton: 'Sign-in button',
  signUpButton: 'Sign-up button',
  signOutButton: 'Sign-out button',
  userMenu: 'User menu',
  forUsers: 'Only for signed-in',
  forGuests: 'Only for guests',
  forUsersText: 'Visible to signed-in visitors only. Hello, {{user.name}}!',
  forGuestsText: 'Visible to visitors who are not signed in.',
  profileForm: 'Profile form',
  userName: 'User name',
  userEmail: 'User email',
  name: 'Name',
  email: 'Email',
  save: 'Save',
  createAccount: 'Create an account',
  // traits
  after: 'Then go to',
  afterHint: 'An address of the site, e.g. /account (empty: stay)',
  opens: 'Opens',
  tabSignIn: 'Sign in',
  tabSignUp: 'Create an account',
  showTo: 'Show to',
  users: 'Signed-in visitors',
  guests: 'Guests',
  // page access
  access: 'Access',
  accessTitle: 'Who can open this page',
  accessInherit: 'As the parent page (everyone at the top)',
  accessPublic: 'Everyone',
  accessUsers: 'Only signed-in visitors',
  accessGuests: 'Only guests (e.g. a sign-in page)',
  redirectUsers: 'Send guests to (empty: show the sign-in window)',
  redirectGuests: 'Send signed-in visitors to (empty: the home page)',
  accessNote: 'A page only for signed-in visitors is given out by luna-pages only to a visitor it checked with luna-auth; others get the layout and a sign-in prompt. Pages under it follow it.',
  badRedirect: 'The address must start with / (an address of this site).',
  // settings
  settings: 'Sign-in settings',
  settingsNote: "Visitors sign in to luna-auth with the project's browser key. Create a key with the auth:login and pages:read scopes in the Luna dashboard and allow the site's addresses (origins) in it.",
  authUrl: 'luna-auth address',
  pagesUrl: 'luna-pages address',
  key: "Project's browser key (pk_…)",
  lang: 'Language of the sign-in window',
  langAuto: 'As the page',
  accent: 'Accent color',
  radius: 'Corner radius',
  saveSettings: 'Save',
  cancel: 'Cancel',
  secretKey: 'This is a server key (sk_…): it must never be on a site. Use a browser key (pk_…).',
  badUrl: 'An https address (http only for localhost).',
  settingsSaved: 'Sign-in settings saved. Publish the pages again to apply them.',
  notSetUp: 'Sign-in is not set up yet: open the sign-in settings (the user icon in the top panel).',
};

const RU: typeof EN = {
  category: 'Вход',
  signIn: 'Войти',
  signOut: 'Выйти',
  signInButton: 'Кнопка входа',
  signUpButton: 'Кнопка регистрации',
  signOutButton: 'Кнопка выхода',
  userMenu: 'Меню пользователя',
  forUsers: 'Только для вошедших',
  forGuests: 'Только для гостей',
  forUsersText: 'Видно только вошедшим. Здравствуйте, {{user.name}}!',
  forGuestsText: 'Видно только тем, кто не вошёл.',
  profileForm: 'Форма профиля',
  userName: 'Имя пользователя',
  userEmail: 'Email пользователя',
  name: 'Имя',
  email: 'Email',
  save: 'Сохранить',
  createAccount: 'Регистрация',
  after: 'Затем перейти на',
  afterHint: 'Адрес сайта, например /account (пусто — остаться)',
  opens: 'Открывает',
  tabSignIn: 'Вход',
  tabSignUp: 'Регистрацию',
  showTo: 'Показывать',
  users: 'Вошедшим',
  guests: 'Гостям',
  access: 'Доступ',
  accessTitle: 'Кто может открыть страницу',
  accessInherit: 'Как у родительской страницы (вверху — все)',
  accessPublic: 'Все',
  accessUsers: 'Только вошедшие',
  accessGuests: 'Только гости (например, страница входа)',
  redirectUsers: 'Куда отправлять гостей (пусто — окно входа)',
  redirectGuests: 'Куда отправлять вошедших (пусто — на главную)',
  accessNote: 'Страницу только для вошедших luna-pages отдаёт лишь посетителю, которого проверил luna-auth; остальные получают макет и приглашение войти. Вложенные страницы наследуют доступ.',
  badRedirect: 'Адрес должен начинаться с / (адрес этого сайта).',
  settings: 'Настройки входа',
  settingsNote: 'Посетители входят в luna-auth по браузерному ключу проекта. Создайте в дашборде Luna ключ со скоупами auth:login и pages:read и разрешите в нём адреса сайта (origins).',
  authUrl: 'Адрес luna-auth',
  pagesUrl: 'Адрес luna-pages',
  key: 'Браузерный ключ проекта (pk_…)',
  lang: 'Язык окна входа',
  langAuto: 'Как у страницы',
  accent: 'Акцентный цвет',
  radius: 'Скругление углов',
  saveSettings: 'Сохранить',
  cancel: 'Отмена',
  secretKey: 'Это серверный ключ (sk_…): ему не место на сайте. Нужен браузерный ключ (pk_…).',
  badUrl: 'Нужен адрес https (http — только для localhost).',
  settingsSaved: 'Настройки входа сохранены. Опубликуйте страницы снова, чтобы они применились.',
  notSetUp: 'Вход ещё не настроен: откройте настройки входа (значок пользователя на верхней панели).',
};

export type AuthTexts = typeof EN;

export interface AuthEditorOptions {
  /** `ru` for Russian; English otherwise. */
  lang?: string;
  /** luna-auth's and luna-pages' public addresses when the site has none yet. */
  defaults?: { auth?: string; pages?: string };
  texts?: Partial<AuthTexts>;
  /** Where messages go (the studio's status bar). */
  say?: (text: string, isError: boolean) => void;
}

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** An https address, or http on the developer's machine (luna-pages keeps no other). */
export function validServiceUrl(s: string): boolean {
  try {
    const u = new URL(s.trim());
    if (u.username || u.password || u.search || u.hash) return false;
    if (u.protocol === 'https:') return true;
    if (u.protocol !== 'http:') return false;
    const h = u.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost') || h.endsWith('.test');
  } catch {
    return false;
  }
}

/** An address of the site itself. */
export const validSitePath = (s: string) => /^\/(?!\/)[^\s"'<>\\]*$/.test(s);

/** The settings element for a record's published markup ('' when it needs none). */
export function configMarkup(
  site: Record<string, unknown>,
  defaults: { auth?: string; pages?: string },
  html: string,
  kind: string,
  values: Record<string, unknown> | undefined
): string {
  if (kind !== 'page' && kind !== 'layout') return '';
  const access = kind === 'page' && values ? String(values.access || '') : '';
  const redirect = kind === 'page' && values ? String(values['access.redirect'] || '') : '';
  const uses = /\bdata-luna-auth(-show)?=/.test(html) || /\{\{\s*(user|profile)\./.test(html);
  if (!uses && !access) return '';
  const str = (k: string) => (typeof site[k] === 'string' ? (site[k] as string).trim() : '');
  const cfg: Record<string, unknown> = {};
  const auth = str(SITE_KEYS.auth) || defaults.auth || '';
  const pages = str(SITE_KEYS.pages) || defaults.pages || '';
  if (auth) cfg.auth = auth.replace(/\/+$/, '');
  if (pages) cfg.pages = pages.replace(/\/+$/, '');
  const key = str(SITE_KEYS.key);
  if (key.startsWith('pk_')) cfg.key = key;
  if (str(SITE_KEYS.lang)) cfg.lang = str(SITE_KEYS.lang);
  const theme: Record<string, string> = {};
  if (str(SITE_KEYS.accent)) theme.accent = str(SITE_KEYS.accent);
  if (str(SITE_KEYS.radius)) theme.radius = str(SITE_KEYS.radius);
  if (Object.keys(theme).length) cfg.theme = theme;
  if (access === 'users' || access === 'guests' || access === 'public') {
    cfg.page = { access, ...(redirect && validSitePath(redirect) ? { redirect } : {}) };
  }
  return '<script type="application/json" ' + CONFIG_ATTR + '>' + JSON.stringify(cfg).replace(/</g, '\\u003c') + '</script>';
}

/** Hides parts for signed-in visitors until the runtime has run (no flash of them for guests). */
const HIDE_RULE = 'html:not([data-luna-auth-state]) [data-luna-auth-show="users"]';

/** The editor plugin. */
export function lunaAuth(opts: AuthEditorOptions = {}) {
  const t: AuthTexts = { ...(String(opts.lang || '').startsWith('ru') ? RU : EN), ...(opts.texts || {}) };
  const say = opts.say || (() => undefined);
  const defaults = opts.defaults || {};

  return (editor: AnyEditor) => {
    const dc = editor.DomComponents;
    const attrOf = (el: any, a: string) => (el && el.getAttribute ? el.getAttribute(a) : null);
    const afterTrait = { type: 'text', name: 'data-luna-auth-after', label: t.after, placeholder: t.afterHint };

    dc.addType('luna-auth-signin', {
      extend: 'text',
      isComponent: (el: any) => ['signin', 'signup'].includes(attrOf(el, 'data-luna-auth') || ''),
      model: {
        defaults: {
          name: t.signInButton,
          tagName: 'button',
          attributes: { type: 'button', 'data-luna-auth': 'signin' },
          components: t.signIn,
          traits: [
            {
              type: 'select',
              name: 'data-luna-auth-tab',
              label: t.opens,
              options: [
                { id: '', name: t.tabSignIn },
                { id: 'signup', name: t.tabSignUp },
              ],
            },
            afterTrait,
          ],
        },
      },
    });
    dc.addType('luna-auth-signout', {
      extend: 'text',
      isComponent: (el: any) => attrOf(el, 'data-luna-auth') === 'signout',
      model: {
        defaults: {
          name: t.signOutButton,
          tagName: 'button',
          attributes: { type: 'button', 'data-luna-auth': 'signout' },
          components: t.signOut,
          traits: [{ ...afterTrait, label: t.after }],
        },
      },
    });
    dc.addType('luna-auth-show', {
      isComponent: (el: any) => !!attrOf(el, 'data-luna-auth-show'),
      model: {
        defaults: {
          name: t.forUsers,
          attributes: { 'data-luna-auth-show': 'users' },
          traits: [
            {
              type: 'select',
              name: 'data-luna-auth-show',
              label: t.showTo,
              options: [
                { id: 'users', name: t.users },
                { id: 'guests', name: t.guests },
              ],
            },
          ],
        },
        init(this: any) {
          const name = () => this.set('name', this.getAttributes()['data-luna-auth-show'] === 'guests' ? t.forGuests : t.forUsers);
          name();
          this.on('change:attributes:data-luna-auth-show', name);
        },
      },
    });
    dc.addType('luna-auth-profile', {
      isComponent: (el: any) => el && el.tagName === 'FORM' && attrOf(el, 'data-luna-auth') === 'profile',
      model: { defaults: { name: t.profileForm, tagName: 'form', attributes: { 'data-luna-auth': 'profile' }, droppable: true } },
    });

    /* ---- blocks ---- */
    const bm = editor.Blocks;
    const category = { id: 'luna-auth', label: t.category, open: false };
    const btnStyle =
      '<style>.luna-auth-btn{display:inline-block;padding:8px 16px;border:0;border-radius:6px;background:#3b5bdb;color:#fff;font:inherit;cursor:pointer}' +
      '.luna-auth-btn.luna-auth-btn--ghost{background:transparent;color:inherit;border:1px solid currentColor}' +
      '.luna-auth-menu{display:flex;gap:12px;align-items:center}' +
      '.luna-auth-section{padding:16px}' +
      '.luna-auth-profile{display:flex;flex-direction:column;gap:12px;max-width:420px}' +
      '.luna-auth-profile label{display:flex;flex-direction:column;gap:4px}' +
      '.luna-auth-profile input{padding:8px 10px;border:1px solid #cfd4dc;border-radius:6px;font:inherit}</style>';
    const add = (id: string, label: string, icon: string, content: string) =>
      bm.add('luna-auth-' + id, { label, category, media: `<i class="fa ${icon}" style="font-size:28px"></i>`, content: content + btnStyle });

    add('signin', t.signInButton, 'fa-sign-in', `<button type="button" data-luna-auth="signin" class="luna-auth-btn">${esc(t.signIn)}</button>`);
    add('signup', t.signUpButton, 'fa-user-plus', `<button type="button" data-luna-auth="signin" data-luna-auth-tab="signup" class="luna-auth-btn">${esc(t.createAccount)}</button>`);
    add('signout', t.signOutButton, 'fa-sign-out', `<button type="button" data-luna-auth="signout" class="luna-auth-btn luna-auth-btn--ghost">${esc(t.signOut)}</button>`);
    add(
      'menu',
      t.userMenu,
      'fa-user-circle',
      `<div class="luna-auth-menu"><button type="button" data-luna-auth="signin" class="luna-auth-btn">${esc(t.signIn)}</button>` +
        `<div data-luna-auth-show="users" class="luna-auth-menu"><span>{{user.name}}</span>` +
        `<button type="button" data-luna-auth="signout" class="luna-auth-btn luna-auth-btn--ghost">${esc(t.signOut)}</button></div></div>`
    );
    add('users', t.forUsers, 'fa-lock', `<section data-luna-auth-show="users" class="luna-auth-section"><p>${esc(t.forUsersText)}</p></section>`);
    add('guests', t.forGuests, 'fa-unlock', `<section data-luna-auth-show="guests" class="luna-auth-section"><p>${esc(t.forGuestsText)}</p></section>`);
    add(
      'profile',
      t.profileForm,
      'fa-id-card-o',
      `<form data-luna-auth="profile" class="luna-auth-profile">` +
        `<label>${esc(t.name)}<input type="text" name="profile.name"/></label>` +
        `<label>${esc(t.email)}<input type="email" name="user.email" readonly/></label>` +
        `<button type="submit" class="luna-auth-btn">${esc(t.save)}</button><p data-luna-auth-status=""></p></form>`
    );
    add('name', t.userName, 'fa-user', `<span>{{user.name}}</span>`);
    add('email', t.userEmail, 'fa-envelope-o', `<span>{{user.email}}</span>`);

    /* ---- the canvas: parts for one kind of visitor are outlined, all shown ---- */
    editor.on('canvas:frame:load', ({ window: win }: { window: Window }) => {
      const doc = win.document;
      doc.documentElement.setAttribute('data-luna-auth-state', 'editor');
      const st = doc.createElement('style');
      st.setAttribute('data-luna-auth-editor', '');
      st.textContent =
        '[data-luna-auth-show="users"]{outline:1px dashed #7c5cff;outline-offset:-1px}' +
        '[data-luna-auth-show="guests"]{outline:1px dashed #f59f00;outline-offset:-1px}';
      doc.head.appendChild(st);
    });
    // The rule that hides parts for signed-in visitors before the runtime ran, in the record's CSS.
    let warned = false;
    editor.on('component:add', (c: any) => {
      const uses = (m: any): boolean =>
        !!(m.getAttributes && (m.getAttributes()['data-luna-auth-show'] === 'users' || m.getAttributes()['data-luna-auth'])) ||
        (m.components && m.components().some((x: any) => uses(x)));
      if (!uses(c)) return;
      if (!editor.Css.getRule(HIDE_RULE)) editor.Css.setRule(HIDE_RULE, { display: 'none' });
      if (!warned) {
        warned = true;
        void siteValues().then((s) => {
          if (!String(s[SITE_KEYS.key] || '').startsWith('pk_')) say(t.notSetUp, true);
        });
      }
    });

    /* ---- the site's settings ---- */
    const siteValues = async (): Promise<Record<string, unknown>> => {
      const pm = editor.PagesManager;
      try {
        return (pm && pm.seo && (await pm.seo.site())) || {};
      } catch {
        return {};
      }
    };

    editor.Commands.add('luna-auth:settings', {
      run: async (ed: AnyEditor) => {
        const s = await siteValues();
        const v = (k: string) => esc(String(s[k] ?? ''));
        const box = document.createElement('div');
        box.className = 'luna-auth-settings';
        box.innerHTML =
          `<p class="luna-auth-settings__note">${esc(t.settingsNote)}</p>` +
          `<label>${esc(t.authUrl)}<input name="auth" type="url" placeholder="${esc(defaults.auth || 'https://auth.example.com')}" value="${v(SITE_KEYS.auth)}"></label>` +
          `<label>${esc(t.pagesUrl)}<input name="pages" type="url" placeholder="${esc(defaults.pages || 'https://pages.example.com')}" value="${v(SITE_KEYS.pages)}"></label>` +
          `<label>${esc(t.key)}<input name="key" type="text" spellcheck="false" autocomplete="off" placeholder="pk_live_…" value="${v(SITE_KEYS.key)}"></label>` +
          `<label>${esc(t.lang)}<select name="lang">` +
          [
            ['', t.langAuto],
            ['en', 'English'],
            ['ru', 'Русский'],
            ['uk', 'Українська'],
          ]
            .map(([k, n]) => `<option value="${k}"${String(s[SITE_KEYS.lang] || '') === k ? ' selected' : ''}>${esc(n)}</option>`)
            .join('') +
          `</select></label>` +
          `<div class="luna-auth-settings__row"><label>${esc(t.accent)}<input name="accent" type="color" value="${v(SITE_KEYS.accent) || '#3b5bdb'}"></label>` +
          `<label>${esc(t.radius)}<input name="radius" type="text" placeholder="14px" value="${v(SITE_KEYS.radius)}"></label></div>` +
          `<p class="luna-auth-settings__error" role="alert" hidden></p>` +
          `<div class="luna-auth-settings__buttons"><button type="button" data-act="cancel">${esc(t.cancel)}</button>` +
          `<button type="button" data-act="save" class="luna-auth-settings__primary">${esc(t.saveSettings)}</button></div>`;
        const style = document.createElement('style');
        style.textContent =
          '.luna-auth-settings{display:flex;flex-direction:column;gap:12px;font-size:13px}' +
          '.luna-auth-settings label{display:flex;flex-direction:column;gap:4px}' +
          '.luna-auth-settings input,.luna-auth-settings select{padding:6px 8px;font:inherit;border-radius:4px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit}' +
          '.luna-auth-settings input[type=color]{padding:0;height:32px}' +
          '.luna-auth-settings__row{display:flex;gap:12px}.luna-auth-settings__row label{flex:1}' +
          '.luna-auth-settings__note{margin:0;opacity:.8;line-height:1.4}' +
          '.luna-auth-settings__error{margin:0;color:#e03131}' +
          '.luna-auth-settings__buttons{display:flex;justify-content:flex-end;gap:8px}' +
          '.luna-auth-settings__buttons button{padding:6px 14px;font:inherit;border-radius:4px;cursor:pointer;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit}' +
          '.luna-auth-settings__primary{background:#3b5bdb!important;color:#fff!important;border-color:#3b5bdb!important}';
        box.prepend(style);
        const err = box.querySelector('.luna-auth-settings__error') as HTMLElement;
        const field = (n: string) => (box.querySelector(`[name="${n}"]`) as HTMLInputElement).value.trim();
        const modal = ed.Modal;
        box.querySelector('[data-act="cancel"]')!.addEventListener('click', () => modal.close());
        box.querySelector('[data-act="save"]')!.addEventListener('click', async () => {
          const auth = field('auth');
          const pages = field('pages');
          const key = field('key');
          let problem = '';
          if (key.startsWith('sk_')) problem = t.secretKey;
          else if ((auth && !validServiceUrl(auth)) || (pages && !validServiceUrl(pages))) problem = t.badUrl;
          if (problem) {
            err.textContent = problem;
            err.hidden = false;
            return;
          }
          const radius = field('radius');
          await editor.PagesManager.seo.setSite({
            [SITE_KEYS.auth]: auth || null,
            [SITE_KEYS.pages]: pages || null,
            [SITE_KEYS.key]: key || null,
            [SITE_KEYS.lang]: field('lang') || null,
            [SITE_KEYS.accent]: field('accent') && field('accent').toLowerCase() !== '#3b5bdb' ? field('accent') : null,
            [SITE_KEYS.radius]: /^\d{1,3}(px|rem|em|%)$/.test(radius) ? radius : null,
          });
          modal.close();
          say(t.settingsSaved, false);
        });
        modal.setTitle(t.settings).setContent(box).open();
      },
    });
    editor.onReady(() => {
      const panel = editor.Panels.getPanel('options');
      if (panel && !editor.Panels.getButton('options', 'luna-auth-settings')) {
        editor.Panels.addButton('options', {
          id: 'luna-auth-settings',
          className: 'fa fa-user-circle-o',
          command: (ed: AnyEditor) => ed.runCommand('luna-auth:settings'),
          attributes: { title: t.settings },
        });
      }
    });

    /* ---- a page's access ---- */
    editor.on('pages-manager:record-form', (req: { mode: string; record: any; sections: any[] }) => {
      const rec = req.record;
      if (rec && rec.kind && rec.kind !== 'page') return;
      const vals = (rec && rec.values) || {};
      const cur = ['public', 'users', 'guests'].includes(vals.access) ? vals.access : '';
      const el = document.createElement('div');
      el.className = 'luna-auth-access';
      const opt = (v: string, label: string) =>
        `<label style="display:flex;gap:6px;align-items:center;margin:4px 0"><input type="radio" name="luna-auth-access" value="${v}"${cur === v ? ' checked' : ''}> ${esc(label)}</label>`;
      el.innerHTML =
        `<div style="font-weight:600;margin-bottom:4px">${esc(t.accessTitle)}</div>` +
        opt('', t.accessInherit) +
        opt('public', t.accessPublic) +
        opt('users', t.accessUsers) +
        opt('guests', t.accessGuests) +
        `<label class="luna-auth-access__redirect" style="display:flex;flex-direction:column;gap:4px;margin-top:8px"><span></span>` +
        `<input type="text" name="luna-auth-redirect" list="luna-auth-pages" placeholder="/login" value="${esc(String(vals['access.redirect'] || ''))}"></label>` +
        `<datalist id="luna-auth-pages"></datalist>` +
        `<p style="margin:8px 0 0;opacity:.75;font-size:12px;line-height:1.4">${esc(t.accessNote)}</p>`;
      const redirectBox = el.querySelector('.luna-auth-access__redirect') as HTMLElement;
      const sync = () => {
        const a = (el.querySelector('input[name="luna-auth-access"]:checked') as HTMLInputElement | null)?.value || '';
        redirectBox.hidden = a !== 'users' && a !== 'guests';
        redirectBox.querySelector('span')!.textContent = a === 'guests' ? t.redirectGuests : t.redirectUsers;
      };
      el.addEventListener('change', sync);
      sync();
      // The site's addresses to choose from.
      void Promise.resolve(editor.PagesManager?.list?.())
        .then((list: any[] = []) => {
          const dl = el.querySelector('datalist')!;
          list.filter((r) => (!r.kind || r.kind === 'page') && r.slug && !r.dataOf).forEach((r) => {
            const o = document.createElement('option');
            o.value = r.slug;
            o.label = r.name;
            dl.append(o);
          });
        })
        .catch(() => undefined);
      req.sections.push({
        id: 'luna-auth-access',
        label: t.access,
        tab: true,
        el,
        values: () => {
          const a = (el.querySelector('input[name="luna-auth-access"]:checked') as HTMLInputElement | null)?.value || '';
          const r = (el.querySelector('input[name="luna-auth-redirect"]') as HTMLInputElement).value.trim();
          return { access: a || null, 'access.redirect': (a === 'users' || a === 'guests') && r ? r : null };
        },
        validate: () => {
          const r = (el.querySelector('input[name="luna-auth-redirect"]') as HTMLInputElement).value.trim();
          return r && !redirectBox.hidden && !validSitePath(r) ? t.badRedirect : null;
        },
      });
    });

    /** The publish hook: the settings on the records that need them. */
    (editor as any).LunaAuth = {
      texts: t,
      markup: async (out: { html: string; css: string; kind: string; record?: any }) => {
        const tag = configMarkup(await siteValues(), defaults, out.html, out.kind, out.record && out.record.values);
        if (!tag) return;
        return { html: out.html + '\n' + tag, css: out.css };
      },
    };
  };
}
