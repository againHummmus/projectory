import fs from 'node:fs';
import path from 'node:path';
import type { StackInfo } from '../../shared/types';

/** Read-only, cached view of a project folder (or one part of it). Detectors never touch fs directly. */
export interface ProjectFiles {
  dir: string;
  /** Path of this part inside the project ("web", "apps/api"); '' for the project itself. */
  rel: string;
  has(rel: string): boolean;
  hasDir(rel: string): boolean;
  text(rel: string, maxBytes?: number): string | null;
  json<T = Record<string, unknown>>(rel: string): T | null;
  /** Files and folders matching a name pattern in one folder: "next.config.*", "src/payload.config.*", "*.csproj". */
  glob(pattern: string): string[];
  /** Files anywhere below whose relative path matches. Comes from one bounded walk shared by all parts. */
  find(re: RegExp, limit?: number): string[];
  /** Folders up to two levels deep that may hold a part of the project. */
  parts(): ProjectFiles[];
}

export interface StackDetector {
  id: string;
  /** Ids of detectors whose result is hidden when this one matches in the same folder (e.g. expo hides node). */
  supersedes?: string[];
  /** Names that say nothing new next to this one anywhere in the project ("Vue" next to "Nuxt"). */
  implies?: string[];
  /** Looks at the project as a whole, not at each of its parts. */
  rootOnly?: boolean;
  detect(files: ProjectFiles): StackInfo | null;
}

/** Dependencies, build output and caches. The scanner skips them too. */
export const GENERATED_DIRS = [
  'node_modules',
  'dist',
  'build',
  'out',
  'vendor',
  'Library',
  'Pods',
  'venv',
  '__pycache__',
  'target',
  'bin',
  'obj',
  'coverage',
];

/** Inside a project these hold copies, output or somebody else's code, not the project's own stack. */
const NOT_OWN_CODE = new Set([
  ...GENERATED_DIRS,
  ...['env', 'site-packages', 'bower_components', 'release', 'DerivedData', 'Temp', 'tmp', 'Logs', 'UserSettings'],
  ...['Binaries', 'Intermediate', 'Saved', 'DerivedDataCache'], // Unreal
  ...['test', 'tests', '__tests__', 'e2e', 'spec', 'fixtures', '__fixtures__', 'testdata'],
  ...['example', 'examples', 'sample', 'samples', 'template', 'templates', 'demo', 'demos'],
]);

const PART_DEPTH = 2;
const MAX_PARTS = 150;
const TREE_DEPTH = 8;
const MAX_TREE_FILES = 6000;

type Entry = { name: string; dir: boolean };

function readDir(dir: string): Entry[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => !e.isSymbolicLink())
      .map((e) => ({ name: e.name, dir: e.isDirectory() }))
      .sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch {
    return [];
  }
}

/** Folders worth entering. Another repository inside the project (a clone, not a submodule) is not its code. */
const subfolders = (dir: string, entries: Entry[]): string[] =>
  entries
    .filter(
      (e) =>
        e.dir && !e.name.startsWith('.') && !NOT_OWN_CODE.has(e.name) && !/\.(xcodeproj|xcworkspace)$/.test(e.name),
    )
    .map((e) => e.name)
    .filter((name) => {
      try {
        return !fs.statSync(path.join(dir, name, '.git')).isDirectory();
      } catch {
        return true;
      }
    });

/** Breadth-first, so that the limit cuts the deepest files and not whole top-level folders. */
function walk(root: string): string[] {
  const files: string[] = [];
  const queue: { rel: string; depth: number }[] = [{ rel: '', depth: 0 }];
  for (let next = queue.shift(); next && files.length < MAX_TREE_FILES; next = queue.shift()) {
    const { rel, depth } = next;
    const dir = path.join(root, rel);
    const entries = readDir(dir);
    const prefix = rel ? `${rel}/` : '';
    for (const e of entries) if (!e.dir) files.push(prefix + e.name);
    if (depth < TREE_DEPTH)
      for (const name of subfolders(dir, entries)) queue.push({ rel: prefix + name, depth: depth + 1 });
  }
  return files.slice(0, MAX_TREE_FILES);
}

export function createProjectFiles(root: string): ProjectFiles {
  let tree: string[] | null = null;
  return createPart(root, '', () => (tree ??= walk(root)));
}

function createPart(root: string, rel: string, tree: () => string[]): ProjectFiles {
  const dir = path.join(root, rel);
  const texts = new Map<string, string | null>();
  const exists = new Map<string, boolean>();
  const lists = new Map<string, Entry[]>();
  let names: Set<string> | null = null;
  let parts: ProjectFiles[] | null = null;

  const list = (sub: string): Entry[] => {
    if (!lists.has(sub)) lists.set(sub, readDir(path.join(dir, sub)));
    return lists.get(sub)!;
  };
  /** Most checks end here: the first name of the path is not in the folder, so there is no need to ask the disk. */
  const mayExist = (p: string) => {
    names ??= new Set(readNames(dir));
    return names.has(p.split('/', 1)[0].toLowerCase());
  };

  const files: ProjectFiles = {
    dir,
    rel,
    has(p) {
      if (!exists.has(p)) exists.set(p, mayExist(p) && fs.existsSync(path.join(dir, p)));
      return exists.get(p)!;
    },
    hasDir(p) {
      if (!files.has(p)) return false;
      try {
        return fs.statSync(path.join(dir, p)).isDirectory();
      } catch {
        return false;
      }
    },
    text(p, maxBytes = 256 * 1024) {
      // A short read (a file header) must not be taken for the whole file later.
      const key = `${p}\n${maxBytes}`;
      if (!texts.has(key)) texts.set(key, readText(path.join(dir, p), maxBytes));
      return texts.get(key)!;
    },
    json<T>(p: string) {
      const t = files.text(p);
      if (t == null) return null;
      try {
        const value = JSON.parse(t.replace(/^﻿/, '')) as T;
        return value && typeof value === 'object' ? value : null;
      } catch {
        return null;
      }
    },
    glob(pattern) {
      const slash = pattern.lastIndexOf('/');
      const folder = slash < 0 ? '' : pattern.slice(0, slash);
      if (folder && !mayExist(folder)) return [];
      const re = new RegExp(
        `^${pattern
          .slice(slash + 1)
          .replace(/[.+^${}()|[\]\\]/g, '\\$&')
          .replace(/\*/g, '.*')}$`,
        'i',
      );
      return list(folder)
        .filter((e) => re.test(e.name))
        .map((e) => (folder ? `${folder}/${e.name}` : e.name));
    },
    find(re, limit = 1) {
      const prefix = rel ? `${rel}/` : '';
      const found: string[] = [];
      for (const file of tree()) {
        if (!file.startsWith(prefix)) continue;
        const own = file.slice(prefix.length);
        if (!re.test(own)) continue;
        found.push(own);
        if (found.length >= limit) break;
      }
      return found;
    },
    parts() {
      if (!parts) {
        parts = [];
        let level = [''];
        for (let depth = 0; depth < PART_DEPTH; depth++) {
          const next: string[] = [];
          for (const parent of level) {
            for (const name of subfolders(path.join(dir, parent), list(parent)))
              next.push(parent ? `${parent}/${name}` : name);
          }
          for (const p of next)
            if (parts.length < MAX_PARTS) parts.push(createPart(root, rel ? `${rel}/${p}` : p, tree));
          level = next.slice(0, MAX_PARTS);
        }
      }
      return parts;
    },
  };
  return files;
}

/** Unlike readDir, includes symbolic links: has() follows them, as it always did. */
function readNames(dir: string): string[] {
  try {
    return fs.readdirSync(dir).map((n) => n.toLowerCase());
  } catch {
    return [];
  }
}

function readText(file: string, maxBytes: number): string | null {
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile()) return null;
    if (stat.size <= maxBytes) return fs.readFileSync(file, 'utf8');
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(maxBytes);
      const read = fs.readSync(fd, buf, 0, maxBytes, 0);
      return buf.toString('utf8', 0, read);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return null;
  }
}

export interface PackageJson {
  name?: string;
  description?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: Record<string, string>;
  scripts?: Record<string, string>;
}

export function allDeps(pkg: PackageJson): Record<string, string> {
  return { ...(pkg.devDependencies ?? {}), ...(pkg.dependencies ?? {}) };
}

/** Dependencies from package.json; empty when there is none. */
export function depsOf(files: ProjectFiles): Record<string, string> {
  const pkg = files.json<PackageJson>('package.json');
  return pkg ? allDeps(pkg) : {};
}

/** "^15.1.0" -> "15", "0.76.3" -> "0.76", "workspace:*" -> null */
export function majorVersion(range: string | undefined): string | null {
  if (!range) return null;
  const m = /(\d+)(?:\.(\d+))?/.exec(range);
  if (!m) return null;
  return m[1] === '0' && m[2] ? `0.${m[2]}` : m[1];
}

export function withVersion(label: string, range: string | undefined): string {
  const v = majorVersion(range);
  return v ? `${label} ${v}` : label;
}
