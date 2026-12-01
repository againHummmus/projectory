// Types shared by core (Node), main, preload and renderer. No Node imports here.

export const STATUSES = ['active', 'idea', 'paused', 'shipped', 'abandoned'] as const;
export type ProjectStatus = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<ProjectStatus, string> = {
  idea: 'Idea',
  active: 'Active',
  paused: 'Paused',
  shipped: 'Shipped',
  abandoned: 'Abandoned',
};

/** Group titles in the list (plural). */
export const STATUS_GROUP_LABELS: Record<ProjectStatus, string> = {
  active: 'Active',
  idea: 'Ideas',
  paused: 'Paused',
  shipped: 'Shipped',
  abandoned: 'Abandoned',
};

/** What is stored in SQLite. Everything computable from disk is NOT stored. */
export interface ProjectRecord {
  id: string;
  path: string | null;
  /** Manual override; null means "take from package.json / folder name". */
  name: string | null;
  /** Manual override; null means "take from package.json / README". */
  description: string | null;
  status: ProjectStatus;
  nextStep: string;
  /** Production site. Everything else (design, database, tracker…) is a service. */
  prodUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectPatch {
  name?: string | null;
  description?: string | null;
  status?: ProjectStatus;
  nextStep?: string;
  prodUrl?: string;
}

export interface Service {
  id: string;
  projectId: string;
  name: string;
  url: string;
  mcpId: string;
  purpose: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export type ServiceInput = Pick<Service, 'name' | 'url' | 'mcpId' | 'purpose'>;

export interface Decision {
  id: string;
  projectId: string;
  decision: string;
  why: string;
  rejected: string;
  /** YYYY-MM-DD */
  decidedAt: string;
  createdAt: string;
  updatedAt: string;
}

export type DecisionInput = Pick<Decision, 'decision' | 'why' | 'rejected' | 'decidedAt'>;

export interface Root {
  id: string;
  path: string;
  createdAt: string;
  updatedAt: string;
}

export interface StackInfo {
  /** Detector id, e.g. "node", "expo", "flutter", "unity". */
  id: string;
  /** Main label, e.g. "Next.js 15". */
  label: string;
  /** Notable extras: "TypeScript", "Tailwind", "Supabase"… */
  details: string[];
}

export interface GitCommit {
  hash: string;
  subject: string;
  date: string;
  author: string;
}

export type GitChangeKind = 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflict';

export interface GitChange {
  path: string;
  kind: GitChangeKind;
}

export interface GitInfo {
  branch: string | null;
  changedFiles: number;
  /** Uncommitted files, capped (see changedFiles for the full count). */
  changes: GitChange[];
  /** Commits not pushed to the upstream branch; null when there is no upstream. */
  ahead: number | null;
  commits: GitCommit[];
  remoteUrl: string | null;
  webUrl: string | null;
}

/** ok: folder exists; missing: path stored but folder is gone; none: project has no folder (an idea). */
export type FolderState = 'ok' | 'missing' | 'none';

/** Live, computed from disk/git, never stored. */
export interface ProjectActivity {
  lastActivity: string | null;
  hasGit: boolean;
  branch: string | null;
  changedFiles: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  nextStep: string;
  path: string | null;
  /** Folder the project sits in, relative to its scan root ("Personal", "Work / clients"); null for ideas. */
  folderGroup: string | null;
  folderState: FolderState;
  stack: StackInfo[];
  activity: ProjectActivity | null;
  serviceCount: number;
  decisionCount: number;
  /** Lowercased text of services/decisions/prod link for the list filter. */
  keywords: string;
  updatedAt: string;
}

export interface ProjectDetail extends ProjectSummary {
  record: ProjectRecord;
  services: Service[];
  decisions: Decision[];
  /** null when there is no folder or no git repository. */
  git: GitInfo | null;
}

export type EditorId = 'vscode' | 'cursor' | 'windsurf' | 'custom';

export const EDITOR_LABELS: Record<EditorId, string> = {
  vscode: 'VS Code',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
  custom: 'Custom command',
};

export type ThemeSetting = 'system' | 'light' | 'dark';

export interface Settings {
  editor: EditorId;
  /** Used when editor === 'custom'. {path} is replaced with the project folder. */
  customEditorCommand: string;
  theme: ThemeSetting;
  /** null: not asked yet. */
  crashReports: boolean | null;
  onboarded: boolean;
  /** Load title/icon/preview image of service links from the sites themselves. */
  linkPreviews: boolean;
  /** How the project list is grouped. */
  groupBy: 'folder' | 'status';
}

export const DEFAULT_SETTINGS: Settings = {
  editor: 'vscode',
  customEditorCommand: '',
  theme: 'system',
  crashReports: null,
  onboarded: false,
  linkPreviews: true,
  groupBy: 'folder',
};

/** Title, icon and image of a web page, read from its HTML meta / Open Graph tags. Never stored in the DB. */
export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  siteName: string;
  /** data: URL */
  icon: string | null;
  /** data: URL */
  image: string | null;
}

export interface ScanCandidate {
  path: string;
  name: string;
  description: string;
  stack: StackInfo[];
  /** Already in the project list. */
  known: boolean;
}

export interface ScanProgress {
  currentDir: string;
  dirsVisited: number;
  found: ScanCandidate[];
  done: boolean;
}

export interface AppInfo {
  version: string;
  platform: string;
  dbPath: string;
  dataDir: string;
}

export type McpTarget = 'desktop' | 'code';
export type McpConnectionState = 'connected' | 'outdated' | 'not-connected' | 'not-installed';

export interface McpStatus {
  desktop: McpConnectionState;
  code: McpConnectionState;
  /** JSON to paste into any MCP client config. */
  snippet: string;
  /** Shell command for Claude Code. */
  codeCommand: string;
}

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

export interface CrashReport {
  id: string;
  createdAt: string;
  text: string;
}

/** Name of our server in Claude's MCP config. */
export const MCP_SERVER_NAME = 'projectory';

/** The app was called "Project Organizer" before. Connect replaces this entry with the one above. */
export const LEGACY_MCP_SERVER_NAME = 'project-organizer';
