/**
 * The carbon footprint badge (grapesjs-co2) on the pages the studio writes out:
 * the editor publishes badges without their script (`inlineScript: false`), and
 * a page with one gets the plugin's standalone runtime (CO2.js inside) — as
 * luna-pages adds `/runtime/co2.js` to published pages.
 */
import { SITE_SCRIPT } from 'grapesjs-co2';

/** The runtime's code: it redraws every `[data-gjs-co2]` with the page's figure. */
export const co2Runtime = (): string => SITE_SCRIPT;

/** Whether a page has a badge (the attribute inside a tag, not in text). */
export const hasCo2 = (html: string): boolean => /<[a-zA-Z][^<>]*\sdata-gjs-co2(?:[\s=/>])/.test(html);

/** The runtime inline, for a page served alone (the preview). */
export const co2InlineTag = (): string => `\n<script>${SITE_SCRIPT.replace(/<\/script/gi, '<\\/script')}</script>`;
