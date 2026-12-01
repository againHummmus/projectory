// Finds the project's own icon in its folder. Read-only, computed live, never stored.
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectFiles } from './detectors/types';

/** App icons first, then web icons; larger and sharper ones before favicons. */
const CANDIDATES = [
  'build/icon.png',
  'resources/icon.png',
  'src-tauri/icons/128x128@2x.png',
  'src-tauri/icons/icon.png',
  'assets/images/icon.png',
  'assets/icon.png',
  'assets/icon/icon.png',
  'web/icons/Icon-192.png',
  'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
  'app/apple-icon.png',
  'src/app/apple-icon.png',
  'app/icon.svg',
  'app/icon.png',
  'src/app/icon.svg',
  'src/app/icon.png',
  'public/apple-touch-icon.png',
  'public/icon-512.png',
  'public/icon.svg',
  'public/icon.png',
  'public/logo.svg',
  'public/logo.png',
  'public/favicon.svg',
  'public/favicon.png',
  'static/favicon.svg',
  'static/favicon.png',
  'public/favicon.ico',
  'app/favicon.ico',
  'src/app/favicon.ico',
  'static/favicon.ico',
  'logo.svg',
  'logo.png',
  'icon.png',
];

export const ICON_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const MAX_BYTES = 4 * 1024 * 1024;

/** Returns the absolute path of the icon, or null. Never leaves the project folder, even through a symlink. */
export function findProjectIcon(files: ProjectFiles): string | null {
  const expo = files.json<{ expo?: { icon?: unknown }; icon?: unknown }>('app.json');
  const declared = expo?.expo?.icon ?? expo?.icon;
  const candidates = typeof declared === 'string' ? [declared, ...CANDIDATES] : CANDIDATES;
  let root: string;
  try {
    root = fs.realpathSync(files.dir);
  } catch {
    return null;
  }
  for (const rel of candidates) {
    if (!(path.extname(rel).toLowerCase() in ICON_MIME)) continue;
    try {
      const file = fs.realpathSync(path.join(root, rel));
      const stat = fs.statSync(file);
      if (file.startsWith(root + path.sep) && stat.isFile() && stat.size > 0 && stat.size <= MAX_BYTES) return file;
    } catch {
      /* not there, try the next one */
    }
  }
  return null;
}
