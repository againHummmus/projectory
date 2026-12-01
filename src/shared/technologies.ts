// What a stack label means, independent of the project: its name without a version and its color.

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
const TONES: Record<Exclude<Tone, 'red'>, string[]> = {
  blue: [
    'TypeScript', 'React', 'React Native', 'Tailwind', 'NativeWind', 'Flutter', 'Dart', 'Solid', 'MUI', 'Ant Design',
    'Mantine', 'PrimeReact', 'tRPC', 'Docker', 'PostgreSQL', 'Python', 'Go', 'Contentful', 'Lottie', 'Nx',
  ],
  green: [
    'Next.js', 'Electron', 'Node.js', 'Vue', 'Nuxt', 'Supabase', 'Mongoose', 'MongoDB', 'Vuetify', 'PrimeVue', 'Drizzle',
    'GSAP', 'Chakra UI', 'Django', 'Spring', 'DaisyUI',
  ],
  pink: [
    'Vite', 'Astro', 'Remix', 'React Router', 'NestJS', 'Gatsby', 'Redux', 'Sass', 'Storybook', 'Apollo', 'GraphQL',
    'styled-components', 'Emotion', 'Stripe', 'Clerk', 'Appwrite', 'Sanity', 'Turborepo', 'C#', 'Kotlin', 'PHP', 'Ruby',
  ],
  orange: [
    'Firebase', 'Svelte', 'SvelteKit', 'JavaScript', 'Hono', 'Tauri', 'Bun', 'pnpm', 'Pinia', 'MobX', 'Zustand', 'Convex',
    'TanStack Query', 'TanStack Router', 'TanStack Start', 'Anthropic SDK', 'Swift', 'Rust', 'Java', 'Motion', 'Panda CSS',
  ],
  gray: [
    'Unity', 'Expo', 'Expo Router', 'Express', 'Fastify', 'shadcn/ui', 'Radix UI', 'Headless UI', 'HeroUI', 'NextUI',
    'Three.js', 'React Three Fiber', 'MCP SDK', 'OpenAI SDK', 'AI SDK', 'SWR', 'Prisma', 'Better Auth', 'PocketBase',
  ],
};

const BY_KEY = new Map(
  (Object.keys(TONES) as (keyof typeof TONES)[]).flatMap((tone) => TONES[tone].map((name) => [technologyKey(name), tone] as const)),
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
