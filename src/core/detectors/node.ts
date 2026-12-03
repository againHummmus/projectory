import { jsLibraries } from './js-libraries';
import { allDeps, withVersion, type PackageJson, type StackDetector } from './types';

/** In priority order: the first match becomes the main label, the others are named after it. */
const FRAMEWORKS: [dep: string, label: string][] = [
  ['next', 'Next.js'],
  ['astro', 'Astro'],
  ['@remix-run/react', 'Remix'],
  ['@remix-run/node', 'Remix'],
  ['remix', 'Remix'],
  ['@react-router/dev', 'React Router'],
  ['@tanstack/react-start', 'TanStack Start'],
  ['@solidjs/start', 'SolidStart'],
  ['@sveltejs/kit', 'SvelteKit'],
  ['nuxt', 'Nuxt'],
  ['gatsby', 'Gatsby'],
  ['@builder.io/qwik', 'Qwik'],
  ['@qwik.dev/core', 'Qwik'],
  ['@angular/core', 'Angular'],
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

/** These already say which UI library is under them: "React" next to "Next.js" is noise. */
const IMPLIED: Record<string, string> = {
  'Next.js': 'React',
  Remix: 'React',
  'React Router': 'React',
  'TanStack Start': 'React',
  Gatsby: 'React',
  SolidStart: 'Solid',
  SvelteKit: 'Svelte',
  Nuxt: 'Vue',
};

/** These run on Vite anyway. */
const VITE_INSIDE = new Set([
  'Astro',
  'SvelteKit',
  'Nuxt',
  'Remix',
  'React Router',
  'TanStack Start',
  'SolidStart',
  'Qwik',
]);

export const nodeDetector: StackDetector = {
  id: 'node',
  detect(files) {
    const pkg = files.json<PackageJson>('package.json');
    if (!pkg) return null;
    const deps = allDeps(pkg);

    const found = FRAMEWORKS.filter(([dep]) => dep in deps);
    const implied = new Set(found.map(([, name]) => IMPLIED[name]));
    const [main, ...others] = found.filter(([, name]) => !implied.has(name));

    const details = others.map(([, name]) => name);
    details.push(...jsLibraries(deps, files));
    const usesVite = 'vite' in deps || files.glob('vite.config.*').length > 0;
    if (usesVite && !found.some(([, name]) => VITE_INSIDE.has(name))) details.push('Vite');
    if ('typescript' in deps || files.has('tsconfig.json')) details.push('TypeScript');

    return {
      id: 'node',
      label: main ? withVersion(main[1], deps[main[0]]) : 'Node.js',
      details: [...new Set(details)].filter((d) => d !== main?.[1]),
      category: 'platform',
    };
  },
};
