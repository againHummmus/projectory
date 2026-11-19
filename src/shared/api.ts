// The contract between renderer and main. Preload exposes exactly these methods as window.api.
import type {
  ActionResult,
  AppInfo,
  CrashReport,
  Decision,
  DecisionInput,
  LinkPreview,
  McpStatus,
  McpTarget,
  ProjectActivity,
  ProjectDetail,
  ProjectPatch,
  ProjectRecord,
  ProjectSummary,
  Root,
  ScanCandidate,
  ScanProgress,
  Service,
  ServiceInput,
  Settings,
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

  // Services
  addService(projectId: string, input: ServiceInput): Promise<Service>;
  updateService(id: string, patch: Partial<ServiceInput>): Promise<void>;
  deleteService(id: string): Promise<void>;

  // Decisions
  addDecision(projectId: string, input: DecisionInput): Promise<Decision>;
  updateDecision(id: string, patch: Partial<DecisionInput>): Promise<void>;
  deleteDecision(id: string): Promise<void>;

  // Actions
  openInEditor(id: string): Promise<ActionResult>;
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
  'addService',
  'updateService',
  'deleteService',
  'addDecision',
  'updateDecision',
  'deleteDecision',
  'openInEditor',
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
