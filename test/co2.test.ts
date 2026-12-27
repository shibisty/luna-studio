import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { SITE_SCRIPT } from 'grapesjs-co2';
import { SiteStore } from '../src/server/siteStore';
import { previewHtml } from '../src/server/localApi';
import { buildGhPagesZip } from '../src/server/ghPagesExport';
import { exportReact } from '../src/export/react';
import { hasCo2 } from '../src/server/co2';

const ID = '00000000-0000-4000-8000-000000000001';
const BADGE =
  '<footer><div data-gjs-co2="" class="gjs-co2" data-co2-text="{co2} g of CO₂e" data-co2-green="auto"><span class="gjs-co2__rating" data-co2-grade="A">A</span><span class="gjs-co2__body"><span class="gjs-co2__text">0.1 g of CO₂e</span></span></div></footer>';
let dir: string;
let store: SiteStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'luna-co2-'));
  store = new SiteStore(dir, { saveDelay: 0 });
  await store.load();
  store.put('page', ID, { name: 'Home', slug: '/', data: null }, null);
});
afterEach(async () => {
  await store.flush();
  await rm(dir, { recursive: true, force: true });
});

const publish = (html: string) => store.publish('page', ID, { html: `<h1>Hi</h1>${html}`, css: '' }, null);

describe('the carbon footprint badge on the pages the studio writes', () => {
  it('finds a badge by its attribute, not by a mention', () => {
    expect(hasCo2(BADGE)).toBe(true);
    expect(hasCo2('<p>data-gjs-co2 on a div</p>')).toBe(false);
    expect(hasCo2('<div data-gjs-co2x=""></div>')).toBe(false);
  });

  it('pages with a badge get its runtime: preview, GitHub Pages, React', async () => {
    publish(BADGE);
    const preview = previewHtml(store, ID).html;
    expect(preview).toContain(BADGE);
    expect(preview).toContain(SITE_SCRIPT.slice(0, 200));
    const files = unzipSync(await buildGhPagesZip(store));
    expect(strFromU8(files['index.html'])).toContain('<script src="co2.js" defer></script>');
    expect(strFromU8(files['co2.js'])).toBe(SITE_SCRIPT);

    const r = await exportReact(store);
    const page = Object.entries(r.files).find(([p]) => p.startsWith('src/luna/pages/') && p.endsWith('.tsx'))![1];
    // React keeps the badge as markup it does not own: the runtime redraws it.
    expect(page).toContain('data-gjs-co2="" className="gjs-co2"');
    expect(page).toContain('suppressHydrationWarning dangerouslySetInnerHTML={{ __html: ');
    expect(page).toContain('gjs-co2__text');
    expect(r.files['src/luna/Co2.tsx']).toContain('CO2_BADGES = true');
    expect(r.files['src/luna/Co2.tsx']).toContain("import('./co2-runtime.js')");
    expect(r.files['src/luna/co2-runtime.js']).toContain(SITE_SCRIPT.slice(0, 200));
    expect(r.files['src/luna/routes.tsx']).toContain('<Co2 />');
  });

  it('pages without one do not', async () => {
    publish('<p>Hello</p>');
    expect(previewHtml(store, ID).html).not.toContain('gjsCo2');
    const files = unzipSync(await buildGhPagesZip(store));
    expect(files['co2.js']).toBeUndefined();
    const r = await exportReact(store);
    expect(r.files['src/luna/Co2.tsx']).toContain('CO2_BADGES = false');
    expect(r.files['src/luna/co2-runtime.js']).toBeUndefined();
  });
});
