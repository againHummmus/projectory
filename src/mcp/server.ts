// MCP server. Three tools read; five write what the user asks for (notes, links, local tools, a project's name and
// visibility). Fewer tools, fewer wrong calls.
// Tool descriptions are UX: they decide whether Claude picks the right tool. See test/mcp.test.ts.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ProjectReader } from '../core/reader';
import type { Store } from '../core/store';
import { markdownToNote, noteTitle, noteToMarkdown } from '../shared/notes';
import { detectSecret } from '../shared/secrets';
import { normalizeUrl } from '../shared/text';
import {
  MCP_SERVER_NAME,
  STATUSES,
  TOOL_TYPES,
  type ProjectDetail,
  type ProjectSummary,
  type StackCategory,
  type ToolType,
} from '../shared/types';

export const SERVER_NAME = MCP_SERVER_NAME;

export const TOOL_DESCRIPTIONS = {
  list_projects:
    "List all of the user's projects tracked in Projectory: local code projects found on disk and ideas without a folder. " +
    'For each: id, name, status (active, idea, paused, shipped, abandoned), one-line description, tech stack, last activity, folder path ' +
    'and the folder group the user keeps it in (e.g. "Personal", "Work"). ' +
    'Use it when the user asks about their projects in general ("what am I working on", "which projects are paused", "what did I touch last week"), ' +
    'or when you need the exact name or id of a project before calling get_project.',
  get_project:
    'Get the full card of ONE project: status, folder path, tech stack and libraries (with the subfolder each part lives in), ' +
    'hosting and CI configs, design files, package managers, links (production, staging…), ' +
    'local tools (editor, Unity and the ones the user added), ' +
    "services with links, MCP ids and notes on what they are for (database, design file, tracker, hosting…; for example the Supabase project id to pass to the user's Supabase MCP), " +
    "the user's notes about the project, the project's own instructions for AI agents (CLAUDE.md, AGENTS.md, read from its folder) and live git state (branch, list of uncommitted files, unpushed commits, recent commits, GitHub URL). " +
    'Use it for any question about a specific project: its stack, where its database or design lives, which service does what, how to run it, what the user wrote down about it. ' +
    'Accepts the project name (case-insensitive, partial is fine) or id.',
  search:
    "Full-text search across ALL projects: names, descriptions, stacks, links, folder groups, local tools, services (name, note, MCP id, link), the user's notes, CLAUDE.md / AGENTS.md and README files. " +
    'Use it when the user asks which project uses or mentions something ("which projects use Supabase?", "where did I write about the launch?", "what has a Stripe integration?"), ' +
    'or when it is unclear which project a question is about. Returns matching projects with snippets; then call get_project for details.',
  update_project:
    'Rename a project in Projectory or hide it from Claude. Only when the user asks for it. The name is what the user sees in the project list (it does not rename the folder). ' +
    "Hiding (visible_to_claude: false) removes the project from everything you can read through Projectory, so you will not see it afterwards; only the user can turn it back on, in the project's Settings tab.",
  add_note:
    'Add a note to a project in Projectory, when the user asks you to write something down there (a decision, a plan, a summary of this conversation, how to run the project). ' +
    "Write Markdown: the first line becomes the note's title, so start with a short title line. Headings, lists, task lists, quotes, code blocks, bold, italic and links are kept. " +
    'Never put secrets (keys, tokens, passwords) in a note.',
  update_note:
    "Change one of the project's notes: replace its text, or hide it from Claude. Only when the user asks for it. " +
    'Find the note id with get_project. text replaces the WHOLE note: to change a part, take the note from get_project, edit it and send all of it back. ' +
    'Hiding (visible_to_claude: false) means you will not see the note afterwards; the user can show it again in the app.',
  add_link:
    'Add a link to where the project itself runs (production site, staging, app store page, docs site). Only when the user asks for it. ' +
    'Design files, databases, trackers and hosting dashboards are services, not links: tell the user to add those in the app.',
  add_tool:
    'Add a local tool to a project: a program or an address the user opens to work on it (an editor, a game engine, a dev server at localhost:5173, an app). Only when the user asks for it. ' +
    'target is a folder or file path on this computer, or an address for a dev server.',
} as const;

export type ReaderFactory = () => { reader: ProjectReader; close: () => void } | null;
/** A handle that may write. `reader` is still Claude's view, so hidden projects and notes cannot be changed. */
export type WriterFactory = () => { reader: ProjectReader; store: Store; close: () => void } | string | null;

const NO_DATA = 'Projectory has no data yet. Ask the user to open the Projectory app and add their project folders.';

function text(value: unknown) {
  return {
    content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
  };
}

const MAIN_STACK: StackCategory[] = ['platform', 'library', 'data'];
const stackOf = (p: ProjectSummary, ...categories: StackCategory[]) =>
  p.stack.filter((s) => categories.includes(s.category));
const namesOf = (p: ProjectSummary, category: StackCategory) => {
  const names = stackOf(p, category).flatMap((s) => [s.label, ...s.details]);
  return names.length ? names : undefined;
};

function brief(p: ProjectSummary) {
  return {
    id: p.id,
    name: p.name,
    status: p.status,
    description: p.description || undefined,
    stack:
      stackOf(p, ...MAIN_STACK)
        .map((s) => [s.label, ...s.details].join(', '))
        .join('; ') || undefined,
    last_activity: p.activity?.lastActivity ?? undefined,
    path: p.path ?? undefined,
    group: p.folderGroup ?? undefined,
    folder: p.folderState === 'missing' ? 'missing on disk' : p.folderState === 'none' ? 'no folder (idea)' : undefined,
  };
}

export function formatDetail(p: ProjectDetail) {
  return {
    id: p.id,
    name: p.name,
    status: p.status,
    description: p.description || undefined,
    path: p.path ?? '(no folder: this is an idea)',
    group: p.folderGroup ?? undefined,
    folder_state: p.folderState === 'missing' ? 'folder is missing on disk' : undefined,
    stack: stackOf(p, ...MAIN_STACK).map((s) => ({ main: s.label, details: s.details, folder: s.folder })),
    design_files: namesOf(p, 'design'),
    hosting_and_ci: namesOf(p, 'infrastructure'),
    tooling: namesOf(p, 'tooling'),
    links: p.links.map((l) => ({ name: l.name, url: l.url })),
    local_tools: p.tools.map((t) => ({
      name: t.name,
      type: t.type,
      target: t.target || undefined,
      problem: t.missing ? 'target not found on disk' : undefined,
      note: t.note || undefined,
    })),
    services: p.services.map((s) => ({
      name: s.name,
      type: s.type,
      environment: s.environment === 'other' ? undefined : s.environment,
      note: s.note || undefined,
      mcp_id: s.mcpId || undefined,
      url: s.url || undefined,
    })),
    services_note: p.services.some((s) => s.mcpId)
      ? "mcp_id is the identifier to pass to the user's already connected MCP server for that service (e.g. Supabase project_id). Secrets are never stored here."
      : undefined,
    notes: p.notes
      .map((n) => ({
        id: n.id,
        title: noteTitle(n.body),
        text: noteToMarkdown(n.body),
        updated: n.updatedAt.slice(0, 10),
      }))
      .filter((n) => n.text),
    instruction_files: p.agentDocs.length ? p.agentDocs.map((d) => ({ file: d.file, text: d.text })) : undefined,
    repository_url: (!p.git?.webUrl && p.record.repoUrl) || undefined,
    git: p.git
      ? {
          branch: p.git.branch,
          uncommitted_files: p.git.changedFiles,
          uncommitted: p.git.changes.length ? p.git.changes.slice(0, 50).map((c) => `${c.kind}: ${c.path}`) : undefined,
          unpushed_commits: p.git.ahead ?? undefined,
          remote: p.git.webUrl ?? p.git.remoteUrl ?? undefined,
          recent_commits: p.git.commits.map((c) => `${c.date.slice(0, 10)} ${c.hash} ${c.subject}`),
        }
      : p.folderState === 'ok'
        ? 'not a git repository'
        : undefined,
    last_activity: p.activity?.lastActivity ?? undefined,
  };
}

type Found = { project: ProjectSummary } | { answer: unknown };

/** The project a call is about, or what to answer when there is no single match. */
function findProject(reader: ProjectReader, ref: string, tool: string): Found {
  const { project, candidates } = reader.resolve(ref);
  if (project) return { project };
  return {
    answer: candidates.length
      ? {
          error: `Several projects match "${ref}". Call ${tool} again with one of these ids.`,
          candidates: candidates.map((c) => ({ id: c.id, name: c.name, status: c.status })),
        }
      : `No project matches "${ref}". Call list_projects to see all names.`,
  };
}

class Refusal extends Error {}

/** Secrets are never stored: a write that carries one is refused, nothing is saved. */
function refuseSecrets(...values: (string | undefined)[]): void {
  for (const v of values) {
    const found = v && detectSecret(v);
    if (found)
      throw new Refusal(
        `Not saved: the text looks like a ${found}. Projectory never stores secrets. Remove it and try again.`,
      );
  }
}

const projectArg = z.string().min(1).describe('Project name (case-insensitive, partial OK) or id.');
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

export function createMcpServer(
  openReader: ReaderFactory,
  version = '0.0.0',
  openWriter: WriterFactory = () => 'Projectory cannot save changes here.',
): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version },
    {
      instructions:
        "Projectory knows all of the user's projects: where they live on disk, their stack, links, local tools, services with ids and the user's notes. " +
        'Prefer it over guessing when the user mentions one of their projects by name. ' +
        'It can also add notes, links and local tools, edit notes and rename or hide a project, but only do that when the user asks.',
    },
  );

  const withReader = async <T>(fn: (reader: ProjectReader) => Promise<T>) => {
    const handle = openReader();
    if (!handle) return text(NO_DATA);
    try {
      return text(await fn(handle.reader));
    } finally {
      handle.close();
    }
  };

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description: TOOL_DESCRIPTIONS.list_projects,
      inputSchema: {
        status: z.enum(STATUSES).optional().describe('Only projects with this status.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ status }) =>
      withReader(async (reader) => {
        const list = (await reader.listWithActivity())
          .filter((p) => !status || p.status === status)
          .sort((a, b) => (b.activity?.lastActivity ?? '').localeCompare(a.activity?.lastActivity ?? ''));
        if (!list.length) return status ? `No projects with status "${status}".` : NO_DATA;
        return { count: list.length, projects: list.map(brief) };
      }),
  );

  /** Runs a write; a refusal or a missing project is an answer, not an error. */
  const withWriter = async (
    ref: string,
    tool: string,
    fn: (ctx: { reader: ProjectReader; store: Store; project: ProjectSummary }) => Promise<unknown> | unknown,
  ) => {
    const handle = openWriter();
    if (!handle) return text(NO_DATA);
    if (typeof handle === 'string') return text(handle);
    try {
      const found = findProject(handle.reader, ref, tool);
      if ('answer' in found) return text(found.answer);
      return text(await fn({ ...handle, project: found.project }));
    } catch (err) {
      if (err instanceof Refusal) return text(err.message);
      throw err;
    } finally {
      handle.close();
    }
  };

  server.registerTool(
    'get_project',
    {
      title: 'Get project card',
      description: TOOL_DESCRIPTIONS.get_project,
      inputSchema: {
        project: z.string().min(1).describe('Project name (case-insensitive, partial OK) or id.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ project }) =>
      withReader(async (reader) => {
        const { project: found, candidates } = reader.resolve(project);
        if (!found) {
          return candidates.length
            ? {
                error: `Several projects match "${project}". Call get_project again with one of these ids.`,
                candidates: candidates.map((c) => ({ id: c.id, name: c.name, status: c.status })),
              }
            : `No project matches "${project}". Call list_projects to see all names.`;
        }
        const detail = await reader.getDetail(found.id);
        return detail ? formatDetail(detail) : `Project "${project}" not found.`;
      }),
  );

  server.registerTool(
    'search',
    {
      title: 'Search projects',
      description: TOOL_DESCRIPTIONS.search,
      inputSchema: {
        query: z.string().min(1).describe('Words to find. All words must occur somewhere in a project.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query }) =>
      withReader(async (reader) => {
        const hits = reader.search(query);
        if (!hits.length) return `Nothing found for "${query}". Try fewer or different words, or call list_projects.`;
        return {
          count: hits.length,
          results: hits.map((h) => ({ id: h.projectId, name: h.projectName, matches: h.matches })),
        };
      }),
  );

  server.registerTool(
    'update_project',
    {
      title: 'Rename or hide a project',
      description: TOOL_DESCRIPTIONS.update_project,
      inputSchema: {
        project: projectArg,
        name: z.string().trim().min(1).max(200).optional().describe('New name shown in Projectory.'),
        visible_to_claude: z
          .literal(false)
          .optional()
          .describe('false hides the project from Claude. Only the user can show it again.'),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    async ({ project, name, visible_to_claude }) =>
      withWriter(project, 'update_project', ({ store, project: p }) => {
        if (name === undefined && visible_to_claude === undefined)
          return 'Nothing to change: pass name or visible_to_claude.';
        refuseSecrets(name);
        store.updateProject(p.id, { name, mcpVisible: visible_to_claude });
        const done = [name !== undefined && `renamed to "${name}"`, visible_to_claude === false && 'hidden from Claude']
          .filter(Boolean)
          .join(' and ');
        return `Project "${p.name}" ${done}.`;
      }),
  );

  server.registerTool(
    'add_note',
    {
      title: 'Add a note',
      description: TOOL_DESCRIPTIONS.add_note,
      inputSchema: {
        project: projectArg,
        text: z.string().trim().min(1).max(100_000).describe('The note in Markdown. The first line is its title.'),
        visible_to_claude: z
          .boolean()
          .optional()
          .describe('false: the note is only for the user, Claude will not see it afterwards. Default true.'),
      },
      annotations: WRITE,
    },
    async ({ project, text: markdown, visible_to_claude }) =>
      withWriter(project, 'add_note', ({ store, project: p }) => {
        refuseSecrets(markdown);
        const body = markdownToNote(markdown);
        const note = store.addNote(p.id, body, visible_to_claude !== false);
        return { saved: `Note "${noteTitle(body)}" added to "${p.name}".`, note_id: note.id };
      }),
  );

  server.registerTool(
    'update_note',
    {
      title: 'Edit a note',
      description: TOOL_DESCRIPTIONS.update_note,
      inputSchema: {
        project: projectArg,
        note: z.string().min(1).describe('Note id from get_project (or its exact title).'),
        text: z
          .string()
          .trim()
          .min(1)
          .max(100_000)
          .optional()
          .describe('The whole new text in Markdown. The first line is its title.'),
        visible_to_claude: z.literal(false).optional().describe('false hides the note from Claude.'),
      },
      annotations: { ...WRITE, destructiveHint: true, idempotentHint: true },
    },
    async ({ project, note, text: markdown, visible_to_claude }) =>
      withWriter(project, 'update_note', async ({ reader, store, project: p }) => {
        if (markdown === undefined && visible_to_claude === undefined)
          return 'Nothing to change: pass text or visible_to_claude.';
        // Through Claude's view: a hidden note cannot be found, so it cannot be overwritten.
        const notes = (await reader.getDetail(p.id))?.notes ?? [];
        const ref = note.trim().toLowerCase();
        const byTitle = notes.filter((n) => noteTitle(n.body).toLowerCase() === ref);
        const target = notes.find((n) => n.id === note.trim()) ?? (byTitle.length === 1 ? byTitle[0] : undefined);
        if (!target) {
          return {
            error: `No single note matches "${note}" in "${p.name}". Use one of these ids.`,
            notes: notes.map((n) => ({ id: n.id, title: noteTitle(n.body) })),
          };
        }
        refuseSecrets(markdown);
        if (markdown !== undefined) store.updateNote(target.id, markdownToNote(markdown));
        if (visible_to_claude === false) store.setNoteVisible(target.id, false);
        const title = markdown !== undefined ? noteTitle(markdownToNote(markdown)) : noteTitle(target.body);
        return `Note "${title}" in "${p.name}" ${[markdown !== undefined && 'updated', visible_to_claude === false && 'hidden from Claude'].filter(Boolean).join(' and ')}.`;
      }),
  );

  server.registerTool(
    'add_link',
    {
      title: 'Add a link',
      description: TOOL_DESCRIPTIONS.add_link,
      inputSchema: {
        project: projectArg,
        url: z.string().trim().min(1).max(2000).describe('The address, e.g. https://example.com.'),
        name: z
          .string()
          .trim()
          .max(100)
          .optional()
          .describe('What the link is: "production", "staging", "docs"… Default "production".'),
      },
      annotations: WRITE,
    },
    async ({ project, url, name }) =>
      withWriter(project, 'add_link', ({ store, project: p }) => {
        const normalized = normalizeUrl(url);
        if (!normalized) return `Not saved: "${url}" is not a web address.`;
        refuseSecrets(normalized, name);
        store.addLink(p.id, { name: name || 'production', url: normalized });
        return `Link ${normalized} added to "${p.name}".`;
      }),
  );

  server.registerTool(
    'add_tool',
    {
      title: 'Add a local tool',
      description: TOOL_DESCRIPTIONS.add_tool,
      inputSchema: {
        project: projectArg,
        name: z.string().trim().min(1).max(100).describe('Name shown on the tool, e.g. "Blender" or "API server".'),
        type: z
          .enum(Object.keys(TOOL_TYPES) as [ToolType, ...ToolType[]])
          .describe('editor, engine (game engine), server (dev server), app or other.'),
        target: z
          .string()
          .trim()
          .max(2000)
          .optional()
          .describe('Folder or file path, or an address like localhost:5173.'),
        note: z.string().trim().max(5000).optional().describe('What it is for, how to use it.'),
      },
      annotations: WRITE,
    },
    async ({ project, name, type, target, note }) =>
      withWriter(project, 'add_tool', ({ store, project: p }) => {
        refuseSecrets(name, target, note);
        store.addTool(p.id, { name, type, target: target ?? '', note: note ?? '', noteVisible: true });
        return `Tool "${name}" added to "${p.name}".`;
      }),
  );

  return server;
}
