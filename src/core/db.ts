import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { serviceNameFromUrl, serviceTypeFromUrl } from '../shared/text';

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
      ['link_design', 'Design'],
      ['link_database', 'Database'],
      ['link_tracker', 'Tracker'],
    ] as const;
    const rows = db.prepare('SELECT id, link_design, link_database, link_tracker FROM projects').all() as Record<
      string,
      string
    >[];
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
  // v3: several project links instead of one, local tools, notes, service type / environment / note visibility.
  // The app no longer uses projects.next_step and the decisions table. Their data is kept on purpose.
  (db) => {
    db.exec(`
      CREATE TABLE links (
        id          TEXT PRIMARY KEY,
        project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name        TEXT NOT NULL DEFAULT '',
        url         TEXT NOT NULL DEFAULT '',
        position    INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );
      CREATE INDEX links_project ON links(project_id);
      CREATE TABLE tools (
        id            TEXT PRIMARY KEY,
        project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name          TEXT NOT NULL DEFAULT '',
        type          TEXT NOT NULL DEFAULT 'other',
        target        TEXT NOT NULL DEFAULT '',
        note          TEXT NOT NULL DEFAULT '',
        note_visible  INTEGER NOT NULL DEFAULT 1,
        detected_key  TEXT,
        position      INTEGER NOT NULL DEFAULT 0,
        created_at    TEXT NOT NULL,
        updated_at    TEXT NOT NULL,
        UNIQUE (project_id, detected_key)
      );
      CREATE TABLE notes (
        id          TEXT PRIMARY KEY,
        project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        body        TEXT NOT NULL DEFAULT '',
        position    INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
      );
      CREATE INDEX notes_project ON notes(project_id);
      ALTER TABLE services RENAME COLUMN purpose TO note;
      ALTER TABLE services ADD COLUMN type TEXT NOT NULL DEFAULT 'other';
      ALTER TABLE services ADD COLUMN environment TEXT NOT NULL DEFAULT 'other';
      ALTER TABLE services ADD COLUMN note_visible INTEGER NOT NULL DEFAULT 1;
      ALTER TABLE projects ADD COLUMN manual_stack TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE projects ADD COLUMN repo_url TEXT NOT NULL DEFAULT '';
    `);
    const ts = new Date().toISOString();
    const addLink = db.prepare(
      "INSERT INTO links (id, project_id, name, url, position, created_at, updated_at) VALUES (?, ?, 'production', ?, 0, ?, ?)",
    );
    const projects = db.prepare("SELECT id, link_prod FROM projects WHERE TRIM(link_prod) <> ''").all() as Record<
      string,
      string
    >[];
    for (const p of projects) addLink.run(randomUUID(), p.id, p.link_prod.trim(), ts, ts);
    db.exec('ALTER TABLE projects DROP COLUMN link_prod');

    const setType = db.prepare('UPDATE services SET type = ? WHERE id = ?');
    for (const s of db.prepare('SELECT id, url FROM services').all() as Record<string, string>[]) {
      const type = serviceTypeFromUrl(s.url);
      if (type) setType.run(type, s.id);
    }
  },
  // v4: a project note can be hidden from Claude.
  `ALTER TABLE notes ADD COLUMN visible INTEGER NOT NULL DEFAULT 1;`,
  // v5: keys of the detected tools the user deleted.
  `ALTER TABLE projects ADD COLUMN deleted_tools TEXT NOT NULL DEFAULT '[]';`,
  // v6: a project can be hidden from Claude, and can have an icon the user picked (a copy of the image, so the
  // original file may move or change).
  `
  ALTER TABLE projects ADD COLUMN mcp_visible INTEGER NOT NULL DEFAULT 1;
  CREATE TABLE project_icons (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
    mime        TEXT NOT NULL,
    data        BLOB NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );
  `,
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
