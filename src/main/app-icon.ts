// Icons of installed programs, exactly as the OS shows them. Nothing is stored: kept in memory while the app runs.
import { app } from 'electron';

const cache = new Map<string, Promise<string | null>>();

/** Icon of an .exe, .app or any other file as a data URL. */
export function appIcon(file: string | null): Promise<string | null> {
  if (!file) return Promise.resolve(null);
  let icon = cache.get(file);
  if (!icon) {
    icon = app.getFileIcon(file, { size: process.platform === 'darwin' ? 'normal' : 'large' }).then(
      (image) => (image.isEmpty() ? null : image.toDataURL()),
      () => null,
    );
    cache.set(file, icon);
  }
  return icon;
}
