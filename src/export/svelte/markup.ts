/**
 * Published HTML → Svelte markup. Svelte markup is HTML, so most of it stays
 * as it was; what Svelte would read differently changes:
 *
 * - `{` and `}` (Svelte's expressions) in text and attribute values are
 *   written as character references, which Svelte shows as the characters;
 * - attributes Svelte takes as its own (event handlers `onclick`, directives
 *   `bind:` `class:` `use:`…) are left out and reported;
 * - `<script>` / `<style>` inside the body: JSON data (theme, sign-in
 *   settings) and styles stay as they were (`{@html}`), code is reported;
 * - links to the site's own pages need nothing: SvelteKit navigates in the
 *   app for every `<a>` to the same origin;
 * - copies of linked components the shared component (`hooks.component`),
 *   field elements a binding (`hooks.field`), a carbon footprint badge
 *   markup Svelte does not own (`{@html}`).
 */
import { parseFragment, serialize, serializeOuter, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

export interface SvelteHooks {
  component?(id: string, el: Element): string | undefined;
  field?(el: Element, w: SvelteWriter): string | undefined;
  report(message: string): void;
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const DIRECTIVE = /^(bind|on|class|style|use|transition|in|out|animate|let|attach):/i;

const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;
const braces = (s: string) => s.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
export const svelteText = (t: string) => braces(t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
const escAttr = (v: string) => braces(v.replace(/&/g, '&amp;').replace(/"/g, '&quot;'));

/** An attribute's original name (parse5 keeps SVG's case: viewBox). */
const attrName = (a: { name: string; prefix?: string }) => (a.prefix ? `${a.prefix}:${a.name}` : a.name);

export class SvelteWriter {
  /** Strings the markup takes from the script (JSON data, a badge's markup…): name → value. */
  readonly consts = new Map<string, string>();
  co2 = false;

  constructor(private hooks: SvelteHooks) {}

  constName(value: string, base: string): string {
    for (const [k, v] of this.consts) if (v === value) return k;
    const n = `${base}${this.consts.size}`;
    this.consts.set(n, value);
    return n;
  }

  fragment(html: string): string {
    return parseFragment(html)
      .childNodes.map((n) => this.node(n))
      .join('');
  }

  node(n: Node): string {
    if (n.nodeName === '#text') return svelteText((n as DefaultTreeAdapterMap['textNode']).value);
    if (n.nodeName === '#comment') return '';
    if (!('tagName' in n)) return '';
    return this.element(n as Element);
  }

  element(el: Element): string {
    const comp = attr(el, 'data-gjsp-component');
    if (comp && this.hooks.component) {
      const r = this.hooks.component(comp, el);
      if (r !== undefined) return r;
    }
    if (this.hooks.field && attr(el, 'data-field') !== undefined) {
      const r = this.hooks.field(el, this);
      if (r !== undefined) return r;
    }
    return this.plain(el);
  }

  /** The start tag's attributes, minus what Svelte would read as its own; `skip` leaves some out. */
  attrs(el: Element, skip: string[] = []): string {
    const out: string[] = [];
    for (const a of el.attrs) {
      const n = attrName(a);
      const low = n.toLowerCase();
      if (skip.includes(low)) continue;
      if (/^on/i.test(n)) {
        this.hooks.report(`<${el.tagName} ${n}>: event handler attributes are left out (write the behaviour in Svelte)`);
        continue;
      }
      if (DIRECTIVE.test(n) || /[{}]/.test(n)) {
        this.hooks.report(`<${el.tagName} ${n}>: an attribute Svelte reads as a directive is left out`);
        continue;
      }
      out.push(a.value === '' && !/^(alt|value|content|href|src)$/.test(low) ? n : `${n}="${escAttr(a.value)}"`);
    }
    return out.length ? ' ' + out.join(' ') : '';
  }

  /** The element as Svelte markup, without the hooks for itself (its children still go through them). */
  plain(el: Element, extra = ''): string {
    const tag = el.tagName;
    if (tag === 'script' || tag === 'style') return this.raw(el);
    const open = `<${tag}${this.attrs(el)}${extra}`;
    if (VOID.has(tag)) return `${open} />`;
    // A carbon footprint badge (grapesjs-co2): its runtime redraws what is inside.
    if (attr(el, 'data-gjs-co2') !== undefined) {
      this.co2 = true;
      return `${open}>{@html ${this.constName(serialize(el), 'html')}}</${tag}>`;
    }
    const kids = tag === 'template' ? (el as any).content.childNodes : el.childNodes;
    return `${open}>${kids.map((c: Node) => this.node(c)).join('')}</${tag}>`;
  }

  /** `<script>` / `<style>` in the body: JSON data and styles stay as they were, code is reported. */
  private raw(el: Element): string {
    const type = (attr(el, 'type') || '').toLowerCase();
    if (el.tagName === 'style' || type === 'application/json' || type === 'application/ld+json') return `{@html ${this.constName(serializeOuter(el), el.tagName === 'style' ? 'css' : 'json')}}`;
    this.hooks.report(`a <script>${attr(el, 'src') ? ` (${attr(el, 'src')})` : ''} is left out: Svelte does not run scripts in its markup (move it into the component's onMount)`);
    return '';
  }
}

/** The `<script>` constants a writer collected. */
export function constsTs(w: SvelteWriter): string {
  return [...w.consts].map(([k, v]) => `const ${k} = ${JSON.stringify(v).replace(/<\/script/gi, '<\\/script')};`).join('\n');
}
