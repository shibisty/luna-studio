/**
 * The pages' stylesheets in an app where every page is in one bundle.
 *
 * Each page was published with its own whole CSS (a page is its own layout:
 * the same base rules come with every page). In a single-page app all of it
 * is loaded at once, so rules only some pages have would leak onto the
 * others. The rules every page has go into one global stylesheet; the rest
 * stay with their page, scoped to it: the app marks `<html>` with the page
 * (`data-luna-page`), and a page's own rules only match under that mark.
 * The scope is `:where(…)`, so it adds no specificity.
 */
import postcss, { type AtRule, type ChildNode, type Rule } from 'postcss';

interface Item {
  key: string;
  /** The at-rules around the node, outermost first (`@media (max-width: 900px)`). */
  context: string[];
  node: ChildNode;
}

/** At-rules whose content is a list of rules that can be scoped. */
const CONTAINERS = new Set(['media', 'supports', 'container', 'layer', 'document', 'scope']);

function items(css: string): Item[] {
  const out: Item[] = [];
  const walk = (nodes: ChildNode[], context: string[]) => {
    for (const n of nodes) {
      if (n.type === 'comment') continue;
      if (n.type === 'atrule' && CONTAINERS.has(n.name.toLowerCase()) && n.nodes) {
        walk(n.nodes, [...context, `@${n.name} ${n.params}`.trim()]);
        continue;
      }
      out.push({ key: context.join(' | ') + ' § ' + n.toString().replace(/\s+/g, ' ').trim(), context, node: n });
    }
  };
  try {
    walk(postcss.parse(css).nodes, []);
  } catch {
    // A stylesheet postcss cannot read stays whole, with its page.
    out.push({ key: '§raw§' + css, context: [], node: postcss.comment({ text: 'unreadable CSS' }) });
    (out[out.length - 1] as any).raw = css;
  }
  return out;
}

/** Writes items back, opening and closing their at-rules as the context changes. */
function write(list: Array<{ context: string[]; text: string }>): string {
  const lines: string[] = [];
  let open: string[] = [];
  for (const it of list) {
    let same = 0;
    while (same < open.length && same < it.context.length && open[same] === it.context[same]) same++;
    while (open.length > same) {
      open.pop();
      lines.push('  '.repeat(open.length) + '}');
    }
    for (const c of it.context.slice(same)) {
      lines.push('  '.repeat(open.length) + c + ' {');
      open.push(c);
    }
    lines.push(it.text.split('\n').map((l) => '  '.repeat(open.length) + l).join('\n'));
  }
  while (open.length) {
    open.pop();
    lines.push('  '.repeat(open.length) + '}');
  }
  return lines.join('\n') + '\n';
}

/** `html`, `:root` and `body` are the page itself; anything else is inside it. */
export function scopeSelector(sel: string, scope: string): string {
  const s = sel.trim();
  const m = /^(html|:root)(?![\w-])\s*(.*)$/i.exec(s);
  if (m) return `${scope}${m[2] ? (/^[>+~]/.test(m[2]) ? ' ' : ' ') + m[2] : ''}`.trim();
  const b = /^body(?![\w-])(.*)$/i.exec(s);
  if (b) return `${scope} body${b[1]}`;
  return `${scope} ${s}`;
}

function scoped(node: ChildNode, scope: string): string {
  if (node.type !== 'rule') return node.toString();
  const r = (node as Rule).clone();
  r.selectors = r.selectors.map((s) => scopeSelector(s, scope));
  return r.toString();
}

export interface SplitCss {
  global: string;
  /** Per page key: its own rules, scoped. */
  pages: Map<string, string>;
}

/**
 * pages: page key → its published CSS. A rule every page has (in the same
 * at-rules) is global; the others are their page's, under
 * `:where(:root[data-luna-page="<key>"])`.
 */
export function splitCss(pages: Map<string, string>, scopeOf: (key: string) => string): SplitCss {
  const parsed = new Map<string, Item[]>();
  for (const [k, css] of pages) parsed.set(k, items(css || ''));
  const count = new Map<string, number>();
  for (const list of parsed.values()) for (const key of new Set(list.map((i) => i.key))) count.set(key, (count.get(key) || 0) + 1);
  const all = parsed.size;

  const global: Array<{ context: string[]; text: string }> = [];
  const seen = new Set<string>();
  for (const list of parsed.values()) {
    for (const it of list) {
      if (count.get(it.key) === all && !seen.has(it.key)) {
        seen.add(it.key);
        global.push({ context: it.context, text: it.node.toString() });
      }
    }
  }
  const own = new Map<string, string>();
  for (const [k, list] of parsed) {
    const scope = scopeOf(k);
    const mine = list
      .filter((it) => count.get(it.key) !== all)
      .map((it) => ({ context: it.context, text: (it as any).raw ?? scoped(it.node, scope) }));
    own.set(k, mine.length ? write(mine) : '');
  }
  return { global: global.length ? write(global) : '', pages: own };
}

/** Rules that name an id (`#c60d5d70bb`), for deciding whether a wrapper must stay. */
export function mentionsId(css: string, id: string): boolean {
  return new RegExp(`#${id.replace(/[^\w-]/g, '')}(?![\\w-])`).test(css);
}

export type { AtRule };
