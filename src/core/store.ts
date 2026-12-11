import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Db } from './db';
import { pathKey } from './paths';
import {
  DEFAULT_SETTINGS,
  ENVIRONMENTS,
  SERVICE_TYPES,
  STATUSES,
  TOOL_TYPES,
  type Note,
  type ProjectLink,
  type ProjectLinkInput,
  type ProjectPatch,
  type ProjectRecord,
  type ProjectStatus,
  type Root,
  type Service,
  type ServiceInput,
  type ServiceType,
  type Settings,
  type Tool,
  type ToolInput,
  type ToolType,
} from '../shared/types';

type Row = Record<string, unknown>;
type Columns = Record<string, string | number | null>;
/** Tables of things that belong to a project and have a position. */
type ItemTable = 'links' | 'tools' | 'services' | 'notes';

const now = () => new Date().toISOString();
const str = (v: unknown) => (v == null ? '' : String(v));
const strOrNull = (v: unknown) => (v == null ? null : String(v));
const oneOf = <T extends string>(values: readonly T[], v: unknown, fallback: T): T =>
  (values as readonly unknown[]).includes(v) ? (v as T) : fallback;

function strings(json: unknown): string[] {
  try {
    const v: unknown = JSON.parse(str(json));
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

/** Maps input fields to columns, skipping the ones that are not in the patch. */
function columns(entries: [column: string, value: string | boolean | undefined][]): Columns {
  const out: Columns = {};
  for (const [column, value] of entries) {
    if (value !== undefined) out[column] = typeof value === 'boolean' ? Number(value) : value.trim();
  }
  return out;
}

const linkColumns = (v: Partial<ProjectLinkInput>) =>
  columns([
    ['name', v.name],
    ['url', v.url],
  ]);
const toolColumns = (v: Partial<ToolInput>) =>
  columns([
    ['name', v.name],
    ['type', v.type],
    ['target', v.target],
    ['note', v.note],
    ['note_visible', v.noteVisible],
  ]);
const serviceColumns = (v: Partial<ServiceInput>) =>
  columns([
    ['name', v.name],
    ['url', v.url],
    ['type', v.type],
    ['environment', v.environment],
    ['mcp_id', v.mcpId],
    ['note', v.note],
    ['note_visible', v.noteVisible],
  ]);

function toProject(r: Row): ProjectRecord {
  return {
    id: str(r.id),
    path: strOrNull(r.path),
    name: strOrNull(r.name),
    description: strOrNull(r.description),
    status: oneOf(STATUSES, r.status, 'active'),
    manualStack: strings(r.manual_stack),
    deletedTools: strings(r.deleted_tools),
    repoUrl: str(r.repo_url),
    mcpVisible: r.mcp_visible == null ? true : !!r.mcp_visible,
    customIconAt: strOrNull(r.icon_at),
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

function toService(r: Row): Service {
  return {
    id: str(r.id),
    projectId: str(r.project_id),
    name: str(r.name),
    url: str(r.url),
    type: oneOf(Object.keys(SERVICE_TYPES) as ServiceType[], r.type, 'other'),
    environment: oneOf(ENVIRONMENTS, r.environment, 'other'),
    mcpId: str(r.mcp_id),
    note: str(r.note),
    noteVisible: !!r.note_visible,
    position: Number(r.position) || 0,
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

function toLink(r: Row): ProjectLink {
  return {
    id: str(r.id),
    projectId: str(r.project_id),
    name: str(r.name),
    url: str(r.url),
    position: Number(r.position) || 0,
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

function toTool(r: Row): Tool {
  return {
    id: str(r.id),
    projectId: str(r.project_id),
    name: str(r.name),
    type: oneOf(Object.keys(TOOL_TYPES) as ToolType[], r.type, 'other'),
    target: str(r.target),
    note: str(r.note),
    noteVisible: !!r.note_visible,
    detectedKey: strOrNull(r.detected_key),
    position: Number(r.position) || 0,
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

function toNote(r: Row): Note {
  return {
    id: str(r.id),
    projectId: str(r.project_id),
    body: str(r.body),
    visible: !!r.visible,
    position: Number(r.position) || 0,
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

function toRoot(r: Row): Root {
  return { id: str(r.id), path: str(r.path), createdAt: str(r.created_at), updatedAt: str(r.updated_at) };
}

/** The only module that talks SQL. UI (via main) and MCP both read through it. */
export class Store {
  constructor(readonly db: Db) {}

  /**
   * MCP never migrates, so a database the app has not opened since an update may have no project_icons yet.
   * Checked once per Store.
   */
  private iconTable?: boolean;
  private hasIconTable(): boolean {
    this.iconTable ??= !!this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'project_icons'")
      .get();
    return this.iconTable;
  }

  /** A project row plus when its own icon was picked (the icon itself is loaded separately). */
  private selectProject(): string {
    return this.hasIconTable()
      ? 'SELECT p.*, i.updated_at AS icon_at FROM projects p LEFT JOIN project_icons i ON i.project_id = p.id'
      : 'SELECT p.*, NULL AS icon_at FROM projects p';
  }

  close(): void {
    this.db.close();
  }

  /** Changes when another connection (Claude's MCP server) commits a write; this connection's writes leave it alone. */
  dataVersion(): number {
    return Number((this.db.prepare('PRAGMA data_version').get() as { data_version: number }).data_version);
  }

  // ---------- projects ----------

  listProjects(): ProjectRecord[] {
    return (this.db.prepare(`${this.selectProject()} ORDER BY p.created_at`).all() as Row[]).map(toProject);
  }

  getProject(id: string): ProjectRecord | null {
    const r = this.db.prepare(`${this.selectProject()} WHERE p.id = ?`).get(id) as Row | undefined;
    return r ? toProject(r) : null;
  }

  findProjectByPath(p: string): ProjectRecord | null {
    const r = this.db.prepare(`${this.selectProject()} WHERE p.path_key = ?`).get(pathKey(p)) as Row | undefined;
    return r ? toProject(r) : null;
  }

  createProject(input: { path?: string | null; name?: string | null; status?: ProjectStatus }): ProjectRecord {
    const id = randomUUID();
    const ts = now();
    const p = input.path ? path.resolve(input.path) : null;
    this.db
      .prepare(
        `INSERT INTO projects (id, path, path_key, name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, p, p ? pathKey(p) : null, input.name ?? null, input.status ?? (p ? 'active' : 'idea'), ts, ts);
    return this.getProject(id)!;
  }

  updateProject(id: string, patch: ProjectPatch): ProjectRecord {
    const sets: string[] = [];
    const values: (string | null)[] = [];
    const set = (col: string, v: string | null) => {
      sets.push(`${col} = ?`);
      values.push(v);
    };
    if (patch.name !== undefined) set('name', patch.name?.trim() ? patch.name.trim() : null);
    if (patch.description !== undefined)
      set('description', patch.description?.trim() ? patch.description.trim() : null);
    if (patch.status !== undefined) {
      if (!(STATUSES as readonly string[]).includes(patch.status)) throw new Error(`Unknown status ${patch.status}`);
      set('status', patch.status);
    }
    if (patch.manualStack !== undefined)
      set('manual_stack', JSON.stringify([...new Set(patch.manualStack.map((s) => s.trim()).filter(Boolean))]));
    if (patch.repoUrl !== undefined) set('repo_url', patch.repoUrl.trim());
    if (patch.mcpVisible !== undefined) set('mcp_visible', patch.mcpVisible ? '1' : '0');
    if (sets.length) {
      set('updated_at', now());
      this.db.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
    }
    const updated = this.getProject(id);
    if (!updated) throw new Error(`Project ${id} not found`);
    return updated;
  }

  setProjectPath(id: string, p: string | null): void {
    const resolved = p ? path.resolve(p) : null;
    this.db
      .prepare('UPDATE projects SET path = ?, path_key = ?, updated_at = ? WHERE id = ?')
      .run(resolved, resolved ? pathKey(resolved) : null, now(), id);
  }

  /** The icon the user picked, or null. Its blob is read only here, never with the project list. */
  getProjectIcon(projectId: string): { mime: string; data: Uint8Array } | null {
    if (!this.hasIconTable()) return null;
    const r = this.db.prepare('SELECT mime, data FROM project_icons WHERE project_id = ?').get(projectId) as
      { mime: string; data: Uint8Array } | undefined;
    return r ? { mime: r.mime, data: r.data } : null;
  }

  setProjectIcon(projectId: string, mime: string, data: Uint8Array): void {
    const ts = now();
    this.db
      .prepare(
        `INSERT INTO project_icons (id, project_id, mime, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (project_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`,
      )
      .run(randomUUID(), projectId, mime, data, ts, ts);
  }

  clearProjectIcon(projectId: string): void {
    this.db.prepare('DELETE FROM project_icons WHERE project_id = ?').run(projectId);
  }

  deleteProject(id: string): void {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  }

  // ---------- links, tools, services, notes ----------

  listLinks(projectId?: string): ProjectLink[] {
    return this.listItems('links', projectId).map(toLink);
  }

  addLink(projectId: string, input: ProjectLinkInput): ProjectLink {
    return toLink(this.addItem('links', projectId, linkColumns(input)));
  }

  updateLink(id: string, patch: Partial<ProjectLinkInput>): void {
    this.updateItem('links', id, linkColumns(patch));
  }

  deleteLink(id: string): void {
    this.deleteItem('links', id);
  }

  listTools(projectId?: string): Tool[] {
    return this.listItems('tools', projectId).map(toTool);
  }

  /** `detectedKey` is set when the user edits a tool found on disk. */
  addTool(projectId: string, input: ToolInput, detectedKey: string | null = null): Tool {
    return toTool(this.addItem('tools', projectId, { ...toolColumns(input), detected_key: detectedKey }));
  }

  updateTool(id: string, patch: Partial<ToolInput>): void {
    this.updateItem('tools', id, toolColumns(patch));
  }

  deleteTool(id: string): void {
    this.deleteItem('tools', id);
  }

  /** The tool is found again on every read, so its key is remembered. The user's edit of it is deleted. */
  deleteDetectedTool(projectId: string, key: string): void {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM tools WHERE project_id = ? AND detected_key = ?').run(projectId, key);
      this.setDeletedTools(projectId, (keys) => [...new Set([...keys, key])]);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  restoreDetectedTool(projectId: string, key: string): void {
    this.setDeletedTools(projectId, (keys) => keys.filter((k) => k !== key));
  }

  private setDeletedTools(projectId: string, change: (keys: string[]) => string[]): void {
    const keys = change(this.getProject(projectId)?.deletedTools ?? []);
    this.db
      .prepare('UPDATE projects SET deleted_tools = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(keys), now(), projectId);
  }

  listServices(projectId?: string): Service[] {
    return this.listItems('services', projectId).map(toService);
  }

  addService(projectId: string, input: ServiceInput): Service {
    return toService(this.addItem('services', projectId, serviceColumns(input)));
  }

  updateService(id: string, patch: Partial<ServiceInput>): void {
    this.updateItem('services', id, serviceColumns(patch));
  }

  deleteService(id: string): void {
    this.deleteItem('services', id);
  }

  listNotes(projectId?: string): Note[] {
    return this.listItems('notes', projectId).map(toNote);
  }

  addNote(projectId: string, body: string, visible = true): Note {
    return toNote(this.addItem('notes', projectId, { body, visible: Number(visible) }));
  }

  updateNote(id: string, body: string): void {
    this.updateItem('notes', id, { body });
  }

  setNoteVisible(id: string, visible: boolean): void {
    this.updateItem('notes', id, { visible: Number(visible) });
  }

  deleteNote(id: string): void {
    this.deleteItem('notes', id);
  }

  // ---------- roots & ignored ----------

  listRoots(): Root[] {
    return (this.db.prepare('SELECT * FROM roots ORDER BY created_at').all() as Row[]).map(toRoot);
  }

  addRoot(p: string): Root {
    const resolved = path.resolve(p);
    const ts = now();
    this.db
      .prepare('INSERT OR IGNORE INTO roots (id, path, path_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(randomUUID(), resolved, pathKey(resolved), ts, ts);
    return toRoot(this.db.prepare('SELECT * FROM roots WHERE path_key = ?').get(pathKey(resolved)) as Row);
  }

  removeRoot(id: string): void {
    this.db.prepare('DELETE FROM roots WHERE id = ?').run(id);
  }

  ignorePath(p: string): void {
    this.db
      .prepare('INSERT OR IGNORE INTO ignored_paths (path_key, path, created_at) VALUES (?, ?, ?)')
      .run(pathKey(p), path.resolve(p), now());
  }

  unignorePath(p: string): void {
    this.db.prepare('DELETE FROM ignored_paths WHERE path_key = ?').run(pathKey(p));
  }

  ignoredKeys(): Set<string> {
    return new Set((this.db.prepare('SELECT path_key FROM ignored_paths').all() as Row[]).map((r) => str(r.path_key)));
  }

  // ---------- settings ----------

  getSettings(): Settings {
    const rows = this.db.prepare('SELECT key, value FROM settings').all() as Row[];
    const out: Settings = { ...DEFAULT_SETTINGS };
    for (const r of rows) {
      const key = str(r.key) as keyof Settings;
      if (!(key in DEFAULT_SETTINGS)) continue;
      try {
        (out as unknown as Record<string, unknown>)[key] = JSON.parse(str(r.value));
      } catch {
        /* ignore corrupt value, keep default */
      }
    }
    return out;
  }

  updateSettings(patch: Partial<Settings>): Settings {
    const stmt = this.db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    );
    const ts = now();
    for (const [k, v] of Object.entries(patch)) {
      if (k in DEFAULT_SETTINGS && v !== undefined) stmt.run(k, JSON.stringify(v), ts);
    }
    return this.getSettings();
  }

  // ---------- helpers ----------

  // Table and column names below come only from this file, values are always bound.

  private listItems(table: ItemTable, projectId?: string): Row[] {
    return (
      projectId
        ? this.db.prepare(`SELECT * FROM ${table} WHERE project_id = ? ORDER BY position, created_at`).all(projectId)
        : this.db.prepare(`SELECT * FROM ${table} ORDER BY project_id, position, created_at`).all()
    ) as Row[];
  }

  private addItem(table: ItemTable, projectId: string, values: Columns): Row {
    const id = randomUUID();
    const ts = now();
    const { p } = this.db
      .prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS p FROM ${table} WHERE project_id = ?`)
      .get(projectId) as { p: number };
    const row: Columns = { id, project_id: projectId, ...values, position: p, created_at: ts, updated_at: ts };
    const cols = Object.keys(row);
    this.db
      .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
      .run(...Object.values(row));
    this.touchProject(projectId);
    return this.db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Row;
  }

  private updateItem(table: ItemTable, id: string, values: Columns): void {
    const cols = Object.keys(values);
    if (!cols.length) return;
    this.db
      .prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
      .run(...Object.values(values), now(), id);
    this.touchProjectOf(table, id);
  }

  private deleteItem(table: ItemTable, id: string): void {
    this.touchProjectOf(table, id);
    this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  }

  private touchProject(projectId: string): void {
    this.db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  }

  private touchProjectOf(table: ItemTable, id: string): void {
    const r = this.db.prepare(`SELECT project_id FROM ${table} WHERE id = ?`).get(id) as Row | undefined;
    if (r) this.touchProject(str(r.project_id));
  }
}
