/**
 * Published HTML → JSX. The input is what a publish produced (already
 * sanitized by the studio / luna-pages rules), parsed with parse5 the way a
 * browser would; the output is the body of a React component.
 *
 * - Text is written as string literals wherever JSX would change it
 *   (newlines, braces, `<`, `>`, `&`), so `<pre>` keeps its layout.
 * - Attributes get React's names (class → className, for → htmlFor, SVG's
 *   stroke-width → strokeWidth…); `style` becomes an object; event handler
 *   attributes (onclick…) are dropped and reported.
 * - Links to the site's own pages become `<Link to>` (client navigation).
 * - Copies of linked components (`data-gjsp-component`) become the shared
 *   component (`hooks.component`), field elements a binding (`hooks.field`).
 */
import { parseFragment, serialize, type DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

export interface JsxHooks {
  /** A copy of a linked component: the JSX that replaces it, or undefined to keep the element. */
  component?(id: string, el: Element): string | undefined;
  /** An element marked as a content field: the JSX that replaces it, or undefined to keep it. */
  field?(el: Element, render: (el: Element) => string): string | undefined;
  /** Is this address one of the site's pages (a `<Link>`)? */
  internal?(href: string): boolean;
  /** Something that could not be carried over as it is. */
  report(message: string): void;
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

/** HTML attribute → React prop, where they differ (lower-cased keys). */
const PROPS: Record<string, string> = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength', minlength: 'minLength',
  colspan: 'colSpan', rowspan: 'rowSpan', cellpadding: 'cellPadding', cellspacing: 'cellSpacing', contenteditable: 'contentEditable',
  crossorigin: 'crossOrigin', datetime: 'dateTime', enctype: 'encType', formaction: 'formAction', frameborder: 'frameBorder',
  allowfullscreen: 'allowFullScreen', autocomplete: 'autoComplete', autofocus: 'autoFocus', autoplay: 'autoPlay', srcset: 'srcSet',
  usemap: 'useMap', accesskey: 'accessKey', accept_charset: 'acceptCharset', 'accept-charset': 'acceptCharset', 'http-equiv': 'httpEquiv',
  novalidate: 'noValidate', playsinline: 'playsInline', spellcheck: 'spellCheck', referrerpolicy: 'referrerPolicy', inputmode: 'inputMode',
  enterkeyhint: 'enterKeyHint', fetchpriority: 'fetchPriority', popovertarget: 'popoverTarget', popovertargetaction: 'popoverTargetAction',
  // SVG
  viewbox: 'viewBox', preserveaspectratio: 'preserveAspectRatio', 'xlink:href': 'xlinkHref', 'xml:space': 'xmlSpace', 'xmlns:xlink': 'xmlnsXlink',
  gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform', patternunits: 'patternUnits', clippathunits: 'clipPathUnits',
  markerwidth: 'markerWidth', markerheight: 'markerHeight', refx: 'refX', refy: 'refY', stddeviation: 'stdDeviation', textlength: 'textLength',
};
/** Attributes React takes as booleans. */
const BOOLEAN = new Set(['allowFullScreen', 'async', 'autoFocus', 'autoPlay', 'checked', 'controls', 'default', 'defer', 'disabled', 'hidden', 'loop', 'multiple', 'muted', 'noValidate', 'open', 'playsInline', 'readOnly', 'required', 'reversed', 'selected']);
/** Form values React wants as defaults in an uncontrolled form. */
const DEFAULTS: Record<string, Record<string, string>> = { input: { value: 'defaultValue', checked: 'defaultChecked' }, textarea: {}, select: {}, option: {} };

const camel = (s: string) => s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function propName(tag: string, name: string): string {
  const n = name.toLowerCase();
  if (n.startsWith('data-') || n.startsWith('aria-')) return n;
  if (PROPS[n]) return PROPS[n];
  if (DEFAULTS[tag]?.[n]) return DEFAULTS[tag][n];
  // SVG presentation attributes: stroke-width → strokeWidth.
  if (n.includes('-')) return camel(n);
  return n;
}

/** `color: red; --x: 1` → `{ color: "red", "--x": "1" }` (a JS object literal). */
export function styleObject(css: string): string {
  const parts: string[] = [];
  let depth = 0, quote = '', start = 0;
  const decls: string[] = [];
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) { if (c === quote && css[i - 1] !== '\\') quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth === 0) { decls.push(css.slice(start, i)); start = i + 1; }
  }
  decls.push(css.slice(start));
  for (const d of decls) {
    const i = d.indexOf(':');
    if (i < 0) continue;
    const prop = d.slice(0, i).trim();
    const value = d.slice(i + 1).trim();
    if (!prop || !value) continue;
    const key = prop.startsWith('--') ? prop : camel(prop.toLowerCase().replace(/^-ms-/, 'ms-'));
    parts.push(`${/^[a-zA-Z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)}: ${JSON.stringify(value)}`);
  }
  return `{ ${parts.join(', ')} }`;
}

const attr = (el: Element, name: string) => el.attrs.find((a) => a.name === name)?.value;

/** An attribute's value in JSX: a string where JSX reads it as it is (no escapes there), an expression elsewhere. */
export const jsxValue = (v: string) => (/["\\&\n\r{}<>]/.test(v) ? `{${JSON.stringify(v)}}` : `"${v}"`);

/** A text node as JSX: plain where JSX keeps it as it is, a string literal elsewhere. */
function text(t: string): string {
  if (!t) return '';
  if (/[{}<>&\n\r\t"]/.test(t) || /^\s|\s$/.test(t)) return `{${JSON.stringify(t)}}`;
  return t;
}

export class JsxWriter {
  /** Components the output uses, by import name. */
  readonly uses = new Set<string>();
  /** A carbon footprint badge was written (the page needs grapesjs-co2's runtime). */
  co2 = false;

  constructor(private hooks: JsxHooks) {}

  /** A fragment of HTML as one JSX expression (a fragment when it has several roots). */
  fragment(html: string, indent = 2): string {
    const nodes = parseFragment(html).childNodes;
    const kids = nodes.map((n) => this.node(n)).filter(Boolean);
    const pad = ' '.repeat(indent);
    if (!kids.length) return 'null';
    if (kids.length === 1 && !kids[0].startsWith('{')) return kids[0];
    return `<>\n${kids.map((k) => pad + k).join('\n')}\n${' '.repeat(Math.max(0, indent - 2))}</>`;
  }

  node(n: Node): string {
    if (n.nodeName === '#text') return text((n as DefaultTreeAdapterMap['textNode']).value);
    if (n.nodeName === '#comment') return '';
    if (!('tagName' in n)) return '';
    return this.element(n as Element);
  }

  element(el: Element): string {
    const tag = el.tagName;
    const comp = attr(el, 'data-gjsp-component');
    if (comp && this.hooks.component) {
      const r = this.hooks.component(comp, el);
      if (r !== undefined) return r;
    }
    if (this.hooks.field && (attr(el, 'data-field') !== undefined || attr(el, 'data-storage-field') !== undefined)) {
      const r = this.hooks.field(el, (e) => this.plain(e));
      if (r !== undefined) return r;
    }
    return this.plain(el);
  }

  /** The element as JSX, without the hooks for itself (its children still go through them). */
  plain(el: Element): string {
    const tag = el.tagName;
    if (tag === 'script') return this.script(el);
    if (tag === 'style') {
      const css = el.childNodes.map((c) => (c as any).value || '').join('');
      return `<style dangerouslySetInnerHTML={{ __html: ${JSON.stringify(css)} }} />`;
    }
    let name = tag;
    const props: string[] = [];
    const href = attr(el, 'href');
    const link = tag === 'a' && href !== undefined && !attr(el, 'target') && !attr(el, 'download') && this.hooks.internal?.(href);
    if (link) {
      name = 'Link';
      this.uses.add('Link');
    }
    for (const a of el.attrs) {
      const n = a.name.toLowerCase();
      if (n.startsWith('on')) {
        this.hooks.report(`<${tag} ${a.name}>: event handler attributes are left out (write the behaviour in React)`);
        continue;
      }
      if (link && n === 'href') {
        props.push(`to=${jsxValue(a.value)}`);
        continue;
      }
      if (n === 'style') {
        props.push(`style={${styleObject(a.value)}}`);
        continue;
      }
      const p = propName(tag, a.name);
      if (BOOLEAN.has(p)) props.push(a.value === 'false' ? `${p}={false}` : p);
      else props.push(`${p}=${jsxValue(a.value)}`);
    }
    const open = `<${name}${props.length ? ' ' + props.join(' ') : ''}`;
    if (VOID.has(tag)) return `${open} />`;
    const kids = tag === 'template' ? (el as any).content.childNodes : el.childNodes;
    // A carbon footprint badge (grapesjs-co2): its runtime redraws what is inside, so
    // React keeps it as markup it does not own (and does not mind the new figure).
    if (attr(el, 'data-gjs-co2') !== undefined) {
      this.co2 = true;
      return `${open} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: ${JSON.stringify(serialize(el))} }} />`;
    }
    if (tag === 'textarea') {
      const v = kids.map((c: any) => c.value || '').join('');
      return v ? `${open} defaultValue={${JSON.stringify(v)}} />` : `${open} />`;
    }
    const inner = kids.map((c: Node) => this.node(c)).join('');
    return inner ? `${open}>${inner}</${name}>` : `${open} />`;
  }

  /** JSON data for a runtime (theme, sign-in) stays as data; code is reported. */
  private script(el: Element): string {
    const type = (attr(el, 'type') || '').toLowerCase();
    const body = el.childNodes.map((c) => (c as any).value || '').join('');
    if (type === 'application/json' || type === 'application/ld+json') {
      const props = el.attrs.filter((a) => a.name !== 'type').map((a) => `${propName('script', a.name)}=${jsxValue(a.value)}`);
      return `<script type=${JSON.stringify(type)}${props.length ? ' ' + props.join(' ') : ''} dangerouslySetInnerHTML={{ __html: ${JSON.stringify(body)} }} />`;
    }
    this.hooks.report(`a <script>${attr(el, 'src') ? ` (${attr(el, 'src')})` : ''} is left out: React does not run scripts in its markup (move it into a component's effect)`);
    return '';
  }
}

/** An identifier for a component or a page: "Docs top bar" → DocsTopBar. */
export function componentName(label: string, taken: Set<string>, fallback = 'Part'): string {
  let base = label
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, ' ')
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('');
  if (!base || !/^[A-Za-z]/.test(base)) base = fallback + base;
  let n = base;
  for (let i = 2; taken.has(n); i++) n = base + i;
  taken.add(n);
  return n;
}
