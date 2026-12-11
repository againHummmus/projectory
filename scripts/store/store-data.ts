// Showcase data for the Microsoft Store screenshots. Loaded after the gallery's mock bridge, it replaces the
// gallery's edge cases (missing tool, broken link, merge conflict…) with a tidy, realistic workspace.
import type {
  GitCommit,
  Note,
  ProjectDetail,
  ProjectSummary,
  ScanCandidate,
  Service,
  StackInfo,
} from '../../src/shared/types';

const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * 86400000).toISOString();
const ROOT = 'C:\\Users\\me\\Projects';

const st = (label: string, details: string[], id = 'node'): StackInfo[] => [
  { id, label, details, category: 'platform' },
];

function summary(p: Partial<ProjectSummary> & Pick<ProjectSummary, 'id' | 'name'>): ProjectSummary {
  const group = p.folderGroup ?? 'Personal';
  return {
    description: '',
    status: 'active',
    path: `${ROOT}\\${group.replace(' / ', '\\')}\\${p.id}`,
    folderGroup: group,
    folderState: 'ok',
    stack: [],
    activity: { lastActivity: ago(1), hasGit: true, branch: 'main', changedFiles: 0 },
    keywords: '',
    customIconAt: null,
    updatedAt: ago(3),
    ...p,
  };
}

// prettier-ignore
const PROJECTS: ProjectSummary[] = [
  summary({ id: 'glisk', name: 'Glisk', description: 'Habit tracker with streaks and a home-screen widget',
    stack: st('Expo 54', ['TypeScript', 'Supabase', 'NativeWind', 'Zustand'], 'expo'),
    activity: { lastActivity: ago(0.04), hasGit: true, branch: 'feat/widget', changedFiles: 4 } }),
  summary({ id: 'ledger', name: 'Ledger', description: 'Personal finance dashboard with bank sync',
    stack: st('Next.js 16', ['TypeScript', 'Tailwind', 'Drizzle', 'PostgreSQL']),
    activity: { lastActivity: ago(0.6), hasGit: true, branch: 'main', changedFiles: 2 } }),
  summary({ id: 'pocket', name: 'Pocket', description: 'Tiny CLI that turns screenshots into notes',
    stack: st('Rust', ['Tauri'], 'rust'),
    activity: { lastActivity: ago(5), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'moodboard', name: 'Moodboard', description: 'Collect references, export a palette', status: 'paused',
    stack: st('SvelteKit 2', ['TypeScript', 'Firebase'], 'svelte'),
    activity: { lastActivity: ago(41), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'starfall', name: 'Starfall', description: 'Cozy space roguelike, jam entry',
    stack: st('Godot 4.5', ['C#'], 'godot'),
    activity: { lastActivity: ago(2), hasGit: true, branch: 'level-3', changedFiles: 9 } }),
  summary({ id: 'tiles', name: 'Tiles', description: 'Puzzle game prototype', status: 'paused',
    stack: st('Unity 6', ['C#'], 'unity'),
    activity: { lastActivity: ago(80), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'northwind', name: 'Northwind Shop', description: 'Storefront for a coffee roaster', folderGroup: 'Work / clients',
    stack: st('Next.js 16', ['TypeScript', 'Stripe', 'Sanity', 'Tailwind']),
    activity: { lastActivity: ago(0.2), hasGit: true, branch: 'checkout-v2', changedFiles: 3 } }),
  summary({ id: 'bistro', name: 'Bistro booking', description: 'Table reservations and admin panel', folderGroup: 'Work / clients',
    stack: st('Laravel 12', ['PHP', 'Vue', 'MySQL'], 'php'),
    activity: { lastActivity: ago(12), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'site', name: 'Portfolio site', description: 'Personal website and blog', status: 'shipped', folderGroup: 'Work / clients',
    stack: st('Astro 6', ['TypeScript', 'Tailwind']),
    activity: { lastActivity: ago(60), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'idea-voice', name: 'Voice notes to tasks', description: 'Record a voice memo, get a checklist',
    status: 'idea', path: null, folderGroup: null, folderState: 'none', activity: null }),
];

const svg = (body: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${body}</svg>`)}`;

// prettier-ignore
const ICONS: Record<string, string> = {
  glisk: svg('<rect width="128" height="128" rx="28" fill="#ff7a45"/><circle cx="64" cy="64" r="34" fill="none" stroke="#fff" stroke-width="14"/>'),
  ledger: svg('<rect width="128" height="128" rx="28" fill="#12b886"/><rect x="30" y="66" width="16" height="32" rx="4" fill="#fff"/><rect x="56" y="46" width="16" height="52" rx="4" fill="#fff"/><rect x="82" y="30" width="16" height="68" rx="4" fill="#fff" opacity=".85"/>'),
  pocket: svg('<rect width="128" height="128" rx="28" fill="#1f2430"/><path d="M34 46l22 18-22 18" fill="none" stroke="#ffb547" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><rect x="62" y="78" width="32" height="10" rx="5" fill="#fff"/>'),
  moodboard: svg('<rect width="128" height="128" rx="28" fill="#f4d9ff"/><circle cx="48" cy="50" r="18" fill="#b24bf3"/><circle cx="80" cy="50" r="18" fill="#ff5d8f" opacity=".9"/><circle cx="64" cy="78" r="18" fill="#ffb800" opacity=".9"/>'),
  starfall: svg('<rect width="128" height="128" rx="28" fill="#2b2a6b"/><circle cx="96" cy="30" r="3" fill="#fff"/><circle cx="28" cy="96" r="2.5" fill="#fff"/><circle cx="30" cy="34" r="2" fill="#fff"/><path d="M64 26l10 24 26 2-20 16 7 26-23-14-23 14 7-26-20-16 26-2z" fill="#ffd166"/>'),
  tiles: svg('<rect width="128" height="128" rx="28" fill="#5b6cff"/><rect x="30" y="30" width="30" height="30" rx="7" fill="#fff"/><rect x="68" y="30" width="30" height="30" rx="7" fill="#fff" opacity=".55"/><rect x="30" y="68" width="30" height="30" rx="7" fill="#fff" opacity=".55"/><rect x="68" y="68" width="30" height="30" rx="7" fill="#ffd166"/>'),
  northwind: svg('<rect width="128" height="128" rx="28" fill="#6b3f2a"/><path d="M40 52h48l-4 44H44z" fill="#f3e3d3"/><path d="M50 52c0-12 6-20 14-20s14 8 14 20" fill="none" stroke="#f3e3d3" stroke-width="7"/>'),
  bistro: svg('<rect width="128" height="128" rx="28" fill="#e63946"/><circle cx="64" cy="66" r="26" fill="none" stroke="#fff" stroke-width="8"/><rect x="26" y="34" width="7" height="60" rx="3.5" fill="#fff"/><rect x="95" y="34" width="7" height="60" rx="3.5" fill="#fff"/>'),
  site: svg('<rect width="128" height="128" rx="28" fill="#111"/><text x="64" y="84" font-family="Georgia,serif" font-size="58" font-weight="700" fill="#fff" text-anchor="middle">y.</text>'),
};

function detail(s: ProjectSummary, extra: Partial<ProjectDetail> = {}): ProjectDetail {
  return {
    ...s,
    record: {
      id: s.id,
      path: s.path,
      name: null,
      description: null,
      status: s.status,
      manualStack: [],
      deletedTools: [],
      repoUrl: '',
      mcpVisible: true,
      customIconAt: null,
      createdAt: ago(200),
      updatedAt: s.updatedAt,
    },
    links: [],
    tools: [],
    services: [],
    notes: [],
    agentDocs: [],
    git: null,
    ...extra,
  };
}

const doc = (title: string, ...items: string[]) =>
  JSON.stringify({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: title }] },
      {
        type: 'bulletList',
        content: items.map((text) => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        })),
      },
    ],
  });

const note = (id: string, body: string, visible = true, position = 0): Note => ({
  id,
  projectId: 'glisk',
  body,
  visible,
  position,
  createdAt: ago(10),
  updatedAt: ago(1),
});

// prettier-ignore
const service = (id: string, position: number, s: Partial<Service>): Service => ({
  id, projectId: 'glisk', name: '', url: '', type: 'other', environment: 'production', mcpId: '', note: '',
  noteVisible: true, position, createdAt: ago(90), updatedAt: ago(90), ...s,
});

// prettier-ignore
const COMMITS: GitCommit[] = [
  { hash: 'a1b2c3d', subject: 'feat(widget): streak ring on the home screen', date: ago(0.04), author: 'me' },
  { hash: 'b2c3d4e', subject: 'fix: timezone of the daily reset', date: ago(0.9), author: 'me' },
  { hash: 'c3d4e5f', subject: 'feat: share a streak as an image', date: ago(3), author: 'me' },
  { hash: 'd4e5f60', subject: 'chore: bump expo to 54', date: ago(4), author: 'me' },
  { hash: 'e5f6071', subject: 'refactor: one store for habits', date: ago(9), author: 'me' },
  { hash: 'f607182', subject: 'docs: widget setup', date: ago(12), author: 'me' },
];

const glisk = PROJECTS[0];
// prettier-ignore
const CARD = detail(glisk, {
  links: [
    { id: 'l1', projectId: 'glisk', name: 'Production', url: 'https://glisk.app', position: 0, createdAt: ago(90), updatedAt: ago(90) },
    { id: 'l2', projectId: 'glisk', name: 'Staging', url: 'https://staging.glisk.app', position: 1, createdAt: ago(90), updatedAt: ago(90) },
  ],
  tools: [
    { id: 'detected:vscode', detectedKey: 'vscode', stored: false, name: 'VS Code', type: 'editor', target: `${ROOT}\\Personal\\glisk`, displayTarget: '~\\Projects\\Personal\\glisk', missing: false, note: '', noteVisible: true },
  ],
  services: [
    service('s1', 0, { name: 'Supabase', url: 'https://supabase.com/dashboard/project/glisk-prod', type: 'database', mcpId: 'glisk-prod', note: 'Database and auth' }),
    service('s2', 1, { name: 'Figma', url: 'https://www.figma.com/design/XyZ/Glisk', type: 'design', note: 'Screens and icons' }),
    service('s3', 2, { name: 'Linear', url: 'https://linear.app/glisk', type: 'tracker', mcpId: 'GLI', environment: 'other' }),
    service('s4', 3, { name: 'Sentry', url: 'https://glisk.sentry.io', type: 'analytics' }),
  ],
  notes: [
    note('n1', doc('Release checklist', 'Bump the build number in app.json', 'eas build --platform all', 'eas submit for iOS, then Android'), true, 0),
    note('n2', doc('Pricing ideas', 'Free: 3 habits', 'Plus: widgets and themes'), false, 1),
  ],
  agentDocs: [
    { file: 'CLAUDE.md', text: '# Glisk\n\nHabit tracker with a home-screen widget. Expo + Supabase.\n\n## Commands\n\n```\nnpm run ios      # dev build on the simulator\nnpm test\n```\n\n## Rules\n\n- Habits live in one store (`src/store.ts`).\n- Never call Supabase from components: use `src/api/`.\n' },
    { file: 'AGENTS.md', text: 'Same rules as CLAUDE.md. Run `npm test` before every commit.\n' },
  ],
  git: {
    branch: 'feat/widget',
    changedFiles: 4,
    changes: [
      { path: 'app/widget/StreakRing.tsx', kind: 'modified', added: 42, removed: 8 },
      { path: 'app/widget/index.ts', kind: 'added', added: 88 },
      { path: 'lib/streaks.ts', kind: 'modified', added: 12, removed: 5 },
      { path: 'docs/widget.md', kind: 'untracked' },
    ],
    ahead: 2,
    commits: COMMITS,
    moreCommits: true,
    branches: ['feat/widget', 'main', 'fix/timezone'],
    remoteUrl: 'git@github.com:me/glisk.git',
    webUrl: 'https://github.com/me/glisk',
  },
});

const CANDIDATES: ScanCandidate[] = PROJECTS.filter((p) => p.path).map((p) => ({
  path: p.path!,
  name: p.name,
  description: p.description,
  stack: p.stack,
  known: false,
}));

const api = window.bridge.api;
const mcpStatus = api.getMcpStatus;
Object.assign(api, {
  listProjects: async () => PROJECTS,
  getProject: async (id: string) => (id === 'glisk' ? CARD : detail(PROJECTS.find((p) => p.id === id) ?? glisk)),
  getProjectIcon: async (id: string) => ICONS[id] ?? null,
  chooseProjectIcon: async () => false,
  resetProjectIcon: async () => {},
  getCommits: async () => COMMITS,
  startScan: async () => CANDIDATES,
  suggestRoots: async () => [ROOT],
  getMcpStatus: async () => ({ ...(await mcpStatus()), desktop: 'connected', code: 'connected' }),
});
