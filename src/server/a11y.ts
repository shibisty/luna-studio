/**
 * The site's accessibility widget (All in One Accessibility®, grapesjs-accessibility)
 * on the pages the studio writes out: the preview, the GitHub Pages export, the
 * React export. Its settings are the site's values (`a11y.*`); a site without them
 * has the widget on — as luna-pages does for published sites.
 *
 * `a11y.load: "click"` puts a small button in the widget's place (the preview and
 * the GitHub Pages export): the widget is about a megabyte, so it comes when a
 * visitor asks for it, and from then on with every page for that visitor.
 */
import { fromValues, scriptTag, scriptUrl, type WidgetSettings } from 'grapesjs-accessibility';
import type { SiteStore } from './siteStore';

const values = (store: SiteStore) => (store.records.get('site')?.settings as Record<string, unknown>) || {};

export function a11ySettings(store: SiteStore): WidgetSettings {
  return fromValues(values(store));
}

/** The widget for the end of a page's body, or '' when the site turned it off. */
export function a11yTag(store: SiteStore): string {
  const s = a11ySettings(store);
  return s.enabled && values(store)['a11y.load'] === 'click' ? a11yButton(s) : scriptTag(s);
}

const ID = 'luna-a11y';

/** The button and its script; the widget's own button takes its place once it is there. */
function a11yButton(s: WidgetSettings): string {
  const [row, col] = s.position.split('_');
  const place = [
    row === 'middle' ? 'top:calc(50% - 24px)' : `${row}:20px`,
    col === 'center' ? 'left:calc(50% - 24px)' : `${col}:20px`,
  ].join(';');
  // White on a dark colour, black on a light one.
  const lin = [1, 3, 5].map((i) => parseInt(s.color.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const ink = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] > 0.179 ? '#000' : '#fff';
  const src = JSON.stringify(scriptUrl(s)).replace(/</g, '\\u003c');
  return (
    `<button type="button" id="${ID}" aria-label="Accessibility settings" title="Accessibility settings" ` +
    `style="position:fixed;${place};z-index:50;width:48px;height:48px;padding:0;border:2px solid ${ink};border-radius:50%;background:${s.color};color:${ink};cursor:pointer;line-height:0">` +
    `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="4.5" r="1.5"/><path d="M5 9l7 1.5L19 9M12 10.5V15M12 15l-3 6M12 15l3 6"/></svg></button>` +
    `<script>(${LOADER})(${src},"${ID}")</script>`
  );
}

const LOADER =
  `function(u,k){var b=document.getElementById(k),on;` +
  `function load(open){if(on)return;on=1;b.setAttribute("aria-busy","true");b.style.opacity=".6";` +
  `var n=0,s=document.createElement("script"),i=setInterval(function(){var t=document.getElementById("accessibility_settings_toggle");` +
  `if(t){clearInterval(i);b.remove();if(open)setTimeout(function(){t.focus();t.click()},300)}else if(++n>150)fail()},100);` +
  `function fail(){clearInterval(i);s.remove();on=0;b.removeAttribute("aria-busy");b.style.opacity=""}` +
  `s.id="aioa-adawidget";s.src=u;s.onerror=fail;document.body.appendChild(s)}` +
  `b.onclick=function(){try{localStorage.setItem(k,"1")}catch(e){}load(true)};` +
  `try{if(localStorage.getItem(k))load(false)}catch(e){}}`;

export { scriptTag as a11yScriptTag, scriptUrl as a11yScriptUrl };
