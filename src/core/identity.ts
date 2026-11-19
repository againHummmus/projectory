import path from 'node:path';
import type { ProjectFiles } from './detectors/types';

const README_NAMES = ['README.md', 'readme.md', 'Readme.md', 'README.MD', 'README'];

/** Phrases from project templates that say nothing about the project itself. */
const BOILERPLATE = [
  /bootstrapped with/i,
  /^this (is a|template)/i,
  /welcome to your expo app/i,
  /^a new flutter project/i,
  /^getting started/i,
  /currently,? two official plugins/i,
  /^\[!\[/, // badge line
];

export interface Identity {
  name: string;
  description: string;
}

export function readReadme(files: ProjectFiles, maxBytes = 100 * 1024): string | null {
  for (const n of README_NAMES) {
    const t = files.text(n, maxBytes);
    if (t != null) return t;
  }
  return null;
}

/** First meaningful paragraph of a README, as plain text. */
export function readmeDescription(readme: string): string {
  const paragraphs = readme
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '')
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (const p of paragraphs) {
    if (/^(#|<|\||-{3,}|>|\* |- |\d+\. |!\[)/.test(p)) continue;
    const plain = p
      .replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)/g, '') // linked badges
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (plain.replace(/[^\p{L}]/gu, '').length < 10) continue;
    if (BOILERPLATE.some((re) => re.test(plain))) continue;
    return truncate(plain, 160);
  }
  return '';
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return `${cut.slice(0, lastSpace > max * 0.6 ? lastSpace : max).trimEnd()}…`;
}

/** Name and one-line description from package.json / pubspec / Unity settings / README / folder name. */
export function readIdentity(files: ProjectFiles): Identity {
  const folder = path.basename(files.dir);
  let name = '';
  let description = '';

  const pkg = files.json<{ name?: string; description?: string }>('package.json');
  if (pkg) {
    if (typeof pkg.name === 'string') name = pkg.name.replace(/^@[^/]+\//, '');
    if (typeof pkg.description === 'string') description = pkg.description.trim();
  }

  const pubspec = files.text('pubspec.yaml');
  if (pubspec) {
    if (!name) name = /^name:\s*['"]?([^'"\r\n]+)/m.exec(pubspec)?.[1]?.trim() ?? '';
    if (!description) {
      const d = /^description:\s*['"]?([^'"\r\n]+)/m.exec(pubspec)?.[1]?.trim() ?? '';
      if (!BOILERPLATE.some((re) => re.test(d))) description = d;
    }
  }

  const unity = files.text('ProjectSettings/ProjectSettings.asset');
  if (unity && !name) name = /productName:\s*(.+)/.exec(unity)?.[1]?.trim() ?? '';

  if (!description) {
    const readme = readReadme(files);
    if (readme) description = readmeDescription(readme);
  }

  // Template package names are usually the folder name anyway; generic ones are worse than the folder.
  if (!name || /^(app|my-app|web|frontend|client|project|untitled)$/i.test(name)) name = folder;

  return { name, description: truncate(description, 160) };
}
