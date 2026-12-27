/**
 * The site's accessibility widget (All in One Accessibility®, grapesjs-accessibility)
 * on the pages the studio writes out: the preview, the GitHub Pages export, the
 * React export. Its settings are the site's values (`a11y.*`); a site without them
 * has the widget on — as luna-pages does for published sites.
 */
import { fromValues, scriptTag, scriptUrl, type WidgetSettings } from 'grapesjs-accessibility';
import type { SiteStore } from './siteStore';

export function a11ySettings(store: SiteStore): WidgetSettings {
  return fromValues((store.records.get('site')?.settings as Record<string, unknown>) || {});
}

/** `<script id="aioa-adawidget" …>` for the end of a page's body, or '' when the site turned it off. */
export const a11yTag = (store: SiteStore): string => scriptTag(a11ySettings(store));

export { scriptTag as a11yScriptTag, scriptUrl as a11yScriptUrl };
