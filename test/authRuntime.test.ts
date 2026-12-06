// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { LunaAuth, readConfig, fillTemplate, Placeholders, textsFor } from '../src/runtime/auth';
import { configMarkup, validServiceUrl, validSitePath } from '../src/editor/auth';

const KEY = 'pk_live_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const ANN = { id: 'u1', email: 'ann@example.com', username: 'ann', email_verified: true };

/** A fake luna-auth + luna-pages behind fetch. */
function fakeServer() {
  const calls: Array<{ method: string; url: string; headers: Record<string, string>; body: any }> = [];
  let access = 'a1';
  let refresh = 'r1';
  let data: Record<string, string> = { 'profile.name': 'Ann Smith' };
  const reply = (status: number, body?: unknown) =>
    ({ ok: status < 300, status, statusText: String(status), json: async () => body }) as unknown as Response;
  const fetch = vi.fn(async (url: string, init: any) => {
    const headers = init.headers || {};
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method, url, headers, body });
    if (headers['X-API-Key'] !== KEY) return reply(401, { error: 'bad key' });
    const u = new URL(url);
    const bearer = (headers.Authorization || '').replace('Bearer ', '');
    const p = u.pathname;
    if (p === '/v1/sessions') {
      if (body.password !== 'secret-password') return reply(401, { error: 'Wrong login or password.' });
      return reply(200, { user: ANN, access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 900 });
    }
    if (p === '/v1/users') {
      if (String(body.password).length < 8) return reply(422, { error: 'invalid', errors: { password: ['Too short.'] } });
      return reply(201, { user: ANN, access_token: access, refresh_token: refresh, expires_in: 900 });
    }
    if (p === '/v1/tokens/refresh') {
      if (body.refresh_token !== refresh) return reply(401, { error: 'reused' });
      access = access + '+';
      refresh = refresh + '+';
      return reply(200, { access_token: access, refresh_token: refresh, expires_in: 900 });
    }
    if (p === '/v1/tokens/revoke') return reply(204);
    if (bearer !== access) return reply(401, { error: 'Invalid or expired access token.' });
    if (p === '/v1/me') return reply(200, ANN);
    if (p === '/v1/me/data' && init.method === 'GET') return reply(200, { data });
    if (p === '/v1/me/data' && init.method === 'PATCH') {
      for (const [k, v] of Object.entries(body.data as Record<string, string | null>)) {
        if (!k.startsWith('profile.')) return reply(422, { error: 'invalid', errors: { data: ['Only profile.*'] } });
        if (v == null) delete data[k];
        else data[k] = v;
      }
      return reply(200, { data });
    }
    if (p === '/v1/render' && u.searchParams.get('fragment') === '1') return reply(200, { html: '<h1>Secret for {{user.name}}</h1>' });
    return reply(404, { error: 'not found' });
  });
  return {
    fetch,
    calls,
    expire: () => (access = 'expired-' + access),
    get data() {
      return data;
    },
  };
}

function page(body: string, cfg: Record<string, unknown> = {}) {
  document.documentElement.removeAttribute('data-luna-auth-state');
  document.body.innerHTML =
    body +
    `<script type="application/json" data-luna-auth-config>${JSON.stringify({ auth: 'https://auth.test', pages: 'https://pages.test', key: KEY, lang: 'en', ...cfg })}</script>`;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('the sign-in runtime', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
  });

  it('reads the settings of the layout and the page', () => {
    document.body.innerHTML =
      `<script type="application/json" data-luna-auth-config>{"auth":"https://auth.test/","key":"${KEY}","texts":{"signIn":"Log in"}}</script>` +
      `<script type="application/json" data-luna-auth-config>{"auth":"https://other.test","page":{"access":"users","redirect":"/login"}}</script>`;
    expect(readConfig(document)).toEqual({ auth: 'https://auth.test', key: KEY, texts: { signIn: 'Log in' }, page: { access: 'users', redirect: '/login' } });
    expect(textsFor('ru-RU').signIn).toBe('Войти');
    expect(textsFor('uk').signOut).toBe('Вийти');
    expect(textsFor('de', { signIn: 'Anmelden' }).signIn).toBe('Anmelden');
  });

  it('fills placeholders for a visitor and empties them for a guest', () => {
    expect(fillTemplate('Hi {{ user.name }} ({{user.email}}), {{profile.city}}!', ANN, { 'profile.name': 'Ann S', 'profile.city': 'Kyiv' })).toBe('Hi Ann S (ann@example.com), Kyiv!');
    expect(fillTemplate('Hi {{user.name}}', ANN, {})).toBe('Hi ann');
    expect(fillTemplate('Hi {{user.name}}{{other}}', null, {})).toBe('Hi {{other}}');
    document.body.innerHTML = '<p>Hello, {{user.name}}</p><a href="/u/{{user.id}}" title="{{user.email}}">me</a>';
    const ph = new Placeholders();
    ph.scan(document.body);
    ph.fill(ANN, {});
    expect(document.body.innerHTML).toBe('<p>Hello, ann</p><a href="/u/u1" title="ann@example.com">me</a>');
    ph.fill(null, {});
    expect(document.body.innerHTML).toBe('<p>Hello, </p><a href="/u/" title="">me</a>');
  });

  it('signs in through the window, shows the right parts and signs out', async () => {
    const srv = fakeServer();
    page(
      '<button data-luna-auth="signin">Sign in</button>' +
        '<div data-luna-auth-show="users" id="u">Hi {{user.name}} <button data-luna-auth="signout">Out</button></div>' +
        '<div data-luna-auth-show="guests" id="g">Welcome, guest</div>'
    );
    const auth = new LunaAuth(readConfig(document)!, { win: window, fetch: srv.fetch as any, preview: false });
    await auth.start();
    const $ = (s: string) => document.querySelector(s) as HTMLElement;
    expect(document.documentElement.getAttribute('data-luna-auth-state')).toBe('guest');
    expect($('#u').style.display).toBe('none');
    expect($('#g').style.display).toBe('');
    expect($('[data-luna-auth="signout"]').style.display).toBe('none');

    $('[data-luna-auth="signin"]').click();
    const root = document.querySelector('luna-auth-window')!.shadowRoot!;
    const form = root.querySelector('form')!;
    (form.elements.namedItem('login') as HTMLInputElement).value = 'ann';
    (form.elements.namedItem('password') as HTMLInputElement).value = 'wrong-password';
    form.dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(root.querySelector('.message.error')?.textContent).toBe('Wrong email, username or password.'));

    (form.elements.namedItem('password') as HTMLInputElement).value = 'secret-password';
    form.dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(auth.user?.email).toBe('ann@example.com'));
    expect(document.querySelector('luna-auth-window')).toBeNull();
    expect(document.documentElement.getAttribute('data-luna-auth-state')).toBe('user');
    expect($('#u').style.display).toBe('');
    expect($('#u').textContent).toContain('Hi Ann Smith');
    expect($('#g').style.display).toBe('none');
    expect($('[data-luna-auth="signin"]').style.display).toBe('none');
    // The session survives a reload.
    expect(JSON.parse(localStorage.getItem('luna-auth:https://auth.test|' + KEY)!).refresh).toBe('r1');

    $('[data-luna-auth="signout"]').click();
    await vi.waitFor(() => expect(auth.user).toBeNull());
    expect(srv.calls.some((c) => c.url.endsWith('/v1/tokens/revoke') && c.body.refresh_token === 'r1')).toBe(true);
    expect($('#u').style.display).toBe('none');
    expect($('#u').textContent).toContain('Hi  ');
  });

  it('registers with a name, shows field errors', async () => {
    const srv = fakeServer();
    page('<button data-luna-auth="signin" data-luna-auth-tab="signup">Join</button>');
    const auth = new LunaAuth(readConfig(document)!, { win: window, fetch: srv.fetch as any, preview: false });
    await auth.start();
    (document.querySelector('[data-luna-auth]') as HTMLElement).click();
    const root = document.querySelector('luna-auth-window')!.shadowRoot!;
    expect(root.querySelector('h2')!.textContent).toBe('Create an account');
    const form = root.querySelector('form')!;
    const set = (n: string, v: string) => ((form.elements.namedItem(n) as HTMLInputElement).value = v);
    set('name', 'Ann New');
    set('email', 'ann@example.com');
    set('password', 'short');
    // jsdom checks minlength only for edits by the user, so the server's 422 is shown.
    form.dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(root.querySelector('.field-error')?.textContent).toBe('Too short.'));
    set('password', 'secret-password');
    form.dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(auth.user).not.toBeNull());
    expect(srv.data['profile.name']).toBe('Ann New');
  });

  it('saves a profile form and refreshes an expired token once', async () => {
    const srv = fakeServer();
    page(
      '<form data-luna-auth="profile"><input name="profile.name"><input name="profile.city"><input name="user.email">' +
        '<input type="checkbox" name="profile.news" value="yes"><button type="submit">Save</button></form>'
    );
    localStorage.setItem('luna-auth:https://auth.test|' + KEY, JSON.stringify({ access: 'a1', refresh: 'r1', exp: Date.now() + 600_000 }));
    const auth = new LunaAuth(readConfig(document)!, { win: window, fetch: srv.fetch as any, preview: false });
    await auth.start();
    const form = document.querySelector('form')!;
    const f = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
    expect(f('profile.name').value).toBe('Ann Smith');
    expect(f('user.email').value).toBe('ann@example.com');
    expect(f('user.email').readOnly).toBe(true);
    f('profile.city').value = 'Lviv';
    f('profile.news').checked = true;
    srv.expire(); // the server no longer takes a1: one refresh, then the call again
    form.dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(form.querySelector('[data-luna-auth-status]')?.textContent).toBe('Saved.'));
    expect(srv.data).toEqual({ 'profile.name': 'Ann Smith', 'profile.city': 'Lviv', 'profile.news': 'true' });
    expect(srv.calls.filter((c) => c.url.endsWith('/v1/tokens/refresh')).length).toBe(1);
    expect(srv.calls.some((c) => c.method === 'PATCH' && 'user.email' in c.body.data)).toBe(false);
  });

  it('puts the body of a page for signed-in visitors in place of its gate', async () => {
    const srv = fakeServer();
    page('<main><div data-luna-auth-gate="p1"></div></main>', { page: { access: 'users' } });
    localStorage.setItem('luna-auth:https://auth.test|' + KEY, JSON.stringify({ access: 'a1', refresh: 'r1', exp: Date.now() + 600_000 }));
    const auth = new LunaAuth(readConfig(document)!, { win: window, fetch: srv.fetch as any, preview: false });
    await auth.start();
    await vi.waitFor(() => expect(document.querySelector('main')!.innerHTML).toBe('<h1>Secret for Ann Smith</h1>'));
    const call = srv.calls.find((c) => c.url.startsWith('https://pages.test/v1/render'))!;
    expect(call.url).toBe('https://pages.test/v1/render?id=p1&fragment=1');
    expect(call.headers.Authorization).toBe('Bearer a1');
  });

  it('asks a guest at a gate to sign in', async () => {
    const srv = fakeServer();
    page('<main><div data-luna-auth-gate="p1"></div></main>');
    const auth = new LunaAuth(readConfig(document)!, { win: window, fetch: srv.fetch as any, preview: false });
    await auth.start();
    expect(document.querySelector('.luna-auth-gate p')!.textContent).toBe('This page is for signed-in visitors.');
    expect(document.querySelector('luna-auth-window')).not.toBeNull();
    expect(srv.calls.length).toBe(0);
  });

  it('pretends in a preview, without the network', async () => {
    const srv = fakeServer();
    page('<div data-luna-auth-show="users" id="u">Hi {{user.name}}</div><button data-luna-auth="signin">In</button>');
    const auth = new LunaAuth(readConfig(document)!, { win: window, fetch: srv.fetch as any, preview: true });
    await auth.start();
    const bar = document.getElementById('luna-auth-preview')!;
    expect(bar).not.toBeNull();
    (bar.querySelector('[data-as="user"]') as HTMLElement).click();
    expect((document.getElementById('u') as HTMLElement).textContent).toBe('Hi Ann Smith');
    (bar.querySelector('[data-as="guest"]') as HTMLElement).click();
    expect((document.getElementById('u') as HTMLElement).style.display).toBe('none');
    await tick();
    expect(srv.fetch).not.toHaveBeenCalled();
  });
});

describe('the editor side', () => {
  const site = { 'auth.url': 'https://auth.example.com/', 'auth.key': KEY, 'auth.lang': 'ru', 'auth.theme.accent': '#e64980' };

  it('puts the settings on records that need them', () => {
    expect(configMarkup(site, {}, '<p>Plain</p>', 'page', {})).toBe('');
    expect(configMarkup(site, {}, '<button data-luna-auth="signin">x</button>', 'site', {})).toBe('');
    const tag = configMarkup(site, { pages: 'https://pages.example.com' }, '<button data-luna-auth="signin">x</button>', 'layout', undefined);
    expect(tag).toBe(
      '<script type="application/json" data-luna-auth-config>{"auth":"https://auth.example.com","pages":"https://pages.example.com","key":"' +
        KEY +
        '","lang":"ru","theme":{"accent":"#e64980"}}</script>'
    );
    // A page with an access of its own needs them even without components.
    expect(configMarkup(site, {}, '<p>x</p>', 'page', { access: 'users', 'access.redirect': '/login' })).toContain('"page":{"access":"users","redirect":"/login"}');
    // A server key never goes out.
    expect(configMarkup({ ...site, 'auth.key': 'sk_live_x' }, {}, '<span>{{user.name}}</span>', 'page', {})).not.toContain('sk_live');
    expect(configMarkup(site, {}, '<p>{{user.name}}</p>', 'page', { 'x': '</script>' })).not.toContain('</script><');
  });

  it('checks addresses', () => {
    expect(validServiceUrl('https://auth.example.com')).toBe(true);
    expect(validServiceUrl('http://localhost:8081')).toBe(true);
    expect(validServiceUrl('http://auth.example.com')).toBe(false);
    expect(validServiceUrl('javascript:alert(1)')).toBe(false);
    expect(validSitePath('/login')).toBe(true);
    expect(validSitePath('//evil.example')).toBe(false);
    expect(validSitePath('https://evil.example')).toBe(false);
  });
});
