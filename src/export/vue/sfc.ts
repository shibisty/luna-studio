/**
 * Published HTML → a Vue template. A Vue template is HTML, so most of the
 * markup stays as it was; what Vue would read differently changes:
 *
 * - `{{` in text (Vue's interpolation) is written as an expression that
 *   yields the same characters;
 * - attributes Vue takes as directives (`:x`, `@x`, `#x`, `v-…`) and event
 *   handler attributes (`onclick`) are left out and reported;
 * - `<script>` / `<style>` inside the body (Vue drops them from templates):
 *   JSON data (theme, sign-in settings) stays as data through
 *   `<component is="script">`, code is reported;
 * - links to the site's own pages navigate in the app (`<RouterLink custom>`
 *   around the same `<a>`);
 * - copies of linked components the shared component (`hooks.component`),
 *   field elements a binding (`hooks.field`), a carbon footprint badge
 *   markup Vue does not own (`v-html`).
 */
import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

export interface VueHooks {
  component?(id: string, el: Element): string | undefined;
  field?(el: Element, w: VueWriter): string | undefined;
  internal?(href: string): boolean;
  report(message: string): void;
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;
const escAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const escText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** An attribute's original name (parse5 keeps SVG's case: viewBox). */
const attrName = (a: { name: string; prefix?: string }) => (a.prefix ? `${a.prefix}:${a.name}` : a.name);

export class VueWriter {
  /** Components the template uses (RouterLink, the shared ones). */
  readonly uses = new Set<string>();
  /** Strings the template takes from the script (JSON data, a badge's markup): name → value. */
  readonly consts = new Map<string, string>();
  co2 = false;

  constructor(private hooks: VueHooks) {}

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
    if (n.nodeName === '#text') return this.text((n as DefaultTreeAdapterMap['textNode']).value);
    if (n.nodeName === '#comment') return '';
    if (!('tagName' in n)) return '';
    return this.element(n as Element);
  }

  /** Text as Vue shows it: `{{` (and a lone `}}` after one) would start an interpolation. */
  text(t: string): string {
    const e = escText(t);
    return e.includes('{{') ? e.replace(/\{\{/g, "{{ '{' + '{' }}") : e;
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

  /** The start tag's attributes, minus what Vue would read as its own; `skip` leaves some out. */
  attrs(el: Element, skip: string[] = []): string {
    const out: string[] = [];
    for (const a of el.attrs) {
      const n = attrName(a);
      const low = n.toLowerCase();
      if (skip.includes(low)) continue;
      if (/^on/i.test(n)) {
        this.hooks.report(`<${el.tagName} ${n}>: event handler attributes are left out (write the behaviour in Vue)`);
        continue;
      }
      if (/^[:@#]|^v-/i.test(n)) {
        this.hooks.report(`<${el.tagName} ${n}>: an attribute Vue reads as a directive is left out`);
        continue;
      }
      out.push(a.value === '' && !/^(alt|value|content|href|src)$/.test(low) ? n : `${n}="${escAttr(a.value)}"`);
    }
    return out.length ? ' ' + out.join(' ') : '';
  }

  /** The element as Vue markup, without the hooks for itself (its children still go through them). */
  plain(el: Element, extra = ''): string {
    const tag = el.tagName;
    if (tag === 'script' || tag === 'style') return this.raw(el);
    const name = tag;
    const href = attr(el, 'href');
    const link = tag === 'a' && href !== undefined && !attr(el, 'target') && !attr(el, 'download') && this.hooks.internal?.(href);
    if (link) {
      // The same <a> as published, navigating in the app (no active classes or aria-current added).
      this.uses.add('RouterLink');
      const kids = el.childNodes.map((c: Node) => this.node(c)).join('');
      return `<RouterLink to="${escAttr(href!)}" custom v-slot="{ href: to, navigate }"><a :href="to" @click="navigate"${this.attrs(el, ['href'])}${extra}>${kids}</a></RouterLink>`;
    }
    const a = this.attrs(el);
    const open = `<${name}${a}${extra}`;
    if (VOID.has(tag)) return `${open} />`;
    // A carbon footprint badge (grapesjs-co2): its runtime redraws what is inside.
    if (attr(el, 'data-gjs-co2') !== undefined) {
      this.co2 = true;
      return `${open} data-allow-mismatch v-html="${this.constName(serialize(el), 'html')}"></${name}>`;
    }
    const kids = tag === 'template' ? (el as any).content.childNodes : el.childNodes;
    const inner = kids.map((c: Node) => this.node(c)).join('');
    return `${open}>${inner}</${name}>`;
  }

  /** `<script>` / `<style>` in the body: JSON data and styles stay (through the script), code is reported. */
  private raw(el: Element): string {
    const tag = el.tagName;
    const type = (attr(el, 'type') || '').toLowerCase();
    const body = el.childNodes.map((c) => (c as any).value || '').join('');
    if (tag === 'style' || type === 'application/json' || type === 'application/ld+json') {
      const rest = this.attrs(el);
      return `<component is="${tag}"${rest} v-text="${this.constName(body, tag === 'style' ? 'css' : 'json')}"></component>`;
    }
    this.hooks.report(`a <script>${attr(el, 'src') ? ` (${attr(el, 'src')})` : ''} is left out: Vue does not run scripts in its templates (move it into a component's onMounted)`);
    return '';
  }
}

/** The `<script setup>` constants a writer collected. */
export function constsTs(w: VueWriter): string {
  return [...w.consts].map(([k, v]) => `const ${k} = ${JSON.stringify(v)};`).join('\n');
}
