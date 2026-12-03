// Every technology the app promises to recognize, each from its own marker in an otherwise empty folder,
// and the look-alikes that must not be recognized.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { createProjectFiles, detectStack } from '../src/core/detectors';
import { findProjectIcon } from '../src/core/icon';
import { detectTools } from '../src/core/tools';
import { hasMainStack, technologyName } from '../src/shared/technologies';

/** Path -> content. A path that ends with "/" is an empty folder. */
type Files = Record<string, string | Buffer | object>;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'projectory-rules-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
let count = 0;

function project(files: Files): string {
  const dir = path.join(tmp, `p${++count}`);
  fs.mkdirSync(dir);
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    if (name.endsWith('/')) fs.mkdirSync(file, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(
        file,
        typeof content === 'string' || Buffer.isBuffer(content) ? content : JSON.stringify(content),
      );
    }
  }
  return dir;
}

const namesIn = (files: Files) => detectStack(project(files)).flatMap((s) => [s.label, ...s.details]);
const pkg = (...deps: string[]) => ({
  'package.json': { dependencies: Object.fromEntries(deps.map((d) => [d, '^3.1.0'])) },
});

const CASES: [expected: string, files: Files][] = [
  // Web: JS/TS
  ['Node.js', { 'package.json': {} }],
  ['Next.js', { 'next.config.ts': '' }],
  ['Next.js 3', pkg('next')],
  ['Astro', { 'astro.config.mjs': '' }],
  ['Vite', { ...pkg('react'), 'vite.config.ts': '' }],
  ['Vue 3', pkg('vue')],
  ['Vue', { 'src/pages/Home.vue': '' }],
  ['Nuxt', { 'nuxt.config.ts': '' }],
  ['Svelte', { 'svelte.config.js': '' }],
  ['SvelteKit 3', { 'svelte.config.js': '', ...pkg('@sveltejs/kit', 'svelte') }],
  ['Angular', { 'angular.json': {} }],
  ['React Router', { 'react-router.config.ts': '' }],
  ['Remix 3', pkg('@remix-run/node')],
  ['Gatsby', { 'gatsby-config.js': '' }],
  ['Solid 3', pkg('solid-js')],
  ['SolidStart 3', pkg('@solidjs/start', 'solid-js')],
  ['Qwik 3', pkg('@builder.io/qwik')],
  ['Express 3', pkg('express')],
  ['Express', pkg('react', 'express')],
  ['Fastify 3', pkg('fastify')],
  ['Hono 3', pkg('hono')],
  ['NestJS', { 'nest-cli.json': {} }],
  ['Deno', { 'deno.jsonc': '{ /* comments are fine */ }' }],
  ['Bun', { 'bun.lockb': '' }],
  // Styles and UI
  ['Tailwind 3', { 'tailwind.config.js': '' }],
  ['Tailwind 4', { 'src/app/globals.css': '@import "tailwindcss";' }],
  ['Sass', { 'src/styles/main.scss': '' }],
  ['Sass', pkg('sass')],
  ['styled-components', pkg('styled-components')],
  ['Emotion', pkg('@emotion/react')],
  ['shadcn/ui', { 'components.json': { $schema: 'https://ui.shadcn.com/schema.json' } }],
  ['Storybook', { '.storybook/main.ts': '' }],
  // CMS, static sites, docs
  ['WordPress', { 'wp-config.php': '' }],
  ['WordPress', { 'wp-content/': '' }],
  ['WordPress theme', { 'style.css': '/*\nTheme Name: Twenty\n*/' }],
  ['WordPress plugin', { 'my-plugin.php': '<?php\n/**\n * Plugin Name: My plugin\n */' }],
  ['Strapi', pkg('@strapi/strapi')],
  ['Sanity Studio', { 'sanity.config.ts': '' }],
  ['Payload CMS', { 'src/payload.config.ts': '' }],
  ['Directus', pkg('directus')],
  ['Directus', { 'docker-compose.yml': 'services:\n  cms:\n    image: directus/directus:11\n' }],
  ['Ghost theme', { 'package.json': { engines: { ghost: '>=5' } } }],
  ['Hugo', { 'hugo.toml': '', 'content/': '' }],
  ['Jekyll', { '_config.yml': '', Gemfile: '' }],
  ['Eleventy', { '.eleventy.js': '' }],
  ['Docusaurus', { 'docusaurus.config.js': '' }],
  ['VitePress', { 'docs/.vitepress/config.ts': '' }],
  ['Starlight', pkg('@astrojs/starlight')],
  // Monorepos
  ['Turborepo', { 'turbo.json': {} }],
  ['Nx', { 'nx.json': {} }],
  ['pnpm workspaces', { 'pnpm-workspace.yaml': '' }],
  ['Lerna', { 'lerna.json': {} }],
  // Mobile and desktop
  ['Expo SDK 3', { 'app.json': { expo: {} }, ...pkg('expo') }],
  ['React Native 3', { ...pkg('react-native'), 'android/': '', 'ios/': '' }],
  ['Flutter', { 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter\n' }],
  ['Android', { 'build.gradle.kts': '', 'app/src/main/AndroidManifest.xml': '' }],
  ['iOS / macOS', { 'App.xcodeproj/project.pbxproj': '' }],
  ['iOS / macOS', { 'Package.swift': '' }],
  ['Capacitor', { 'capacitor.config.ts': '' }],
  ['Ionic', pkg('@ionic/react')],
  ['Kotlin Multiplatform', { 'build.gradle.kts': 'plugins { kotlin("multiplatform") }' }],
  ['.NET MAUI', { 'App.csproj': '<UseMaui>true</UseMaui>' }],
  ['Electron 3', pkg('electron')],
  ['Electron', pkg('next', 'electron')],
  ['Tauri', { 'src-tauri/tauri.conf.json': {} }],
  ['WPF', { 'App.csproj': '<UseWPF>true</UseWPF>' }],
  ['WinForms', { 'src/App/App.csproj': '<UseWindowsForms>true</UseWindowsForms>' }],
  // Backend
  ['Python', { 'requirements.txt': '' }],
  ['Python', { 'pyproject.toml': '' }],
  ['Python', { 'setup.py': '' }],
  ['Python', { Pipfile: '' }],
  ['Django', { 'manage.py': 'os.environ.setdefault("DJANGO_SETTINGS_MODULE", "x")' }],
  ['FastAPI', { 'requirements.txt': 'fastapi[standard]>=0.110\n' }],
  ['FastAPI', { 'pyproject.toml': '[project]\ndependencies = ["uvicorn", "fastapi>=0.110"]\n' }],
  ['Flask', { 'pyproject.toml': '[tool.poetry.dependencies]\nflask = "^3.0"\n' }],
  ['Flask', { Pipfile: '[packages]\nflask = "*"\n' }],
  ['scikit-learn', { 'requirements-dev.txt': 'Scikit_Learn==1.5\n', 'requirements.txt': '' }],
  ['Jupyter', { 'research/first.ipynb': {} }],
  ['PHP', { 'composer.json': {} }],
  ['Laravel', { artisan: '' }],
  ['Laravel 11', { artisan: '', 'composer.json': { require: { 'laravel/framework': '^11.0' } } }],
  ['Symfony', { 'symfony.lock': '' }],
  ['Symfony', { 'bin/console': '' }],
  ['Ruby', { Gemfile: '' }],
  ['Rails', { Gemfile: '', 'config/application.rb': '' }],
  ['Go 1.22', { 'go.mod': 'module x\n\ngo 1.22.3\n' }],
  ['Rust', { 'Cargo.toml': '' }],
  ['Java', { 'pom.xml': '', 'src/main/java/App.java': '' }],
  ['Maven', { 'pom.xml': '' }],
  ['Kotlin', { 'build.gradle.kts': '', 'src/main/kotlin/App.kt': '' }],
  ['Gradle', { 'build.gradle': '' }],
  ['Spring Boot', { 'pom.xml': '<artifactId>spring-boot-starter-web</artifactId>' }],
  ['Spring Boot', { 'build.gradle': "id 'org.springframework.boot' version '3.3.0'" }],
  ['C#', { 'App.sln': '' }],
  ['.NET 8', { 'App.csproj': '<TargetFramework>net8.0-windows</TargetFramework>' }],
  ['.NET 9', { 'App.csproj': '<TargetFrameworks>net8.0;net9.0;netstandard2.0</TargetFrameworks>' }],
  ['.NET', { 'App.csproj': '<TargetFramework>net48</TargetFramework>' }],
  ['Elixir', { 'mix.exs': '' }],
  ['Phoenix', { 'mix.exs': 'defp deps do\n [{:phoenix, "~> 1.7"}]' }],
  ['C++', { 'CMakeLists.txt': '', 'src/main.cpp': '' }],
  ['C', { Makefile: '', 'main.c': '' }],
  ['Zig', { 'build.zig': '' }],
  // Databases
  ['Prisma', { 'prisma/schema.prisma': '' }],
  ['Drizzle', { 'drizzle.config.ts': '' }],
  ['Supabase', { 'supabase/config.toml': '' }],
  ['SQLite', { 'data/app.db': 'SQLite format 3\0and the rest' }],
  ['SQLite', { 'app.sqlite': '' }],
  // Games
  ['Unity 6000.0.23f1', { 'ProjectSettings/ProjectVersion.txt': 'm_EditorVersion: 6000.0.23f1', 'Assets/': '' }],
  ['Unreal Engine 5.4', { 'Game.uproject': { EngineAssociation: '5.4' } }],
  ['Unreal Engine', { 'Game.uproject': { EngineAssociation: '{5C1B1C5A-4C1D}' } }],
  ['Godot 4.3', { 'project.godot': 'config/features=PackedStringArray("4.3", "Forward Plus")' }],
  ['GameMaker', { 'Game.yyp': '' }],
  ['Defold', { 'game.project': '' }],
  ['Bevy', { 'Cargo.toml': '[dependencies]\nbevy = "0.15"\n' }],
  ["Ren'Py", { 'game/script.rpy': '' }],
  ['LÖVE', { 'main.lua': '', 'conf.lua': '' }],
  ['Phaser 3', pkg('phaser')],
  ['RPG Maker MZ', { 'Game.rmmzproject': '' }],
  ['Construct 3', { 'game.c3p': '' }],
  ['PICO-8', { 'carts/game.p8': 'pico-8 cartridge // http://www.pico-8.com' }],
  ['Roblox', { 'default.project.json': {} }],
  // Extensions and plugins
  ['Chrome extension', { 'manifest.json': { manifest_version: 3 } }],
  ['Figma plugin', { 'manifest.json': { api: '1.0.0', main: 'code.js' } }],
  ['VS Code extension', { 'package.json': { engines: { vscode: '^1.90.0' } } }],
  ['Obsidian plugin', { 'manifest.json': { minAppVersion: '1.0.0' } }],
  ['Raycast extension', pkg('@raycast/api')],
  // Infrastructure, hosting, CI
  ['Docker', { Dockerfile: '' }],
  ['Docker Compose', { 'compose.yaml': '' }],
  ['Docker Compose', { 'docker-compose.yml': '' }],
  ['Helm', { 'Chart.yaml': '' }],
  ['Kubernetes', { 'k8s/': '' }],
  ['Terraform', { 'infra/prod/main.tf': '' }],
  ['Vercel', { 'vercel.json': {} }],
  ['Vercel', { '.vercel/': '' }],
  ['Netlify', { 'netlify.toml': '' }],
  ['Cloudflare', { 'wrangler.jsonc': '' }],
  ['Firebase', { '.firebaserc': {} }],
  ['Fly.io', { 'fly.toml': '' }],
  ['Render', { 'render.yaml': '' }],
  ['Railway', { 'railway.toml': '' }],
  ['Expo EAS', { 'eas.json': {} }],
  ['GitHub Actions', { '.github/workflows/ci.yml': '' }],
  ['GitLab CI', { '.gitlab-ci.yml': '' }],
  // AI files
  ['Claude Code', { 'CLAUDE.md': '' }],
  ['Claude Code', { '.claude/': '' }],
  ['MCP', { '.mcp.json': {} }],
  ['AGENTS.md', { 'AGENTS.md': '' }],
  ['Cursor', { '.cursorrules': '' }],
  ['Cursor', { '.cursor/rules/main.mdc': '' }],
  ['GitHub Copilot', { '.github/copilot-instructions.md': '' }],
  ['Windsurf', { '.windsurfrules': '' }],
  // Package managers and git
  ['npm', { 'package-lock.json': {} }],
  ['Yarn', { 'yarn.lock': '' }],
  ['pnpm', { 'pnpm-lock.yaml': '' }],
  ['Poetry', { 'poetry.lock': '' }],
  ['uv', { 'uv.lock': '' }],
  ['pip', { 'requirements.txt': '' }],
  ['Git', { '.git/': '' }],
  ['Git LFS', { '.gitattributes': '*.psd filter=lfs diff=lfs merge=lfs -text' }],
  // Design files and notes
  ['Blender', { 'Assets/Art/Models/Props/chair.blend': '' }],
  ['Aseprite', { 'art/hero.aseprite': '' }],
  ['Aseprite', { 'art/hero.ase': Buffer.from([0x40, 0, 0, 0, 0xe0, 0xa5]) }],
  ['Photoshop', { 'cover.psd': '' }],
  ['Affinity', { 'logo.afdesign': '' }],
  ['Krita', { 'sketch.kra': '' }],
  ['Figma file', { 'design.fig': 'fig-kiwi' }],
  ['Rive', { 'anim.riv': '' }],
  ['Obsidian vault', { '.obsidian/': '' }],
  ['Logseq', { 'logseq/': '' }],
];

describe('recognizes', () => {
  it.each(CASES.map(([expected, files]) => [expected, Object.keys(files).join(' + '), files] as const))(
    '%s from %s',
    (expected, _, files) => {
      expect(namesIn(files)).toContain(expected);
    },
  );
});

describe('is not fooled by look-alikes', () => {
  const NOT: [unexpected: string, files: Files][] = [
    ['PICO-8', { 'AuthKey_ABC.p8': '-----BEGIN PRIVATE KEY-----' }],
    ['SQLite', { 'Thumbs.db': 'not a database' }],
    ['Figma file', { 'plot.fig': 'MATLAB 5.0 MAT-file' }],
    ['Aseprite', { 'swatches.ase': 'ASEF\0\x01' }],
    ['C', { Makefile: 'test:\n\tgo test ./...', 'go.mod': '' }],
    ['C++', { Makefile: '', 'go.mod': '' }],
    ['C#', { 'Native.sln': '', 'Native/Native.vcxproj': '' }],
    [
      'Flask',
      { 'pyproject.toml': '[project]\nname = "flask"\nkeywords = ["flask", "web"]\ndependencies = ["requests"]\n' },
    ],
    ['Flask', { 'requirements.txt': '# flask\nrequests\n' }],
    ['Tailwind 4', { 'a.css': '/* @import "tailwindcss"; */ body {}' }],
    ['Tailwind 3', { 'tailwind.config.js': '', 'a.css': "@import 'tailwindcss';" }],
    ['Chrome extension', { 'public/manifest.json': { name: 'A web app', display: 'standalone' } }],
    ['WordPress theme', { 'style.css': 'body { color: red }' }],
    ['Docker Compose', { 'composer.json': {} }],
    ['Ruby', { Gemfile: '', ...pkg('react-native') }],
    ['Git LFS', { '.gitattributes': '# *.psd filter=lfs\n* text=auto' }],
    // Generated native projects of cross-platform frameworks
    ['Android', { ...pkg('expo'), 'android/build.gradle': '', 'android/app/src/main/AndroidManifest.xml': '' }],
    ['Gradle', { 'pubspec.yaml': '', 'android/app/build.gradle': '', 'android/build.gradle': '' }],
    [
      'iOS / macOS',
      { 'apps/mobile/package.json': { dependencies: { 'react-native': '0.80' } }, 'apps/mobile/ios/': '' },
    ],
    ['C++', { 'pubspec.yaml': '', 'windows/CMakeLists.txt': '', 'windows/runner/main.cpp': '' }],
    ['.NET', { 'ProjectSettings/ProjectVersion.txt': '', 'Assembly-CSharp.csproj': '', 'Game.sln': '' }],
    ['C#', { 'Game.uproject': {}, 'Game.sln': '', 'Source/Build.csproj': '' }],
    // Other people's code, copies and output
    ['Unity', { 'test/fixtures/game/ProjectSettings/ProjectVersion.txt': '' }],
    ['Django', { 'examples/site/requirements.txt': 'django' }],
    ['Vue', { 'node_modules/x/A.vue': '' }],
    ['Blender', { 'release/scene.blend': '' }],
    ['Rust', { 'clone/.git/': '', 'clone/Cargo.toml': '' }],
    ['React', { ...pkg('next', 'react') }],
    ['React', { 'next.config.js': '', ...pkg('react') }],
    ['Vue', { 'nuxt.config.ts': '', 'pages/index.vue': '' }],
    ['Sanity', { 'sanity.config.ts': '', ...pkg('sanity') }],
  ];
  it.each(NOT.map(([name, files]) => [name, Object.keys(files).join(' + '), files] as const))(
    'no %s from %s',
    (name, _, files) => {
      const names = namesIn(files);
      expect(names).not.toContain(name);
      if (!name.startsWith('Tailwind')) expect(names.map(technologyName)).not.toContain(name);
    },
  );

  it('survives broken files', () => {
    expect(() =>
      detectStack(
        project({
          'package.json': '{ broken',
          'manifest.json': '[]',
          'components.json': 'null',
          'Game.uproject': '',
          'pyproject.toml': '"""',
          'App.csproj': '<Target',
          'docs/package.json': '"text"',
        }),
      ),
    ).not.toThrow();
  });
});

describe('projects made of several parts', () => {
  const jobRadar: Files = {
    '.git/': '',
    'requirements.txt': 'requests>=2\nbeautifulsoup4\n',
    'AGENTS.md': '',
    '.github/workflows/radar.yml': '',
    'supabase/schema.sql': '',
    'web/package.json': {
      scripts: { dev: 'next dev' },
      dependencies: { next: '16.0.0', react: '19', '@supabase/ssr': '1' },
      devDependencies: { tailwindcss: '^4', typescript: '^5' },
    },
    'web/next.config.ts': '',
    'web/package-lock.json': {},
    'web/src/app/globals.css': '@import "tailwindcss";',
    'web/public/logo.png': 'x',
  };

  it('finds a Python script with a site in a subfolder, in a sensible order', () => {
    const dir = project(jobRadar);
    expect(detectStack(dir).map(({ label, details, folder }) => [label, details, folder])).toEqual([
      ['Python', [], undefined],
      ['Next.js 16', ['Tailwind 4', 'Supabase', 'TypeScript'], 'web'],
      ['GitHub Actions', [], undefined],
      ['pip', [], undefined],
      ['AGENTS.md', [], undefined],
      ['Git', [], undefined],
      ['npm', [], 'web'],
    ]);
  });

  it('finds the dev server and the icon there too', () => {
    const files = createProjectFiles(project(jobRadar));
    expect(detectTools(files, { editor: 'vscode' }).map((t) => t.target)).toEqual([files.dir, 'localhost:3000']);
    expect(path.relative(fs.realpathSync(files.dir), findProjectIcon(files)!)).toBe(
      path.join('web', 'public', 'logo.png'),
    );
  });

  it('keeps every app of a monorepo and drops the bare root package.json', () => {
    const stack = detectStack(
      project({
        'package.json': { devDependencies: { turbo: '2', typescript: '5' } },
        'apps/admin/package.json': { dependencies: { react: '19', vite: '8' } },
        'apps/api/package.json': { dependencies: { express: '5' } },
        'apps/mobile/package.json': { dependencies: { expo: '54', 'react-native': '0.81' } },
        'apps/site/package.json': { dependencies: { next: '16', react: '19', express: '5' } },
      }),
    );
    expect(stack.filter((s) => s.category === 'platform').map((s) => [s.label, s.folder])).toEqual([
      ['React 19', 'apps/admin'],
      ['Express 5', 'apps/api'],
      ['Expo SDK 54', 'apps/mobile'],
      ['Next.js 16', 'apps/site'],
    ]);
    const names = stack.flatMap((s) => [s.label, ...s.details]);
    expect(names).not.toContain('Node.js');
    expect(names).toContain('TypeScript'); // known only from the root package.json
    expect(names.at(-1)).toBe('Turborepo');
    expect(new Set(names).size).toBe(names.length);
  });

  it('keeps libraries found next to a name that goes without saying', () => {
    const names = namesIn({ 'docusaurus.config.js': '', 'package.json': { dependencies: { react: '19', gsap: '3' } } });
    expect(names).toContain('Docusaurus');
    expect(names).toContain('GSAP');
    expect(names).not.toContain('React 19');
  });

  it('puts git, hosting and package managers last, and does not count them as a stack', () => {
    const tooling = detectStack(project({ '.git/': '', 'vercel.json': {}, 'CLAUDE.md': '' }));
    expect(tooling.map((s) => s.label)).toEqual(['Vercel', 'Claude Code', 'Git']);
    expect(hasMainStack(tooling)).toBe(false);
    expect(hasMainStack(detectStack(project({ '.git/': '', 'go.mod': '' })))).toBe(true);
  });
});

describe('project files', () => {
  it('reads a short header without spoiling the full text', () => {
    const files = createProjectFiles(project({ 'a.txt': 'hello world' }));
    expect(files.text('a.txt', 5)).toBe('hello');
    expect(files.text('a.txt')).toBe('hello world');
  });

  it('matches names by pattern in one folder only', () => {
    const files = createProjectFiles(
      project({ 'next.config.ts': '', 'nextXconfig.ts': '', 'web/next.config.js': '', 'a+b.c': '' }),
    );
    expect(files.glob('next.config.*')).toEqual(['next.config.ts']);
    expect(files.glob('web/next.*')).toEqual(['web/next.config.js']);
    expect(files.glob('a+b.*')).toEqual(['a+b.c']);
    expect(files.glob('nope/*')).toEqual([]);
  });

  it('stays bounded in a huge folder and still sees every top-level folder', () => {
    const many: Files = { 'z-last/scene.blend': '' };
    for (let i = 0; i < 6500; i++) many[`a-first/deep/f${i}.txt`] = '';
    const files = createProjectFiles(project(many));
    expect(files.find(/./, Infinity).length).toBeLessThanOrEqual(6000);
    expect(files.find(/\.blend$/)).toEqual(['z-last/scene.blend']);
  }, 60000);
});
