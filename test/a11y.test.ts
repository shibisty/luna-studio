import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { SiteStore } from '../src/server/siteStore';
import { previewHtml } from '../src/server/localApi';
import { buildGhPagesZip } from '../src/server/ghPagesExport';
import { exportReact } from '../src/export/react';

const ID = '00000000-0000-4000-8000-000000000001';
const DEFAULT_SRC = 'https://www.skynettechnologies.com/accessibility/js/all-in-one-accessibility-js-widget-minify.js?colorcode=#420083&token=&position=bottom_right';
let dir: string;
let store: SiteStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'luna-a11y-'));
  store = new SiteStore(dir, { saveDelay: 0 });
  await store.load();
  store.put('page', ID, { name: 'Home', slug: '/', data: null }, null);
  store.publish('page', ID, { html: '<h1>Hi</h1>', css: '' }, null);
});
afterEach(async () => {
  await store.flush();
  await rm(dir, { recursive: true, force: true });
});

const settings = (values: Record<string, unknown>) => store.putSite({ settings: values }, null);

describe('the accessibility widget on the pages the studio writes', () => {
  it('is on by default: preview, GitHub Pages, React', async () => {
    const tag = `<script id="aioa-adawidget" src="${DEFAULT_SRC.replace(/&/g, '&amp;')}" defer></script>`;
    expect(previewHtml(store, ID).html).toContain(tag);
    const files = unzipSync(await buildGhPagesZip(store));
    expect(strFromU8(files['index.html'])).toContain(tag);
    const r = await exportReact(store);
    expect(r.files['src/luna/Accessibility.tsx']).toContain(`ACCESSIBILITY_SRC: string | null = ${JSON.stringify(DEFAULT_SRC)}`);
    expect(r.files['src/luna/routes.tsx']).toContain('<Accessibility />');
  });

  it('follows the site’s settings (a11y.*), and can be off', async () => {
    settings({ 'a11y.region': 'eu', 'a11y.color': '#112233', 'a11y.position': 'top_left' });
    expect(previewHtml(store, ID).html).toContain('src="https://eu.skynettechnologies.com/accessibility/js/all-in-one-accessibility-js-widget-minify.js?colorcode=#112233&amp;token=&amp;position=top_left"');
    settings({ 'a11y.enabled': false });
    expect(previewHtml(store, ID).html).not.toContain('aioa-adawidget');
    expect(strFromU8(unzipSync(await buildGhPagesZip(store))['index.html'])).not.toContain('aioa-adawidget');
    const r = await exportReact(store);
    expect(r.files['src/luna/Accessibility.tsx']).toContain('ACCESSIBILITY_SRC: string | null = null');
    expect(r.report.join(' ')).toMatch(/accessibility widget is off/);
  });

  it('comes on a button press with a11y.load "click"', async () => {
    settings({ 'a11y.load': 'click', 'a11y.color': '#ffee00', 'a11y.position': 'middle_left' });
    for (const html of [previewHtml(store, ID).html, strFromU8(unzipSync(await buildGhPagesZip(store))['index.html'])]) {
      expect(html).not.toContain('<script id="aioa-adawidget"');
      expect(html).toContain('<button type="button" id="luna-a11y" aria-label="Accessibility settings"');
      expect(html).toContain('top:calc(50% - 24px);left:20px');
      expect(html).toContain('background:#ffee00;color:#000');
    }
    settings({ 'a11y.load': 'click', 'a11y.enabled': false });
    expect(previewHtml(store, ID).html).not.toContain('luna-a11y');
  });
});
