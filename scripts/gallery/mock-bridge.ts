// Fake window.bridge for the screenshot gallery. The renderer talks to main only through this object,
// so a scenario = what each Api method returns. Pick one with ?scenario=<name>.
import type { Api, ApiEventName, ApiEvents, Bridge } from '../../src/shared/api';
import {
  DEFAULT_SETTINGS,
  type GitCommit,
  type McpStatus,
  type Note,
  type ProjectDetail,
  type ProjectSummary,
  type ScanCandidate,
  type Service,
  type Settings,
  type StackInfo,
} from '../../src/shared/types';

const NOW = Date.now();
const ago = (days: number) => new Date(NOW - days * 86400000).toISOString();
const never = <T>() => new Promise<T>(() => {});

const ROOT = 'C:\\Users\\me\\Projects';
const ONBOARDED: Settings = { ...DEFAULT_SETTINGS, onboarded: true, crashReports: false };

const stack = (label: string, details: string[], id = 'node'): StackInfo[] => [
  { id, label, details, category: 'platform' },
];

function summary(p: Partial<ProjectSummary> & Pick<ProjectSummary, 'id' | 'name'>): ProjectSummary {
  return {
    description: '',
    status: 'active',
    path: `${ROOT}\\Personal\\${p.id}`,
    folderGroup: 'Personal',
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
    stack: stack('Expo 54', ['TypeScript', 'Supabase', 'NativeWind', 'Zustand'], 'expo'),
    activity: { lastActivity: ago(0.05), hasGit: true, branch: 'feat/widget', changedFiles: 7 } }),
  summary({ id: 'ledger', name: 'Ledger', description: 'Personal finance dashboard',
    stack: stack('Next.js 16', ['TypeScript', 'Tailwind', 'Drizzle']),
    activity: { lastActivity: ago(34), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'tiles', name: 'Tiles', description: 'Puzzle game prototype', status: 'paused',
    stack: stack('Unity 6', ['C#'], 'unity'),
    activity: { lastActivity: ago(80), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'recipes', name: 'Recipe scaler', description: 'Flutter app, never finished', status: 'abandoned',
    stack: stack('Flutter 3', ['Dart'], 'flutter'),
    activity: { lastActivity: ago(400), hasGit: false, branch: null, changedFiles: 0 } }),
  summary({ id: 'site', name: 'Portfolio site', description: 'Personal website', status: 'shipped',
    folderGroup: 'Work / clients', path: `${ROOT}\\Work\\clients\\site`,
    stack: stack('Astro 6', ['TypeScript']),
    activity: { lastActivity: ago(120), hasGit: true, branch: 'main', changedFiles: 0 } }),
  summary({ id: 'crm', name: 'Client CRM', description: 'Moved somewhere, folder is gone',
    folderGroup: 'Work / clients', path: `${ROOT}\\Work\\clients\\crm`, folderState: 'missing', activity: null }),
  summary({ id: 'idea-voice', name: 'Voice notes to tasks', description: 'Record a voice memo, get a checklist',
    status: 'idea', path: null, folderGroup: null, folderState: 'none', activity: null }),
  summary({ id: 'scraper', name: 'Price scraper', description: 'Active, but no folder linked yet',
    path: null, folderGroup: null, folderState: 'none', activity: null }),
];

const byId = (id: string) => PROJECTS.find((p) => p.id === id)!;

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

const doc = (...paragraphs: string[]) =>
  JSON.stringify({
    type: 'doc',
    content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  });

const note = (id: string, body: string, visible = true): Note => ({
  id,
  projectId: 'glisk',
  body,
  visible,
  position: 0,
  createdAt: ago(10),
  updatedAt: ago(1),
});

// prettier-ignore
const service = (id: string, s: Partial<Service>): Service => ({
  id, projectId: 'glisk', name: '', url: '', type: 'other', environment: 'production', mcpId: '', note: '',
  noteVisible: true, position: 0, createdAt: ago(90), updatedAt: ago(90), ...s,
});

// prettier-ignore
const COMMITS: GitCommit[] = [
  { hash: 'a1b2c3d', subject: 'feat(widget): streak ring', date: ago(0.05), author: 'me' },
  { hash: 'b2c3d4e', subject: 'fix: timezone of the daily reset', date: ago(1), author: 'me' },
  { hash: 'c3d4e5f', subject: 'chore: bump expo', date: ago(4), author: 'me' },
  { hash: 'd4e5f60', subject: 'feat: share a streak as an image', date: ago(6), author: 'me' },
  { hash: 'e5f6071', subject: 'refactor: one store for habits', date: ago(9), author: 'me' },
  { hash: 'f607182', subject: 'docs: widget setup', date: ago(12), author: 'me' },
];

// prettier-ignore
const FULL_CARD = detail(byId('glisk'), {
  links: [
    { id: 'l1', projectId: 'glisk', name: 'Production', url: 'https://glisk.app', position: 0, createdAt: ago(90), updatedAt: ago(90) },
    { id: 'l2', projectId: 'glisk', name: 'Staging', url: 'https://staging.glisk.app', position: 1, createdAt: ago(90), updatedAt: ago(90) },
  ],
  tools: [
    { id: 'detected:vscode', detectedKey: 'vscode', stored: false, name: 'VS Code', type: 'editor', target: `${ROOT}\\Personal\\glisk`, displayTarget: '~\\Projects\\Personal\\glisk', missing: false, note: '', noteVisible: true },
    { id: 't3', detectedKey: null, stored: true, name: 'Figma desktop', type: 'app', target: 'C:\\Apps\\Figma\\Figma.exe', displayTarget: 'C:\\Apps\\Figma\\Figma.exe', missing: true, note: 'Moved to another disk', noteVisible: false },
  ],
  services: [
    service('s1', { name: 'Supabase', url: 'https://supabase.com/dashboard/project/abcd1234', type: 'database', mcpId: 'abcd1234', note: 'Database and auth' }),
    service('s2', { name: 'Figma', url: 'https://www.figma.com/design/XyZ/Glisk', type: 'design', note: 'Screens and icons' }),
    service('s3', { name: 'Linear', url: 'https://linear.app/glisk', type: 'tracker', mcpId: 'GLI', environment: 'other' }),
    service('s4', { name: 'Old analytics', url: 'not a url at all', type: 'analytics', environment: 'staging' }),
  ],
  notes: [
    note('n1', doc('Release checklist', 'Bump the build number, then run eas submit for iOS.')),
    note('n2', doc('Private', 'Only for me: pricing ideas.'), false),
  ],
  agentDocs: [
    { file: 'CLAUDE.md', text: '# Glisk\n\nHabit tracker with a home screen widget. Expo + Supabase.\n\n## Commands\n\n```\nnpm run ios      # dev build on the simulator\nnpm test\n```\n\n## Rules\n\n- Habits live in **one store** (`src/store.ts`).\n- Never call Supabase from components: use `src/api/`.\n- See [Expo docs](https://docs.expo.dev) for widget setup.\n' },
    { file: 'AGENTS.md', text: 'Same rules as CLAUDE.md. Run `npm test` before every commit.\n' },
  ],
  git: {
    branch: 'feat/widget',
    changedFiles: 7,
    changes: [
      { path: 'app/widget/Streak.tsx', kind: 'modified', added: 42, removed: 8 },
      { path: 'app/widget/index.ts', kind: 'added', added: 88 },
      { path: 'lib/legacy-sync.ts', kind: 'deleted', removed: 120 },
      { path: 'docs/widget.md', kind: 'untracked' },
      { path: 'app/(tabs)/home.tsx', kind: 'conflict', added: 4, removed: 1 },
      { path: 'app/(tabs)/settings.tsx', kind: 'modified', added: 15, removed: 3 },
      { path: 'assets/widget.png', kind: 'modified' },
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

const MCP_NOT_CONNECTED: McpStatus = {
  desktop: 'not-connected',
  code: 'not-connected',
  snippet: JSON.stringify({ mcpServers: { projectory: { command: 'Projectory.exe', args: ['server.cjs'] } } }, null, 2),
  codeCommand: 'claude mcp add projectory -s user -- "Projectory.exe" server.cjs',
};

// A small "app icon" so the project icon is drawn as an image, not only as a letter.
const ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#ff7a45"/><circle cx="64" cy="64" r="34" fill="none" stroke="#fff" stroke-width="14"/></svg>',
)}`;

type Emit = <E extends ApiEventName>(event: E, payload: ApiEvents[E]) => void;
type Scenario = Partial<Api>;

const onboarding: Scenario = { getSettings: async () => ({ ...DEFAULT_SETTINGS }) };

// prettier-ignore
const SCENARIOS: Record<string, Scenario> = {
  'app-loading': { getSettings: never },
  'app-crashed': { listProjects: async () => [{ ...PROJECTS[0], stack: null as never }] },

  'onboarding-folders': { ...onboarding, suggestRoots: async () => [ROOT, 'D:\\Work'] },
  'onboarding-folders-none': { ...onboarding, suggestRoots: async () => [] },
  'onboarding-scanning': {
    ...onboarding,
    // Stream a few found projects, then keep "scanning" forever.
    startScan: () => {
      setTimeout(() => emit('scan:progress', { currentDir: `${ROOT}\\Personal\\glisk\\node_modules`, dirsVisited: 120, found: CANDIDATES.slice(0, 4), done: false }), 50);
      return never();
    },
  },
  'onboarding-results': onboarding,
  'onboarding-results-none': { ...onboarding, startScan: async () => [] },
  'onboarding-mcp': { ...onboarding, suggestRoots: async () => [] },

  'list-loading': { listProjects: never },
  'list-empty': { listProjects: async () => [] },
  list: {},
  'list-rows': { getSettings: async () => ({ ...ONBOARDED, view: 'list' }) },
  'list-by-status': { getSettings: async () => ({ ...ONBOARDED, groupBy: 'status' }) },
  'list-crash-dialog': {
    getPendingCrash: async () => ({ id: 'c1', createdAt: ago(1), text: "TypeError: Cannot read properties of undefined (reading 'label')\n    at ProjectRow (renderer.js:1:2345)\n    at renderWithHooks …" }),
  },

  'card-loading': { getProject: never },
  'card-not-found': { getProject: async () => null },
  'card-full': {},
  'card-empty': {
    getProject: async () => detail(summary({ id: 'ledger', name: 'Ledger', stack: stack('Next.js 16', ['TypeScript']), activity: { lastActivity: ago(2), hasGit: false, branch: null, changedFiles: 0 } })),
  },
  'card-no-folder': { getProject: async () => detail(byId('idea-voice')) },
  'card-folder-missing': { getProject: async () => detail(byId('crm')) },
  'card-git-unreadable': {
    getProject: async () => detail(byId('ledger'), { activity: { lastActivity: ago(2), hasGit: true, branch: null, changedFiles: 0 } }),
  },
  'card-no-commits': {
    getProject: async () => detail(byId('ledger'), { git: { ...FULL_CARD.git!, branch: 'main', changedFiles: 0, changes: [], ahead: null, commits: [], branches: ['main'] } }),
  },

  settings: { getMcpStatus: async () => ({ ...MCP_NOT_CONNECTED, code: 'connected', desktop: 'outdated' }) },
  'settings-empty': {
    listRoots: async () => [],
    getMcpStatus: async () => ({ ...MCP_NOT_CONNECTED, desktop: 'not-installed' }),
  },
};

// prettier-ignore
const BASE: Api = {
  getAppInfo: async () => ({ version: '0.1.0', platform: 'win32', dbPath: 'C:\\Users\\me\\AppData\\Roaming\\Projectory\\projects.db', dataDir: '' }),
  listRoots: async () => [{ id: 'r1', path: ROOT, createdAt: ago(100), updatedAt: ago(100) }],
  addRoots: async (paths) => paths.map((p, i) => ({ id: `r${i}`, path: p, createdAt: ago(0), updatedAt: ago(0) })),
  removeRoot: async () => [],
  pickFolders: async () => [],
  suggestRoots: async () => [ROOT],
  startScan: async () => CANDIDATES,
  cancelScan: async () => {},
  importProjects: async () => {},
  rescanRoots: async () => 0,
  listProjects: async () => PROJECTS,
  refreshActivity: async () => {},
  getProject: async () => FULL_CARD,
  createProject: async ({ name }) => detail(summary({ id: 'new', name })).record,
  updateProject: async () => {},
  deleteProject: async () => {},
  relinkProject: async () => false,
  unlinkProject: async () => {},
  getProjectIcon: async (id) => (id === 'glisk' ? ICON : null),
  chooseProjectIcon: async () => false,
  resetProjectIcon: async () => {},
  getCommits: async () => COMMITS,
  addLink: async (projectId, input) => ({ ...input, id: 'lx', projectId, position: 9, createdAt: ago(0), updatedAt: ago(0) }),
  updateLink: async () => {},
  deleteLink: async () => {},
  addTool: async () => {},
  saveTool: async () => {},
  deleteTool: async () => {},
  deleteDetectedTool: async () => {},
  restoreDetectedTool: async () => {},
  getDeletedTools: async () => [{ key: 'unity', name: 'Unity', type: 'engine', target: `${ROOT}\\Personal\\glisk` }],
  openTool: async () => ({ ok: true }),
  getToolIcon: async () => null,
  pickFolder: async () => null,
  addNote: async (projectId, body, visible) => ({ ...note('nx', body, visible), projectId }),
  updateNote: async () => {},
  setNoteVisible: async () => {},
  deleteNote: async () => {},
  addService: async (projectId, input) => ({ ...input, id: 'sx', projectId, position: 9, createdAt: ago(0), updatedAt: ago(0) }),
  updateService: async () => {},
  deleteService: async () => {},
  getOpenTargets: async () => [
    { id: 'vscode', label: 'VS Code', icon: null },
    { id: 'cursor', label: 'Cursor', icon: null },
  ],
  openProject: async () => ({ ok: true }),
  openAgentDoc: async () => ({ ok: true }),
  revealFolder: async () => {},
  openUrl: async () => {},
  openDataFolder: async () => {},
  getLinkPreview: async () => null,
  getSettings: async () => ONBOARDED,
  updateSettings: async (patch) => ({ ...ONBOARDED, ...patch }),
  getMcpStatus: async () => MCP_NOT_CONNECTED,
  connectMcp: async () => ({ ok: true }),
  reportRendererError: async () => {},
  getPendingCrash: async () => null,
  resolveCrash: async () => {},
};

const listeners = new Map<string, Set<(p: unknown) => void>>();
const emit: Emit = (event, payload) => listeners.get(event)?.forEach((l) => l(payload));

const name = new URLSearchParams(location.search).get('scenario') ?? 'list';
const scenario = SCENARIOS[name];
if (!scenario) throw new Error(`Unknown scenario "${name}". Known: ${Object.keys(SCENARIOS).join(', ')}`);

const bridge: Bridge = {
  api: { ...BASE, ...scenario },
  platform: 'win32',
  on(event, listener) {
    const set = listeners.get(event) ?? new Set();
    set.add(listener as (p: unknown) => void);
    listeners.set(event, set);
    return () => set.delete(listener as (p: unknown) => void);
  },
};
window.bridge = bridge;
