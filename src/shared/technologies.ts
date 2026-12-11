// What a stack label means, independent of the project: its name without a version and its color.

import type { StackInfo } from './types';

export type Tone = 'green' | 'pink' | 'orange' | 'blue' | 'gray' | 'red';

/** "Next.js 15" -> "Next.js", "Expo SDK 54" -> "Expo", "Unity 6000.0.23f1" -> "Unity". "AI SDK" stays as it is. */
export function technologyName(label: string): string {
  return label.trim().replace(/(\s+SDK)?\s+v?\d[\w.]*$/i, '');
}

/** One key for all spellings: "Next.js", "NextJS" and "next js 15" -> "nextjs". Keeps "c#" and "c++" apart. */
export function technologyKey(label: string): string {
  return technologyName(label)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}#+]/gu, '');
}

/** Close to the brand color where the palette allows it. Anything else gets a stable color from its name. */
// Dense on purpose: a table of names by color.
// prettier-ignore
const TONES: Record<Exclude<Tone, 'red'>, string[]> = {
  blue: [
    'TypeScript', 'React', 'React Native', 'Tailwind', 'NativeWind', 'Flutter', 'Dart', 'Solid', 'SolidStart', 'MUI', 'Ant Design',
    'Mantine', 'PrimeReact', 'tRPC', 'PostgreSQL', 'Python', 'Go', 'Contentful', 'Lottie',
    'C', 'C++', 'Kotlin Multiplatform', 'WPF', 'WinForms', 'WordPress', 'WordPress theme', 'WordPress plugin', 'Docusaurus',
    'Godot', 'LÖVE', 'Phaser', 'SQLite', 'pandas', 'NumPy', 'scikit-learn', 'VS Code extension', 'Capacitor', 'Ionic',
    'Photoshop', 'Directus', 'CMake',
  ],
  green: [
    'Next.js', 'Electron', 'Node.js', 'Vue', 'Nuxt', 'Supabase', 'Mongoose', 'MongoDB', 'Vuetify', 'PrimeVue', 'Drizzle',
    'GSAP', 'Chakra UI', 'Django', 'Spring', 'DaisyUI',
    'FastAPI', 'Spring Boot', 'Android', 'Affinity', 'VitePress', 'Chrome extension',
  ],
  pink: [
    'Vite', 'Astro', 'Remix', 'React Router', 'NestJS', 'Gatsby', 'Redux', 'Sass', 'Storybook', 'Apollo', 'GraphQL',
    'styled-components', 'Emotion', 'Stripe', 'Clerk', 'Appwrite', 'Sanity', 'C#', 'Kotlin', 'PHP', 'Ruby',
    '.NET', '.NET MAUI', 'Elixir', 'Phoenix', 'Laravel', 'Rails', 'Jekyll', 'Hugo', 'Strapi', 'Sanity Studio', 'PICO-8',
    "Ren'Py", 'Figma plugin', 'Figma file', 'Krita', 'Rive', 'Obsidian plugin', 'Obsidian vault', 'Angular', 'Qwik', 'Streamlit',
  ],
  orange: [
    'Firebase', 'Svelte', 'SvelteKit', 'JavaScript', 'Hono', 'Tauri', 'Pinia',
    'Zig', 'Jupyter', 'PyTorch', 'TensorFlow', 'Defold', 'GameMaker', 'Blender', 'Aseprite', 'Raycast extension', 'Starlight', 'MobX', 'Zustand', 'Convex',
    'TanStack Query', 'TanStack Router', 'TanStack Start', 'Anthropic SDK', 'Swift', 'Rust', 'Java', 'Motion', 'Panda CSS',
  ],
  gray: [
    'Unity', 'Expo', 'Expo Router', 'Express', 'Fastify', 'shadcn/ui', 'Radix UI', 'Headless UI', 'HeroUI', 'NextUI',
    'Three.js', 'React Three Fiber', 'MCP SDK', 'OpenAI SDK', 'AI SDK', 'SWR', 'Prisma', 'Better Auth', 'PocketBase',
    'Unreal Engine', 'Bevy', 'Roblox', 'iOS / macOS', 'Deno', 'Symfony', 'Flask', 'Payload CMS', 'Ghost theme', 'Eleventy', 'Logseq',
    // Hosting, CI, monorepos, package managers, AI files and git are quiet: they are not what the project is made of.
    'Docker', 'Docker Compose', 'Helm', 'Kubernetes', 'Terraform', 'Vercel', 'Netlify', 'Cloudflare', 'Fly.io', 'Render', 'Railway',
    'Expo EAS', 'GitHub Actions', 'GitLab CI', 'Turborepo', 'Nx', 'Lerna', 'pnpm workspaces', 'npm', 'Yarn', 'pnpm', 'Bun', 'Poetry',
    'uv', 'pip', 'Claude Code', 'MCP', 'AGENTS.md', 'Cursor', 'GitHub Copilot', 'Windsurf', 'Git', 'Git LFS', 'Gradle', 'Maven',
  ],
};

const BY_KEY = new Map(
  (Object.keys(TONES) as (keyof typeof TONES)[]).flatMap((tone) =>
    TONES[tone].map((name) => [technologyKey(name), tone] as const),
  ),
);

const FALLBACK: Tone[] = ['blue', 'green', 'pink', 'orange'];

/** The same technology has the same color in every project, whatever its version or position. */
export function technologyTone(label: string): Tone {
  const key = technologyKey(label);
  const known = BY_KEY.get(key);
  if (known) return known;
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return FALLBACK[hash % FALLBACK.length];
}

/**
 * Adds the technologies typed by hand to the detected ones, without repeating them in another spelling or version.
 * They go after what the project is made of and before hosting and tooling.
 */
export function withManualStack(detected: StackInfo[], manual: string[]): StackInfo[] {
  const found = new Set(detected.flatMap((s) => [s.label, ...s.details]).map(technologyKey));
  const [label, ...details] = manual.filter((name) => !found.has(technologyKey(name)));
  if (!label) return detected;
  const end = detected.findIndex((s) => s.category === 'infrastructure' || s.category === 'tooling');
  const at = end === -1 ? detected.length : end;
  return [...detected.slice(0, at), { id: 'manual', label, details, category: 'platform' }, ...detected.slice(at)];
}
