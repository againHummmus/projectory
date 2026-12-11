import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { openDatabase } from '../src/core/db';
import { createProjectFiles } from '../src/core/detectors';
import { getCommits, getGitInfo, parseLog, parseNumstat, parseStatus, remoteToWebUrl } from '../src/core/git';
import { findProjectIcon } from '../src/core/icon';
import { enlargedBy, icoSize } from '../src/core/image';
import { copyLegacyData } from '../src/core/legacy';
import { folderGroup } from '../src/core/paths';
import { ProjectReader } from '../src/core/reader';
import { scanForProjects } from '../src/core/scanner';
import { searchDocs, tokenize } from '../src/core/search';
import { Store } from '../src/core/store';
import { detectTools, mergeTools } from '../src/core/tools';
import { noteTitle, noteToMarkdown, noteToText } from '../src/shared/notes';
import { detectSecret } from '../src/shared/secrets';
import { parseHead } from '../src/main/link-preview';
import { fuzzyScore, linkEnvironment, normalizeUrl, serviceNameFromUrl, serviceTypeFromUrl } from '../src/shared/text';
import { technologyName, technologyTone } from '../src/shared/technologies';
import { fitTags } from '../src/shared/fit';
import type { ServiceInput, ToolInput } from '../src/shared/types';

const FIXTURES = path.join(__dirname, 'fixtures');
const service = (v: Partial<ServiceInput>): ServiceInput => ({
  name: '',
  url: '',
  type: 'other',
  environment: 'other',
  mcpId: '',
  note: '',
  noteVisible: true,
  ...v,
});
const tool = (v: Partial<ToolInput>): ToolInput => ({
  name: '',
  type: 'other',
  target: '',
  note: '',
  noteVisible: true,
  ...v,
});
const noteBody = (...paragraphs: string[]) =>
  JSON.stringify({
    type: 'doc',
    content: paragraphs.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
  });
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'projectory-'));
const noActivity = async () => ({ hasGit: false, branch: null, changedFiles: 0, lastActivity: null });

describe('scanner', () => {
  it('finds project folders and skips folders without markers', async () => {
    const found: string[] = [];
    for await (const p of scanForProjects([FIXTURES])) found.push(path.basename(p));
    expect(found.sort()).toEqual(
      [
        'astro-site',
        'expo-app',
        'flutter-app',
        'next-app',
        'plain-node',
        'rn-bare',
        'unity-game',
        'vite-shadcn',
      ].sort(),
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

  it('finds engine and language projects without git, but not folders with loose files', async () => {
    const tmp = tempDir();
    const write = (rel: string) => {
      fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
      fs.writeFileSync(path.join(tmp, rel), '');
    };
    for (const f of [
      'godot/project.godot',
      'unreal/My Game.uproject',
      'net/App.sln',
      'java/pom.xml',
      'unity/ProjectSettings/ProjectVersion.txt',
    ])
      write(f);
    for (const f of ['art/chair.blend', 'texts/AGENTS.md', 'notes/README.md', 'half/ProjectSettings/other.txt'])
      write(f);
    const found: string[] = [];
    for await (const p of scanForProjects([tmp])) found.push(path.relative(tmp, p));
    expect(found.sort()).toEqual(['godot', 'java', 'net', 'unity', 'unreal']);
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
    store.updateProject(p.id, {
      name: 'Glisk',
      manualStack: ['Expo', ' Expo ', '', 'Supabase'],
      repoUrl: ' github.com/me/glisk ',
    });
    let r = store.getProject(p.id)!;
    expect(r.name).toBe('Glisk');
    expect(r.manualStack).toEqual(['Expo', 'Supabase']);
    expect(r.repoUrl).toBe('github.com/me/glisk');
    store.updateProject(p.id, { name: '  ' });
    r = store.getProject(p.id)!;
    expect(r.name).toBeNull();
    expect(() => store.updateProject(p.id, { status: 'nope' as never })).toThrow();
  });

  it('keeps links, tools, services and notes ordered and cascades deletes', () => {
    const p = store.createProject({ name: 'x' });
    store.addService(p.id, service({ name: 'Supabase', mcpId: 'abcd1234', note: 'Database and auth' }));
    store.addService(p.id, service({ name: 'Vercel', type: 'hosting', environment: 'production' }));
    store.addLink(p.id, { name: 'production', url: 'glisk.app' });
    store.addTool(p.id, tool({ name: 'Blender', type: 'app', target: '/apps/blender' }));
    store.addNote(p.id, noteBody('Hello'));
    expect(store.listServices(p.id).map((s) => [s.name, s.type, s.environment])).toEqual([
      ['Supabase', 'other', 'other'],
      ['Vercel', 'hosting', 'production'],
    ]);
    store.deleteProject(p.id);
    expect([store.listServices(), store.listLinks(), store.listTools(), store.listNotes()]).toEqual([[], [], [], []]);
  });

  it('updates only the given fields, including booleans', () => {
    const p = store.createProject({ name: 'x' });
    const s = store.addService(p.id, service({ name: 'Vercel', note: 'Hosting' }));
    store.updateService(s.id, { noteVisible: false });
    expect(store.listServices(p.id)[0]).toMatchObject({ name: 'Vercel', note: 'Hosting', noteVisible: false });
    const t = store.addTool(p.id, tool({ name: 'VS Code' }), 'editor');
    store.updateTool(t.id, { name: 'Cursor' });
    expect(store.listTools(p.id)[0]).toMatchObject({ name: 'Cursor', detectedKey: 'editor', noteVisible: true });
    expect(() => store.addTool(p.id, tool({}), 'editor')).toThrow(); // one override per detected tool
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
    store.addService(
      glisk.id,
      service({
        name: 'Supabase',
        url: 'https://supabase.com/dashboard/project/qwerty',
        mcpId: 'qwertyuiop',
        note: 'Main database and auth',
      }),
    );
    store.addService(glisk.id, service({ name: 'Stripe', note: 'Ask Olga about refunds', noteVisible: false }));
    store.addTool(glisk.id, tool({ name: 'Figma desktop', note: 'Private shortcut zebra', noteVisible: false }));
    store.addNote(glisk.id, noteBody('Why not Clerk', 'Too expensive at our volume'));
    store.addNote(glisk.id, noteBody('Private walrus'), false);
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

  it('hides notes that are not visible to Claude everywhere, and only from Claude', async () => {
    const id = reader.resolve('glisk').project!.id;
    const claude = new ProjectReader(store, noActivity, 'claude');
    for (const word of ['olga', 'zebra', 'walrus']) {
      expect(reader.search(word)).toHaveLength(1);
      expect(claude.search(word)).toEqual([]);
      expect(JSON.stringify(reader.listSummaries()).toLowerCase()).toContain(word);
      expect(JSON.stringify(claude.listSummaries()).toLowerCase()).not.toContain(word);
      expect(JSON.stringify(await reader.getDetail(id)).toLowerCase()).toContain(word);
      expect(JSON.stringify(await claude.getDetail(id)).toLowerCase()).not.toContain(word);
    }
    expect((await claude.getDetail(id))?.services[0].note).toBe('Main database and auth');
  });

  it('hides and shows a note without touching its text', async () => {
    const id = reader.resolve('glisk').project!.id;
    const claude = new ProjectReader(store, noActivity, 'claude');
    const [first] = store.listNotes(id);
    store.setNoteVisible(first.id, false);
    expect((await claude.getDetail(id))?.notes).toEqual([]);
    store.updateNote(first.id, noteBody('Edited while hidden'));
    expect(claude.search('edited')).toEqual([]);
    store.setNoteVisible(first.id, true);
    expect(claude.search('edited')).toHaveLength(1);
  });

  it('hides a project from Claude everywhere when its MCP access is off, and only from Claude', async () => {
    const id = reader.resolve('glisk').project!.id;
    const claude = new ProjectReader(store, noActivity, 'claude');
    store.updateProject(id, { mcpVisible: false });
    expect(store.getProject(id)!.mcpVisible).toBe(false);
    expect(reader.listSummaries().map((s) => s.id)).toContain(id);
    expect(claude.listSummaries().map((s) => s.id)).not.toContain(id);
    expect(await claude.getDetail(id)).toBeNull();
    expect(claude.getTools(id)).toEqual([]);
    expect(claude.resolve('glisk').project).toBeNull();
    expect(claude.search('supabase')).toEqual([]);
    expect(reader.search('supabase')).toHaveLength(1);
    store.updateProject(id, { mcpVisible: true });
    expect(claude.resolve('glisk').project?.id).toBe(id);
  });

  it('keeps the icon the user picked until it is reset', () => {
    const id = reader.resolve('glisk').project!.id;
    expect(store.getProject(id)!.customIconAt).toBeNull();
    store.setProjectIcon(id, 'image/png', new Uint8Array([1, 2, 3]));
    store.setProjectIcon(id, 'image/svg+xml', new Uint8Array([4, 5]));
    expect(store.getProjectIcon(id)).toEqual({ mime: 'image/svg+xml', data: new Uint8Array([4, 5]) });
    expect(reader.listSummaries().find((s) => s.id === id)!.customIconAt).not.toBeNull();
    store.clearProjectIcon(id);
    expect(store.getProjectIcon(id)).toBeNull();
    expect(store.getProject(id)!.customIconAt).toBeNull();
  });

  it('adds the manual stack to the detected one', () => {
    const idea = reader.resolve('tracker').project!;
    store.updateProject(idea.id, { manualStack: ['Expo', 'Supabase'] });
    store.updateProject(reader.resolve('glisk').project!.id, { manualStack: ['nextjs', 'Cobol'] });
    const byName = Object.fromEntries(reader.listSummaries().map((p) => [p.name, p]));
    expect(byName['Habit tracker'].stack).toEqual([
      { id: 'manual', label: 'Expo', details: ['Supabase'], category: 'platform' },
    ]);
    expect(byName.glisk.stack[0].label).toBe('Next.js 15');
    // "nextjs" is already detected as "Next.js 15".
    expect(byName.glisk.stack.filter((s) => s.id === 'manual')).toEqual([
      { id: 'manual', label: 'Cobol', details: [], category: 'platform' },
    ]);
  });

  it('searches services, notes and READMEs', () => {
    expect(reader.search('supabase').map((h) => h.projectName)).toEqual(['glisk']);
    expect(reader.search('clerk')[0].matches[0].field).toBe('note:Why not Clerk');
    expect(reader.search('design engineering')[0].projectName).toBe('blog');
    expect(reader.search('supabase blog')).toEqual([]);
  });

  it('returns a detail card', async () => {
    const id = reader.resolve('glisk').project!.id;
    const d = await reader.getDetail(id);
    expect(d?.services[0].mcpId).toBe('qwertyuiop');
    expect(d?.notes.map((n) => n.visible)).toEqual([true, false]);
    expect(d?.tools.map((t) => t.name)).toEqual(['VS Code', 'Figma desktop']);
  });
});

describe('migrations', () => {
  it('v2 turns design / database / tracker links into services, v3 turns prod into a project link', () => {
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
      UPDATE projects SET next_step = 'Finish payments';
      INSERT INTO decisions (id, project_id, decision, decided_at, created_at, updated_at)
        VALUES ('d1', 'p1', 'Use Supabase', '2026-10-01', 'x', 'x');
      INSERT INTO services (id, project_id, name, position, created_at, updated_at) VALUES ('s1', 'p1', 'Supabase', 0, 'x', 'x');
      PRAGMA user_version = 1;
    `);
    v1.close();

    const store = new Store(openDatabase(file));
    expect(store.listLinks('p1').map((l) => [l.name, l.url])).toEqual([['production', 'glisk.app']]);
    expect(store.listServices('p1').map((s) => [s.name, s.note, s.type, s.url, s.noteVisible])).toEqual([
      ['Supabase', '', 'other', '', true],
      ['Figma', 'Design', 'design', 'https://www.figma.com/design/abc', true],
      ['Linear', 'Tracker', 'tracker', 'linear.app/glisk', true],
    ]);
    // Next steps and decisions left the interface, not the database.
    expect(store.db.prepare('SELECT next_step FROM projects').get()).toEqual({ next_step: 'Finish payments' });
    expect(store.db.prepare('SELECT decision FROM decisions').get()).toEqual({ decision: 'Use Supabase' });
    store.close();
  });
});

describe('migration v4', () => {
  it('keeps notes written before it and leaves them visible', () => {
    const file = path.join(tempDir(), 'v3.db');
    const store = new Store(openDatabase(file));
    const p = store.createProject({ name: 'x' });
    store.addNote(p.id, noteBody('Old note'));
    store.db.exec(
      'DROP TABLE project_icons; ALTER TABLE projects DROP COLUMN mcp_visible; ALTER TABLE notes DROP COLUMN visible; ALTER TABLE projects DROP COLUMN deleted_tools; PRAGMA user_version = 3',
    );
    store.close();
    const upgraded = new Store(openDatabase(file));
    expect(upgraded.listNotes(p.id).map((n) => [noteTitle(n.body), n.visible])).toEqual([['Old note', true]]);
    upgraded.close();
  });
});

describe('technologies', () => {
  it('drops versions but not parts of the name', () => {
    const names = [
      'Next.js 15',
      'Expo SDK 54',
      'Unity 6000.0.23f1',
      'React Native 0.76',
      'Dart 3.5',
      'AI SDK',
      'Tailwind',
      'Three.js',
    ];
    expect(names.map(technologyName)).toEqual([
      'Next.js',
      'Expo',
      'Unity',
      'React Native',
      'Dart',
      'AI SDK',
      'Tailwind',
      'Three.js',
    ]);
  });

  it('gives a technology one color whatever its version and spelling', () => {
    expect(['TypeScript', 'typescript', 'TypeScript 5.9'].map(technologyTone)).toEqual(['blue', 'blue', 'blue']);
    expect(['Next.js 15', 'Next.js 16', 'NextJS'].map(technologyTone)).toEqual(['green', 'green', 'green']);
    expect(technologyTone('Something new 2')).toBe(technologyTone('something new'));
    expect(technologyTone('Something new')).not.toBe('red');
  });
});

describe('fitting tags', () => {
  const fit = (widths: number[], room: number) => fitTags(widths, room, 4, 30, 3);
  it('shows up to three, even when there is room for more', () => {
    expect(fit([], 100)).toBe(0);
    expect(fit([50, 50], 104)).toBe(2);
    expect(fit([50, 50, 50], 158)).toBe(3);
    expect(fit([50, 50, 50, 50], 1000)).toBe(3);
  });
  it('makes room for the counter only when something is hidden', () => {
    expect(fit([50, 50, 50, 50], 191)).toBe(2); // three tags and the counter need 192
    expect(fit([50, 50, 50, 50], 192)).toBe(3);
    expect(fit([50, 50, 50], 157)).toBe(2);
    expect(fit([50, 50], 103)).toBe(1);
  });
  it('always shows at least one', () => {
    expect(fit([500], 100)).toBe(1);
    expect(fit([500, 50], 100)).toBe(1);
  });
});

describe('data folder after the rename', () => {
  it('copies the old database with its write-ahead log, once, and leaves the original alone', () => {
    const oldDir = path.join(tempDir(), 'Project Organizer');
    const newDir = path.join(tempDir(), 'Projectory');
    const old = new Store(openDatabase(path.join(oldDir, 'projects.db')));
    old.createProject({ name: 'Glisk' });
    // The old app is still open here, so the row may exist only in the WAL file.
    expect(copyLegacyData(oldDir, newDir)).toBe(true);

    const fresh = new Store(openDatabase(path.join(newDir, 'projects.db')));
    expect(fresh.listProjects().map((p) => p.name)).toEqual(['Glisk']);
    fresh.createProject({ name: 'Only in the new one' });
    expect(old.listProjects()).toHaveLength(1);
    expect(copyLegacyData(oldDir, newDir)).toBe(false);
    expect(fresh.listProjects()).toHaveLength(2);
    old.close();
    fresh.close();
  });

  it('does nothing on a fresh install and fails loudly on a broken database', () => {
    const newDir = path.join(tempDir(), 'Projectory');
    expect(copyLegacyData(path.join(tempDir(), 'nope'), newDir)).toBe(false);
    const oldDir = tempDir();
    fs.writeFileSync(path.join(oldDir, 'projects.db'), 'this is not a database at all, just some text');
    expect(() => copyLegacyData(oldDir, newDir)).toThrow();
    expect(fs.existsSync(path.join(newDir, 'projects.db'))).toBe(false);
  });
});

describe('local tools', () => {
  const files = (name: string) => createProjectFiles(path.join(FIXTURES, name));
  const names = (name: string) => detectTools(files(name), { editor: 'vscode' }).map((t) => t.name);

  it('finds the editor and Unity, but guesses no dev server', () => {
    expect(names('unity-game')).toEqual(['VS Code', 'Unity']);
    expect(names('flutter-app')).toEqual(['VS Code']);
    const dir = tempDir();
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ scripts: { dev: 'vite --port 4000' }, devDependencies: { vite: '^8.0.0' } }),
    );
    expect(detectTools(createProjectFiles(dir), { editor: 'cursor' })).toMatchObject([{ name: 'Cursor', target: dir }]);
  });

  it('replaces a detected tool with the edited copy and flags missing paths', () => {
    const base = { projectId: 'p', position: 0, createdAt: '', updatedAt: '' };
    const detected = detectTools(files('unity-game'), { editor: 'vscode' });
    const gone = path.join(tempDir(), 'gone');
    const merged = mergeTools(detected, [
      { ...base, id: 't1', ...tool({ name: 'My editor', type: 'editor', target: gone }), detectedKey: 'editor' },
      { ...base, id: 't2', ...tool({ name: 'API', type: 'server', target: 'localhost:8000' }), detectedKey: null },
    ]);
    expect(merged.map((t) => [t.id, t.name, t.stored, t.missing])).toEqual([
      ['t1', 'My editor', true, true],
      ['detected:unity', 'Unity', false, false],
      ['t2', 'API', true, false],
    ]);
  });
});

describe('deleting tools', () => {
  it('hides a detected tool from the window and Claude until it is restored', async () => {
    const store = new Store(openDatabase(':memory:'));
    const p = store.createProject({ path: path.join(FIXTURES, 'unity-game') });
    const other = store.createProject({ path: path.join(FIXTURES, 'flutter-app') });
    const user = new ProjectReader(store);
    const claude = new ProjectReader(store, undefined, 'claude');
    const names = (reader: ProjectReader, id = p.id) => reader.getTools(id).map((t) => t.name);
    expect(names(user)).toEqual(['VS Code', 'Unity']);

    // The user's edit of the tool goes away too, so nothing of it is left to find.
    store.addTool(p.id, tool({ name: 'My editor', type: 'editor', target: '/x', note: 'secretnote' }), 'editor');
    store.addTool(p.id, tool({ name: 'API', type: 'server', target: 'localhost:8000' }));
    store.deleteDetectedTool(p.id, 'editor');
    store.deleteDetectedTool(p.id, 'editor');
    expect(store.getProject(p.id)!.deletedTools).toEqual(['editor']);
    for (const reader of [user, claude]) {
      expect(names(reader)).toEqual(['Unity', 'API']);
      expect((await reader.getDetail(p.id))!.tools.map((t) => t.name)).toEqual(['Unity', 'API']);
      expect(reader.listSummaries().find((s) => s.id === p.id)!.keywords).not.toContain('secretnote');
    }
    expect(names(user, other.id)).toEqual(['VS Code']); // other projects keep theirs
    expect(user.getDeletedTools(p.id).map((t) => t.key)).toEqual(['editor']);
    expect(user.getDeletedTools(other.id)).toEqual([]);

    store.restoreDetectedTool(p.id, 'editor');
    expect(names(user)).toEqual(['VS Code', 'Unity', 'API']);
    expect(user.getDeletedTools(p.id)).toEqual([]);
  });

  it('upgrades a v4 database and keeps its tools', () => {
    const file = path.join(tempDir(), 'projects.db');
    const old = new Store(openDatabase(file));
    const p = old.createProject({ name: 'Old' });
    old.addTool(p.id, tool({ name: 'API', type: 'server', target: 'localhost:8000' }));
    old.db.exec(
      'DROP TABLE project_icons; ALTER TABLE projects DROP COLUMN mcp_visible; ALTER TABLE projects DROP COLUMN deleted_tools; PRAGMA user_version = 4',
    );
    old.close();
    // MCP never migrates, so it has to read the old database as it is.
    const readOnly = new Store(openDatabase(file, { readOnly: true }));
    expect(readOnly.getProject(p.id)!.deletedTools).toEqual([]);
    expect(readOnly.getProject(p.id)).toMatchObject({ mcpVisible: true, customIconAt: null });
    expect(readOnly.getProjectIcon(p.id)).toBeNull();
    readOnly.close();
    const store = new Store(openDatabase(file));
    store.deleteDetectedTool(p.id, 'unity');
    expect(store.getProject(p.id)!.deletedTools).toEqual(['unity']);
    expect(store.listTools(p.id).map((t) => t.name)).toEqual(['API']);
    store.close();
  });
});

describe('real image size', () => {
  /** Draws with `color(x, y)` (0–255, gray), enlarged `by` times, with a plain border of `margin` pixels. */
  const draw = (size: number, color: (x: number, y: number) => number, by = 1, margin = 0) => {
    const full = size * by + margin * 2;
    const pixels = new Uint8Array(full * full * 4).fill(255);
    for (let y = 0; y < size * by; y++) {
      for (let x = 0; x < size * by; x++) {
        const at = ((y + margin) * full + x + margin) * 4;
        pixels.fill(color(Math.floor(x / by), Math.floor(y / by)), at, at + 3);
      }
    }
    return enlargedBy(pixels, full, full);
  };
  const noise = (x: number, y: number) => (x * 31 + y * 17 + x * y * 7) % 251;
  const circle = (x: number, y: number) => Math.max(0, Math.min(255, (Math.hypot(x - 32, y - 32) - 28) * 128));

  it('sees through pixels that were enlarged, also with a margin', () => {
    expect(draw(20, noise, 8)).toBe(8);
    expect(draw(20, noise, 8, 10)).toBe(8);
    expect(draw(40, noise, 2)).toBe(2);
  });
  it('leaves normal images alone', () => {
    expect(draw(64, noise)).toBe(1);
    expect(draw(64, circle)).toBe(1); // smooth edges
    expect(draw(64, () => 7)).toBe(1); // one color
    expect(draw(4, (x, y) => ((x + y) % 2) * 255, 32)).toBe(1); // big squares are a logo, not pixels
  });
  it('reads the largest picture of an .ico', () => {
    const entry = (w: number) => [w, w, ...Array<number>(14).fill(0)];
    expect(icoSize(Uint8Array.from([0, 0, 1, 0, 2, 0, ...entry(16), ...entry(48)]))).toBe(48);
    expect(icoSize(Uint8Array.from([0, 0, 1, 0, 1, 0, ...entry(0)]))).toBe(256);
    expect(icoSize(Uint8Array.from([0, 0, 1, 0, 9, 0]))).toBe(0);
    expect(icoSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0]))).toBe(0);
    expect(icoSize(new Uint8Array())).toBe(0);
  });
});

describe('project icons', () => {
  it('moves on to the next icon when one does not suit', () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, 'web', 'public'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'public'));
    for (const f of ['public/icon.png', 'public/favicon.ico', 'web/public/logo.png'])
      fs.writeFileSync(path.join(dir, f), 'x');
    const find = (...rejected: string[]) => {
      const file = findProjectIcon(createProjectFiles(dir), (f) => !rejected.includes(path.basename(f)));
      return file && path.basename(file);
    };
    expect(find()).toBe('icon.png');
    expect(find('icon.png')).toBe('favicon.ico');
    expect(find('icon.png', 'favicon.ico')).toBe('logo.png');
    expect(find('icon.png', 'favicon.ico', 'logo.png')).toBeNull();
  });

  it('prefers the icon declared by Expo and stays inside the project folder', () => {
    const parent = tempDir();
    const dir = path.join(parent, 'app');
    fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
    expect(findProjectIcon(createProjectFiles(dir))).toBeNull();
    fs.writeFileSync(path.join(parent, 'secret.png'), 'x');
    fs.writeFileSync(path.join(dir, 'public', 'favicon.ico'), 'x');
    fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ expo: { icon: '../secret.png' } }));
    expect(path.basename(findProjectIcon(createProjectFiles(dir))!)).toBe('favicon.ico');
    fs.writeFileSync(path.join(dir, 'brand.png'), 'x');
    fs.writeFileSync(path.join(dir, 'app.json'), JSON.stringify({ expo: { icon: './brand.png' } }));
    expect(path.basename(findProjectIcon(createProjectFiles(dir))!)).toBe('brand.png');
  });
});

describe('notes', () => {
  const text = (t: string, ...marks: object[]) => ({ type: 'text', text: t, marks });
  const p = (...content: object[]) => ({ type: 'paragraph', content });
  const body = JSON.stringify({
    type: 'doc',
    content: [
      p(),
      { type: 'heading', attrs: { level: 2 }, content: [text('Launch plan')] },
      p(
        text('Ship '),
        text('soon', { type: 'bold' }),
        text(', see '),
        text('docs', { type: 'link', attrs: { href: 'https://x.y' } }),
      ),
      {
        type: 'taskList',
        content: [
          { type: 'taskItem', attrs: { checked: true }, content: [p(text('Payments'))] },
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [
              p(text('Store page')),
              { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('Screenshots'))] }] },
            ],
          },
        ],
      },
      { type: 'codeBlock', attrs: { language: 'sh' }, content: [text('npm run dist')] },
      { type: 'blockquote', content: [p(text('one')), p(text('two'))] },
    ],
  });

  it('turns into Markdown for Claude', () => {
    expect(noteToMarkdown(body)).toBe(
      [
        '## Launch plan',
        'Ship **soon**, see [docs](https://x.y)',
        '- [x] Payments\n- [ ] Store page\n      - Screenshots',
        '```sh\nnpm run dist\n```',
        '> one\n> \n> two',
      ].join('\n\n'),
    );
  });

  it('takes the title from the first line with text', () => {
    expect(noteTitle(body)).toBe('Launch plan');
    expect(noteToText(body)).toContain('Payments\nStore page\nScreenshots');
    for (const bad of ['', 'not json', '{}', 'null', '[]'])
      expect([noteTitle(bad), noteToMarkdown(bad)]).toEqual(['', '']);
  });
});

describe('git branches', () => {
  it('lists branches and reads the log of one without checking it out', async () => {
    const dir = tempDir();
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
        cwd: dir,
        stdio: 'pipe',
      });
    git('init', '-b', 'main');
    git('commit', '--allow-empty', '-m', 'first');
    git('checkout', '-b', 'feature/trim');
    git('commit', '--allow-empty', '-m', 'second');
    git('checkout', 'main');
    const info = await getGitInfo(dir);
    expect(info?.branch).toBe('main');
    expect([...(info?.branches ?? [])].sort()).toEqual(['feature/trim', 'main']);
    expect(info?.commits.map((c) => c.subject)).toEqual(['first']);
    expect((await getCommits(dir, 5, 'feature/trim')).map((c) => c.subject)).toEqual(['second', 'first']);
    expect(await getCommits(dir, 5, '--all')).toEqual([]);
    expect((await getGitInfo(dir))?.branch).toBe('main');
  }, 20000);

  it('says there are more commits only when some did not fit', async () => {
    const dir = tempDir();
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
        cwd: dir,
        stdio: 'pipe',
      });
    git('init', '-b', 'main');
    for (const subject of ['one', 'two']) git('commit', '--allow-empty', '-m', subject);
    expect(await getGitInfo(dir, 2)).toMatchObject({ moreCommits: false });
    git('commit', '--allow-empty', '-m', 'three');
    const info = await getGitInfo(dir, 2);
    expect(info?.moreCommits).toBe(true);
    expect(info?.commits.map((c) => c.subject)).toEqual(['three', 'two']);
  }, 20000);

  it('counts the lines changed in each uncommitted file', async () => {
    const dir = tempDir();
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
        cwd: dir,
        stdio: 'pipe',
      });
    git('init', '-b', 'main');
    fs.writeFileSync(path.join(dir, 'app.ts'), 'a\nb\nc\n');
    git('add', '.');
    git('commit', '-m', 'first');
    fs.writeFileSync(path.join(dir, 'app.ts'), 'a\nB\nc\nd\n');
    fs.writeFileSync(path.join(dir, 'new.ts'), 'x\n');
    const info = await getGitInfo(dir);
    expect(info?.changes).toEqual([
      { path: 'app.ts', kind: 'modified', added: 2, removed: 1 },
      { path: 'new.ts', kind: 'untracked' },
    ]);
  }, 20000);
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
    expect(serviceTypeFromUrl('https://glisk.youtrack.cloud/agiles')).toBe('tracker');
    expect(serviceTypeFromUrl('https://example.com')).toBeNull();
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
  it('works with a whole disk as the scan root (C:\\ on Windows, / on macOS)', () => {
    const disk = path.parse(path.resolve('/')).root;
    expect(folderGroup(path.join(disk, 'Work', 'clients', 'x'), [disk])).toBe('Work / clients');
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

  it('parses line counts', () => {
    const stats = parseNumstat('42\t8\tsrc/app page.tsx\x000\t120\told.ts\x00-\t-\tlogo.png\x00');
    expect([...stats]).toEqual([
      ['src/app page.tsx', { added: 42, removed: 8 }],
      ['old.ts', { added: 0, removed: 120 }],
    ]);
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

  it.each([
    'abcd1234efgh',
    'https://supabase.com/dashboard/project/abc',
    'SUPABASE_SERVICE_KEY',
    'op://Private/Supabase',
  ])('does not flag %s', (v) => {
    expect(detectSecret(v)).toBeNull();
  });
});

describe('text helpers', () => {
  it('reads the environment from a link name', () => {
    expect(['Production', 'prod eu', 'staging', 'Preview', 'App Store', 'products'].map(linkEnvironment)).toEqual([
      'production',
      'production',
      'staging',
      'staging',
      'other',
      'other',
    ]);
  });

  it('scores fuzzy matches', () => {
    expect(fuzzyScore('gl', 'Glisk')).toBeGreaterThan(fuzzyScore('gl', 'Angle')!);
    expect(fuzzyScore('gsk', 'Glisk')).not.toBeNull();
    expect(fuzzyScore('xyz', 'Glisk')).toBeNull();
  });

  it('normalizes URLs and rejects unsafe schemes', () => {
    expect(normalizeUrl('glisk.app')).toBe('https://glisk.app');
    expect(normalizeUrl('http://x.y')).toBe('http://x.y');
    expect(normalizeUrl('localhost:5173')).toBe('http://localhost:5173');
    expect(normalizeUrl('localhost:alert(1)')).toBeNull();
    expect(normalizeUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeUrl('just words')).toBeNull();
  });
});
