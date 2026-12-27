import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { SiteStore } from '../src/server/siteStore';
import { previewHtml } from '../src/server/localApi';
import { buildGhPagesZip } from '../src/server/ghPagesExport';
import { siteFileText } from '../src/server/siteFiles';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const project = { assets: [], styles: [], pages: [{ frames: [{ component: { type: 'wrapper', components: '' } }] }] };
const png = 'data:image/png;base64,iVBORw0KGgo=';
let dir: string;
let store: SiteStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'luna-files-'));
  store = new SiteStore(dir, { saveDelay: 0 });
  await store.load();
  store.putSite({ name: 'Shop', settings: { 'site.url': 'https://shop.test', 'site.name': 'Shop', 'site.lang': 'uk', 'site.languages': { default: 'uk-ua', enabled: ['uk-ua', 'en-gb'] }, 'favicon.icons': [{ alias: 'main', main: true, ico: 'data:image/x-icon;base64,AAAB', png: { '32': png, '192': png } }, { alias: 'msg', png: { '32': png } }] } }, null);
  const page = (n: number, name: string, slug: string, html: string | null, o: Record<string, unknown> = {}) => {
    store.put('page', ID(n), { name, slug, data: project, ...o }, null);
    if (html !== null) store.publish('page', ID(n), { html, css: '' }, null);
  };
  page(1, 'Home', '/', '<main><p>Coffee</p><a href="/goods/lamp">Lamp</a></main>');
  page(2, 'Goods', '/goods', '<main itemscope itemtype="https://schema.org/Product"><h1 itemprop="name">Table</h1></main>', { values: { 'schema.type': 'Product' } });
  page(3, 'Lamp', '/goods/lamp', '<main><h1>Lamp</h1></main>', { data_of: ID(2), parent_id: ID(2), values: { 'seo.description': 'A lamp' } });
  page(4, 'Draft', '/draft', null);
});
afterEach(async () => {
  await store.flush();
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
});

describe('what a local site says about itself', () => {
  it('files: published pages with their texts, no addresses of languages nobody serves', () => {
    const x = siteFileText(store, 'sitemap.xml');
    expect(x).toContain('<loc>https://shop.test/goods/lamp</loc>');
    expect(x).not.toMatch(/draft|hreflang|\/en/);
    expect(siteFileText(store, 'llms-full.txt')).toContain('Coffee');
    expect(siteFileText(store, 'llms.txt')).toContain('- [Lamp](https://shop.test/goods/lamp): A lamp');
  });

  it('the preview has the whole head; JSON-LD does not repeat the markup', () => {
    const { html } = previewHtml(store, ID(2));
    expect(html).toContain('<title>Goods</title>');
    expect(html).toContain('<meta property="og:url" content="https://shop.test/goods">');
    expect(html).toContain('<meta name="favicon:msg"');
    expect(html).not.toContain('"@type":"Product"');
  });

  it('the static export: heads and files with its own addresses, icons as files', async () => {
    const z = unzipSync(await buildGhPagesZip(store));
    expect(Object.keys(z).sort()).toEqual(['favicon-192x192.png', 'favicon-32x32.png', 'favicon-msg-32x32.png', 'favicon.ico', 'goods-lamp.html', 'goods.html', 'index.html', 'llms-full.txt', 'llms.txt', 'robots.txt', 'site.webmanifest', 'sitemap.xml', 'style.css']);
    const lamp = strFromU8(z['goods-lamp.html']);
    expect(lamp).toContain('<html lang="uk">');
    expect(lamp).toContain('<link rel="canonical" href="https://shop.test/goods-lamp">');
    expect(lamp).toContain('<link rel="icon" href="favicon.ico" sizes="48x48">');
    expect(lamp).toContain('<meta name="favicon:msg" content="favicon-msg-32x32.png">');
    expect(lamp).toContain('<link rel="manifest" href="site.webmanifest">');
    expect(strFromU8(z['sitemap.xml'])).toContain('<loc>https://shop.test/goods-lamp</loc>');
    expect(strFromU8(z['llms-full.txt'])).toContain('[Lamp](https://shop.test/goods-lamp.html)');
    expect(JSON.parse(strFromU8(z['site.webmanifest'])).icons[0].src).toBe('favicon-192x192.png');
  });
});
