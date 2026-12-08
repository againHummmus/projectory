import { execFile } from 'node:child_process';
import type { GitChange, GitChangeKind, GitCommit, GitInfo } from '../shared/types';

/** Runs git and returns stdout, or null on any failure (no git installed, not a repo, timeout). */
export function runGit(cwd: string, args: string[], timeoutMs = 5000): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-c', 'core.quotepath=off', '--no-optional-locks', ...args],
      { cwd, timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => resolve(err ? null : stdout),
    );
  });
}

export interface GitStatus {
  branch: string | null;
  changedPaths: string[];
  changes: GitChange[];
  /** Commits ahead of upstream; null without an upstream branch. */
  ahead: number | null;
}

function kindOf(xy: string): GitChangeKind {
  if (xy.includes('A')) return 'added';
  if (xy.includes('D')) return 'deleted';
  return 'modified';
}

/** Parses `git status --porcelain=v2 --branch`. */
export function parseStatus(out: string): GitStatus {
  let branch: string | null = null;
  let ahead: number | null = null;
  const changes: GitChange[] = [];
  for (const line of out.split(/\r?\n/)) {
    if (!line) continue;
    if (line.startsWith('# branch.head ')) {
      const b = line.slice('# branch.head '.length).trim();
      branch = b === '(detached)' ? null : b;
    } else if (line.startsWith('# branch.ab ')) {
      const m = /\+(\d+)/.exec(line);
      ahead = m ? Number(m[1]) : 0;
    } else if (line.startsWith('1 ')) {
      const parts = line.split(' ');
      changes.push({ path: parts.slice(8).join(' '), kind: kindOf(parts[1]) });
    } else if (line.startsWith('2 ')) {
      changes.push({ path: line.split(' ').slice(9).join(' ').split('\t')[0], kind: 'renamed' });
    } else if (line.startsWith('u ')) {
      changes.push({ path: line.split(' ').slice(10).join(' '), kind: 'conflict' });
    } else if (line.startsWith('? ')) {
      changes.push({ path: line.slice(2), kind: 'untracked' });
    }
  }
  return { branch, changedPaths: changes.map((c) => c.path), changes, ahead };
}

const FIELD = '\x1f';
const RECORD = '\x1e';

export function parseLog(out: string): GitCommit[] {
  return out
    .split(RECORD)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => {
      const [hash, subject, date, author] = r.split(FIELD);
      return { hash: hash ?? '', subject: subject ?? '', date: date ?? '', author: author ?? '' };
    });
}

/** git@github.com:user/repo.git, ssh://git@github.com/user/repo, https://github.com/user/repo.git -> https URL */
export function remoteToWebUrl(remote: string | null): string | null {
  if (!remote) return null;
  const r = remote.trim();
  let m = /^git@([^:]+):(.+?)(\.git)?$/.exec(r);
  if (m) return `https://${m[1]}/${m[2]}`;
  m = /^ssh:\/\/(?:[^@]+@)?([^/:]+)(?::\d+)?\/(.+?)(\.git)?$/.exec(r);
  if (m) return `https://${m[1]}/${m[2]}`;
  m = /^https?:\/\/(?:[^@/]+@)?(.+?)(\.git)?\/?$/.exec(r);
  if (m) return `https://${m[1]}`;
  return null;
}

export async function getGitStatus(dir: string): Promise<GitStatus | null> {
  const out = await runGit(dir, ['status', '--porcelain=v2', '--branch', '--untracked-files=normal']);
  return out == null ? null : parseStatus(out);
}

export async function getLastCommitDate(dir: string): Promise<string | null> {
  const out = await runGit(dir, ['log', '-1', '--format=%cI']);
  return out?.trim() || null;
}

/** Commits of a local branch, or of the checked out one. Only reads the log, never checks anything out. */
export async function getCommits(dir: string, count: number, branch?: string): Promise<GitCommit[]> {
  const format = `--format=%h${FIELD}%s${FIELD}%cI${FIELD}%an${RECORD}`;
  // The full ref name cannot be mistaken for an option or a path.
  const ref = branch ? [`refs/heads/${branch}`] : [];
  const out = await runGit(dir, ['log', `-${Math.max(1, Math.floor(count))}`, format, ...ref, '--']);
  return out ? parseLog(out) : [];
}

async function getBranches(dir: string): Promise<string[]> {
  const out = await runGit(dir, [
    'for-each-ref',
    '--sort=-committerdate',
    '--count=50',
    '--format=%(refname:lstrip=2)',
    'refs/heads',
  ]);
  return out ? out.split(/\r?\n/).filter(Boolean) : [];
}

export async function getGitInfo(dir: string, commitCount = 5): Promise<GitInfo | null> {
  const [status, commits, branches, remote] = await Promise.all([
    getGitStatus(dir),
    getCommits(dir, commitCount + 1), // one extra tells whether there is anything to expand
    getBranches(dir),
    runGit(dir, ['remote', 'get-url', 'origin']),
  ]);
  if (!status) return null;
  const remoteUrl = remote?.trim() || null;
  return {
    branch: status.branch,
    changedFiles: status.changedPaths.length,
    changes: status.changes.slice(0, 200),
    ahead: status.ahead,
    commits: commits.slice(0, commitCount),
    moreCommits: commits.length > commitCount,
    branches,
    remoteUrl: remoteUrl && /:\/\/[^/]*:[^@/]*@/.test(remoteUrl) ? null : remoteUrl, // never expose embedded credentials
    webUrl: remoteToWebUrl(remoteUrl),
  };
}
