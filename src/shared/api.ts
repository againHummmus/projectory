// The contract between renderer and main. Preload exposes exactly these methods as window.api.
import type {
  ActionResult,
  AppInfo,
  CrashReport,
  GitCommit,
  LinkPreview,
  McpStatus,
  McpTarget,
  Note,
  OpenAppId,
  OpenTarget,
  ProjectActivity,
  ProjectDetail,
  ProjectLink,
  ProjectLinkInput,
  ProjectPatch,
  ProjectRecord,
  ProjectSummary,
  Root,
  ScanCandidate,
  ScanProgress,
  Service,
  ServiceInput,
  Settings,
  DetectedTool,
  ToolInput,
} from './types';

export interface Api {
  getAppInfo(): Promise<AppInfo>;

  // Folders to scan
  listRoots(): Promise<Root[]>;
  addRoots(paths: string[]): Promise<Root[]>;
  removeRoot(id: string): Promise<Root[]>;
  pickFolders(): Promise<string[]>;
  suggestRoots(): Promise<string[]>;

  // Scanning
  startScan(paths: string[]): Promise<ScanCandidate[]>;
  cancelScan(): Promise<void>;
  /** Adds selected candidates; rejected paths are remembered and not re-added by background rescans. */
  importProjects(selected: string[], rejected: string[]): Promise<void>;
  /** Rescans saved roots and adds new projects. Returns how many were added. */
  rescanRoots(): Promise<number>;

  // Projects
  listProjects(): Promise<ProjectSummary[]>;
  /** Recomputes git/activity in the background; results arrive via the "activity" event. */
  refreshActivity(): Promise<void>;
  getProject(id: string): Promise<ProjectDetail | null>;
  createProject(input: { name: string }): Promise<ProjectRecord>;
  updateProject(id: string, patch: ProjectPatch): Promise<void>;
  deleteProject(id: string): Promise<void>;
  /** Opens a folder picker and attaches the folder to the project. */
  relinkProject(id: string): Promise<boolean>;
  unlinkProject(id: string): Promise<void>;
  /** The project's first icon of at least `minSize` real pixels as a data URL, or null. */
  getProjectIcon(id: string, minSize: number): Promise<string | null>;
  /** Asks for an image and keeps a copy of it as the project's icon. False when the dialog was cancelled. */
  chooseProjectIcon(id: string): Promise<boolean>;
  /** Goes back to the icon found in the project folder (or the letter). */
  resetProjectIcon(id: string): Promise<void>;
  /** Commits of one local branch. */
  getCommits(id: string, branch: string, count: number): Promise<GitCommit[]>;

  // Links
  addLink(projectId: string, input: ProjectLinkInput): Promise<ProjectLink>;
  updateLink(id: string, patch: Partial<ProjectLinkInput>): Promise<void>;
  deleteLink(id: string): Promise<void>;

  // Local tools. `toolId` is ProjectTool.id, so it can be a detected tool; saving one stores the user's copy.
  addTool(projectId: string, input: ToolInput): Promise<void>;
  saveTool(projectId: string, toolId: string, input: ToolInput): Promise<void>;
  /** Deletes what is stored: a tool typed by hand, or the user's changes to a detected one. */
  deleteTool(id: string): Promise<void>;
  /** Detected tools are found again on every read, so deleting one hides it until it is restored. */
  deleteDetectedTool(projectId: string, key: string): Promise<void>;
  restoreDetectedTool(projectId: string, key: string): Promise<void>;
  /** Deleted detected tools that can be restored. */
  getDeletedTools(projectId: string): Promise<DetectedTool[]>;
  openTool(projectId: string, toolId: string): Promise<ActionResult>;
  /** The program's own icon as a data URL; null when the program is unknown. */
  getToolIcon(projectId: string, toolId: string): Promise<string | null>;
  /** Opens a folder picker; null when cancelled. */
  pickFolder(): Promise<string | null>;

  // Notes
  addNote(projectId: string, body: string, visible: boolean): Promise<Note>;
  updateNote(id: string, body: string): Promise<void>;
  /** Shows the note to Claude or hides it. */
  setNoteVisible(id: string, visible: boolean): Promise<void>;
  deleteNote(id: string): Promise<void>;

  // Services
  addService(projectId: string, input: ServiceInput): Promise<Service>;
  updateService(id: string, patch: Partial<ServiceInput>): Promise<void>;
  deleteService(id: string): Promise<void>;

  // Actions
  /** Apps found on this computer that can open the project. */
  getOpenTargets(id: string): Promise<OpenTarget[]>;
  /** Opens the project folder in an app, or in the default editor. */
  openProject(id: string, app?: OpenAppId): Promise<ActionResult>;
  /** Opens CLAUDE.md / AGENTS.md (a path from ProjectDetail.agentDocs) in the default editor, with its project. */
  openAgentDoc(id: string, file: string): Promise<ActionResult>;
  revealFolder(id: string): Promise<void>;
  openUrl(url: string): Promise<void>;
  openDataFolder(): Promise<void>;
  /** Title / icon / OG image of a page; null when previews are off or the page has nothing useful. */
  getLinkPreview(url: string): Promise<LinkPreview | null>;

  // Settings
  getSettings(): Promise<Settings>;
  updateSettings(patch: Partial<Settings>): Promise<Settings>;

  // MCP
  getMcpStatus(): Promise<McpStatus>;
  connectMcp(target: McpTarget): Promise<ActionResult>;

  // Errors
  reportRendererError(message: string, stack: string): Promise<void>;
  getPendingCrash(): Promise<CrashReport | null>;
  resolveCrash(id: string, send: boolean): Promise<void>;
}

export const API_METHODS = [
  'getAppInfo',
  'listRoots',
  'addRoots',
  'removeRoot',
  'pickFolders',
  'suggestRoots',
  'startScan',
  'cancelScan',
  'importProjects',
  'rescanRoots',
  'listProjects',
  'refreshActivity',
  'getProject',
  'createProject',
  'updateProject',
  'deleteProject',
  'relinkProject',
  'unlinkProject',
  'getProjectIcon',
  'chooseProjectIcon',
  'resetProjectIcon',
  'getCommits',
  'addLink',
  'updateLink',
  'deleteLink',
  'addTool',
  'saveTool',
  'deleteTool',
  'deleteDetectedTool',
  'restoreDetectedTool',
  'getDeletedTools',
  'openTool',
  'getToolIcon',
  'pickFolder',
  'addNote',
  'updateNote',
  'setNoteVisible',
  'deleteNote',
  'addService',
  'updateService',
  'deleteService',
  'getOpenTargets',
  'openProject',
  'openAgentDoc',
  'revealFolder',
  'openUrl',
  'openDataFolder',
  'getLinkPreview',
  'getSettings',
  'updateSettings',
  'getMcpStatus',
  'connectMcp',
  'reportRendererError',
  'getPendingCrash',
  'resolveCrash',
] as const satisfies readonly (keyof Api)[];

// Compile-time check that API_METHODS lists every method.
type Missing = Exclude<keyof Api, (typeof API_METHODS)[number]>;
const _allListed: Missing extends never ? true : Missing = true;
void _allListed;

/** Events pushed from main to renderer. */
export interface ApiEvents {
  'scan:progress': ScanProgress;
  activity: Record<string, ProjectActivity>;
  'projects:changed': null;
}

export type ApiEventName = keyof ApiEvents;

export interface Bridge {
  api: Api;
  on<E extends ApiEventName>(event: E, listener: (payload: ApiEvents[E]) => void): () => void;
  platform: string;
}
