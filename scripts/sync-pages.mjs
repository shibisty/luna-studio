// Copies the sign-in runtime (public/runtime/luna-auth.js, npm run build:runtime)
// into luna-pages' app/render/runtime, which luna-pages embeds and serves at
// /runtime/auth.js, and writes the studio's version into its VERSION file.
//   node scripts/sync-pages.mjs [path to luna-pages]   (default ../../luna/luna-pages, or ../luna/luna-pages)
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const guess = [resolve(root, '../../luna/luna-pages'), resolve(root, '../luna/luna-pages')].find((p) => existsSync(p));
const pages = resolve(process.argv[2] || guess || '');
const target = resolve(pages, 'app/render/runtime');
if (!existsSync(target)) throw new Error(`no ${target}: give the path to luna-pages`);
const built = resolve(root, 'public/runtime/luna-auth.js');
if (!existsSync(built)) throw new Error('build first: npm run build:runtime');

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
copyFileSync(built, resolve(target, 'luna-auth.js'));
const vf = resolve(target, 'VERSION');
const lines = (existsSync(vf) ? readFileSync(vf, 'utf8') : '').split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('luna-studio '));
lines.push(`luna-studio ${pkg.version} (luna-auth.js)`);
writeFileSync(vf, lines.join('\n') + '\n');
console.log(`luna-auth.js → ${target}`);
