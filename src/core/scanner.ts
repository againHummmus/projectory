import fs from 'node:fs/promises';
import path from 'node:path';

/** Any of these in a folder makes it a project. */
const PROJECT_MARKERS = [
  '.git',
  'package.json',
  'pubspec.yaml',
  'ProjectSettings/ProjectVersion.txt',
  'Cargo.toml',
  'go.mod',
  'pyproject.toml',
  'requirements.txt',
  'composer.json',
  'Gemfile',
  'deno.json',
];

/** Never descend into these. */
const SKIP_DIRS = new Set([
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
  'AppData',
  'Temp',
  'tmp',
  'coverage',
  '$RECYCLE.BIN',
  'System Volume Information',
]);

export interface ScanOptions {
  /** How deep below a root to look for projects. */
  maxDepth?: number;
  signal?: AbortSignal;
  onDir?: (dir: string) => void;
}

export async function isProjectDir(dir: string): Promise<boolean> {
  for (const marker of PROJECT_MARKERS) {
    try {
      await fs.access(path.join(dir, marker));
      return true;
    } catch {
      /* next */
    }
  }
  return false;
}

/**
 * Walks the roots breadth-first and yields project folders. Does not descend into a project
 * (a monorepo is one project), skips hidden folders, build output and symlinks.
 */
export async function* scanForProjects(roots: string[], opts: ScanOptions = {}): AsyncGenerator<string> {
  const maxDepth = opts.maxDepth ?? 4;
  const seen = new Set<string>();
  const queue: { dir: string; depth: number }[] = roots.map((r) => ({ dir: path.resolve(r), depth: 0 }));

  while (queue.length) {
    if (opts.signal?.aborted) return;
    const { dir, depth } = queue.shift()!;
    const key = dir.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    opts.onDir?.(dir);

    if (await isProjectDir(dir)) {
      yield dir;
      continue;
    }
    if (depth >= maxDepth) continue;

    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue; // no access, folder vanished
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue;
      if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      queue.push({ dir: path.join(dir, e.name), depth: depth + 1 });
    }
  }
}
