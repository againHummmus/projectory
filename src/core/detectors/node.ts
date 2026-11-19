import { jsLibraries } from './js-libraries';
import { allDeps, withVersion, type PackageJson, type StackDetector } from './types';

/** Frameworks in priority order: the first match becomes the main label. */
const FRAMEWORKS: [dep: string, label: string][] = [
  ['next', 'Next.js'],
  ['astro', 'Astro'],
  ['@remix-run/react', 'Remix'],
  ['@react-router/dev', 'React Router'],
  ['@tanstack/react-start', 'TanStack Start'],
  ['@sveltejs/kit', 'SvelteKit'],
  ['nuxt', 'Nuxt'],
  ['gatsby', 'Gatsby'],
  ['electron', 'Electron'],
  ['@tauri-apps/api', 'Tauri'],
  ['svelte', 'Svelte'],
  ['solid-js', 'Solid'],
  ['vue', 'Vue'],
  ['react', 'React'],
  ['@nestjs/core', 'NestJS'],
  ['hono', 'Hono'],
  ['express', 'Express'],
  ['fastify', 'Fastify'],
];

/** Frameworks built on React: "React" next to them is noise. */
const REACT_BASED = new Set(['Next.js', 'Remix', 'React Router', 'TanStack Start', 'Gatsby']);

export const nodeDetector: StackDetector = {
  id: 'node',
  detect(files) {
    const pkg = files.json<PackageJson>('package.json');
    if (!pkg) return null;
    const deps = allDeps(pkg);

    const fw = FRAMEWORKS.find(([dep]) => dep in deps);
    const label = fw ? withVersion(fw[1], deps[fw[0]]) : 'Node.js';

    const details: string[] = [];
    // A desktop/meta framework still has a UI library worth naming (Electron + React, Tauri + Svelte).
    if (fw && !REACT_BASED.has(fw[1]) && fw[1] !== 'React' && 'react' in deps) details.push('React');
    if (fw?.[1] === 'Electron' || fw?.[1] === 'Tauri') {
      if ('vue' in deps) details.push('Vue');
      if ('svelte' in deps) details.push('Svelte');
    }
    details.push(...jsLibraries(deps, files));
    if ('vite' in deps && !['Astro', 'SvelteKit', 'Nuxt', 'Remix', 'React Router', 'TanStack Start'].includes(fw?.[1] ?? '')) details.push('Vite');
    if ('typescript' in deps || files.has('tsconfig.json')) details.push('TypeScript');

    if (files.has('pnpm-lock.yaml')) details.push('pnpm');
    else if (files.has('bun.lockb') || files.has('bun.lock')) details.push('Bun');
    else if (files.has('yarn.lock')) details.push('Yarn');

    return { id: 'node', label, details: [...new Set(details)] };
  },
};
