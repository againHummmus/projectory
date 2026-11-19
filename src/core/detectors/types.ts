import fs from 'node:fs';
import path from 'node:path';
import type { StackInfo } from '../../shared/types';

/** Read-only, cached view of a project folder. Detectors never touch fs directly. */
export interface ProjectFiles {
  dir: string;
  has(rel: string): boolean;
  text(rel: string, maxBytes?: number): string | null;
  json<T = Record<string, unknown>>(rel: string): T | null;
}

export interface StackDetector {
  id: string;
  /** Ids of detectors whose result is hidden when this one matches (e.g. expo hides node). */
  supersedes?: string[];
  detect(files: ProjectFiles): StackInfo | null;
}

export function createProjectFiles(dir: string): ProjectFiles {
  const texts = new Map<string, string | null>();
  const exists = new Map<string, boolean>();
  return {
    dir,
    has(rel) {
      if (!exists.has(rel)) exists.set(rel, fs.existsSync(path.join(dir, rel)));
      return exists.get(rel)!;
    },
    text(rel, maxBytes = 256 * 1024) {
      if (!texts.has(rel)) {
        let value: string | null = null;
        try {
          const file = path.join(dir, rel);
          const stat = fs.statSync(file);
          if (stat.isFile()) {
            if (stat.size <= maxBytes) value = fs.readFileSync(file, 'utf8');
            else {
              const fd = fs.openSync(file, 'r');
              try {
                const buf = Buffer.alloc(maxBytes);
                fs.readSync(fd, buf, 0, maxBytes, 0);
                value = buf.toString('utf8');
              } finally {
                fs.closeSync(fd);
              }
            }
          }
        } catch {
          value = null;
        }
        texts.set(rel, value);
      }
      return texts.get(rel)!;
    },
    json<T>(rel: string) {
      const t = this.text(rel);
      if (t == null) return null;
      try {
        return JSON.parse(t.replace(/^﻿/, '')) as T;
      } catch {
        return null;
      }
    },
  };
}

export interface PackageJson {
  name?: string;
  description?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export function allDeps(pkg: PackageJson): Record<string, string> {
  return { ...(pkg.devDependencies ?? {}), ...(pkg.dependencies ?? {}) };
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
