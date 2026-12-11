// The single read model. The window (via main) and the MCP server both build what they show from here,
// so Claude always sees exactly what the user sees.
import fs from 'node:fs';
import { readAgentDocs } from './agent-docs';
import { createProjectFiles, detectStack, type ProjectFiles } from './detectors';
import { getActivity, mapLimit } from './activity';
import { getGitInfo } from './git';
import { readIdentity, readReadme } from './identity';
import { searchDocs, type SearchDoc, type SearchHit } from './search';
import type { Store } from './store';
import { noteTitle, noteToText } from '../shared/notes';
import { withManualStack } from '../shared/technologies';
import { fuzzyScore } from '../shared/text';
import { folderGroup } from './paths';
import { detectTools, mergeTools } from './tools';
import {
  type AgentDoc,
  type FolderState,
  type Note,
  type ProjectActivity,
  type ProjectDetail,
  type ProjectLink,
  type ProjectRecord,
  type ProjectSummary,
  type DetectedTool,
  type ProjectTool,
  type Service,
  type StackInfo,
  type Tool,
} from '../shared/types';

export type ActivityProvider = (dir: string) => Promise<ProjectActivity>;
export type StackProvider = (files: ProjectFiles) => StackInfo[];

/**
 * Claude gets the same data as the user, minus every project and note with "Visible to Claude" / "MCP access"
 * turned off.
 */
export type Audience = 'user' | 'claude';

/** Everything the user typed about a project. */
interface ProjectItems {
  links: ProjectLink[];
  tools: Tool[];
  services: Service[];
  notes: Note[];
}

export function folderState(record: ProjectRecord): FolderState {
  if (!record.path) return 'none';
  try {
    return fs.statSync(record.path).isDirectory() ? 'ok' : 'missing';
  } catch {
    return 'missing';
  }
}

function groupBy<T extends { projectId: string }>(items: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const list = m.get(it.projectId);
    if (list) list.push(it);
    else m.set(it.projectId, [it]);
  }
  return m;
}

export class ProjectReader {
  constructor(
    private readonly store: Store,
    private readonly activity: ActivityProvider = getActivity,
    private readonly audience: Audience = 'user',
    private readonly stack: StackProvider = detectStack,
  ) {}

  /** The only place where projects are listed, so a project hidden from Claude cannot leak through another method. */
  private records(): ProjectRecord[] {
    const all = this.store.listProjects();
    return this.audience === 'claude' ? all.filter((r) => r.mcpVisible) : all;
  }

  private record(id: string): ProjectRecord | null {
    const r = this.store.getProject(id);
    return r && (this.audience === 'user' || r.mcpVisible) ? r : null;
  }

  /** The only place where items are loaded, so a hidden note cannot leak through another method. */
  private loadItems(projectId?: string): (id: string) => ProjectItems {
    const visible = <T extends { note: string; noteVisible: boolean }>(item: T): T =>
      this.audience === 'claude' && !item.noteVisible ? { ...item, note: '' } : item;
    const links = groupBy(this.store.listLinks(projectId));
    const tools = groupBy(this.store.listTools(projectId).map(visible));
    const services = groupBy(this.store.listServices(projectId).map(visible));
    const notes = groupBy(this.store.listNotes(projectId).filter((n) => this.audience === 'user' || n.visible));
    return (id) => ({
      links: links.get(id) ?? [],
      tools: tools.get(id) ?? [],
      services: services.get(id) ?? [],
      notes: notes.get(id) ?? [],
    });
  }

  /** Summary without git (instant). */
  private summarize(
    record: ProjectRecord,
    items: ProjectItems,
    activity: ProjectActivity | null = null,
    roots: string[] = this.store.listRoots().map((r) => r.path),
  ): ProjectSummary {
    const state = folderState(record);
    let name = record.name ?? '';
    let description = record.description ?? '';
    let stack: ProjectSummary['stack'] = [];
    if (state === 'ok' && record.path) {
      const files = createProjectFiles(record.path);
      if (!name || !description) {
        const id = readIdentity(files);
        name ||= id.name;
        description ||= id.description;
      }
      stack = this.stack(files);
    }
    stack = withManualStack(stack, record.manualStack);
    if (!name) name = record.path ? (record.path.split(/[\\/]/).filter(Boolean).pop() ?? 'Untitled') : 'Untitled';

    const keywords = [
      ...items.links.flatMap((l) => [l.name, l.url]),
      ...items.tools.flatMap((t) => [t.name, t.target, t.note]),
      ...items.services.flatMap((s) => [s.name, s.mcpId, s.note, s.url]),
      ...items.notes.map((n) => noteToText(n.body)),
      record.repoUrl,
      ...stack.flatMap((s) => [s.label, ...s.details]),
      record.path ?? '',
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return {
      id: record.id,
      name,
      description,
      status: record.status,
      path: record.path,
      folderGroup: record.path ? folderGroup(record.path, roots) : null,
      folderState: state,
      stack,
      activity: state === 'ok' ? activity : null,
      keywords,
      customIconAt: record.customIconAt,
      updatedAt: record.updatedAt,
    };
  }

  listSummaries(activityById: Record<string, ProjectActivity> = {}): ProjectSummary[] {
    const itemsOf = this.loadItems();
    const roots = this.store.listRoots().map((r) => r.path);
    return this.records().map((r) => this.summarize(r, itemsOf(r.id), activityById[r.id] ?? null, roots));
  }

  /** Summaries with live activity for every project (used by MCP; the window streams it instead). */
  async listWithActivity(): Promise<ProjectSummary[]> {
    const list = this.listSummaries();
    await mapLimit(list, 8, async (s) => {
      if (s.folderState === 'ok' && s.path) s.activity = await this.activity(s.path);
    });
    return list;
  }

  async getDetail(id: string): Promise<ProjectDetail | null> {
    const record = this.record(id);
    if (!record) return null;
    const items = this.loadItems(id)(id);
    const base = this.summarize(record, items);
    let git = null;
    let agentDocs: AgentDoc[] = [];
    const tools = this.mergedTools(record, items.tools);
    if (base.folderState === 'ok' && record.path) {
      agentDocs = readAgentDocs(createProjectFiles(record.path));
      const [activity, info] = await Promise.all([this.activity(record.path), getGitInfo(record.path)]);
      base.activity = activity;
      git = info;
    }
    return { ...base, record, ...items, tools, agentDocs, git };
  }

  /** Local tools alone: much cheaper than the whole card, which also runs git. */
  getTools(id: string): ProjectTool[] {
    const record = this.record(id);
    return record ? this.mergedTools(record, this.loadItems(id)(id).tools) : [];
  }

  /** Detected tools the user deleted that are still found on disk, so they can be added back. */
  getDeletedTools(id: string): DetectedTool[] {
    const record = this.record(id);
    return record ? this.detectedTools(record).filter((t) => record.deletedTools.includes(t.key)) : [];
  }

  private mergedTools(record: ProjectRecord, stored: Tool[]): ProjectTool[] {
    return mergeTools(
      this.detectedTools(record).filter((t) => !record.deletedTools.includes(t.key)),
      stored,
    );
  }

  private detectedTools(record: ProjectRecord): DetectedTool[] {
    return record.path && folderState(record) === 'ok'
      ? detectTools(createProjectFiles(record.path), this.store.getSettings())
      : [];
  }

  /** Finds a project by id, exact name, or fuzzy name. Returns candidates when ambiguous. */
  resolve(ref: string): { project: ProjectSummary | null; candidates: ProjectSummary[] } {
    const list = this.listSummaries();
    const q = ref.trim().toLowerCase();
    const byId = list.find((p) => p.id === ref.trim());
    if (byId) return { project: byId, candidates: [] };
    const exact = list.filter((p) => p.name.toLowerCase() === q);
    if (exact.length === 1) return { project: exact[0], candidates: [] };
    const scored = list
      .map((p) => {
        const folder = p.path?.split(/[\\/]/).filter(Boolean).pop() ?? '';
        return { p, score: Math.max(fuzzyScore(q, p.name) ?? -1, fuzzyScore(q, folder) ?? -1) };
      })
      .filter((x) => x.score >= 0)
      .sort((a, b) => b.score - a.score);
    if (!scored.length) return { project: null, candidates: [] };
    const top = scored[0];
    const clearWinner = scored.length === 1 || (top.score >= 400 && top.score - scored[1].score > 50);
    return clearWinner
      ? { project: top.p, candidates: [] }
      : { project: null, candidates: scored.slice(0, 5).map((x) => x.p) };
  }

  search(query: string, limit = 20): SearchHit[] {
    const itemsOf = this.loadItems();
    const roots = this.store.listRoots().map((r) => r.path);
    const docs: SearchDoc[] = this.records().map((r) => {
      const items = itemsOf(r.id);
      const s = this.summarize(r, items, null, roots);
      const fields: SearchDoc['fields'] = [
        { field: 'name', text: s.name, weight: 10 },
        { field: 'description', text: s.description, weight: 5 },
        { field: 'status', text: s.status, weight: 2 },
        { field: 'stack', text: s.stack.map((x) => [x.label, ...x.details].join(' ')).join(', '), weight: 6 },
        { field: 'path', text: s.path ?? '', weight: 1 },
      ];
      if (r.repoUrl) fields.push({ field: 'repository_url', text: r.repoUrl, weight: 2 });
      if (s.folderGroup) fields.push({ field: 'folder_group', text: s.folderGroup, weight: 2 });
      for (const l of items.links)
        fields.push({ field: `link:${l.name}`, text: [l.name, l.url].join(' — '), weight: 3 });
      for (const sv of items.services)
        fields.push({
          field: `service:${sv.name}`,
          text: [sv.name, sv.note, sv.mcpId, sv.url].filter(Boolean).join(' — '),
          weight: 6,
        });
      for (const t of items.tools)
        fields.push({
          field: `tool:${t.name}`,
          text: [t.name, t.note, t.target].filter(Boolean).join(' — '),
          weight: 3,
        });
      for (const n of items.notes) {
        const text = noteToText(n.body);
        if (text) fields.push({ field: `note:${noteTitle(n.body)}`, text, weight: 4 });
      }
      if (s.folderState === 'ok' && r.path) {
        const files = createProjectFiles(r.path);
        for (const d of readAgentDocs(files)) fields.push({ field: `file:${d.file}`, text: d.text, weight: 2 });
        const readme = readReadme(files, 100 * 1024);
        if (readme) fields.push({ field: 'readme', text: readme, weight: 1 });
      }
      return { projectId: r.id, projectName: s.name, fields };
    });
    return searchDocs(docs, query, limit);
  }
}
