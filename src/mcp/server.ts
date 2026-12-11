// Read-only MCP server. Three tools: fewer tools, fewer wrong calls.
// Tool descriptions are UX: they decide whether Claude picks the right tool. See test/mcp.test.ts.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ProjectReader } from '../core/reader';
import { noteTitle, noteToMarkdown } from '../shared/notes';
import {
  MCP_SERVER_NAME,
  STATUSES,
  type ProjectDetail,
  type ProjectSummary,
  type StackCategory,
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
} as const;

export type ReaderFactory = () => { reader: ProjectReader; close: () => void } | null;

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
      .map((n) => ({ title: noteTitle(n.body), text: noteToMarkdown(n.body), updated: n.updatedAt.slice(0, 10) }))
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

export function createMcpServer(openReader: ReaderFactory, version = '0.0.0'): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version },
    {
      instructions:
        "Projectory knows all of the user's projects: where they live on disk, their stack, links, local tools, services with ids and the user's notes. " +
        'It is read-only. Prefer it over guessing when the user mentions one of their projects by name.',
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

  return server;
}
