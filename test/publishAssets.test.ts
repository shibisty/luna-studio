import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { AssetFiles, libraryImports, withImports } from '../src/server/publishAssets';

const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>logo</title><rect width="10" height="10"/></svg>').toString('base64');
let tmp: string;
afterEach(async () => tmp && rm(tmp, { recursive: true, force: true }));

describe('images and libraries of published pages', () => {
  it('uploads data: images and the folder’s images once and names their addresses', async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'assets-'));
    await mkdir(path.join(tmp, 'images'));
    await writeFile(path.join(tmp, 'images', 'logo.png'), Buffer.from('fake png bytes'));
    const up: Array<[string, string]> = [];
    const a = new AssetFiles(tmp, async (name, _b, mime) => {
      up.push([name, mime]);
      return `https://files.test/${name}`;
    });
    const html = `<img src="data:image/svg+xml;base64,${SVG}"><img src="data:image/svg+xml;base64,${SVG}"><img src="images/logo.png"><img src="https://cdn.test/a.png"><img src="missing.png"><a href="../../etc/passwd.png">x</a>`;
    const out = await a.rewrite(html);
    expect(up).toHaveLength(2);
    expect(up[0][1]).toBe('image/svg+xml');
    expect(out).not.toContain('data:image');
    expect(out).toContain('src="https://files.test/logo.png"');
    expect(out).toContain('src="https://cdn.test/a.png"');
    expect(out).toContain('src="missing.png"');
    expect(out).toContain('href="../../etc/passwd.png"');
    // The same image in CSS and in a project's data: no second upload.
    expect(await a.rewrite(`.x{background:url("data:image/svg+xml;base64,${SVG}")}`)).toMatch(/url\("https:\/\/files\.test\/[0-9a-f]{12}\.svg"\)/);
    expect(await a.rewriteData({ components: [{ attributes: { src: 'images/logo.png' } }] })).toEqual({ components: [{ attributes: { src: 'https://files.test/logo.png' } }] });
    expect(up).toHaveLength(2);
    // Values of a record: a bare path of a file of the folder, in lists and objects too; markup in a text; the rest as it is.
    const values = await a.rewriteValues({
      cover: 'images/logo.png', gallery: ['images/logo.png', 'https://cdn.test/b.png'], meta: { icon: 'images/logo.png' }, body: '<p><img src="images/logo.png"></p>',
      title: 'About images/logo.png', outside: '../../etc/passwd.png', absolute: '/images/logo.png', missing: 'images/none.png', n: 5, none: null,
    });
    expect(values).toEqual({
      cover: 'https://files.test/logo.png', gallery: ['https://files.test/logo.png', 'https://cdn.test/b.png'], meta: { icon: 'https://files.test/logo.png' }, body: '<p><img src="https://files.test/logo.png"></p>',
      title: 'About images/logo.png', outside: '../../etc/passwd.png', absolute: '/images/logo.png', missing: 'images/none.png', n: 5, none: null,
    });
    expect(up).toHaveLength(2);
  });

  it('puts the site’s style libraries first in its CSS as @import', () => {
    const data = { scripts: { libraries: [
      { enabled: true, files: [{ url: 'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.8/latin.css', type: 'css' }] },
      { enabled: true, files: [{ url: 'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.2/css/solid.min.css', type: 'css' }, { url: 'https://x.test/a.js', type: 'js' }] },
      { enabled: false, files: [{ url: 'https://off.test/a.css', type: 'css' }] },
    ] } };
    const imp = libraryImports(data);
    expect(imp.split('\n')).toEqual([
      '@import url("https://cdn.jsdelivr.net/npm/@fontsource/inter@5.2.8/latin.css");',
      '@import url("https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.5.2/css/solid.min.css");',
    ]);
    const css = withImports('body{margin:0}', imp);
    expect(css.startsWith('@import url("https://cdn.jsdelivr.net/npm/@fontsource/inter')).toBe(true);
    expect(withImports(css, imp)).toBe(css);
    expect(libraryImports(null)).toBe('');
  });
});
