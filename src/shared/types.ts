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
  /** Typed by hand; shown together with the detected stack. */
  manualStack: string[];
  /** Keys of detected tools the user deleted: they are not shown, although they are still found on disk. */
  deletedTools: string[];
  /** Typed by hand; used only while there is no local git remote. */
  repoUrl: string;
  /** Off: Claude does not see the project at all (MCP lists, cards and search skip it). */
  mcpVisible: boolean;
  /** When the user picked their own icon; null means the icon is found in the folder. */
  customIconAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectPatch {
  name?: string | null;
  description?: string | null;
  status?: ProjectStatus;
  manualStack?: string[];
  repoUrl?: string;
  mcpVisible?: boolean;
}

export const ENVIRONMENTS = ['production', 'staging', 'other'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const ENVIRONMENT_LABELS: Record<Environment, string> = {
  production: 'Production',
  staging: 'Staging',
  other: 'Other',
};

/** Where the project itself runs (production, staging…). Design, database, tracker… are services. */
export interface ProjectLink {
  id: string;
  projectId: string;
  name: string;
  url: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export type ProjectLinkInput = Pick<ProjectLink, 'name' | 'url'>;

export const SERVICE_TYPES = {
  design: 'Design',
  database: 'Database',
  hosting: 'Hosting',
  tracker: 'Tracker',
  docs: 'Docs',
  repository: 'Repository',
  payments: 'Payments',
  analytics: 'Analytics',
  other: 'Other',
} as const;
export type ServiceType = keyof typeof SERVICE_TYPES;

export interface Service {
  id: string;
  projectId: string;
  name: string;
  url: string;
  type: ServiceType;
  environment: Environment;
  mcpId: string;
  /** What the service is for. */
  note: string;
  /** false: the note is for the user only and never leaves through MCP. */
  noteVisible: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export type ServiceInput = Pick<Service, 'name' | 'url' | 'type' | 'environment' | 'mcpId' | 'note' | 'noteVisible'>;

export const TOOL_TYPES = {
  editor: 'Editor',
  engine: 'Game engine',
  server: 'Dev server',
  app: 'App',
  other: 'Other',
} as const;
export type ToolType = keyof typeof TOOL_TYPES;

/** Local tool typed in by the user, or the user's edit of a detected one (then `detectedKey` is set). */
export interface Tool {
  id: string;
  projectId: string;
  name: string;
  type: ToolType;
  /** Folder or file path; an address like localhost:5173 for dev servers. */
  target: string;
  note: string;
  noteVisible: boolean;
  detectedKey: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export type ToolInput = Pick<Tool, 'name' | 'type' | 'target' | 'note' | 'noteVisible'>;

/** A tool found on disk. Never stored. */
export interface DetectedTool {
  key: string;
  name: string;
  type: ToolType;
  target: string;
}

/** What the card shows: stored tools and detected ones in a single list. */
export interface ProjectTool extends ToolInput {
  /** Stored tool id, or "detected:<key>" when nothing is stored yet. */
  id: string;
  detectedKey: string | null;
  stored: boolean;
  /** Target with the home folder shortened to ~. */
  displayTarget: string;
  missing: boolean;
}

/** Rich text note. The tab title is its first line, so it is not stored. */
export interface Note {
  id: string;
  projectId: string;
  /** Editor document as JSON (see shared/notes.ts). */
  body: string;
  /** false: the whole note is for the user only and never leaves through MCP. */
  visible: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface Root {
  id: string;
  path: string;
  createdAt: string;
  updatedAt: string;
}

/** Display order: what the project is and what it is built with first, how it is shipped and kept last. */
export const STACK_CATEGORIES = ['platform', 'library', 'data', 'design', 'infrastructure', 'tooling'] as const;
export type StackCategory = (typeof STACK_CATEGORIES)[number];

export interface StackInfo {
  /** Detector id, e.g. "node", "expo", "flutter", "unity". */
  id: string;
  /** Main label, e.g. "Next.js 15". */
  label: string;
  /** Notable extras: "TypeScript", "Tailwind", "Supabase"… */
  details: string[];
  category: StackCategory;
  /** Part of the project it was found in ("web", "apps/api"); absent for the project folder itself. */
  folder?: string;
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
  /** Lines added and removed since the last commit. Missing for binary and untracked files. */
  added?: number;
  removed?: number;
}

export interface GitInfo {
  branch: string | null;
  changedFiles: number;
  /** Uncommitted files, capped (see changedFiles for the full count). */
  changes: GitChange[];
  /** Commits not pushed to the upstream branch; null when there is no upstream. */
  ahead: number | null;
  commits: GitCommit[];
  /** The checked out branch has older commits than the ones in `commits`. */
  moreCommits: boolean;
  /** Local branches, most recently used first. */
  branches: string[];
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
  path: string | null;
  /** Folder the project sits in, relative to its scan root ("Personal", "Work / clients"); null for ideas. */
  folderGroup: string | null;
  folderState: FolderState;
  stack: StackInfo[];
  activity: ProjectActivity | null;
  /** Lowercased text of links, tools, services and notes for the list search. */
  keywords: string;
  /** When the user picked their own icon; null means the icon comes from the folder. */
  customIconAt: string | null;
  updatedAt: string;
}

/** An instruction file for AI agents in the project folder (CLAUDE.md, AGENTS.md), read live, never stored. */
export interface AgentDoc {
  /** Path inside the project folder, with forward slashes: "CLAUDE.md", ".claude/CLAUDE.md". */
  file: string;
  /** Markdown, as it is on disk. */
  text: string;
}

export interface ProjectDetail extends ProjectSummary {
  record: ProjectRecord;
  links: ProjectLink[];
  tools: ProjectTool[];
  services: Service[];
  notes: Note[];
  /** Empty when there is no folder or no such file. */
  agentDocs: AgentDoc[];
  /** null when there is no folder or no git repository. */
  git: GitInfo | null;
}

export type EditorId = 'vscode' | 'vscodium' | 'cursor' | 'windsurf' | 'custom';

export const EDITOR_LABELS: Record<EditorId, string> = {
  vscode: 'VS Code',
  vscodium: 'VSCodium',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
  custom: 'Custom command',
};

/** An app a project folder can be opened in. */
export type OpenAppId = EditorId | 'unity';

export interface OpenTarget {
  id: OpenAppId;
  label: string;
  /** The program's own icon as a data URL. */
  icon: string | null;
}

export type ThemeSetting = 'system' | 'light' | 'dark';

export interface Settings {
  /** Default editor (Ctrl+O): the one picked last in "Open in…". Not shown in Settings. */
  editor: EditorId;
  /** Saved by older versions, can no longer be edited. Used when editor === 'custom'. {path} is replaced with the project folder. */
  customEditorCommand: string;
  theme: ThemeSetting;
  /** null: not asked yet. */
  crashReports: boolean | null;
  onboarded: boolean;
  /** Load title/icon/preview image of service links from the sites themselves. */
  linkPreviews: boolean;
  /** How the project list is grouped. */
  groupBy: 'folder' | 'status';
  /** Folder cards or rows. */
  view: 'grid' | 'list';
}

export const DEFAULT_SETTINGS: Settings = {
  editor: 'vscode',
  customEditorCommand: '',
  theme: 'system',
  crashReports: null,
  onboarded: false,
  linkPreviews: true,
  groupBy: 'folder',
  view: 'grid',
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
