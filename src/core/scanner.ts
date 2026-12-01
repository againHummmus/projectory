import fs from 'node:fs/promises';
import path from 'node:path';
import { GENERATED_DIRS } from './detectors/types';

/**
 * Any of these names in a folder makes it a project. Only files that start a project of some kind: a design file,
 * a hosting config or an AGENTS.md can lie anywhere.
 */
const PROJECT_MARKERS = new Set([
  '.git',
  // Languages and package managers
  ...['package.json', 'deno.json', 'deno.jsonc', 'pubspec.yaml', 'Cargo.toml', 'go.mod', 'composer.json', 'Gemfile'],
  ...['pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile', 'mix.exs', 'build.zig', 'Package.swift'],
  ...['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts', 'CMakeLists.txt'],
  // Game engines and sites
  ...['project.godot', 'game.project', 'default.project.json', 'wp-config.php'],
]);

/** Projects whose main file is named after them. */
const PROJECT_FILE = /\.(sln|slnx|csproj|xcodeproj|uproject|yyp|rmmzproject|c3proj)$/i;

const UNITY_VERSION = 'ProjectSettings/ProjectVersion.txt';

/** Never descend into these. */
const SKIP_DIRS = new Set([...GENERATED_DIRS, 'AppData', 'Temp', 'tmp', '$RECYCLE.BIN', 'System Volume Information']);

export interface ScanOptions {
  /** How deep below a root to look for projects. */
  maxDepth?: number;
  signal?: AbortSignal;
  onDir?: (dir: string) => void;
}

async function isProject(dir: string, entries: { name: string }[]): Promise<boolean> {
  if (entries.some((e) => PROJECT_MARKERS.has(e.name) || PROJECT_FILE.test(e.name))) return true;
  if (!entries.some((e) => e.name === 'ProjectSettings')) return false;
  return fs.access(path.join(dir, UNITY_VERSION)).then(
    () => true,
    () => false,
  );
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

    let entries: import('node:fs').Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue; // no access, folder vanished
    }
    if (await isProject(dir, entries)) {
      yield dir;
      continue;
    }
    if (depth >= maxDepth) continue;
    for (const e of entries) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue;
      if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
      queue.push({ dir: path.join(dir, e.name), depth: depth + 1 });
    }
  }
}
