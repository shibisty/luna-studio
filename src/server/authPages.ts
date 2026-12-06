import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Rec, SiteStore } from './siteStore';

/**
 * The sign-in parts of a site as the studio shows and exports it, the way
 * luna-pages does it on the server (app/render/auth.go): the runtime for
 * pages that need it, a page's access (its own value "access" or the
 * nearest ancestor's), and the gate in place of the body of a page only for
 * signed-in visitors.
 */
let runtime: string | null = null;

/**
 * The runtime's code (`npm run build:runtime`): the built app's copy next to
 * the built server (dist/app/runtime), or public/runtime from the sources.
 */
export function authRuntime(): string {
  if (runtime != null) return runtime;
  // From src/server, dist/server or a chunk under it: the package's root is a few folders up.
  let dir = path.dirname(fileURLToPath(import.meta.url));
  let file: string | undefined;
  for (let i = 0; i < 4 && !file; i++, dir = path.dirname(dir)) {
    file = [path.join(dir, 'dist/app/runtime/luna-auth.js'), path.join(dir, 'app/runtime/luna-auth.js'), path.join(dir, 'public/runtime/luna-auth.js')].find((f) => existsSync(f));
  }
  if (!file) throw new Error('luna-studio: the sign-in runtime is not built (npm run build:runtime)');
  return (runtime = readFileSync(file, 'utf8'));
}

/** Where the studio serves the runtime (public/runtime, the app's static files). */
export const AUTH_RUNTIME_PATH = '/runtime/luna-auth.js';

const CONFIG_ATTR = 'data-luna-auth-config';
const GATE_ATTR = 'data-luna-auth-gate';

export type Access = 'public' | 'users' | 'guests';

/** Whether a page needs the runtime: sign-in settings or a gate. */
export function hasAuth(html: string): boolean {
  return html.includes(CONFIG_ATTR) || html.includes(GATE_ATTR + '=');
}

/** A page's access, following its parents up to one that sets it. */
export function accessOf(store: SiteStore, rec: Rec): Access {
  const seen = new Set<string>();
  for (let r: Rec | undefined = rec; r && !seen.has(r.id) && seen.size < 32; r = r.parent_id ? store.records.get(r.parent_id) : undefined) {
    seen.add(r.id);
    const a = r.values?.access;
    if (a === 'users' || a === 'guests' || a === 'public') return a;
  }
  return 'public';
}

/** The settings elements of a body (sign-in, theme), which its gate keeps. */
export function settingsElements(html: string): string[] {
  const out: string[] = [];
  const re = /<script\b[^>]*\b(?:data-luna-auth-config|data-luna-darkreader)\b[^>]*>[\s\S]*?<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push(m[0]);
  return out;
}

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * A body only for signed-in visitors as everyone gets it: the gate and the
 * body's settings. `ref` is what the runtime asks luna-pages for: the
 * page's address (a static copy: the ids of an uploaded site may differ,
 * its addresses do not).
 */
export function gate(ref: string, body: string): string {
  return `<div ${GATE_ATTR}="${esc(ref)}"></div>` + settingsElements(body).join('');
}
