import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/core/db';
import { parseLog, parseStatus, remoteToWebUrl } from '../src/core/git';
import { folderGroup } from '../src/core/paths';
import { ProjectReader } from '../src/core/reader';
import { scanForProjects } from '../src/core/scanner';
import { searchDocs, tokenize } from '../src/core/search';
import { Store } from '../src/core/store';
import { detectSecret } from '../src/shared/secrets';
import { parseHead } from '../src/main/link-preview';
import { fuzzyScore, normalizeUrl, serviceNameFromUrl } from '../src/shared/text';

const FIXTURES = path.join(__dirname, 'fixtures');
const noActivity = async () => ({ hasGit: false, branch: null, changedFiles: 0, lastActivity: null });

describe('scanner', () => {
  it('finds project folders and skips folders without markers', async () => {
    const found: string[] = [];
    for await (const p of scanForProjects([FIXTURES])) found.push(path.basename(p));
    expect(found.sort()).toEqual(
      ['astro-site', 'expo-app', 'flutter-app', 'next-app', 'plain-node', 'rn-bare', 'unity-game', 'vite-shadcn'].sort(),
    );
  });

  it('does not descend into node_modules or hidden folders', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'po-scan-'));
    fs.mkdirSync(path.join(tmp, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'node_modules', 'pkg', 'package.json'), '{}');
    fs.mkdirSync(path.join(tmp, '.cache', 'x'), { recursive: true });
    fs.writeFileSync(path.join(tmp, '.cache', 'x', 'package.json'), '{}');
    fs.mkdirSync(path.join(tmp, 'work', 'real'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'work', 'real', 'go.mod'), 'module x');
    const found: string[] = [];
    for await (const p of scanForProjects([tmp])) found.push(path.relative(tmp, p));
    expect(found).toEqual([path.join('work', 'real')]);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it('stops when aborted', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const found: string[] = [];
    for await (const p of scanForProjects([FIXTURES], { signal: ctrl.signal })) found.push(p);
    expect(found).toEqual([]);
  });
});

describe('store', () => {
  let store: Store;
  beforeEach(() => {
    store = new Store(openDatabase(':memory:'));
  });
  afterEach(() => store.close());

  it('creates projects with UUIDs and timestamps', () => {
    const p = store.createProject({ path: path.join(FIXTURES, 'next-app') });
    expect(p.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(p.status).toBe('active');
    expect(p.createdAt).toBe(p.updatedAt);
    const idea = store.createProject({ name: 'Idea' });
    expect(idea.status).toBe('idea');
    expect(idea.path).toBeNull();
  });

  it('finds projects by path case-insensitively on Windows/macOS', () => {
    const dir = path.join(FIXTURES, 'next-app');
    const p = store.createProject({ path: dir });
    const lookup = process.platform === 'linux' ? dir : dir.toUpperCase();
    expect(store.findProjectByPath(lookup)?.id).toBe(p.id);
  });

  it('updates fields, empty overrides fall back to auto', () => {
    const p = store.createProject({ path: path.join(FIXTURES, 'next-app') });
    store.updateProject(p.id, { name: 'Glisk', nextStep: 'Fix login', prodUrl: 'glisk.app' });
    let r = store.getProject(p.id)!;
    expect(r.name).toBe('Glisk');
    expect(r.prodUrl).toBe('glisk.app');
    store.updateProject(p.id, { name: '  ' });
    r = store.getProject(p.id)!;
    expect(r.name).toBeNull();
    expect(() => store.updateProject(p.id, { status: 'nope' as never })).toThrow();
  });

  it('keeps services ordered and cascades deletes', () => {
    const p = store.createProject({ name: 'x' });
    store.addService(p.id, { name: 'Supabase', url: '', mcpId: 'abcd1234', purpose: 'Database and auth' });
    store.addService(p.id, { name: 'Vercel', url: '', mcpId: '', purpose: 'Hosting' });
    store.addDecision(p.id, { decision: 'Supabase', why: 'Fast', rejected: 'Firebase', decidedAt: '2026-11-01' });
    expect(store.listServices(p.id).map((s) => s.name)).toEqual(['Supabase', 'Vercel']);
    store.deleteProject(p.id);
    expect(store.listServices()).toEqual([]);
    expect(store.listDecisions()).toEqual([]);
  });

  it('stores settings and roots, remembers ignored paths', () => {
    expect(store.getSettings().onboarded).toBe(false);
    store.updateSettings({ onboarded: true, theme: 'dark' });
    expect(store.getSettings()).toMatchObject({ onboarded: true, theme: 'dark', editor: 'vscode' });
    store.addRoot(FIXTURES);
    store.addRoot(FIXTURES);
    expect(store.listRoots()).toHaveLength(1);
    store.ignorePath(path.join(FIXTURES, 'rn-bare'));
    expect(store.ignoredKeys().size).toBe(1);
  });
});

describe('reader', () => {
  let store: Store;
  let reader: ProjectReader;
  beforeEach(() => {
    store = new Store(openDatabase(':memory:'));
    reader = new ProjectReader(store, noActivity);
    const glisk = store.createProject({ path: path.join(FIXTURES, 'next-app') });
    store.addService(glisk.id, { name: 'Supabase', url: 'https://supabase.com/dashboard/project/qwerty', mcpId: 'qwertyuiop', purpose: 'Main database and auth' });
    store.addDecision(glisk.id, { decision: 'Auth via Supabase', why: 'Already have the database', rejected: 'Clerk, too expensive', decidedAt: '2026-10-02' });
    store.createProject({ path: path.join(FIXTURES, 'astro-site') });
    store.createProject({ path: path.join(FIXTURES, 'gone-folder') });
    store.createProject({ name: 'Habit tracker' });
  });
  afterEach(() => store.close());

  it('builds summaries with auto name, stack and folder state', () => {
    const list = reader.listSummaries();
    const byName = Object.fromEntries(list.map((p) => [p.name, p]));
    expect(byName.glisk.stack[0].label).toBe('Next.js 15');
    expect(byName.glisk.keywords).toContain('qwertyuiop');
    expect(byName['gone-folder'].folderState).toBe('missing');
    expect(byName['Habit tracker'].folderState).toBe('none');
  });

  it('resolves projects by partial and case-insensitive names', () => {
    expect(reader.resolve('GLISK').project?.name).toBe('glisk');
    expect(reader.resolve('tracker').project?.name).toBe('Habit tracker');
    expect(reader.resolve('zzz').project).toBeNull();
  });

  it('searches services, decisions and READMEs', () => {
    expect(reader.search('supabase').map((h) => h.projectName)).toEqual(['glisk']);
    expect(reader.search('clerk')[0].matches[0].field).toMatch(/^decision:/);
    expect(reader.search('design engineering')[0].projectName).toBe('blog');
    expect(reader.search('supabase blog')).toEqual([]);
  });

  it('returns a detail card', async () => {
    const id = reader.resolve('glisk').project!.id;
    const d = await reader.getDetail(id);
    expect(d?.services[0].mcpId).toBe('qwertyuiop');
    expect(d?.decisions).toHaveLength(1);
  });
});

describe('migration v2: links become services', () => {
  it('moves design / database / tracker links into services and keeps prod', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'po-mig-')), 'v1.db');
    // Build a v1 database by hand.
    const v1 = new DatabaseSync(file);
    v1.exec(`
      CREATE TABLE projects (id TEXT PRIMARY KEY, path TEXT, path_key TEXT UNIQUE, name TEXT, description TEXT,
        status TEXT NOT NULL DEFAULT 'active', next_step TEXT NOT NULL DEFAULT '', link_prod TEXT NOT NULL DEFAULT '',
        link_design TEXT NOT NULL DEFAULT '', link_database TEXT NOT NULL DEFAULT '', link_tracker TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE services (id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', mcp_id TEXT NOT NULL DEFAULT '', purpose TEXT NOT NULL DEFAULT '',
        position INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE decisions (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, decision TEXT NOT NULL DEFAULT '', why TEXT NOT NULL DEFAULT '',
        rejected TEXT NOT NULL DEFAULT '', decided_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE roots (id TEXT PRIMARY KEY, path TEXT NOT NULL, path_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE ignored_paths (path_key TEXT PRIMARY KEY, path TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
      INSERT INTO projects (id, name, link_prod, link_design, link_tracker, created_at, updated_at)
        VALUES ('p1', 'Glisk', 'glisk.app', 'https://www.figma.com/design/abc', 'linear.app/glisk', 'x', 'x');
      INSERT INTO services (id, project_id, name, position, created_at, updated_at) VALUES ('s1', 'p1', 'Supabase', 0, 'x', 'x');
      PRAGMA user_version = 1;
    `);
    v1.close();

    const store = new Store(openDatabase(file));
    expect(store.getProject('p1')?.prodUrl).toBe('glisk.app');
    expect(store.listServices('p1').map((s) => [s.name, s.purpose, s.url])).toEqual([
      ['Supabase', '', ''],
      ['Figma', 'Design', 'https://www.figma.com/design/abc'],
      ['Linear', 'Tracker', 'linear.app/glisk'],
    ]);
    store.close();
  });
});

describe('link preview parsing', () => {
  it('reads Open Graph, title, icons and resolves relative URLs', () => {
    const html = `<html><head><title>Fallback &amp; title</title>
      <meta property="og:title" content="Glisk &mdash; dashboard">
      <meta name="description" content="Description">
      <meta property="og:image" content="/og.png">
      <link rel="icon" href="/favicon-32.png" sizes="32x32">
      <link rel="apple-touch-icon" href="/apple.png" sizes="180x180">
      </head><body><meta property="og:title" content="ignored"></body></html>`;
    const h = parseHead(html, 'https://glisk.app/dashboard');
    expect(h.title).toBe('Glisk — dashboard');
    expect(h.description).toBe('Description');
    expect(h.image).toBe('https://glisk.app/og.png');
    expect(h.icons[0]).toBe('https://glisk.app/favicon-32.png');
    expect(h.icons.at(-1)).toBe('https://glisk.app/favicon.ico');
  });

  it('names well-known services from their URL', () => {
    expect(serviceNameFromUrl('https://www.figma.com/design/abc')).toBe('Figma');
    expect(serviceNameFromUrl('supabase.com/dashboard/project/x')).toBe('Supabase');
    expect(serviceNameFromUrl('https://example.com')).toBeNull();
  });
});

describe('folder groups', () => {
  const root = path.resolve('/projects');
  it('groups by the folder under the scan root', () => {
    expect(folderGroup(path.join(root, 'Personal', 'app'), [root])).toBe('Personal');
    expect(folderGroup(path.join(root, 'Work', 'clients', 'x'), [root])).toBe('Work / clients');
    expect(folderGroup(path.join(root, 'solo'), [root])).toBe('projects');
    expect(folderGroup(path.resolve('/elsewhere/tools/x'), [root])).toBe('tools');
  });
});

describe('git parsing', () => {
  it('parses porcelain v2 status', () => {
    const out = [
      '# branch.oid abc',
      '# branch.head feature/login',
      '1 .M N... 100644 100644 100644 aaa bbb src/app page.tsx',
      '2 R. N... 100644 100644 100644 aaa bbb R100 new.ts\told.ts',
      '? notes.md',
    ].join('\n');
    expect(parseStatus(out)).toEqual({
      branch: 'feature/login',
      ahead: null,
      changedPaths: ['src/app page.tsx', 'new.ts', 'notes.md'],
      changes: [
        { path: 'src/app page.tsx', kind: 'modified' },
        { path: 'new.ts', kind: 'renamed' },
        { path: 'notes.md', kind: 'untracked' },
      ],
    });
    expect(parseStatus('# branch.head main\n# branch.ab +3 -0\n1 A. N... 0 0 0 a b added.ts\n').ahead).toBe(3);
    expect(parseStatus('1 A. N... 0 0 0 a b added.ts\n').changes[0].kind).toBe('added');
    expect(parseStatus('# branch.head (detached)\n').branch).toBeNull();
  });

  it('parses log records', () => {
    expect(parseLog('a1\x1ffix: x\x1f2026-11-01T10:00:00+03:00\x1fMe\x1e\n')).toEqual([
      { hash: 'a1', subject: 'fix: x', date: '2026-11-01T10:00:00+03:00', author: 'Me' },
    ]);
  });

  it('turns remotes into web URLs without credentials', () => {
    expect(remoteToWebUrl('git@github.com:me/glisk.git')).toBe('https://github.com/me/glisk');
    expect(remoteToWebUrl('https://github.com/me/glisk.git')).toBe('https://github.com/me/glisk');
    expect(remoteToWebUrl('https://me:token@github.com/me/glisk')).toBe('https://github.com/me/glisk');
    expect(remoteToWebUrl('ssh://git@gitlab.com:22/me/x.git')).toBe('https://gitlab.com/me/x');
  });
});

describe('search', () => {
  it('requires every term and ranks by field weight', () => {
    const docs = [
      { projectId: '1', projectName: 'A', fields: [{ field: 'readme', text: 'uses supabase', weight: 1 }] },
      { projectId: '2', projectName: 'B', fields: [{ field: 'name', text: 'Supabase admin', weight: 10 }] },
    ];
    expect(searchDocs(docs, 'supabase').map((h) => h.projectName)).toEqual(['B', 'A']);
    expect(searchDocs(docs, 'supabase admin').map((h) => h.projectName)).toEqual(['B']);
    expect(tokenize('«Где база?»')).toEqual(['где', 'база']);
  });
});

describe('secrets', () => {
  it.each([
    'sk_live_' + '51HxxxxxxxxxxxxxxxxxxxxxxX',
    'sk-proj-abcdefghijklmnopqrstuv',
    'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    'postgres://user:hunter2@db.supabase.co:5432/postgres',
    'AKIAIOSFODNN7EXAMPLE',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
  ])('flags %s', (v) => {
    expect(detectSecret(v)).not.toBeNull();
  });

  it.each(['abcd1234efgh', 'https://supabase.com/dashboard/project/abc', 'SUPABASE_SERVICE_KEY', 'op://Private/Supabase'])(
    'does not flag %s',
    (v) => {
      expect(detectSecret(v)).toBeNull();
    },
  );
});

describe('text helpers', () => {
  it('scores fuzzy matches', () => {
    expect(fuzzyScore('gl', 'Glisk')).toBeGreaterThan(fuzzyScore('gl', 'Angle')!);
    expect(fuzzyScore('gsk', 'Glisk')).not.toBeNull();
    expect(fuzzyScore('xyz', 'Glisk')).toBeNull();
  });

  it('normalizes URLs and rejects unsafe schemes', () => {
    expect(normalizeUrl('glisk.app')).toBe('https://glisk.app');
    expect(normalizeUrl('http://x.y')).toBe('http://x.y');
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('just words')).toBeNull();
  });
});
