/**
 * The sign-in runtime of published pages (`luna-auth.js`): the part of
 * Luna Studio's sign-in components that runs on the site. luna-pages
 * serves it at `/runtime/auth.js` and lists it in `Rendered.scripts`; a
 * static export carries a copy.
 *
 * It reads the settings the editor published on the page and its layout,
 * `<script type="application/json" data-luna-auth-config>`, then:
 * - signs visitors in to luna-auth with the project's browser key, in a
 *   window of its own (sign in, create an account, forgotten password, a
 *   new password from the reset link), and keeps their tokens (refreshed
 *   before they expire, one refresh at a time across tabs);
 * - shows `[data-luna-auth-show="users"]` to signed-in visitors and
 *   `[data-luna-auth-show="guests"]` to the others; hides the sign-in
 *   buttons (`[data-luna-auth="signin"]`) of signed-in visitors and the
 *   sign-out buttons of the others;
 * - fills `{{user.email}}`, `{{user.username}}`, `{{user.name}}`,
 *   `{{user.id}}` and `{{profile.<key>}}` (the visitor's luna-auth data) in
 *   text and in a few attributes;
 * - sends a profile form (`form[data-luna-auth="profile"]`): its
 *   `profile.*` inputs go to luna-auth with the visitor's token;
 * - puts the body of a page only for signed-in visitors in place of its
 *   gate (`[data-luna-auth-gate]`), fetched from luna-pages with the token;
 *   a guest is sent to the page's sign-in address or gets the window;
 * - sends signed-in visitors away from a page only for guests.
 *
 * In a sandboxed preview (an opaque origin: luna-studio's and the
 * dashboard's previews) nothing is sent anywhere: a switch shows the page
 * as a guest or as a sample visitor.
 *
 * `window.lunaAuth` and the `luna-auth:change` event (on document) let a
 * site's own scripts (blueprints) use the visitor and their token.
 */

type Access = 'public' | 'users' | 'guests';

export interface AuthConfig {
  auth?: string;
  pages?: string;
  key?: string;
  lang?: string;
  texts?: Record<string, string>;
  theme?: Record<string, string>;
  page?: { access?: Access; redirect?: string };
}

export interface User {
  id: string;
  email: string;
  username?: string | null;
  email_verified?: boolean;
}

interface Session {
  access: string;
  refresh: string;
  /** When the access token expires (ms). */
  exp: number;
  user?: User;
  data?: Record<string, string>;
}

export const CONFIG_ATTR = 'data-luna-auth-config';
export const GATE_ATTR = 'data-luna-auth-gate';

/* ------------------------------------------------------------------ texts */

const EN: Record<string, string> = {
  signIn: 'Sign in',
  signUp: 'Create an account',
  signOut: 'Sign out',
  login: 'Email or username',
  email: 'Email',
  name: 'Name',
  password: 'Password',
  newPassword: 'New password',
  passwordHint: 'At least 8 characters',
  submitSignIn: 'Sign in',
  submitSignUp: 'Create the account',
  submitForgot: 'Send the link',
  submitReset: 'Save the password',
  toSignUp: 'No account yet? Create one',
  toSignIn: 'Already have an account? Sign in',
  forgot: 'Forgot your password?',
  forgotTitle: 'Reset the password',
  forgotText: 'We will email you a link to choose a new password.',
  forgotSent: 'If the email belongs to an account, a link is on its way.',
  resetTitle: 'Choose a new password',
  resetDone: 'The password is changed. You are signed in.',
  close: 'Close',
  wrong: 'Wrong email, username or password.',
  tooMany: 'Too many attempts. Try again in a minute.',
  failed: 'Something went wrong. Try again.',
  offline: 'No connection to the server. Try again.',
  notSetUp: 'Sign-in is not set up on this site yet.',
  gate: 'This page is for signed-in visitors.',
  saved: 'Saved.',
  saving: 'Saving…',
  previewAs: 'Preview as',
  previewGuest: 'Guest',
  previewUser: 'Signed in',
};

const RU: Record<string, string> = {
  signIn: 'Войти',
  signUp: 'Регистрация',
  signOut: 'Выйти',
  login: 'Email или имя пользователя',
  email: 'Email',
  name: 'Имя',
  password: 'Пароль',
  newPassword: 'Новый пароль',
  passwordHint: 'Не короче 8 символов',
  submitSignIn: 'Войти',
  submitSignUp: 'Создать аккаунт',
  submitForgot: 'Отправить ссылку',
  submitReset: 'Сохранить пароль',
  toSignUp: 'Нет аккаунта? Зарегистрируйтесь',
  toSignIn: 'Уже есть аккаунт? Войдите',
  forgot: 'Забыли пароль?',
  forgotTitle: 'Восстановление пароля',
  forgotText: 'Мы пришлём на почту ссылку, чтобы задать новый пароль.',
  forgotSent: 'Если этот email есть среди аккаунтов, письмо уже в пути.',
  resetTitle: 'Новый пароль',
  resetDone: 'Пароль изменён, вы вошли.',
  close: 'Закрыть',
  wrong: 'Неверный email, имя пользователя или пароль.',
  tooMany: 'Слишком много попыток. Попробуйте через минуту.',
  failed: 'Что-то пошло не так. Попробуйте ещё раз.',
  offline: 'Нет связи с сервером. Попробуйте ещё раз.',
  notSetUp: 'Вход на этом сайте ещё не настроен.',
  gate: 'Эта страница только для вошедших пользователей.',
  saved: 'Сохранено.',
  saving: 'Сохраняем…',
  previewAs: 'Просмотр как',
  previewGuest: 'Гость',
  previewUser: 'Вошедший',
};

const UK: Record<string, string> = {
  ...RU,
  signIn: 'Увійти',
  signUp: 'Реєстрація',
  signOut: 'Вийти',
  login: "Email або ім'я користувача",
  name: "Ім'я",
  newPassword: 'Новий пароль',
  passwordHint: 'Не коротше 8 символів',
  submitSignIn: 'Увійти',
  submitSignUp: 'Створити акаунт',
  submitForgot: 'Надіслати посилання',
  submitReset: 'Зберегти пароль',
  toSignUp: 'Немає акаунта? Зареєструйтеся',
  toSignIn: 'Вже є акаунт? Увійдіть',
  forgot: 'Забули пароль?',
  forgotTitle: 'Відновлення пароля',
  forgotText: 'Ми надішлемо на пошту посилання, щоб задати новий пароль.',
  forgotSent: 'Якщо цей email є серед акаунтів, лист уже в дорозі.',
  resetTitle: 'Новий пароль',
  resetDone: 'Пароль змінено, ви увійшли.',
  close: 'Закрити',
  wrong: "Неправильний email, ім'я користувача або пароль.",
  tooMany: 'Забагато спроб. Спробуйте за хвилину.',
  failed: 'Щось пішло не так. Спробуйте ще раз.',
  offline: "Немає зв'язку з сервером. Спробуйте ще раз.",
  notSetUp: 'Вхід на цьому сайті ще не налаштовано.',
  gate: 'Ця сторінка лише для користувачів, які увійшли.',
  saved: 'Збережено.',
  saving: 'Зберігаємо…',
  previewAs: 'Перегляд як',
  previewGuest: 'Гість',
  previewUser: 'Увійшов',
};

export function textsFor(lang: string | undefined, own?: Record<string, string>): Record<string, string> {
  const l = String(lang || '').toLowerCase();
  const base = l.startsWith('ru') ? RU : l.startsWith('uk') || l.startsWith('ua') ? UK : EN;
  return { ...base, ...(own || {}) };
}

/* ----------------------------------------------------------- the settings */

/** The settings of every config element on the page (layout first, the page's own over it). */
export function readConfig(doc: Document): AuthConfig | null {
  const els = Array.from(doc.querySelectorAll(`script[${CONFIG_ATTR}]`));
  if (!els.length) return null;
  const out: AuthConfig = {};
  for (const el of els) {
    let c: AuthConfig;
    try {
      c = JSON.parse(el.textContent || '');
    } catch {
      continue;
    }
    if (!c || typeof c !== 'object') continue;
    for (const k of ['auth', 'pages', 'key', 'lang'] as const) if (c[k] && !out[k]) out[k] = String(c[k]);
    if (c.texts) out.texts = { ...(out.texts || {}), ...c.texts };
    if (c.theme) out.theme = { ...(out.theme || {}), ...c.theme };
    if (c.page) out.page = { ...(out.page || {}), ...c.page };
  }
  if (out.auth) out.auth = out.auth.replace(/\/+$/, '');
  if (out.pages) out.pages = out.pages.replace(/\/+$/, '');
  return out;
}

/* ----------------------------------------------------------- placeholders */

/** `{{user.email}}`, `{{ profile.city }}`… */
export const PLACEHOLDER = /\{\{\s*((?:user|profile)\.[A-Za-z0-9_.:-]{1,64})\s*\}\}/g;
const ATTRS = ['href', 'src', 'alt', 'title', 'value', 'placeholder', 'aria-label', 'content', 'data-value'];

/** What a placeholder shows for this visitor ('' for a guest). */
export function placeholderValue(name: string, user: User | null, data: Record<string, string>): string {
  if (!user) return '';
  if (name.startsWith('profile.')) return data[name] ?? '';
  switch (name) {
    case 'user.id':
      return user.id || '';
    case 'user.email':
      return user.email || '';
    case 'user.username':
      return user.username || '';
    case 'user.name':
      return data['profile.name'] || user.username || (user.email || '').split('@')[0] || '';
  }
  // user.<anything else>: the profile value of that name (user.city = profile.city).
  return data['profile.' + name.slice(5)] ?? '';
}

export function fillTemplate(tpl: string, user: User | null, data: Record<string, string>): string {
  return tpl.replace(PLACEHOLDER, (_m, name: string) => placeholderValue(name, user, data));
}

/** Remembers the text nodes and attributes with placeholders, to fill them again on every change. */
export class Placeholders {
  private texts = new Map<Text, string>();
  private attrs = new Map<Element, Map<string, string>>();

  scan(root: Node): void {
    const doc = root.ownerDocument || (root as Document);
    const walker = doc.createTreeWalker(root, 1 | 4); // elements and text
    for (let n: Node | null = walker.currentNode; n; n = walker.nextNode()) {
      if (n.nodeType === 3) {
        const t = n as Text;
        const p = t.parentNode as Element | null;
        if (p && /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) continue;
        if (!this.texts.has(t) && hasPlaceholder(t.data)) this.texts.set(t, t.data);
      } else if (n.nodeType === 1) {
        const el = n as Element;
        for (const a of ATTRS) {
          const v = el.getAttribute(a);
          if (v != null && hasPlaceholder(v)) {
            let m = this.attrs.get(el);
            if (!m) this.attrs.set(el, (m = new Map()));
            if (!m.has(a)) m.set(a, v);
          }
        }
      }
    }
  }

  fill(user: User | null, data: Record<string, string>): void {
    this.texts.forEach((tpl, t) => {
      const v = fillTemplate(tpl, user, data);
      if (t.data !== v) t.data = v;
    });
    this.attrs.forEach((m, el) => {
      m.forEach((tpl, a) => {
        let v = fillTemplate(tpl, user, data);
        if ((a === 'href' || a === 'src') && /^\s*(javascript|data|vbscript):/i.test(v)) v = '';
        if (el.getAttribute(a) !== v) el.setAttribute(a, v);
        if (a === 'value' && 'value' in el) (el as HTMLInputElement).value = v;
      });
    });
  }
}

function hasPlaceholder(s: string): boolean {
  PLACEHOLDER.lastIndex = 0;
  return PLACEHOLDER.test(s);
}

/* ------------------------------------------------------------- the store */

/** localStorage when it works (a sandboxed page or a strict browser may refuse it), memory otherwise. */
class Store {
  private mem = new Map<string, string>();
  constructor(private ls: Storage | null) {}
  get(k: string): string | null {
    try {
      if (this.ls) return this.ls.getItem(k);
    } catch {
      /* refused */
    }
    return this.mem.get(k) ?? null;
  }
  set(k: string, v: string | null): void {
    try {
      if (this.ls) {
        if (v == null) this.ls.removeItem(k);
        else this.ls.setItem(k, v);
        return;
      }
    } catch {
      /* refused: memory */
    }
    if (v == null) this.mem.delete(k);
    else this.mem.set(k, v);
  }
}

function safeStorage(win: Window): Storage | null {
  try {
    const s = win.localStorage;
    s.getItem('luna-auth:probe');
    return s;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------- the API */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public fields: Record<string, string[]> = {}
  ) {
    super(message);
  }
}

type Fetch = typeof fetch;

/* ------------------------------------------------------------ the runtime */

export interface RuntimeOptions {
  win?: Window;
  fetch?: Fetch;
  /** Force the preview (no network); default: in an opaque origin. */
  preview?: boolean;
}

type Listener = (user: User | null) => void;

const PREVIEW_USER: User = { id: '00000000-0000-4000-8000-000000000000', email: 'ann@example.com', username: 'ann', email_verified: true };
const PREVIEW_DATA: Record<string, string> = { 'profile.name': 'Ann Smith' };

export class LunaAuth {
  readonly cfg: AuthConfig;
  readonly t: Record<string, string>;
  readonly preview: boolean;
  user: User | null = null;
  data: Record<string, string> = {};
  private win: Window;
  private doc: Document;
  private fetch: Fetch;
  private store: Store;
  private storeKey: string;
  private session: Session | null = null;
  private listeners = new Set<Listener>();
  private placeholders = new Placeholders();
  private modal: Modal | null = null;
  private refreshing: Promise<Session | null> | null = null;
  private gateDone = false;

  constructor(cfg: AuthConfig, opts: RuntimeOptions = {}) {
    this.win = opts.win || window;
    this.doc = this.win.document;
    this.fetch = opts.fetch || this.win.fetch.bind(this.win);
    this.cfg = cfg;
    this.t = textsFor(cfg.lang || this.doc.documentElement.lang || this.win.navigator.language, cfg.texts);
    this.preview = opts.preview ?? isOpaqueOrigin(this.win);
    this.store = new Store(this.preview ? null : safeStorage(this.win));
    this.storeKey = 'luna-auth:' + (cfg.auth || '') + '|' + (cfg.key || '');
  }

  /** Whether the site has what signing in needs. */
  get configured(): boolean {
    return !!(this.cfg.auth && this.cfg.key);
  }

  /* ---- start ---- */

  async start(): Promise<void> {
    this.placeholders.scan(this.doc.body);
    this.wire(this.doc.body);
    if (this.preview) {
      this.setPreview(this.store.get('luna-auth:preview') === 'user');
      this.previewSwitch();
    } else {
      this.load();
      this.apply();
      this.win.addEventListener('storage', (e) => {
        if (e.key === this.storeKey) {
          this.load();
          this.apply();
        }
      });
      if (this.session) await this.ensureUser();
    }
    this.apply();
    await this.afterState();
    const q = new URLSearchParams(this.win.location.search);
    if (q.get('luna-auth') === 'reset' && q.get('token')) this.open('reset');
  }

  private load(): void {
    const raw = this.store.get(this.storeKey);
    let s: Session | null = null;
    try {
      s = raw ? JSON.parse(raw) : null;
    } catch {
      s = null;
    }
    this.session = s && s.access && s.refresh ? s : null;
    this.user = this.session?.user || null;
    this.data = this.session?.data || {};
  }

  private save(): void {
    this.store.set(this.storeKey, this.session ? JSON.stringify(this.session) : null);
  }

  /** The user and their data, fresh from luna-auth (the cached ones are shown meanwhile). */
  private async ensureUser(): Promise<void> {
    try {
      const [user, data] = await Promise.all([this.authed<User>('GET', '/v1/me'), this.authed<{ data: Record<string, string> }>('GET', '/v1/me/data')]);
      if (!this.session) return;
      this.session.user = user;
      this.session.data = data.data || {};
      this.user = user;
      this.data = this.session.data;
      this.save();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) this.forget();
      // offline: keep what was cached
    }
  }

  /* ---- what the page shows ---- */

  /** Shows, hides and fills everything for the current visitor. */
  apply(root: ParentNode = this.doc): void {
    const signed = !!this.user;
    const html = this.doc.documentElement;
    html.setAttribute('data-luna-auth-state', signed ? 'user' : 'guest');
    root.querySelectorAll<HTMLElement>('[data-luna-auth-show]').forEach((el) => {
      const want = (el.getAttribute('data-luna-auth-show') || '').trim().toLowerCase();
      show(el, want === 'users' ? signed : want === 'guests' ? !signed : true);
    });
    root.querySelectorAll<HTMLElement>('[data-luna-auth="signin"]').forEach((el) => show(el, !signed));
    root.querySelectorAll<HTMLElement>('[data-luna-auth="signout"]').forEach((el) => show(el, signed));
    this.placeholders.fill(this.user, this.data);
    root.querySelectorAll<HTMLFormElement>('form[data-luna-auth="profile"]').forEach((f) => this.fillProfile(f));
    this.listeners.forEach((fn) => {
      try {
        fn(this.user);
      } catch (e) {
        console.error(e);
      }
    });
    this.doc.dispatchEvent(new CustomEvent('luna-auth:change', { detail: { user: this.user, data: this.data } }));
  }

  /** The gate and the page's access, once the visitor is known (and after every change). */
  private async afterState(): Promise<void> {
    const access = this.cfg.page?.access;
    if (access === 'guests' && this.user && !this.preview) {
      this.win.location.replace(this.nextAddress() || this.cfg.page?.redirect || '/');
      return;
    }
    const gate = this.doc.querySelector<HTMLElement>(`[${GATE_ATTR}]`);
    if (!gate || this.gateDone) return;
    if (this.user) {
      await this.openGate(gate);
      return;
    }
    this.guestAtGate(gate);
  }

  private guestAtGate(gate: HTMLElement): void {
    const redirect = this.cfg.page?.redirect;
    if (redirect && !this.preview) {
      const here = this.win.location.pathname + this.win.location.search;
      const sep = redirect.includes('?') ? '&' : '?';
      this.win.location.replace(redirect + sep + 'next=' + encodeURIComponent(here));
      return;
    }
    if (!gate.firstChild) {
      const box = this.doc.createElement('div');
      box.className = 'luna-auth-gate';
      const p = this.doc.createElement('p');
      p.textContent = this.t.gate;
      const b = this.doc.createElement('button');
      b.type = 'button';
      b.textContent = this.t.signIn;
      b.addEventListener('click', () => this.open('signin'));
      box.append(p, b);
      gate.append(box);
      // A little style of its own, under the site's.
      box.setAttribute('style', 'max-width:32rem;margin:3rem auto;padding:1.5rem;text-align:center;font:inherit');
    }
    if (!this.preview) this.open('signin');
  }

  private async openGate(gate: HTMLElement): Promise<void> {
    const id = gate.getAttribute(GATE_ATTR) || '';
    if (this.preview) return; // the preview shows the whole page already
    if (!this.cfg.pages || !this.cfg.key) {
      console.warn('luna-auth: the sign-in settings have no luna-pages address or key; the page cannot be loaded.');
      return;
    }
    try {
      // An id (luna-pages' own gate) or the page's address (a static copy's gate).
      const ref = (id.startsWith('/') ? 'slug=' : 'id=') + encodeURIComponent(id);
      const r = await this.authed<{ html: string }>('GET', '/v1/render?' + ref + '&fragment=1', undefined, this.cfg.pages);
      const tpl = this.doc.createElement('template');
      tpl.innerHTML = r.html;
      const nodes = Array.from(tpl.content.childNodes);
      gate.replaceWith(...nodes);
      this.gateDone = true;
      for (const n of nodes) {
        this.placeholders.scan(n);
        if (n.nodeType === 1) this.wire(n as Element);
      }
      this.apply();
      this.doc.dispatchEvent(new CustomEvent('luna-auth:page', { detail: { id } }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        this.forget();
        this.apply();
        this.guestAtGate(gate);
      } else {
        console.error('luna-auth: the page could not be loaded', e);
      }
    }
  }

  /** `?next=` of a sign-in page, when it is an address of this site. */
  private nextAddress(): string | null {
    const n = new URLSearchParams(this.win.location.search).get('next');
    return n && /^\/(?!\/)/.test(n) ? n : null;
  }

  /* ---- components ---- */

  private wire(root: Element): void {
    const els = [root, ...Array.from(root.querySelectorAll('[data-luna-auth]'))].filter((e) => e.hasAttribute && e.hasAttribute('data-luna-auth'));
    for (const el of els) {
      if ((el as any).__lunaAuth) continue;
      (el as any).__lunaAuth = true;
      const kind = (el.getAttribute('data-luna-auth') || '').trim().toLowerCase();
      if (kind === 'signin' || kind === 'signup') {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          const tab = (el.getAttribute('data-luna-auth-tab') || (kind === 'signup' ? 'signup' : 'signin')) as Tab;
          this.open(tab, el.getAttribute('data-luna-auth-after') || undefined);
        });
      } else if (kind === 'signout') {
        el.addEventListener('click', (e) => {
          e.preventDefault();
          void this.signOut(el.getAttribute('data-luna-auth-after') || undefined);
        });
      } else if (kind === 'profile' && el.tagName === 'FORM') {
        el.addEventListener('submit', (e) => {
          e.preventDefault();
          void this.saveProfile(el as HTMLFormElement);
        });
      }
    }
  }

  private fillProfile(form: HTMLFormElement): void {
    const signed = !!this.user;
    for (const el of Array.from(form.elements) as Array<HTMLInputElement>) {
      if (!el.name) continue;
      if (el.type !== 'submit') el.disabled = !signed;
      if (el.name === 'user.email' || el.name === 'user.username') {
        el.value = signed ? String((this.user as any)[el.name.slice(5)] || '') : '';
        el.readOnly = true;
        continue;
      }
      if (!el.name.startsWith('profile.') || (el as any).__lunaTouched) continue;
      const v = signed ? (this.data[el.name] ?? '') : '';
      if (el.type === 'checkbox') el.checked = v === 'true' || v === '1' || v === el.value;
      else if (el.type === 'radio') el.checked = el.value === v;
      else el.value = v;
    }
    form.querySelectorAll('button, input[type="submit"]').forEach((b) => ((b as HTMLButtonElement).disabled = !signed));
  }

  private status(form: HTMLFormElement, text: string, error = false): void {
    let s = form.querySelector<HTMLElement>('[data-luna-auth-status]');
    if (!s) {
      s = this.doc.createElement('p');
      s.setAttribute('data-luna-auth-status', '');
      s.setAttribute('role', 'status');
      form.append(s);
    }
    s.textContent = text;
    s.classList.toggle('luna-auth-error', error);
  }

  async saveProfile(form: HTMLFormElement): Promise<void> {
    if (!this.user) return this.open('signin');
    const values: Record<string, string | null> = {};
    for (const el of Array.from(form.elements) as Array<HTMLInputElement>) {
      if (!el.name || !el.name.startsWith('profile.') || el.disabled) continue;
      if (el.type === 'radio') {
        if (el.checked) values[el.name] = el.value;
        else if (!(el.name in values)) values[el.name] = null;
      } else if (el.type === 'checkbox') values[el.name] = el.checked ? 'true' : 'false';
      else values[el.name] = el.value === '' ? null : el.value;
    }
    this.status(form, this.t.saving);
    try {
      if (this.preview) {
        for (const [k, v] of Object.entries(values)) {
          if (v == null) delete this.data[k];
          else this.data[k] = v;
        }
      } else {
        const r = await this.authed<{ data: Record<string, string> }>('PATCH', '/v1/me/data', { data: values });
        this.data = r.data || {};
        if (this.session) {
          this.session.data = this.data;
          this.save();
        }
      }
      this.apply();
      this.status(form, this.t.saved);
    } catch (e) {
      this.status(form, this.errorText(e), true);
    }
  }

  /* ---- signing in and out ---- */

  open(tab: Tab = 'signin', after?: string): void {
    if (!this.modal) this.modal = new Modal(this, this.doc);
    this.modal.open(tab, after);
  }

  /** Called by the window: a pair from luna-auth (with the user when it says). */
  async signedIn(pair: { access_token: string; refresh_token: string; expires_in?: number; user?: User }, after?: string, extra?: Record<string, string>): Promise<void> {
    this.session = {
      access: pair.access_token,
      refresh: pair.refresh_token,
      exp: Date.now() + (pair.expires_in || 900) * 1000,
      user: pair.user,
      data: {},
    };
    this.save();
    if (extra && Object.keys(extra).length) {
      try {
        await this.authed('PATCH', '/v1/me/data', { data: extra });
      } catch {
        /* the account is there; the name can be set later */
      }
    }
    await this.ensureUser();
    this.user = this.session?.user || pair.user || null;
    this.apply();
    const next = after || this.nextAddress();
    if (next) {
      this.win.location.assign(next);
      return;
    }
    await this.afterState();
  }

  async signOut(after?: string): Promise<void> {
    if (this.preview) {
      this.setPreview(false);
      return;
    }
    const s = this.session;
    this.forget();
    const access = this.cfg.page?.access;
    const leave = !!after || this.gateDone || access === 'users';
    if (!leave) this.apply();
    if (s && this.configured) {
      try {
        await this.call('POST', '/v1/tokens/revoke', { refresh_token: s.refresh });
      } catch {
        /* signed out here anyway */
      }
    }
    if (after) this.win.location.assign(after);
    else if (leave) this.win.location.reload();
  }

  private forget(): void {
    this.session = null;
    this.user = null;
    this.data = {};
    this.save();
  }

  /**
   * The visitor's access token, refreshed when it is about to expire (null:
   * a guest). `refused`: a token the server has just refused, refreshed
   * whatever its time says.
   */
  async token(refused?: string): Promise<string | null> {
    if (this.preview || !this.session) return null;
    if (!refused && this.session.exp - Date.now() > 30_000) return this.session.access;
    const s = await this.refresh(refused);
    return s ? s.access : null;
  }

  /** One refresh at a time, also across tabs (a spent refresh token ends the login). */
  private refresh(refused?: string): Promise<Session | null> {
    if (this.refreshing) return this.refreshing;
    const run = async (): Promise<Session | null> => {
      this.load(); // another tab may have refreshed already
      const s = this.session;
      if (!s) return null;
      if (s.access !== refused && s.exp - Date.now() > 30_000) return s;
      try {
        const pair = await this.call<{ access_token: string; refresh_token: string; expires_in?: number }>('POST', '/v1/tokens/refresh', { refresh_token: s.refresh });
        this.session = { ...s, access: pair.access_token, refresh: pair.refresh_token, exp: Date.now() + (pair.expires_in || 900) * 1000 };
        this.save();
        return this.session;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          this.forget();
          this.apply();
        }
        return null;
      }
    };
    const locks = (this.win.navigator as any).locks;
    this.refreshing = (locks && locks.request ? locks.request(this.storeKey, run) : run()).finally(() => (this.refreshing = null));
    return this.refreshing!;
  }

  /** A call with the visitor's token; one refresh and retry on 401. */
  async authed<T = any>(method: string, path: string, body?: unknown, base?: string): Promise<T> {
    let token = await this.token();
    if (!token) throw new ApiError(401, 'Not signed in.');
    try {
      return await this.call<T>(method, path, body, token, base);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401 || !this.session) throw e;
      token = await this.token(token);
      if (!token) throw e;
      return this.call<T>(method, path, body, token, base);
    }
  }

  /** A call to luna-auth (or luna-pages) with the project's key. */
  async call<T = any>(method: string, path: string, body?: unknown, token?: string, base?: string): Promise<T> {
    if (!this.configured) throw new ApiError(0, this.t.notSetUp);
    const headers: Record<string, string> = { 'X-API-Key': this.cfg.key!, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    let res: Response;
    try {
      res = await this.fetch((base || this.cfg.auth) + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        mode: 'cors',
        // A sign-out that leaves the page still reaches luna-auth.
        keepalive: path === '/v1/tokens/revoke',
      });
    } catch {
      throw new ApiError(0, this.t.offline);
    }
    if (res.status === 204) return undefined as T;
    let json: any = null;
    try {
      json = await res.json();
    } catch {
      json = null;
    }
    if (!res.ok) throw new ApiError(res.status, (json && json.error) || res.statusText, (json && json.errors) || {});
    return json as T;
  }

  errorText(e: unknown): string {
    if (e instanceof ApiError) {
      if (e.status === 429) return this.t.tooMany;
      if (e.status === 0) return e.message;
      const first = Object.values(e.fields || {})[0];
      if (first && first[0]) return first[0];
      if (e.message) return e.message;
    }
    return this.t.failed;
  }

  /* ---- the preview ---- */

  private setPreview(signed: boolean): void {
    this.user = signed ? PREVIEW_USER : null;
    this.data = signed ? { ...PREVIEW_DATA, ...this.data } : {};
    this.store.set('luna-auth:preview', signed ? 'user' : 'guest');
    this.apply();
    this.previewSwitch();
  }

  /** In the preview: pretend to sign in (any password works). */
  previewSignIn(name?: string): void {
    if (name) this.data['profile.name'] = name;
    this.setPreview(true);
  }

  private previewSwitch(): void {
    let bar = this.doc.getElementById('luna-auth-preview');
    if (!bar) {
      bar = this.doc.createElement('div');
      bar.id = 'luna-auth-preview';
      bar.setAttribute(
        'style',
        'position:fixed;left:12px;bottom:12px;z-index:2147483646;display:flex;gap:4px;align-items:center;padding:4px 6px;border-radius:8px;' +
          'background:rgba(20,20,30,.85);color:#fff;font:12px/1.2 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3)'
      );
      const label = this.doc.createElement('span');
      label.textContent = this.t.previewAs;
      label.style.padding = '0 4px';
      bar.append(label);
      for (const [k, text] of [
        ['guest', this.t.previewGuest],
        ['user', this.t.previewUser],
      ]) {
        const b = this.doc.createElement('button');
        b.type = 'button';
        b.dataset.as = k;
        b.textContent = text;
        b.setAttribute('style', 'border:0;border-radius:6px;padding:4px 8px;font:inherit;cursor:pointer');
        b.addEventListener('click', () => this.setPreview(k === 'user'));
        bar.append(b);
      }
      this.doc.body.append(bar);
    }
    bar.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const on = (b.dataset.as === 'user') === !!this.user;
      b.style.background = on ? '#fff' : 'transparent';
      b.style.color = on ? '#111' : '#fff';
    });
  }

  /* ---- for the site's own scripts ---- */

  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

function isOpaqueOrigin(win: Window): boolean {
  try {
    return win.origin === 'null' || win.location.origin === 'null';
  } catch {
    return true;
  }
}

/** Hides with an inline !important (a site's own display rules would win over `hidden`). */
function show(el: HTMLElement, on: boolean): void {
  if (on) {
    if (el.style.getPropertyValue('display') === 'none') el.style.removeProperty('display');
  } else el.style.setProperty('display', 'none', 'important');
}

/* -------------------------------------------------------------- the window */

type Tab = 'signin' | 'signup' | 'forgot' | 'reset';

const CSS = `
:host{all:initial}
.backdrop{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;
  background:var(--luna-auth-backdrop,rgba(15,18,25,.55));font-family:var(--luna-auth-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);
  color:var(--luna-auth-text,#1d2129)}
.box{position:relative;width:100%;max-width:var(--luna-auth-width,380px);box-sizing:border-box;padding:28px 24px 22px;
  background:var(--luna-auth-surface,#fff);border-radius:var(--luna-auth-radius,14px);box-shadow:0 20px 60px rgba(0,0,0,.25)}
h2{margin:0 0 16px;font-size:20px;font-weight:600;line-height:1.3}
p{margin:0 0 14px;font-size:14px;line-height:1.45}
label{display:block;margin:0 0 12px;font-size:13px;font-weight:500}
input{display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:10px 12px;font:inherit;font-size:15px;color:inherit;
  background:var(--luna-auth-input,#fff);border:1px solid var(--luna-auth-border,#cfd4dc);border-radius:calc(var(--luna-auth-radius,14px) / 2);outline:none}
input:focus{border-color:var(--luna-auth-accent,#3b5bdb);box-shadow:0 0 0 3px color-mix(in srgb,var(--luna-auth-accent,#3b5bdb) 25%,transparent)}
.hint{display:block;margin-top:4px;font-size:12px;font-weight:400;opacity:.7}
.field-error{display:block;margin-top:4px;font-size:12px;font-weight:400;color:var(--luna-auth-error,#c92a2a)}
button.primary{width:100%;margin-top:6px;padding:11px 14px;font:inherit;font-size:15px;font-weight:600;cursor:pointer;border:0;
  border-radius:calc(var(--luna-auth-radius,14px) / 2);background:var(--luna-auth-accent,#3b5bdb);color:var(--luna-auth-accent-text,#fff)}
button.primary[disabled]{opacity:.6;cursor:default}
.links{display:flex;flex-direction:column;gap:6px;margin-top:14px;font-size:13px}
.link{padding:0;border:0;background:none;font:inherit;color:var(--luna-auth-accent,#3b5bdb);cursor:pointer;text-align:left}
.close{position:absolute;top:10px;right:10px;width:32px;height:32px;border:0;border-radius:50%;background:transparent;color:inherit;font-size:20px;line-height:1;cursor:pointer;opacity:.6}
.close:hover{opacity:1}
.message{margin:0 0 12px;padding:10px 12px;border-radius:8px;font-size:13px;background:color-mix(in srgb,var(--luna-auth-accent,#3b5bdb) 10%,transparent)}
.message.error{background:color-mix(in srgb,var(--luna-auth-error,#c92a2a) 12%,transparent);color:var(--luna-auth-error,#c92a2a)}
`;

/** The sign-in window: in a shadow root (the site's CSS cannot break it; CSS variables pass through). */
class Modal {
  private host: HTMLElement;
  private root: ShadowRoot;
  private tab: Tab = 'signin';
  private after?: string;
  private prevFocus: Element | null = null;

  constructor(
    private auth: LunaAuth,
    private doc: Document
  ) {
    this.host = doc.createElement('luna-auth-window');
    this.root = this.host.attachShadow({ mode: 'open' });
    const theme = auth.cfg.theme || {};
    for (const [k, v] of Object.entries(theme)) {
      if (/^[a-z-]{1,32}$/.test(k) && typeof v === 'string' && v.length < 200 && !/[;{}<>]|url\(/i.test(v)) this.host.style.setProperty('--luna-auth-' + k, v);
    }
  }

  open(tab: Tab, after?: string): void {
    this.after = after;
    this.prevFocus = this.doc.activeElement;
    if (!this.host.isConnected) this.doc.body.append(this.host);
    this.render(tab);
  }

  close(): void {
    this.host.remove();
    if (this.prevFocus instanceof HTMLElement) this.prevFocus.focus();
  }

  private el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
    const e = this.doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, String(v));
    }
    e.append(...kids);
    return e;
  }

  private input(name: string, label: string, type: string, extra: Record<string, any> = {}, hint?: string): HTMLLabelElement {
    return this.el('label', {}, label, this.el('input', { name, type, ...extra }), ...(hint ? [this.el('span', { class: 'hint' }, hint)] : []));
  }

  render(tab: Tab): void {
    const t = this.auth.t;
    this.tab = tab;
    this.root.textContent = '';
    this.root.append(this.el('style', {}, CSS));
    const titles: Record<Tab, string> = { signin: t.signIn, signup: t.signUp, forgot: t.forgotTitle, reset: t.resetTitle };
    const form = this.el('form', { novalidate: true, onsubmit: (e: Event) => (e.preventDefault(), void this.submit(form)) });
    const links = this.el('div', { class: 'links' });
    const link = (text: string, to: Tab) => this.el('button', { type: 'button', class: 'link', onclick: () => this.render(to) }, text);

    if (!this.auth.configured && !this.auth.preview) {
      form.append(this.el('p', { class: 'message error' }, t.notSetUp));
    } else if (tab === 'signin') {
      form.append(
        this.input('login', t.login, 'text', { autocomplete: 'username', required: true, autocapitalize: 'none', spellcheck: 'false' }),
        this.input('password', t.password, 'password', { autocomplete: 'current-password', required: true }),
        this.el('button', { type: 'submit', class: 'primary' }, t.submitSignIn)
      );
      links.append(link(t.forgot, 'forgot'), link(t.toSignUp, 'signup'));
    } else if (tab === 'signup') {
      form.append(
        this.input('name', t.name, 'text', { autocomplete: 'name' }),
        this.input('email', t.email, 'email', { autocomplete: 'email', required: true }),
        this.input('password', t.password, 'password', { autocomplete: 'new-password', required: true, minlength: 8 }, t.passwordHint),
        this.el('button', { type: 'submit', class: 'primary' }, t.submitSignUp)
      );
      links.append(link(t.toSignIn, 'signin'));
    } else if (tab === 'forgot') {
      form.append(
        this.el('p', {}, t.forgotText),
        this.input('email', t.email, 'email', { autocomplete: 'email', required: true }),
        this.el('button', { type: 'submit', class: 'primary' }, t.submitForgot)
      );
      links.append(link(t.toSignIn, 'signin'));
    } else {
      form.append(
        this.input('password', t.newPassword, 'password', { autocomplete: 'new-password', required: true, minlength: 8 }, t.passwordHint),
        this.el('button', { type: 'submit', class: 'primary' }, t.submitReset)
      );
    }

    const box = this.el(
      'div',
      { class: 'box', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'luna-auth-title' },
      this.el('button', { type: 'button', class: 'close', 'aria-label': t.close, onclick: () => this.close() }, '×'),
      this.el('h2', { id: 'luna-auth-title' }, titles[tab]),
      form,
      links
    );
    const backdrop = this.el(
      'div',
      {
        class: 'backdrop',
        onmousedown: (e: Event) => e.target === backdrop && this.close(),
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Escape') this.close();
          if (e.key === 'Tab') this.trap(e, box);
        },
      },
      box
    );
    this.root.append(backdrop);
    const first = form.querySelector('input') as HTMLInputElement | null;
    (first || box.querySelector('button'))?.focus();
  }

  private trap(e: KeyboardEvent, box: HTMLElement): void {
    const f = Array.from(box.querySelectorAll<HTMLElement>('input,button')).filter((x) => !(x as HTMLButtonElement).disabled);
    if (!f.length) return;
    const active = this.root.activeElement;
    if (e.shiftKey && active === f[0]) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && active === f[f.length - 1]) {
      e.preventDefault();
      f[0].focus();
    }
  }

  private message(form: HTMLFormElement, text: string, error: boolean): void {
    form.querySelector('.message')?.remove();
    form.prepend(this.el('p', { class: 'message' + (error ? ' error' : ''), role: error ? 'alert' : 'status' }, text));
  }

  private async submit(form: HTMLFormElement): Promise<void> {
    const t = this.auth.t;
    const v = (n: string) => ((form.elements.namedItem(n) as HTMLInputElement | null)?.value || '').trim();
    const pw = (form.elements.namedItem('password') as HTMLInputElement | null)?.value || '';
    form.querySelectorAll('.field-error').forEach((x) => x.remove());
    for (const i of Array.from(form.querySelectorAll('input'))) {
      if (!i.checkValidity()) {
        i.focus();
        i.reportValidity?.();
        return;
      }
    }
    const btn = form.querySelector('button.primary') as HTMLButtonElement | null;
    if (btn) btn.disabled = true;
    try {
      if (this.auth.preview) {
        if (this.tab === 'forgot') this.message(form, t.forgotSent, false);
        else {
          this.close();
          this.auth.previewSignIn(v('name') || undefined);
        }
        return;
      }
      if (this.tab === 'signin') {
        const r = await this.auth.call('POST', '/v1/sessions', { login: v('login'), password: pw });
        this.close();
        await this.auth.signedIn(r, this.after);
      } else if (this.tab === 'signup') {
        const r = await this.auth.call('POST', '/v1/users', { email: v('email'), password: pw });
        this.close();
        await this.auth.signedIn(r, this.after, v('name') ? { 'profile.name': v('name') } : undefined);
      } else if (this.tab === 'forgot') {
        await this.auth.call('POST', '/v1/password/forgot', { email: v('email') });
        this.message(form, t.forgotSent, false);
      } else {
        const token = new URLSearchParams(location.search).get('token') || '';
        const r = await this.auth.call('POST', '/v1/password/reset', { token, password: pw });
        // The address without the spent token.
        const u = new URL(location.href);
        u.searchParams.delete('token');
        u.searchParams.delete('luna-auth');
        history.replaceState(history.state, '', u.pathname + u.search + u.hash);
        if (r && r.access_token) {
          this.close();
          await this.auth.signedIn(r, this.after);
        } else {
          this.render('signin');
          this.message(this.root.querySelector('form')!, t.resetDone, false);
        }
      }
    } catch (e) {
      const err = e as ApiError;
      if (this.tab === 'signin' && err.status === 401) this.message(form, t.wrong, true);
      else if (err.status === 422 && err.fields) {
        let shown = false;
        for (const [name, msgs] of Object.entries(err.fields)) {
          const input = form.elements.namedItem(name === 'token' ? 'password' : name) as HTMLInputElement | null;
          if (input && msgs[0]) {
            input.parentElement?.append(this.el('span', { class: 'field-error' }, msgs[0]));
            shown = true;
          }
        }
        if (!shown) this.message(form, this.auth.errorText(e), true);
      } else this.message(form, this.auth.errorText(e), true);
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }
}

/* ---------------------------------------------------------------- start */

declare global {
  interface Window {
    lunaAuth?: LunaAuth;
  }
}

/** Starts the runtime on this page (once). */
export function boot(win: Window = window, opts: RuntimeOptions = {}): LunaAuth | null {
  if (win.lunaAuth) return win.lunaAuth;
  const doc = win.document;
  const cfg = readConfig(doc);
  if (!cfg && !doc.querySelector(`[${GATE_ATTR}]`)) return null;
  const auth = new LunaAuth(cfg || {}, { win, ...opts });
  win.lunaAuth = auth;
  void auth.start().catch((e) => console.error('luna-auth:', e));
  return auth;
}
