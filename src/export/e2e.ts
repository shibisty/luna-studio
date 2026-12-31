/**
 * The browser tests every exported app carries (React, Vue, Angular,
 * Svelte): Playwright against the built app, to run before it goes to
 * production.
 *
 * - `npm run test:e2e` builds the app and starts it with a fake luna-pages
 *   (fields "luna:<name>", the key checked): every page, the links between
 *   them, the fields, the content API, 404, the site's files, the PWA.
 * - `BASE_URL=https://staging.example.com npx playwright test` runs the
 *   same tests against an app already deployed, with its real Luna (what
 *   depends on the fake's values is skipped).
 *
 * The tests read the site map (`src/luna/site.ts`), so a re-export brings
 * them up to date with the site; the files themselves are the developer's.
 */
import type { ExportResult } from './model';

export const PLAYWRIGHT_VERSION = '^1.66.1';

export interface E2eOptions {
  /** The command that starts the built app (it reads PORT, LUNA_PAGES_URL, LUNA_KEY). */
  start: string;
  /** The command that builds it. */
  build?: string;
  /** Extra environment the app needs to start (Angular: ALLOWED_HOSTS…). */
  env?: Record<string, string>;
}

const LUNA_PORT = 8791;
const LUNA_KEY = 'pk_e2e_local';

function playwrightConfig(o: E2eOptions): string {
  const env = { PORT: '${port}', LUNA_PAGES_URL: `http://127.0.0.1:${LUNA_PORT}`, LUNA_KEY, ...(o.env || {}) };
  const envTs = Object.entries(env)
    .map(([k, v]) => `      ${k}: ${v === '${port}' ? 'String(port)' : JSON.stringify(v)},`)
    .join('\n');
  return `/**
 * Browser tests (Playwright), to run before production:
 *
 *   npm run e2e:install                 once: the browser Playwright drives
 *   npm run test:e2e                    builds the app, starts it with a fake Luna, runs e2e/
 *   BASE_URL=https://staging.example.com npx playwright test
 *                                       the same tests against a deployed app and its real Luna
 *                                       (PowerShell: $env:BASE_URL="https://…"; npx playwright test)
 *
 * E2E_START="npm run start:deno" runs the local app on Deno; E2E_PORT changes its port.
 */
import { defineConfig, devices } from '@playwright/test';

const remote = process.env.BASE_URL;
const port = Number(process.env.E2E_PORT || 4173);

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/luna.setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: remote ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000,
  use: { baseURL: remote || \`http://127.0.0.1:\${port}\`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: remote
    ? undefined
    : {
        command: process.env.E2E_START || ${JSON.stringify(o.start)},
        url: \`http://127.0.0.1:\${port}/\`,
        reuseExistingServer: false,
        timeout: 120_000,
        stdout: 'pipe',
        env: {
${envTs}
        },
      },
});
`;
}

const SETUP = `/**
 * A fake luna-pages for the local run (npm run test:e2e): the content API
 * answers every page with its text fields set to "luna:<name>", and only
 * with the key the app was started with (playwright.config.ts) — so a page
 * showing "luna:…" proves the app's server forwarded the request with its
 * key. Against BASE_URL (a deployed app) it does not start.
 */
import http from 'node:http';
import { site } from '../src/luna/site';

export const LUNA_PORT = ${LUNA_PORT};
export const LUNA_KEY = '${LUNA_KEY}';

export default async function setup() {
  if (process.env.BASE_URL) return;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://luna');
    res.setHeader('content-type', 'application/json');
    if (req.headers['x-api-key'] !== LUNA_KEY) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ error: 'wrong key' }));
    }
    const m = /^\\/v1\\/pages\\/(.+)$/.exec(url.pathname);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const page = site.pages.find((p) => p.id === id);
      if (!page) {
        res.statusCode = 404;
        return res.end(JSON.stringify({ error: 'not found' }));
      }
      const fields = Object.fromEntries(page.fields.map((n) => [n, 'luna:' + n]));
      return res.end(JSON.stringify({ id, slug: page.path, title: page.title, fields, seo: {}, meta: {} }));
    }
    if (url.pathname.startsWith('/runtime/')) {
      res.setHeader('content-type', 'text/javascript');
      return res.end('/* luna runtime (e2e) */');
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'not found' }));
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(LUNA_PORT, '127.0.0.1', resolve));
  return () => new Promise<void>((resolve) => server.close(() => resolve()));
}
`;

const SPEC = `/**
 * The app's basic functions, in a browser: every page opens and shows what
 * it should, without errors; links between pages navigate in the app;
 * fields come from Luna through the app's server (with SSR); the content API
 * is read only; unknown addresses answer 404; the site's files are there;
 * the PWA installs. The pages come from the site map (src/luna/site.ts).
 */
import { expect, test, type Page } from '@playwright/test';
import { site } from '../src/luna/site';
import { LUNA_KEY } from './luna.setup';

const remote = !!process.env.BASE_URL;
const pages = site.pages.filter((p) => p.access !== 'users');
const byPath = new Map(pages.map((p) => [p.path, p]));
const pathOf = (href: string) => href.split(/[?#]/)[0].replace(/\\/+$/, '') || '/';

/** What must not happen on a page: uncaught errors and console errors of the app, hydration mismatches, the app's requests failing. */
function watch(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const problems: string[] = [];
  const ours = (url: string) => url.startsWith(origin);
  page.on('pageerror', (e) => {
    // An error of another site's script (a widget from its CDN) is not the app's.
    const urls = (e.stack || '').match(/https?:\\/\\/[^\\s):]+/g) || [];
    if (urls.length && !urls.some(ours)) return;
    problems.push(\`uncaught: \${e.message}\`);
  });
  page.on('console', (m) => {
    const t = m.text();
    if ((m.type() === 'error' || m.type() === 'warning') && /hydrat|NG0[0-9]{3}/i.test(t)) return void problems.push(\`\${m.type()}: \${t}\`);
    if (m.type() !== 'error') return;
    const at = m.location().url;
    if (/^Failed to load resource/.test(t)) {
      // Another site's file (a CDN), or the icon the browser asks for by itself when the page names none.
      if (!ours(at) || new URL(at).pathname === '/favicon.ico') return;
      return void problems.push(\`\${t}: \${at}\`);
    }
    problems.push(\`console: \${t}\${at ? \` (\${at})\` : ''}\`);
  });
  page.on('response', (r) => {
    if (ours(r.url()) && r.status() >= 400 && r.request().resourceType() !== 'document') problems.push(\`\${r.status()} \${r.url()}\`);
  });
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText || '';
    if (ours(r.url()) && !/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(why)) problems.push(\`failed: \${r.url()} \${why}\`);
  });
  return problems;
}

/** The page is quiet: loaded, hydrated, its requests done (a widget that keeps polling does not hold it up). */
async function settle(page: Page) {
  await page.waitForLoadState('load');
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
}

for (const p of pages) {
  test(\`\${p.path} opens without errors\`, async ({ page, baseURL }) => {
    const problems = watch(page, baseURL!);
    const res = await page.goto(p.path);
    expect(res?.status(), 'HTTP status').toBe(200);
    await expect(page.locator('html')).toHaveAttribute('data-luna-page', p.key);
    await expect(page).toHaveTitle(p.title);
    if (p.text) await expect(page.getByText(p.text).first()).toBeAttached();
    await settle(page);
    const broken = await page.evaluate(() =>
      [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.currentSrc.startsWith(location.origin)).map((i) => i.currentSrc),
    );
    expect(broken, 'images that do not load').toEqual([]);
    expect(problems).toEqual([]);
  });
}

test('links between the pages navigate in the app, without reloading', async ({ page, baseURL }) => {
  const start = pages.find((p) => p.links.some((h) => byPath.has(pathOf(h)) && pathOf(h) !== p.path));
  test.skip(!start, 'no page links to another');
  const problems = watch(page, baseURL!);
  await page.goto(start!.path);
  await settle(page);
  await page.evaluate(() => ((window as any).__lunaE2e = 'same document'));
  const seen = new Set<string>([start!.path]);
  let here = start!;
  for (let step = 0; step < Math.min(pages.length, 8); step++) {
    let moved = false;
    for (const href of here.links) {
      const to = byPath.get(pathOf(href));
      if (!to || to.path === here.path || seen.has(to.path)) continue;
      const link = page.locator(\`a[href="\${href}"]\`).filter({ visible: true }).first();
      if (!(await link.count())) continue;
      await link.click();
      await page.waitForFunction((k) => document.documentElement.dataset.lunaPage === k, to.key);
      expect(new URL(page.url()).pathname.replace(/\\/+$/, '') || '/', href).toBe(to.path);
      await expect(page).toHaveTitle(to.title);
      if (to.text) await expect(page.getByText(to.text).first()).toBeAttached();
      expect(await page.evaluate(() => (window as any).__lunaE2e), \`\${here.path} → \${href} reloaded the page\`).toBe('same document');
      seen.add(to.path);
      here = to;
      moved = true;
      break;
    }
    if (!moved) break;
  }
  expect(seen.size, 'pages reached by clicking links').toBeGreaterThan(1);
  await settle(page);
  expect(problems).toEqual([]);
});

test('fields come from Luna through the app, rendered on the server', async ({ page, request }) => {
  test.skip(remote, 'the values of a real Luna are not known to the tests');
  const withFields = pages.filter((p) => p.fields.length);
  test.skip(!withFields.length, 'no page has text fields');
  for (const p of withFields) {
    const html = await (await request.get(p.path)).text();
    for (const n of p.fields) expect(html, \`\${p.path}: the field “\${n}” in the server's HTML\`).toContain('luna:' + n);
    expect(html, 'the key stays on the server').not.toContain(LUNA_KEY);
  }
  // …and they stay once the browser has taken over.
  const p = withFields[0];
  await page.goto(p.path);
  await settle(page);
  expect(await page.content()).toContain('luna:' + p.fields[0]);
});

test('the content API goes through the app, read only', async ({ request }) => {
  const p = pages[0];
  test.skip(!p, 'no public page');
  const res = await request.get(\`/api/luna/pages/\${encodeURIComponent(p.id)}\`);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('json');
  if (!remote) expect((await res.json()).id).toBe(p.id);
  expect((await request.post(\`/api/luna/pages/\${encodeURIComponent(p.id)}\`, { data: {} })).status()).toBe(405);
});

test('an address that is no page answers 404', async ({ page }) => {
  const res = await page.goto('/no-such-page-' + Date.now());
  expect(res?.status()).toBe(404);
  await expect(page.locator('body')).not.toBeEmpty();
});

for (const f of site.files) {
  test(\`/\${f} is served\`, async ({ request }) => {
    const res = await request.get('/' + f);
    expect(res.status()).toBe(200);
    expect((await res.body()).length).toBeGreaterThan(0);
  });
}

test('the app installs (PWA): its manifest and service worker', async ({ page }) => {
  test.skip(!site.pwa, 'exported without the PWA option');
  test.setTimeout(90_000);
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').first().getAttribute('href');
  expect(href, '<link rel="manifest">').toBeTruthy();
  const res = await page.request.get(new URL(href!, page.url()).href);
  expect(res.status()).toBe(200);
  expect((await res.json()).name).toBeTruthy();
  await page.waitForFunction(async () => !!(await navigator.serviceWorker?.getRegistration()), undefined, { timeout: 60_000, polling: 1000 });
});
`;

/** Adds the browser tests to an export: the files, the scripts, Playwright. */
export function addE2e(r: ExportResult, o: E2eOptions): ExportResult {
  const files = r.files;
  files['playwright.config.ts'] = playwrightConfig(o);
  files['e2e/luna.setup.ts'] = SETUP;
  files['e2e/site.spec.ts'] = SPEC;
  const pkg = JSON.parse(files['package.json'] as string);
  pkg.scripts = {
    ...pkg.scripts,
    'test:e2e': `${o.build || 'npm run build'} && playwright test`,
    'e2e:install': 'playwright install chromium',
  };
  pkg.devDependencies = Object.fromEntries(Object.entries({ ...pkg.devDependencies, '@playwright/test': PLAYWRIGHT_VERSION }).sort(([a], [b]) => a.localeCompare(b)));
  files['package.json'] = JSON.stringify(pkg, null, 2) + '\n';
  if (typeof files['.gitignore'] === 'string' && !files['.gitignore'].includes('playwright-report')) files['.gitignore'] += 'test-results/\nplaywright-report/\n';
  if (typeof files['README.md'] === 'string') files['README.md'] = files['README.md'].replace(/\n## What is whose/, `\n${E2E_README}\n## What is whose`);
  return r;
}

const E2E_README = `## Before production: the browser tests

\`e2e/\` (Playwright) opens the app in a browser: every page (status, title,
\`data-luna-page\`, no errors, no hydration mismatch, images), the links between
the pages (in the app, without reloading), the fields from Luna (rendered on the
server, the key not in the page), the content API (read only), 404, the site's
files, the PWA.

\`\`\`sh
npm run e2e:install    # once: the browser
npm run test:e2e       # builds, starts the app with a fake Luna, runs the tests
BASE_URL=https://staging.example.com npx playwright test   # against a deployed app
\`\`\`

On Windows PowerShell: \`$env:BASE_URL="https://staging.example.com"; npx playwright test\`.
\`E2E_START="npm run start:deno"\` runs the local app on Deno. The report:
\`npx playwright show-report\`.
`;
