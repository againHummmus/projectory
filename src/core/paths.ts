import os from 'node:os';
import path from 'node:path';

/** Folder name inside the OS app-data directory. Shared by the app and the MCP server. */
export const APP_DIR_NAME = 'Projectory';

/** Name of that folder before the app was renamed. Only read, see core/legacy.ts. */
export const LEGACY_APP_DIR_NAME = 'Project Organizer';

function appDataDir(): string {
  const home = os.homedir();
  switch (process.platform) {
    case 'win32':
      return process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    case 'darwin':
      return path.join(home, 'Library', 'Application Support');
    default:
      return process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  }
}

/**
 * The package family name when running from the Microsoft Store package, else null. Windows installs it into
 * ...\WindowsApps\<name>_<version>_<arch>_<resource>_<publisher hash>\, the family is <name>_<publisher hash>.
 */
export function storePackageFamily(execPath: string = process.execPath): string | null {
  const m = /\\WindowsApps\\([^\\_]+)_[^\\_]*_[^\\_]*_[^\\_]*_([a-z0-9]{13})\\/i.exec(execPath);
  return m ? `${m[1]}_${m[2]}` : null;
}

export function localAppDataDir(): string {
  return process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

/** The data folder of a regular (not Store) install. */
export function unpackagedDataDir(): string {
  return path.join(appDataDir(), APP_DIR_NAME);
}

export function defaultDataDir(): string {
  // Windows hides what a Store package writes to AppData in a private folder that Claude cannot see at that path.
  // The package's own LocalState folder has one real path for both.
  const family = process.platform === 'win32' ? storePackageFamily() : null;
  return family ? path.join(localAppDataDir(), 'Packages', family, 'LocalState') : unpackagedDataDir();
}

export function legacyDataDir(): string {
  return path.join(appDataDir(), LEGACY_APP_DIR_NAME);
}

export function defaultDbPath(): string {
  return path.join(defaultDataDir(), 'projects.db');
}

/** Comparison key for paths: Windows and macOS file systems are case-insensitive by default. */
export function pathKey(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' || process.platform === 'darwin' ? resolved.toLowerCase() : resolved;
}

/** Replaces the home directory with ~ so logs and reports carry no user name. */
export function redactHome(text: string): string {
  const home = os.homedir();
  if (!home) return text;
  const variants = new Set([home, home.replace(/\\/g, '/'), home.replace(/\\/g, '\\\\')]);
  let out = text;
  for (const v of variants) out = out.split(v).join('~');
  return out;
}

/**
 * The folder a project sits in, as the user organized it under a scan root:
 * root C:\Projects, project C:\Projects\Personal\app -> "Personal"; C:\Projects\Work\clients\x -> "Work / clients";
 * a project directly in the root -> the root's own name. Outside every root -> the parent folder's name.
 */
export function folderGroup(projectPath: string, roots: string[]): string {
  const key = pathKey(projectPath);
  const root = roots
    .filter(
      (r) => key.startsWith(pathKey(r) + path.sep) || key.startsWith(pathKey(r).replace(/[\\/]+$/, '') + path.sep),
    )
    .sort((a, b) => b.length - a.length)[0];
  const parent = path.dirname(path.resolve(projectPath));
  if (!root) return path.basename(parent) || parent;
  const rel = path.relative(path.resolve(root), parent);
  if (!rel) return path.basename(path.resolve(root)) || path.resolve(root);
  return rel.split(path.sep).filter(Boolean).join(' / ');
}
