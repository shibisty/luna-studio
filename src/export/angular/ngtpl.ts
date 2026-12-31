/**
 * Published HTML → an Angular template. Angular templates are HTML too, so
 * the markup stays as it was; what Angular would read differently changes:
 *
 * - `{`, `}` and `@` in text (control flow blocks) are written as character
 *   references; text and attribute values with `{{` (which Angular reads as
 *   interpolation even so) come from the component's class;
 * - attributes Angular reads as bindings (`[x]`, `(x)`, `*x`, `#x`, `@x`,
 *   `bind-`, `on-`, `let-`, `ref-`) and event handler attributes (`onclick`)
 *   are left out and reported;
 * - `<script>` (Angular drops it from templates): JSON data (theme, sign-in
 *   settings) is handed to the page (`hooks.data`), which puts it into the
 *   document's head; code is reported;
 * - links to the site's own pages get `routerLink`;
 * - copies of linked components keep their wrapper as the component's host
 *   (`hooks.component`), field elements a binding (`hooks.field`), a carbon
 *   footprint badge markup Angular does not own (`[innerHTML]`).
 */
import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

export interface NgHooks {
  component?(id: string, el: Element, w: NgWriter): string | undefined;
  field?(el: Element, w: NgWriter): string | undefined;
  internal?(href: string): boolean;
  /** A JSON `<script>` (its outer HTML): the page puts it into the document. */
  data?(html: string): void;
  report(message: string): void;
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;
const attrName = (a: { name: string; prefix?: string }) => (a.prefix ? `${a.prefix}:${a.name}` : a.name);

/** Text Angular shows as it is. */
export const ngText = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;').replace(/@/g, '&#64;');
/** An attribute value as markup (one without `{{`: those come from the class, see NgWriter.attrs). */
export const ngAttr = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export class NgWriter {
  /** Angular imports the template needs (RouterLink). */
  readonly uses = new Set<string>();
  /** Strings the template takes from the class (images' addresses, a badge's markup): name → value. */
  readonly consts = new Map<string, { value: string; trusted?: boolean }>();
  co2 = false;

  constructor(private hooks: NgHooks) {}

  constName(value: string, base: string, trusted = false): string {
    for (const [k, v] of this.consts) if (v.value === value && !!v.trusted === trusted) return k;
    const n = `${base}${this.consts.size}`;
    this.consts.set(n, { value, trusted });
    return n;
  }

  fragment(html: string): string {
    return parseFragment(html)
      .childNodes.map((n) => this.node(n))
      .join('');
  }

  node(n: Node): string {
    if (n.nodeName === '#text') {
      const t = (n as DefaultTreeAdapterMap['textNode']).value;
      // Angular reads "{{" even written as character references: such text comes from the class.
      return /\{\{|\}\}/.test(t) ? `{{ ${this.constName(t, 'text')} }}` : ngText(t);
    }
    if (n.nodeName === '#comment') return '';
    if (!('tagName' in n)) return '';
    return this.element(n as Element);
  }

  element(el: Element): string {
    const comp = attr(el, 'data-gjsp-component');
    if (comp && this.hooks.component) {
      const r = this.hooks.component(comp, el, this);
      if (r !== undefined) return r;
    }
    if (this.hooks.field && attr(el, 'data-field') !== undefined) {
      const r = this.hooks.field(el, this);
      if (r !== undefined) return r;
    }
    return this.plain(el);
  }

  attrs(el: Element, skip: string[] = []): string {
    const out: string[] = [];
    for (const a of el.attrs) {
      const n = attrName(a);
      const low = n.toLowerCase();
      if (skip.includes(low)) continue;
      if (/^on/i.test(n)) {
        this.hooks.report(`<${el.tagName} ${n}>: event handler attributes are left out (write the behaviour in Angular)`);
        continue;
      }
      if (/^[[(*#@]|^(bind|on|let|ref|bindon)-/i.test(n) || low === 'i18n' || low.startsWith('i18n-')) {
        this.hooks.report(`<${el.tagName} ${n}>: an attribute Angular reads as a binding is left out`);
        continue;
      }
      // Angular interpolates "{{" in attribute values (character references too): such a value comes from the class.
      if (/\{\{|\}\}/.test(a.value)) out.push(`[attr.${n}]="${this.constName(a.value, 'attr')}"`);
      else out.push(a.value === '' && !/^(alt|value|content|href|src)$/.test(low) ? n : `${n}="${ngAttr(a.value)}"`);
    }
    return out.length ? ' ' + out.join(' ') : '';
  }

  plain(el: Element, extra = ''): string {
    const tag = el.tagName;
    if (tag === 'script') return this.script(el);
    const href = attr(el, 'href');
    const link = tag === 'a' && href !== undefined && !attr(el, 'target') && !attr(el, 'download') && this.hooks.internal?.(href);
    let a = this.attrs(el, link ? ['href'] : []);
    if (link) {
      this.uses.add('RouterLink');
      a = ` routerLink="${ngAttr(href!)}"` + a;
    }
    const open = `<${tag}${a}${extra}`;
    if (VOID.has(tag)) return `${open} />`;
    if (attr(el, 'data-gjs-co2') !== undefined) {
      this.co2 = true;
      return `${open} [innerHTML]="${this.constName(serialize(el), 'html', true)}"></${tag}>`;
    }
    if (tag === 'style') {
      const css = el.childNodes.map((c) => (c as any).value || '').join('');
      return `<style${a}>${ngText(css)}</style>`;
    }
    const kids = tag === 'template' ? (el as any).content.childNodes : el.childNodes;
    const inner = kids.map((c: Node) => this.node(c)).join('');
    return `${open}>${inner}</${tag}>`;
  }

  private script(el: Element): string {
    const type = (attr(el, 'type') || '').toLowerCase();
    if (type === 'application/json' || type === 'application/ld+json') {
      this.hooks.data?.(serialize({ nodeName: '#document-fragment', childNodes: [el] } as any));
      return '';
    }
    this.hooks.report(`a <script>${attr(el, 'src') ? ` (${attr(el, 'src')})` : ''} is left out: Angular does not run scripts in its templates (move it into a component's afterNextRender)`);
    return '';
  }
}

/** The class members a writer collected (strings, trusted markup). */
export function constsTs(w: NgWriter, indent = '  '): string {
  return [...w.consts]
    .map(([k, v]) => (v.trusted ? `${indent}protected readonly ${k} = inject(DomSanitizer).bypassSecurityTrustHtml(${JSON.stringify(v.value)});` : `${indent}protected readonly ${k} = ${JSON.stringify(v.value)};`))
    .join('\n');
}
