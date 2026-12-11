// Web frameworks, styles, CMS, static sites and docs. Frameworks listed in node.ts come from package.json with
// their versions; here are their config files, for parts whose dependencies live somewhere else (monorepos).
import type { PackageJson, ProjectFiles } from '../types';
import { all, any, contains, dep, extension, file, folder, rule } from './rule';

/** Comments are dropped: a commented-out import is not used. */
function importsTailwind(f: ProjectFiles): boolean {
  return f
    .find(/\.(css|pcss|postcss)$/i, 40)
    .some((name) =>
      /@import\s+(url\()?["']tailwindcss["'/]/.test((f.text(name, 64 * 1024) ?? '').replace(/\/\*[\s\S]*?\*\//g, '')),
    );
}

const ghostTheme = (f: ProjectFiles) => !!f.json<PackageJson>('package.json')?.engines?.ghost;

export const WEB = [
  rule('platform', 'Next.js', file('next.config.*'), { implies: ['React'] }),
  rule('platform', 'Astro', file('astro.config.*')),
  rule('platform', 'Nuxt', file('nuxt.config.*'), { implies: ['Vue'] }),
  rule('platform', 'SvelteKit', all(file('svelte.config.*'), dep('@sveltejs/kit')), { implies: ['Svelte'] }),
  rule('platform', 'Svelte', file('svelte.config.*')),
  rule('platform', 'Angular', file('angular.json')),
  rule('platform', 'React Router', file('react-router.config.*'), { implies: ['React'] }),
  rule('platform', 'Gatsby', file('gatsby-config.*'), { implies: ['React'] }),
  rule('platform', 'NestJS', file('nest-cli.json')),
  rule('platform', 'Deno', file('deno.json', 'deno.jsonc')),

  rule('platform', 'WordPress', any(file('wp-config.php'), folder('wp-content'))),
  rule('platform', 'WordPress theme', contains(['style.css'], /^[\s*/]*Theme Name:/im, 8192)),
  rule('platform', 'WordPress plugin', contains(['*.php'], /^[\s*/]*Plugin Name:/im, 8192)),
  rule('platform', 'Strapi', dep('@strapi/strapi')),
  rule('platform', 'Sanity Studio', file('sanity.config.*'), { implies: ['Sanity'] }),
  rule('platform', 'Payload CMS', file('payload.config.*', 'src/payload.config.*')),
  rule(
    'platform',
    'Directus',
    any(
      dep('directus', '@directus/sdk'),
      contains(
        ['docker-compose*.yml', 'docker-compose*.yaml', 'compose*.yml', 'compose*.yaml'],
        /^\s*image:\s*["']?\S*directus/im,
      ),
    ),
  ),
  rule('platform', 'Ghost theme', ghostTheme),
  rule('platform', 'Hugo', all(file('hugo.toml', 'hugo.yaml', 'hugo.yml', 'hugo.json'), folder('content'))),
  rule('platform', 'Jekyll', all(file('_config.yml'), file('Gemfile'))),
  rule('platform', 'Eleventy', any(file('eleventy.config.*', '.eleventy.js'), dep('@11ty/eleventy'))),
  rule('platform', 'Docusaurus', any(file('docusaurus.config.*'), dep('@docusaurus/core')), { implies: ['React'] }),
  rule('platform', 'VitePress', folder('.vitepress')),
  rule('platform', 'Starlight', dep('@astrojs/starlight')),
  rule('platform', 'Vue', extension('vue'), { rootOnly: true }),

  // v4 goes first: its projects may still have an old config, and the first version found is the one shown.
  rule('library', 'Tailwind 4', importsTailwind, { rootOnly: true }),
  rule('library', 'Tailwind 3', file('tailwind.config.*')),
  rule('library', 'Sass', extension('scss', 'sass'), { rootOnly: true }),
  rule('library', 'shadcn/ui', contains(['components.json'], /ui\.shadcn\.com|"tailwind"\s*:/)),
  rule('library', 'Storybook', folder('.storybook')),
];
