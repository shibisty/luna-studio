/**
 * Export → Desktop app: the site as a desktop app alone (Electron around the
 * React export: its pages, its server inside the app; no PWA, no Deno). The
 * other exports get the same desktop app with their "Desktop" option.
 */
import type { SiteStore } from '../server/siteStore';
import { writeExport, zipExport, type ExportOptions, type ExportResult } from './model';
import { exportReact } from './react';

export async function exportDesktop(store: SiteStore, o: ExportOptions = {}): Promise<ExportResult> {
  return exportReact(store, { ...o, pwa: false, desktop: true, desktopOnly: true });
}

export async function exportDesktopZip(store: SiteStore, o: ExportOptions = {}) {
  return zipExport(await exportDesktop(store, o));
}

export const writeDesktopProject = (dir: string, r: ExportResult) => writeExport(dir, r, 'src/luna');
