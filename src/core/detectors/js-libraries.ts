// Notable JS/TS libraries shown next to the main stack label. Not a stack detector: node.ts and react-native.ts use it.
// Rule of thumb for adding one: would you mention it when describing the project to someone in one sentence?
// UI kits, styling, backend, data layer, state, motion, AI. Not lint/test/format tooling or small utilities.
import { withVersion, type ProjectFiles } from './types';

type Deps = Record<string, string>;
/** [label, matcher]. Matcher: a dependency name, a name prefix ending with "/", or a function. */
type Lib = [label: string, match: string | string[] | ((deps: Deps, files: ProjectFiles) => boolean)];

const hasPrefix = (deps: Deps, prefix: string) => Object.keys(deps).some((d) => d.startsWith(prefix));

const isShadcn = (_deps: Deps, files: ProjectFiles) => {
  const cfg = files.text('components.json');
  return !!cfg && /ui\.shadcn\.com|"tailwind"\s*:/.test(cfg);
};

/** Display order = this order. */
const LIBS: Lib[] = [
  // UI kits
  ['shadcn/ui', isShadcn],
  ['HeroUI', ['@heroui/react']],
  ['NextUI', ['@nextui-org/react']],
  ['MUI', ['@mui/material', '@mui/joy']],
  ['Chakra UI', ['@chakra-ui/react']],
  ['Mantine', ['@mantine/core']],
  ['Ant Design', ['antd']],
  ['Radix UI', (d, f) => !isShadcn(d, f) && (hasPrefix(d, '@radix-ui/') || 'radix-ui' in d)],
  ['Headless UI', ['@headlessui/react', '@headlessui/vue']],
  ['Ark UI', '@ark-ui/'],
  ['DaisyUI', ['daisyui']],
  ['Vuetify', ['vuetify']],
  ['PrimeVue', ['primevue']],
  ['PrimeReact', ['primereact']],
  ['Element Plus', ['element-plus']],
  ['Tamagui', ['tamagui', '@tamagui/core']],
  ['RN Paper', ['react-native-paper']],
  ['gluestack', '@gluestack-ui/'],
  ['NativeWind', ['nativewind']],
  // Styling
  ['Tailwind', ['tailwindcss', '@tailwindcss/vite', '@tailwindcss/postcss']],
  ['UnoCSS', ['unocss']],
  ['Panda CSS', ['@pandacss/dev']],
  ['styled-components', ['styled-components']],
  ['Emotion', ['@emotion/react', '@emotion/styled']],
  ['vanilla-extract', ['@vanilla-extract/css']],
  ['StyleX', ['@stylexjs/stylex']],
  ['Sass', ['sass', 'sass-embedded']],
  // Backend, data, auth
  ['Supabase', ['@supabase/supabase-js', '@supabase/ssr']],
  ['Firebase', ['firebase', 'firebase-admin', '@react-native-firebase/app']],
  ['Convex', ['convex']],
  ['Appwrite', ['appwrite']],
  ['PocketBase', ['pocketbase']],
  ['Prisma', ['prisma', '@prisma/client']],
  ['Drizzle', ['drizzle-orm']],
  ['Mongoose', ['mongoose']],
  ['Sanity', ['sanity', '@sanity/client', 'next-sanity']],
  ['Contentful', ['contentful']],
  ['Clerk', '@clerk/'],
  ['Auth.js', ['next-auth', '@auth/core']],
  ['Better Auth', ['better-auth']],
  ['Stripe', ['stripe', '@stripe/stripe-js']],
  // Data fetching, routing, state
  ['tRPC', '@trpc/'],
  ['TanStack Query', ['@tanstack/react-query', '@tanstack/vue-query', '@tanstack/svelte-query']],
  ['TanStack Router', ['@tanstack/react-router']],
  ['React Router', ['react-router', 'react-router-dom']],
  ['Apollo', ['@apollo/client']],
  ['SWR', ['swr']],
  ['Redux', ['@reduxjs/toolkit', 'redux']],
  ['Zustand', ['zustand']],
  ['Jotai', ['jotai']],
  ['MobX', ['mobx']],
  ['Pinia', ['pinia']],
  ['XState', ['xstate']],
  // Motion, 3D
  ['Motion', ['motion', 'framer-motion']],
  ['GSAP', ['gsap']],
  ['React Three Fiber', ['@react-three/fiber']],
  ['Three.js', (d) => 'three' in d && !('@react-three/fiber' in d)],
  ['Lottie', ['lottie-react', 'lottie-web', 'lottie-react-native']],
  // AI
  ['Anthropic SDK', ['@anthropic-ai/sdk']],
  ['OpenAI SDK', ['openai']],
  ['AI SDK', ['ai']],
  ['MCP SDK', ['@modelcontextprotocol/sdk']],
  // Workspace
  ['Storybook', (d) => 'storybook' in d || hasPrefix(d, '@storybook/')],
  ['Turborepo', ['turbo']],
  ['Nx', ['nx']],
];

/** Labels that carry their major version, e.g. "Tailwind 4". */
const VERSIONED: Record<string, string[]> = { Tailwind: ['tailwindcss', '@tailwindcss/vite', '@tailwindcss/postcss'] };

export function jsLibraries(deps: Deps, files: ProjectFiles): string[] {
  const out: string[] = [];
  for (const [label, match] of LIBS) {
    const ok =
      typeof match === 'function'
        ? match(deps, files)
        : typeof match === 'string'
          ? hasPrefix(deps, match)
          : match.some((d) => d in deps);
    if (!ok) continue;
    const versionFrom = VERSIONED[label]?.find((d) => d in deps);
    out.push(versionFrom ? withVersion(label, deps[versionFrom]) : label);
  }
  return out;
}
