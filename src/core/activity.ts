import fs from 'node:fs/promises';
import path from 'node:path';
import type { ProjectActivity } from '../shared/types';
import { getGitStatus, getLastCommitDate } from './git';

const IGNORE = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'Library', 'Temp', '.next', '.dart_tool']);

async function mtime(file: string): Promise<number> {
  try {
    return (await fs.stat(file)).mtimeMs;
  } catch {
    return 0;
  }
}

/** Newest mtime among files two levels deep (for folders without git). Capped to stay fast. */
async function newestMtime(dir: string, depth = 2, budget = { left: 400 }): Promise<number> {
  let newest = 0;
  let entries: import('node:fs').Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    if (budget.left-- <= 0) break;
    if (IGNORE.has(e.name) || e.isSymbolicLink()) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (depth > 1) newest = Math.max(newest, await newestMtime(full, depth - 1, budget));
    } else {
      newest = Math.max(newest, await mtime(full));
    }
  }
  return newest;
}

/** Last activity = latest of last commit and uncommitted file changes; mtime scan without git. */
export async function getActivity(dir: string): Promise<ProjectActivity> {
  const hasGit = await fs
    .access(path.join(dir, '.git'))
    .then(() => true)
    .catch(() => false);

  if (hasGit) {
    const [status, commitDate] = await Promise.all([getGitStatus(dir), getLastCommitDate(dir)]);
    let latest = commitDate ? Date.parse(commitDate) : 0;
    if (status?.changedPaths.length) {
      const times = await Promise.all(status.changedPaths.slice(0, 40).map((p) => mtime(path.join(dir, p))));
      latest = Math.max(latest, ...times);
    }
    if (!latest) latest = await newestMtime(dir);
    return {
      hasGit: true,
      branch: status?.branch ?? null,
      changedFiles: status?.changedPaths.length ?? 0,
      lastActivity: latest ? new Date(latest).toISOString() : null,
    };
  }

  const latest = await newestMtime(dir);
  return { hasGit: false, branch: null, changedFiles: 0, lastActivity: latest ? new Date(latest).toISOString() : null };
}

/** Runs async jobs with a concurrency limit. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}
