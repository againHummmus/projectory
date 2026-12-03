// Rules for technologies that are recognized by a file, a folder or a dependency and add a single name.
// Anything that has to parse files for versions or libraries gets its own detector file instead.
import { technologyKey } from '../../../shared/technologies';
import type { StackCategory } from '../../../shared/types';
import { depsOf, withVersion, type ProjectFiles, type StackDetector } from '../types';

/** true: found. A string: found, and this is its full name (usually with a version). */
export type Check = (files: ProjectFiles) => boolean | string;

export interface RuleOptions {
  implies?: string[];
  rootOnly?: boolean;
}

export function rule(category: StackCategory, label: string, check: Check, options: RuleOptions = {}): StackDetector {
  const id = technologyKey(label);
  return {
    id,
    ...options,
    detect(files) {
      const found = check(files);
      return found ? { id, label: typeof found === 'string' ? found : label, details: [], category } : null;
    },
  };
}

/** A file or folder with one of these names, * allowed: "vercel.json", "next.config.*", "src/payload.config.*". */
export const file =
  (...patterns: string[]): Check =>
  (f) =>
    patterns.some((p) => (p.includes('*') ? f.glob(p).length > 0 : f.has(p)));

export const folder =
  (...names: string[]): Check =>
  (f) =>
    names.some((n) => f.hasDir(n));

/** A dependency in package.json. */
export const dep =
  (...names: string[]): Check =>
  (f) => {
    const deps = depsOf(f);
    return names.some((n) => n in deps);
  };

/** The same, with the major version in the name: "Phaser 3". */
export const depVersion =
  (label: string, name: string): Check =>
  (f) => {
    const range = depsOf(f)[name];
    return typeof range === 'string' && withVersion(label, range);
  };

/** Files with these extensions anywhere in the project. Use with rootOnly. */
export const extension = (...extensions: string[]): Check => {
  const re = new RegExp(`\\.(${extensions.join('|')})$`, 'i');
  return (f) => f.find(re).length > 0;
};

/** One of these files has matching text. */
export const contains =
  (patterns: string[], re: RegExp, maxBytes?: number): Check =>
  (f) =>
    patterns.some((p) =>
      (p.includes('*') ? f.glob(p) : [p]).some((name) => f.has(name) && re.test(f.text(name, maxBytes) ?? '')),
    );

/** A manifest.json with all of these fields. Extensions of many apps use that name. */
export const manifest =
  (...fields: string[]): Check =>
  (f) => {
    const json = f.has('manifest.json') ? f.json('manifest.json') : null;
    return !!json && fields.every((k) => k in json);
  };

export const any =
  (...checks: Check[]): Check =>
  (f) => {
    for (const check of checks) {
      const found = check(f);
      if (found) return found;
    }
    return false;
  };

export const all =
  (...checks: Check[]): Check =>
  (f) =>
    checks.every((check) => check(f));
