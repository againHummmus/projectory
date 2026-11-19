import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { serviceNameFromUrl } from '../shared/text';

export type Db = DatabaseSync;

/**
 * Schema migrations, applied in order. Never edit a shipped migration — add a new one.
 * Every table has a UUID id and updated_at so cloud sync can be added later without a rewrite.
 */
type Migration = string | ((db: DatabaseSync) => void);

const MIGRATIONS: Migration[] = [
  `
  CREATE TABLE projects (
    id            TEXT PRIMARY KEY,
    path          TEXT,
    path_key      TEXT UNIQUE,
    name          TEXT,
    description   TEXT,
    status        TEXT NOT NULL DEFAULT 'active',
    next_step     TEXT NOT NULL DEFAULT '',
    link_prod     TEXT NOT NULL DEFAULT '',
    link_design   TEXT NOT NULL DEFAULT '',
    link_database TEXT NOT NULL DEFAULT '',
    link_tracker  TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
  );
  CREATE TABLE services (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    name        TEXT NOT NULL DEFAULT '',
    url         TEXT NOT NULL DEFAULT '',
    mcp_id      TEXT NOT NULL DEFAULT '',
    purpose     TEXT NOT NULL DEFAULT '',
    position    INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
  CREATE INDEX services_project ON services(project_id);
  CREATE TABLE decisions (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    decision    TEXT NOT NULL DEFAULT '',
    why         TEXT NOT NULL DEFAULT '',
    rejected    TEXT NOT NULL DEFAULT '',
    decided_at  TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
  CREATE INDEX decisions_project ON decisions(project_id);
  CREATE TABLE roots (
    id          TEXT PRIMARY KEY,
    path        TEXT NOT NULL,
    path_key    TEXT NOT NULL UNIQUE,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
  CREATE TABLE ignored_paths (
    path_key    TEXT PRIMARY KEY,
    path        TEXT NOT NULL,
    created_at  TEXT NOT NULL
  );
  CREATE TABLE settings (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
  `,
  // v2: only the production link stays on the project; design / database / tracker links become services.
  (db) => {
    const kinds = [
      ['link_design', 'Дизайн'],
      ['link_database', 'База данных'],
      ['link_tracker', 'Трекер'],
    ] as const;
    const rows = db.prepare('SELECT id, link_design, link_database, link_tracker FROM projects').all() as Record<string, string>[];
    const nextPos = db.prepare('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM services WHERE project_id = ?');
    const insert = db.prepare(
      `INSERT INTO services (id, project_id, name, url, mcp_id, purpose, position, created_at, updated_at)
       VALUES (?, ?, ?, ?, '', ?, ?, ?, ?)`,
    );
    const ts = new Date().toISOString();
    for (const r of rows) {
      for (const [col, label] of kinds) {
        const url = (r[col] ?? '').trim();
        if (!url) continue;
        const { p } = nextPos.get(r.id) as { p: number };
        insert.run(randomUUID(), r.id, serviceNameFromUrl(url) ?? label, url, label, p, ts, ts);
      }
    }
    for (const [col] of kinds) db.exec(`ALTER TABLE projects DROP COLUMN ${col}`);
  },
];

export interface OpenOptions {
  readOnly?: boolean;
}

export function openDatabase(file: string, opts: OpenOptions = {}): Db {
  const readOnly = !!opts.readOnly;
  if (!readOnly && file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { readOnly });
  db.exec('PRAGMA busy_timeout = 3000');
  if (!readOnly) {
    if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA foreign_keys = ON');
    migrate(db);
  }
  return db;
}

function migrate(db: Db): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let v = row.user_version; v < MIGRATIONS.length; v++) {
    db.exec('BEGIN');
    try {
      const m = MIGRATIONS[v];
      if (typeof m === 'string') db.exec(m);
      else m(db);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }
}

export const SCHEMA_VERSION = MIGRATIONS.length;
