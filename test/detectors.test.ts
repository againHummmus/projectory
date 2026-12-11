import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createProjectFiles, detectStack } from '../src/core/detectors';
import { readIdentity, readmeDescription } from '../src/core/identity';

const fx = (name: string) => path.join(__dirname, 'fixtures', name);

describe('stack detectors', () => {
  it('detects Next.js with notable libraries and package manager', () => {
    expect(detectStack(fx('next-app'))).toEqual([
      { id: 'node', label: 'Next.js 15', details: ['Tailwind 4', 'Supabase', 'TypeScript'], category: 'platform' },
      { id: 'pnpm', label: 'pnpm', details: [], category: 'tooling' },
    ]);
  });

  it('names UI kits and libraries, shadcn/ui instead of raw Radix', () => {
    expect(detectStack(fx('vite-shadcn'))).toEqual([
      {
        id: 'node',
        label: 'React 19',
        details: [
          'shadcn/ui',
          'Tailwind 4',
          'TanStack Query',
          'React Router',
          'Zustand',
          'Motion',
          'Vite',
          'TypeScript',
        ],
        category: 'platform',
      },
    ]);
  });

  it('detects Astro', () => {
    expect(detectStack(fx('astro-site'))).toEqual([
      { id: 'node', label: 'Astro 5', details: [], category: 'platform' },
    ]);
  });

  it('detects Expo and hides the generic Node result', () => {
    expect(detectStack(fx('expo-app'))).toEqual([
      {
        id: 'expo',
        label: 'Expo SDK 52',
        details: ['React Native 0.76', 'Expo Router', 'TypeScript'],
        category: 'platform',
      },
    ]);
  });

  it('detects bare React Native', () => {
    const [stack] = detectStack(fx('rn-bare'));
    expect(stack.id).toBe('react-native');
    expect(detectStack(fx('rn-bare'))).toHaveLength(1);
  });

  it('detects Flutter with Dart version and packages', () => {
    expect(detectStack(fx('flutter-app'))).toEqual([
      { id: 'flutter', label: 'Flutter', details: ['Dart 3.5', 'Supabase', 'Riverpod'], category: 'platform' },
    ]);
  });

  it('detects Unity with editor version and render pipeline', () => {
    expect(detectStack(fx('unity-game'))).toEqual([
      { id: 'unity', label: 'Unity 2022.3.21f1', details: ['C#', 'URP', 'Input System'], category: 'platform' },
    ]);
  });

  it('falls back to Node.js framework label for plain servers', () => {
    expect(detectStack(fx('plain-node'))[0].label).toBe('Express 4');
  });

  it('returns nothing for a folder without known markers', () => {
    expect(detectStack(fx('idea-only-readme'))).toEqual([]);
    expect(detectStack(fx('does-not-exist'))).toEqual([]);
  });
});

describe('identity', () => {
  it('takes name and description from package.json', () => {
    expect(readIdentity(createProjectFiles(fx('next-app')))).toEqual({
      name: 'glisk',
      description: 'Glisk landing and dashboard',
    });
  });

  it('skips README template headings and badges', () => {
    expect(readIdentity(createProjectFiles(fx('astro-site')))).toEqual({
      name: 'blog',
      description: 'Personal blog about design engineering and shipping small tools.',
    });
  });

  it('ignores boilerplate README and Flutter default description', () => {
    expect(readIdentity(createProjectFiles(fx('expo-app'))).description).toBe('');
    expect(readIdentity(createProjectFiles(fx('flutter-app')))).toEqual({ name: 'habit_tracker', description: '' });
  });

  it('reads Unity product name', () => {
    expect(readIdentity(createProjectFiles(fx('unity-game'))).name).toBe('Space Drift');
  });

  it('replaces generic package names with the folder name', () => {
    expect(readIdentity(createProjectFiles(fx('plain-node'))).name).toBe('plain-node');
  });

  it('truncates long README paragraphs', () => {
    const long = `# T\n\n${'word '.repeat(80)}`;
    const d = readmeDescription(long);
    expect(d.length).toBeLessThanOrEqual(161);
    expect(d.endsWith('…')).toBe(true);
  });
});
