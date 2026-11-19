import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { Db } from './db';
import { pathKey } from './paths';
import {
  DEFAULT_SETTINGS,
  STATUSES,
  type Decision,
  type DecisionInput,
  type ProjectPatch,
  type ProjectRecord,
  type ProjectStatus,
  type Root,
  type Service,
  type ServiceInput,
  type Settings,
} from '../shared/types';

type Row = Record<string, unknown>;

const now = () => new Date().toISOString();
const str = (v: unknown) => (v == null ? '' : String(v));
const strOrNull = (v: unknown) => (v == null ? null : String(v));

function toProject(r: Row): ProjectRecord {
  return {
    id: str(r.id),
    path: strOrNull(r.path),
    name: strOrNull(r.name),
    description: strOrNull(r.description),
    status: (STATUSES as readonly string[]).includes(str(r.status)) ? (r.status as ProjectStatus) : 'active',
    nextStep: str(r.next_step),
    prodUrl: str(r.link_prod),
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
    mcpId: str(r.mcp_id),
    purpose: str(r.purpose),
    position: Number(r.position) || 0,
    createdAt: str(r.created_at),
    updatedAt: str(r.updated_at),
  };
}

function toDecision(r: Row): Decision {
  return {
    id: str(r.id),
    projectId: str(r.project_id),
    decision: str(r.decision),
    why: str(r.why),
    rejected: str(r.rejected),
    decidedAt: str(r.decided_at),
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

  close(): void {
    this.db.close();
  }

  // ---------- projects ----------

  listProjects(): ProjectRecord[] {
    return (this.db.prepare('SELECT * FROM projects ORDER BY created_at').all() as Row[]).map(toProject);
  }

  getProject(id: string): ProjectRecord | null {
    const r = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined;
    return r ? toProject(r) : null;
  }

  findProjectByPath(p: string): ProjectRecord | null {
    const r = this.db.prepare('SELECT * FROM projects WHERE path_key = ?').get(pathKey(p)) as Row | undefined;
    return r ? toProject(r) : null;
  }

  createProject(input: {
    path?: string | null;
    name?: string | null;
    status?: ProjectStatus;
    nextStep?: string;
  }): ProjectRecord {
    const id = randomUUID();
    const ts = now();
    const p = input.path ? path.resolve(input.path) : null;
    this.db
      .prepare(
        `INSERT INTO projects (id, path, path_key, name, status, next_step, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, p, p ? pathKey(p) : null, input.name ?? null, input.status ?? (p ? 'active' : 'idea'), input.nextStep ?? '', ts, ts);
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
    if (patch.nextStep !== undefined) set('next_step', patch.nextStep);
    if (patch.prodUrl !== undefined) set('link_prod', patch.prodUrl.trim());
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

  deleteProject(id: string): void {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  }

  // ---------- services ----------

  listServices(projectId?: string): Service[] {
    const rows = projectId
      ? this.db.prepare('SELECT * FROM services WHERE project_id = ? ORDER BY position, created_at').all(projectId)
      : this.db.prepare('SELECT * FROM services ORDER BY project_id, position, created_at').all();
    return (rows as Row[]).map(toService);
  }

  addService(projectId: string, input: ServiceInput): Service {
    const id = randomUUID();
    const ts = now();
    const pos = this.db
      .prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM services WHERE project_id = ?')
      .get(projectId) as { p: number };
    this.db
      .prepare(
        `INSERT INTO services (id, project_id, name, url, mcp_id, purpose, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, projectId, input.name.trim(), input.url.trim(), input.mcpId.trim(), input.purpose.trim(), pos.p, ts, ts);
    this.touchProject(projectId);
    return toService(this.db.prepare('SELECT * FROM services WHERE id = ?').get(id) as Row);
  }

  updateService(id: string, patch: Partial<ServiceInput>): void {
    const cols: Record<keyof ServiceInput, string> = { name: 'name', url: 'url', mcpId: 'mcp_id', purpose: 'purpose' };
    const sets: string[] = [];
    const values: string[] = [];
    for (const k of Object.keys(cols) as (keyof ServiceInput)[]) {
      if (patch[k] !== undefined) {
        sets.push(`${cols[k]} = ?`);
        values.push(patch[k]!.trim());
      }
    }
    if (!sets.length) return;
    this.db.prepare(`UPDATE services SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, now(), id);
    this.touchProjectOf('services', id);
  }

  deleteService(id: string): void {
    this.touchProjectOf('services', id);
    this.db.prepare('DELETE FROM services WHERE id = ?').run(id);
  }

  // ---------- decisions ----------

  listDecisions(projectId?: string): Decision[] {
    const rows = projectId
      ? this.db.prepare('SELECT * FROM decisions WHERE project_id = ? ORDER BY decided_at DESC, created_at DESC').all(projectId)
      : this.db.prepare('SELECT * FROM decisions ORDER BY decided_at DESC, created_at DESC').all();
    return (rows as Row[]).map(toDecision);
  }

  addDecision(projectId: string, input: DecisionInput): Decision {
    const id = randomUUID();
    const ts = now();
    this.db
      .prepare(
        `INSERT INTO decisions (id, project_id, decision, why, rejected, decided_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, projectId, input.decision.trim(), input.why.trim(), input.rejected.trim(), input.decidedAt, ts, ts);
    this.touchProject(projectId);
    return toDecision(this.db.prepare('SELECT * FROM decisions WHERE id = ?').get(id) as Row);
  }

  updateDecision(id: string, patch: Partial<DecisionInput>): void {
    const cols: Record<keyof DecisionInput, string> = {
      decision: 'decision',
      why: 'why',
      rejected: 'rejected',
      decidedAt: 'decided_at',
    };
    const sets: string[] = [];
    const values: string[] = [];
    for (const k of Object.keys(cols) as (keyof DecisionInput)[]) {
      if (patch[k] !== undefined) {
        sets.push(`${cols[k]} = ?`);
        values.push(patch[k]!.trim());
      }
    }
    if (!sets.length) return;
    this.db.prepare(`UPDATE decisions SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`).run(...values, now(), id);
    this.touchProjectOf('decisions', id);
  }

  deleteDecision(id: string): void {
    this.touchProjectOf('decisions', id);
    this.db.prepare('DELETE FROM decisions WHERE id = ?').run(id);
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

  private touchProject(projectId: string): void {
    this.db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  }

  private touchProjectOf(table: 'services' | 'decisions', id: string): void {
    const r = this.db.prepare(`SELECT project_id FROM ${table} WHERE id = ?`).get(id) as Row | undefined;
    if (r) this.touchProject(str(r.project_id));
  }
}
