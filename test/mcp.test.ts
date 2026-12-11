import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../src/core/db';
import { ProjectReader } from '../src/core/reader';
import { Store } from '../src/core/store';
import { createMcpServer, TOOL_DESCRIPTIONS } from '../src/mcp/server';
import { noteToMarkdown } from '../src/shared/notes';

const FIXTURES = path.join(__dirname, 'fixtures');
let tmp: string;
let dbPath: string;

function seed(file: string) {
  const store = new Store(openDatabase(file));
  const glisk = store.createProject({ path: path.join(FIXTURES, 'next-app') });
  store.updateProject(glisk.id, { name: 'Glisk' });
  store.addLink(glisk.id, { name: 'production', url: 'https://glisk.app' });
  store.addService(glisk.id, {
    name: 'Supabase',
    url: '',
    type: 'database',
    environment: 'other',
    noteVisible: true,
    mcpId: 'qwertyuiop',
    note: 'Database and auth',
  });
  store.addTool(glisk.id, { name: 'Blender', type: 'app', target: '', note: 'hidden zebra', noteVisible: false });
  store.addNote(
    glisk.id,
    JSON.stringify({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Auth' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Rejected Clerk', marks: [{ type: 'bold' }] }] },
      ],
    }),
  );
  store.addNote(
    glisk.id,
    JSON.stringify({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'private zebra' }] }],
    }),
    false,
  );
  // Left over from older versions: Claude must not see what the window no longer shows.
  store.db.prepare("UPDATE projects SET next_step = 'legacy step'").run();
  store.db
    .prepare(
      "INSERT INTO decisions (id, project_id, decision, decided_at, created_at, updated_at) VALUES ('d', ?, 'legacy decision', 'x', 'x', 'x')",
    )
    .run(glisk.id);
  const carrot = store.createProject({ path: path.join(FIXTURES, 'expo-app') });
  store.updateProject(carrot.id, { status: 'paused' });
  store.createProject({ name: 'Habit tracker' });
  // A folder with instructions for agents: shown as they are on disk.
  const agentDir = path.join(path.dirname(file), 'orbit');
  fs.mkdirSync(agentDir);
  fs.writeFileSync(path.join(agentDir, 'CLAUDE.md'), '# Orbit\n\nRun pnpm dev on port 4100.\n');
  fs.writeFileSync(path.join(agentDir, 'AGENTS.md'), 'Use the falcon query builder.\n');
  store.createProject({ path: agentDir });
  store.close();
}

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'po-mcp-'));
  dbPath = path.join(tmp, 'projects.db');
  seed(dbPath);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function connectInMemory(file = dbPath) {
  const server = createMcpServer(
    () => {
      const store = new Store(openDatabase(file, { readOnly: true }));
      return { reader: new ProjectReader(store, undefined, 'claude'), close: () => store.close() };
    },
    '1',
    () => {
      const store = new Store(openDatabase(file));
      return { reader: new ProjectReader(store, undefined, 'claude'), store, close: () => store.close() };
    },
  );
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(b);
  return client;
}

const textOf = (res: unknown) => (res as { content: { text: string }[] }).content[0].text;

describe('MCP tools', () => {
  it('exposes three read-only tools and five that write', async () => {
    const client = await connectInMemory();
    const { tools } = await client.listTools();
    const readOnly = ['get_project', 'list_projects', 'search'];
    expect(tools.map((t) => t.name).sort()).toEqual(
      [...readOnly, 'add_link', 'add_note', 'add_tool', 'update_note', 'update_project'].sort(),
    );
    for (const t of tools) {
      expect(t.annotations?.readOnlyHint).toBe(readOnly.includes(t.name));
      expect(t.description).toBe(TOOL_DESCRIPTIONS[t.name as keyof typeof TOOL_DESCRIPTIONS]);
    }
  });

  it('list_projects returns all projects and filters by status', async () => {
    const client = await connectInMemory();
    const all = JSON.parse(textOf(await client.callTool({ name: 'list_projects', arguments: {} })));
    expect(all.count).toBe(4);
    const paused = JSON.parse(
      textOf(await client.callTool({ name: 'list_projects', arguments: { status: 'paused' } })),
    );
    expect(paused.projects.map((p: { name: string }) => p.name)).toEqual(['carrot']);
  });

  it('get_project returns links, services with MCP ids, notes and stack', async () => {
    const client = await connectInMemory();
    const card = JSON.parse(textOf(await client.callTool({ name: 'get_project', arguments: { project: 'glisk' } })));
    expect(card.name).toBe('Glisk');
    expect(card.services[0]).toMatchObject({
      name: 'Supabase',
      type: 'database',
      mcp_id: 'qwertyuiop',
      note: 'Database and auth',
    });
    expect(card.notes[0]).toMatchObject({ title: 'Auth', text: 'Auth\n\n**Rejected Clerk**' });
    expect(card.stack[0].main).toBe('Next.js 15');
    expect(card.links).toEqual([{ name: 'production', url: 'https://glisk.app' }]);
    expect(card.local_tools.map((t: { name: string }) => t.name)).toContain('Blender');
    expect(JSON.stringify(card)).not.toMatch(/zebra|legacy (step|decision)/);
  });

  it('get_project includes CLAUDE.md and AGENTS.md from the folder, and search finds their text', async () => {
    const client = await connectInMemory();
    const card = JSON.parse(textOf(await client.callTool({ name: 'get_project', arguments: { project: 'orbit' } })));
    expect(card.instruction_files).toEqual([
      { file: 'CLAUDE.md', text: '# Orbit\n\nRun pnpm dev on port 4100.\n' },
      { file: 'AGENTS.md', text: 'Use the falcon query builder.\n' },
    ]);
    const res = JSON.parse(textOf(await client.callTool({ name: 'search', arguments: { query: 'falcon' } })));
    expect(res.results[0]).toMatchObject({ name: 'orbit', matches: [{ field: 'file:AGENTS.md' }] });
  });

  it('get_project explains when nothing matches', async () => {
    const client = await connectInMemory();
    expect(textOf(await client.callTool({ name: 'get_project', arguments: { project: 'nonexistent' } }))).toMatch(
      /list_projects/,
    );
  });

  it('search finds projects by note text and skips hidden or retired data', async () => {
    const client = await connectInMemory();
    const res = JSON.parse(textOf(await client.callTool({ name: 'search', arguments: { query: 'clerk' } })));
    expect(res.results[0].name).toBe('Glisk');
    for (const query of ['zebra', 'legacy step', 'legacy decision'])
      expect(textOf(await client.callTool({ name: 'search', arguments: { query } }))).toMatch(/^Nothing found/);
  });

  it('reports missing data instead of failing', async () => {
    const server = createMcpServer(() => null);
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(b);
    expect(textOf(await client.callTool({ name: 'list_projects', arguments: {} }))).toMatch(/no data yet/);
  });
});

describe('MCP writes', () => {
  /** A fresh copy of the sample data, so the read tests above never see these changes. */
  async function fresh() {
    const dir = fs.mkdtempSync(path.join(tmp, 'w-'));
    const file = path.join(dir, 'projects.db');
    seed(file);
    const client = await connectInMemory(file);
    const call = async (name: string, args: Record<string, unknown>) =>
      textOf(await client.callTool({ name, arguments: args }));
    const store = () => new Store(openDatabase(file, { readOnly: true }));
    const glisk = () => {
      const s = store();
      const p = s.listProjects().find((x) => x.name === 'Glisk')!;
      const out = { record: p, notes: s.listNotes(p.id), links: s.listLinks(p.id), tools: s.listTools(p.id) };
      s.close();
      return out;
    };
    return { call, glisk };
  }

  it('adds a note from Markdown and shows it in get_project', async () => {
    const { call, glisk } = await fresh();
    const res = JSON.parse(await call('add_note', { project: 'glisk', text: '# Launch\n\n- [ ] Record **video**' }));
    expect(res.saved).toMatch(/Launch/);
    const note = glisk().notes.find((n) => n.id === res.note_id)!;
    expect(noteToMarkdown(note.body)).toBe('# Launch\n\n- [ ] Record **video**');
    const card = JSON.parse(await call('get_project', { project: 'glisk' }));
    expect(card.notes.map((n: { title: string }) => n.title)).toContain('Launch');
  });

  it('adds a hidden note that Claude cannot read afterwards', async () => {
    const { call, glisk } = await fresh();
    await call('add_note', { project: 'glisk', text: 'Secret plan walrus', visible_to_claude: false });
    expect(glisk().notes.some((n) => !n.visible && n.body.includes('walrus'))).toBe(true);
    expect(await call('search', { query: 'walrus' })).toMatch(/^Nothing found/);
  });

  it('edits a note by id or title and never touches a hidden one', async () => {
    const { call, glisk } = await fresh();
    const card = JSON.parse(await call('get_project', { project: 'glisk' }));
    const id = card.notes[0].id;
    expect(await call('update_note', { project: 'glisk', note: id, text: 'Auth\n\nWe use Supabase auth' })).toMatch(
      /updated/,
    );
    expect(noteToMarkdown(glisk().notes.find((n) => n.id === id)!.body)).toBe('Auth\n\nWe use Supabase auth');
    expect(await call('update_note', { project: 'glisk', note: 'auth', visible_to_claude: false })).toMatch(/hidden/);
    expect(glisk().notes.find((n) => n.id === id)!.visible).toBe(false);
    // The hidden note from the seed: Claude cannot see it, so it cannot find or overwrite it.
    const hidden = glisk().notes.find((n) => n.body.includes('private zebra'))!;
    expect(await call('update_note', { project: 'glisk', note: hidden.id, text: 'gone' })).toMatch(/No single note/);
    expect(glisk().notes.find((n) => n.id === hidden.id)!.body).toContain('private zebra');
  });

  it('adds links and tools, and refuses what is not a link', async () => {
    const { call, glisk } = await fresh();
    expect(await call('add_link', { project: 'glisk', url: 'staging.glisk.app', name: 'staging' })).toMatch(/added/);
    expect(await call('add_link', { project: 'glisk', url: 'not a link' })).toMatch(/not a web address/);
    expect(glisk().links.map((l) => [l.name, l.url])).toEqual([
      ['production', 'https://glisk.app'],
      ['staging', 'https://staging.glisk.app'],
    ]);
    await call('add_tool', { project: 'glisk', name: 'API', type: 'server', target: 'localhost:8000' });
    expect(glisk().tools.map((t) => [t.name, t.type, t.target])).toContainEqual(['API', 'server', 'localhost:8000']);
  });

  it('refuses secrets and saves nothing', async () => {
    const { call, glisk } = await fresh();
    const before = glisk();
    const key = 'sk_live_' + 'a'.repeat(24);
    expect(await call('add_note', { project: 'glisk', text: `Stripe key ${key}` })).toMatch(/never stores secrets/);
    expect(await call('add_tool', { project: 'glisk', name: 'x', type: 'other', note: key })).toMatch(/secrets/);
    expect(glisk().notes).toHaveLength(before.notes.length);
    expect(glisk().tools).toHaveLength(before.tools.length);
  });

  it('renames a project and hides it from Claude', async () => {
    const { call } = await fresh();
    expect(await call('update_project', { project: 'glisk', name: 'Glisk 2' })).toMatch(/renamed to "Glisk 2"/);
    expect(await call('update_project', { project: 'glisk 2', visible_to_claude: false })).toMatch(/hidden/);
    expect(await call('get_project', { project: 'glisk 2' })).toMatch(/No project matches/);
    // Hidden from Claude, so Claude cannot change it any more either.
    expect(await call('add_note', { project: 'glisk 2', text: 'x' })).toMatch(/No project matches/);
  });
});

// End-to-end: the built server launched exactly as Claude launches it (Electron binary in Node mode).
const builtServer = path.join(__dirname, '..', 'out', 'mcp', 'server.cjs');
const electronBin = (() => {
  try {
    return String(
      spawnSync(process.execPath, ['-e', 'process.stdout.write(require("electron"))'], {
        cwd: path.join(__dirname, '..'),
      }).stdout,
    );
  } catch {
    return '';
  }
})();

describe.runIf(fs.existsSync(builtServer) && electronBin && fs.existsSync(electronBin))(
  'MCP over stdio (built)',
  () => {
    it('answers list_projects when launched via Electron with ELECTRON_RUN_AS_NODE', async () => {
      const transport = new StdioClientTransport({
        command: electronBin,
        args: [builtServer],
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PROJECTORY_DB: dbPath } as Record<string, string>,
      });
      const client = new Client({ name: 'e2e', version: '1' });
      await client.connect(transport);
      const res = JSON.parse(textOf(await client.callTool({ name: 'list_projects', arguments: {} })));
      expect(res.count).toBe(4);
      // The built entry point must use the restricted reader too.
      const card = textOf(await client.callTool({ name: 'get_project', arguments: { project: 'glisk' } }));
      expect(card).toMatch(/Blender/);
      expect(card).not.toMatch(/zebra|legacy (step|decision)/);
      await client.close();
    }, 20000);
  },
);
