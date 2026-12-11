// Main-process implementation of the Api contract (src/shared/api.ts).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BrowserWindow, dialog, nativeImage, nativeTheme, shell } from 'electron';
import { getActivity, mapLimit } from '../core/activity';
import { AGENT_DOC_FILES } from '../core/agent-docs';
import { createProjectFiles, detectStack } from '../core/detectors';
import { getCommits } from '../core/git';
import { findProjectIcon, ICON_MIME } from '../core/icon';
import { readIdentity } from '../core/identity';
import { enlargedBy, icoSize } from '../core/image';
import { defaultDataDir, pathKey } from '../core/paths';
import { ProjectReader, type StackProvider } from '../core/reader';
import { scanForProjects } from '../core/scanner';
import type { Store } from '../core/store';
import type { Api, ApiEventName, ApiEvents } from '../shared/api';
import { normalizeUrl } from '../shared/text';
import type { ActionResult, ProjectActivity, ScanCandidate, StackInfo } from '../shared/types';
import { appIcon } from './app-icon';
import { pendingCrash, resolveCrash, writeCrash } from './crash';
import { findOpenTargets, openInApp, openInEditor, openTool, toolProgram } from './editor';
import { createLinkPreviews } from './link-preview';
import { connectMcp, getMcpStatus } from './mcp-connect';

const ACTIVITY_TTL_MS = 30_000;
const STACK_TTL_MS = 30_000;
const EXTERNAL_CHANGES_MS = 1500;
/** Largest place an icon is shown at is 160 px; twice that for high-DPI screens. */
const ICON_SIZE = 320;

/** Longer side in pixels that carry detail: a 20 px drawing saved as 180×180 is still 20 px. */
function realSize(file: string): number {
  if (path.extname(file).toLowerCase() === '.svg') return Infinity;
  const data = fs.readFileSync(file);
  // By content: some favicon.ico files are really PNGs.
  const image = nativeImage.createFromBuffer(data);
  if (image.isEmpty()) return icoSize(data);
  const { width, height } = image.getSize();
  return Math.max(width, height) / enlargedBy(image.toBitmap(), width, height);
}

function readIcon(dir: string, minSize: number): string | null {
  const file = findProjectIcon(createProjectFiles(dir), (f) => realSize(f) >= minSize);
  if (!file) return null;
  const ext = path.extname(file).toLowerCase();
  const data = fs.readFileSync(file);
  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg') {
    const image = nativeImage.createFromBuffer(data);
    const { width, height } = image.getSize();
    const size = Math.max(ICON_SIZE, minSize);
    if (Math.max(width, height) > size)
      return image.resize(width >= height ? { width: size } : { height: size }).toDataURL();
  }
  return `data:${ICON_MIME[ext]};base64,${data.toString('base64')}`;
}

/** A picked icon is copied into the database: at most this big before it is shrunk. */
const MAX_ICON_BYTES = 4 * 1024 * 1024;
const PICKABLE_ICONS = ['png', 'jpg', 'jpeg', 'webp', 'svg', 'ico'];

/** The image the user picked, ready to store: PNG and JPEG are shrunk to ICON_SIZE, other formats are kept as is. */
function iconFromFile(file: string): { mime: string; data: Uint8Array } {
  const ext = path.extname(file).toLowerCase();
  const mime = ICON_MIME[ext];
  if (!mime) throw new Error('Choose a PNG, JPEG, WebP, SVG or ICO image');
  if (fs.statSync(file).size > MAX_ICON_BYTES) throw new Error('The image is larger than 4 MB');
  const data = fs.readFileSync(file);
  if (ext !== '.png' && ext !== '.jpg' && ext !== '.jpeg') return { mime, data };
  const image = nativeImage.createFromBuffer(data);
  if (image.isEmpty()) throw new Error('Could not read the image');
  const { width, height } = image.getSize();
  if (Math.max(width, height) <= ICON_SIZE) return { mime, data };
  const resized = image.resize(width >= height ? { width: ICON_SIZE } : { height: ICON_SIZE });
  return { mime: 'image/png', data: resized.toPNG() };
}

export interface MainContext {
  store: Store;
  dbPath: string;
  getWindow: () => BrowserWindow | null;
  version: string;
}

export function createApi(ctx: MainContext): Api {
  const { store } = ctx;

  // Live activity cache: computed from git/disk, kept in memory only.
  const activity = new Map<string, { value: ProjectActivity; at: number }>();
  const cachedActivity: (dir: string) => Promise<ProjectActivity> = async (dir) => {
    const key = pathKey(dir);
    const hit = activity.get(key);
    if (hit && Date.now() - hit.at < ACTIVITY_TTL_MS) return hit.value;
    const value = await getActivity(dir);
    activity.set(key, { value, at: Date.now() });
    return value;
  };

  // Detection walks the whole project folder, while the list is rebuilt after every edit (a saved note, for example).
  const stacks = new Map<string, { value: StackInfo[]; at: number }>();
  const cachedStack: StackProvider = (files) => {
    const key = pathKey(files.dir);
    const hit = stacks.get(key);
    if (hit && Date.now() - hit.at < STACK_TTL_MS) return hit.value;
    const value = detectStack(files);
    stacks.set(key, { value, at: Date.now() });
    return value;
  };
  const reader = new ProjectReader(store, cachedActivity, 'user', cachedStack);
  const linkPreview = createLinkPreviews(path.join(path.dirname(ctx.dbPath), 'link-previews.json'));

  const emit = <E extends ApiEventName>(event: E, payload: ApiEvents[E]) => {
    const win = ctx.getWindow();
    if (win && !win.isDestroyed()) win.webContents.send(`event:${event}`, payload);
  };
  const changed = () => emit('projects:changed', null);

  // Claude writes notes, links and tools through MCP from its own process: the window follows within a moment.
  let dataVersion = store.dataVersion();
  setInterval(() => {
    try {
      const v = store.dataVersion();
      if (v !== dataVersion) {
        dataVersion = v;
        changed();
      }
    } catch {
      // the database is closing with the app
    }
  }, EXTERNAL_CHANGES_MS).unref();

  const activityByProjectId = (): Record<string, ProjectActivity> => {
    const out: Record<string, ProjectActivity> = {};
    for (const p of store.listProjects()) {
      const hit = p.path ? activity.get(pathKey(p.path)) : undefined;
      if (hit) out[p.id] = hit.value;
    }
    return out;
  };

  const candidate = (dir: string): ScanCandidate => {
    const files = createProjectFiles(dir);
    const id = readIdentity(files);
    return {
      path: dir,
      name: id.name,
      description: id.description,
      stack: detectStack(files),
      known: !!store.findProjectByPath(dir),
    };
  };

  let scanAbort: AbortController | null = null;

  const runScan = async (
    roots: string[],
    onProgress?: (dir: string, visited: number, found: ScanCandidate[]) => void,
  ) => {
    scanAbort?.abort();
    const ctrl = new AbortController();
    scanAbort = ctrl;
    const found: ScanCandidate[] = [];
    let visited = 0;
    let current = '';
    for await (const dir of scanForProjects(roots, {
      signal: ctrl.signal,
      onDir: (d) => {
        visited++;
        current = d;
      },
    })) {
      const c = candidate(dir);
      found.push(c);
      onProgress?.(current, visited, [c]);
    }
    onProgress?.(current, visited, []);
    if (scanAbort === ctrl) scanAbort = null;
    return found;
  };

  const requireProject = (id: string) => {
    const p = store.getProject(id);
    if (!p) throw new Error('Project not found');
    return p;
  };

  const pickFolder = async (): Promise<string | null> => {
    const win = ctx.getWindow();
    const opts: Electron.OpenDialogOptions = { properties: ['openDirectory'], title: 'Project folder' };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return res.canceled ? null : (res.filePaths[0] ?? null);
  };

  const requireFolder = (id: string): { dir: string } | { error: ActionResult } => {
    const p = requireProject(id);
    if (!p.path) return { error: { ok: false, error: 'The project has no folder' } };
    if (!fs.existsSync(p.path)) return { error: { ok: false, error: 'Project folder not found' } };
    return { dir: p.path };
  };

  return {
    async getAppInfo() {
      return { version: ctx.version, platform: process.platform, dbPath: ctx.dbPath, dataDir: defaultDataDir() };
    },

    // ----- roots -----
    async listRoots() {
      return store.listRoots();
    },
    async addRoots(paths) {
      for (const p of paths) store.addRoot(p);
      return store.listRoots();
    },
    async removeRoot(id) {
      store.removeRoot(id);
      return store.listRoots();
    },
    async pickFolders() {
      const win = ctx.getWindow();
      const opts: Electron.OpenDialogOptions = {
        properties: ['openDirectory', 'multiSelections'],
        title: 'Project folders',
      };
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      return res.canceled ? [] : res.filePaths;
    },
    async suggestRoots() {
      const home = os.homedir();
      const candidates = [
        path.join(home, 'Projects'),
        path.join(home, 'projects'),
        path.join(home, 'Developer'),
        path.join(home, 'dev'),
        path.join(home, 'code'),
        path.join(home, 'src'),
        path.join(home, 'repos'),
        path.join(home, 'Documents', 'GitHub'),
        path.join(home, 'Documents', 'Projects'),
        path.join(home, 'source', 'repos'),
        ...(process.platform === 'win32' ? ['C:\\Projects', 'C:\\dev', 'C:\\code', 'D:\\Projects'] : []),
      ];
      const seen = new Set<string>();
      return candidates.filter((c) => {
        const key = pathKey(c);
        if (seen.has(key)) return false;
        seen.add(key);
        try {
          return fs.statSync(c).isDirectory();
        } catch {
          return false;
        }
      });
    },

    // ----- scanning -----
    async startScan(paths) {
      let lastSent = 0;
      let pending: ScanCandidate[] = [];
      return runScan(paths, (dir, visited, found) => {
        pending.push(...found);
        const now = Date.now();
        if (found.length || now - lastSent > 60) {
          emit('scan:progress', { currentDir: dir, dirsVisited: visited, found: pending, done: false });
          pending = [];
          lastSent = now;
        }
      }).finally(() => emit('scan:progress', { currentDir: '', dirsVisited: 0, found: pending, done: true }));
    },
    async cancelScan() {
      scanAbort?.abort();
    },
    async importProjects(selected, rejected) {
      for (const p of selected) {
        store.unignorePath(p);
        if (!store.findProjectByPath(p)) store.createProject({ path: p });
      }
      for (const p of rejected) if (!store.findProjectByPath(p)) store.ignorePath(p);
      changed();
    },
    async rescanRoots() {
      const roots = store
        .listRoots()
        .map((r) => r.path)
        .filter((p) => fs.existsSync(p));
      if (!roots.length) return 0;
      const ignored = store.ignoredKeys();
      let added = 0;
      for (const c of await runScan(roots)) {
        if (!c.known && !ignored.has(pathKey(c.path))) {
          store.createProject({ path: c.path });
          added++;
        }
      }
      if (added) changed();
      return added;
    },

    // ----- projects -----
    async listProjects() {
      return reader.listSummaries(activityByProjectId());
    },
    async refreshActivity() {
      const projects = store.listProjects().filter((p) => p.path && fs.existsSync(p.path));
      let batch: Record<string, ProjectActivity> = {};
      let lastFlush = Date.now();
      await mapLimit(projects, 8, async (p) => {
        activity.delete(pathKey(p.path!));
        // Await first: `batch[p.id] = await x` would capture the old batch object before a flush swaps it.
        const value = await cachedActivity(p.path!);
        batch[p.id] = value;
        if (Date.now() - lastFlush > 120) {
          emit('activity', batch);
          batch = {};
          lastFlush = Date.now();
        }
      });
      if (Object.keys(batch).length) emit('activity', batch);
    },
    async getProject(id) {
      return reader.getDetail(id);
    },
    async createProject({ name }) {
      const p = store.createProject({ name: name.trim() || 'New idea', status: 'idea' });
      changed();
      return p;
    },
    async updateProject(id, patch) {
      store.updateProject(id, patch);
      changed();
    },
    async deleteProject(id) {
      const p = store.getProject(id);
      if (p?.path) store.ignorePath(p.path); // don't bring it back on the next rescan
      store.deleteProject(id);
      changed();
    },
    async relinkProject(id) {
      requireProject(id);
      const dir = await pickFolder();
      if (!dir) return false;
      const other = store.findProjectByPath(dir);
      if (other && other.id !== id) throw new Error('This folder is already linked to another project');
      store.unignorePath(dir);
      store.setProjectPath(id, dir);
      changed();
      return true;
    },
    async unlinkProject(id) {
      const p = requireProject(id);
      if (p.path) store.ignorePath(p.path);
      store.setProjectPath(id, null);
      changed();
    },

    async getProjectIcon(id, minSize) {
      const own = store.getProjectIcon(id);
      if (own) return `data:${own.mime};base64,${Buffer.from(own.data).toString('base64')}`;
      const dir = store.getProject(id)?.path;
      try {
        return dir ? readIcon(dir, minSize) : null;
      } catch {
        return null; // an unreadable icon is the same as no icon
      }
    },
    async chooseProjectIcon(id) {
      requireProject(id);
      const win = ctx.getWindow();
      const opts: Electron.OpenDialogOptions = {
        properties: ['openFile'],
        title: 'Project icon',
        filters: [{ name: 'Images', extensions: PICKABLE_ICONS }],
      };
      const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      const file = res.canceled ? null : res.filePaths[0];
      if (!file) return false;
      const icon = iconFromFile(file);
      store.setProjectIcon(id, icon.mime, icon.data);
      changed();
      return true;
    },
    async resetProjectIcon(id) {
      store.clearProjectIcon(id);
      changed();
    },
    async getCommits(id, branch, count) {
      const dir = requireProject(id).path;
      return dir ? getCommits(dir, Math.min(count, 200), branch) : [];
    },

    // ----- links, tools, notes, services -----
    async addLink(projectId, input) {
      requireProject(projectId);
      const l = store.addLink(projectId, input);
      changed();
      return l;
    },
    async updateLink(id, patch) {
      store.updateLink(id, patch);
      changed();
    },
    async deleteLink(id) {
      store.deleteLink(id);
      changed();
    },
    async addTool(projectId, input) {
      requireProject(projectId);
      store.addTool(projectId, input);
      changed();
    },
    async saveTool(projectId, toolId, input) {
      const tool = reader.getTools(projectId).find((t) => t.id === toolId);
      if (!tool) throw new Error('Tool not found');
      if (tool.stored) store.updateTool(tool.id, input);
      else store.addTool(projectId, input, tool.detectedKey);
      changed();
    },
    async deleteTool(id) {
      store.deleteTool(id);
      changed();
    },
    async deleteDetectedTool(projectId, key) {
      requireProject(projectId);
      store.deleteDetectedTool(projectId, key);
      changed();
    },
    async restoreDetectedTool(projectId, key) {
      requireProject(projectId);
      store.restoreDetectedTool(projectId, key);
      changed();
    },
    async getDeletedTools(projectId) {
      return reader.getDeletedTools(projectId);
    },
    async openTool(projectId, toolId) {
      const tool = reader.getTools(projectId).find((t) => t.id === toolId);
      if (!tool) return { ok: false, error: 'Tool not found' };
      return openTool(tool, store.getSettings());
    },
    async getToolIcon(projectId, toolId) {
      const tool = reader.getTools(projectId).find((t) => t.id === toolId);
      return tool ? appIcon(toolProgram(tool, store.getSettings())) : null;
    },
    pickFolder,
    async addNote(projectId, body, visible) {
      requireProject(projectId);
      const n = store.addNote(projectId, body, visible);
      changed();
      return n;
    },
    async updateNote(id, body) {
      store.updateNote(id, body);
      changed();
    },
    async setNoteVisible(id, visible) {
      store.setNoteVisible(id, visible);
      changed();
    },
    async deleteNote(id) {
      store.deleteNote(id);
      changed();
    },
    async addService(projectId, input) {
      requireProject(projectId);
      const s = store.addService(projectId, input);
      changed();
      return s;
    },
    async updateService(id, patch) {
      store.updateService(id, patch);
      changed();
    },
    async deleteService(id) {
      store.deleteService(id);
      changed();
    },

    // ----- actions -----
    async getOpenTargets(id) {
      const p = requireProject(id);
      const targets = findOpenTargets(p.path, store.getSettings());
      return Promise.all(targets.map(async ({ program, ...t }) => ({ ...t, icon: await appIcon(program) })));
    },
    async openProject(id, app) {
      const folder = requireFolder(id);
      if ('error' in folder) return folder.error;
      const settings = store.getSettings();
      if (!app) return openInEditor(folder.dir, settings);
      const res = await openInApp(app, folder.dir, settings);
      // The editor picked last is the default one. Unity opens only its own projects, so it cannot be.
      if (res.ok && app !== 'unity' && app !== settings.editor) {
        store.updateSettings({ editor: app });
        changed();
      }
      return res;
    },
    async openAgentDoc(id, file) {
      // Only the files the card shows: the window never names an arbitrary path to open.
      if (!(AGENT_DOC_FILES as readonly string[]).includes(file)) return { ok: false, error: 'Unknown file' };
      const folder = requireFolder(id);
      if ('error' in folder) return folder.error;
      const target = path.join(folder.dir, ...file.split('/'));
      if (!fs.existsSync(target)) return { ok: false, error: `${file} is no longer in the project folder` };
      return openInEditor(folder.dir, store.getSettings(), target);
    },
    async revealFolder(id) {
      const p = requireProject(id);
      if (p.path) await shell.openPath(p.path);
    },
    async openUrl(url) {
      const safe = normalizeUrl(url);
      if (safe) await shell.openExternal(safe);
    },
    async openDataFolder() {
      await shell.openPath(defaultDataDir());
    },
    async getLinkPreview(url) {
      if (!store.getSettings().linkPreviews) return null;
      return linkPreview(url);
    },

    // ----- settings -----
    async getSettings() {
      return store.getSettings();
    },
    async updateSettings(patch) {
      const s = store.updateSettings(patch);
      if (patch.theme) nativeTheme.themeSource = patch.theme;
      return s;
    },

    // ----- MCP -----
    async getMcpStatus() {
      return getMcpStatus(ctx.dbPath);
    },
    async connectMcp(target) {
      return connectMcp(target, ctx.dbPath);
    },

    // ----- errors -----
    async reportRendererError(message, stack) {
      const err = new Error(message);
      err.stack = stack;
      writeCrash('renderer', err);
    },
    async getPendingCrash() {
      return store.getSettings().crashReports ? pendingCrash() : null;
    },
    async resolveCrash(id, send) {
      await resolveCrash(id, send);
    },
  };
}
