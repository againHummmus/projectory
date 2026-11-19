// The single read model. The window (via main) and the MCP server both build what they show from here,
// so Claude always sees exactly what the user sees.
import fs from 'node:fs';
import { createProjectFiles, detectStack } from './detectors';
import { getActivity, mapLimit } from './activity';
import { getGitInfo } from './git';
import { readIdentity, readReadme } from './identity';
import { searchDocs, type SearchDoc, type SearchHit } from './search';
import type { Store } from './store';
import { fuzzyScore } from '../shared/text';
import { folderGroup } from './paths';
import {
  type Decision,
  type FolderState,
  type ProjectActivity,
  type ProjectDetail,
  type ProjectRecord,
  type ProjectSummary,
  type Service,
} from '../shared/types';

export type ActivityProvider = (dir: string) => Promise<ProjectActivity>;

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
  ) {}

  /** Summary without git (instant). */
  summarize(
    record: ProjectRecord,
    services: Service[],
    decisions: Decision[],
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
      stack = detectStack(files);
    }
    if (!name) name = record.path ? record.path.split(/[\\/]/).filter(Boolean).pop() ?? 'Без названия' : 'Без названия';

    const keywords = [
      ...services.flatMap((s) => [s.name, s.mcpId, s.purpose, s.url]),
      ...decisions.flatMap((d) => [d.decision, d.why, d.rejected]),
      record.prodUrl,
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
      nextStep: record.nextStep,
      path: record.path,
      folderGroup: record.path ? folderGroup(record.path, roots) : null,
      folderState: state,
      stack,
      activity: state === 'ok' ? activity : null,
      serviceCount: services.length,
      decisionCount: decisions.length,
      keywords,
      updatedAt: record.updatedAt,
    };
  }

  listSummaries(activityById: Record<string, ProjectActivity> = {}): ProjectSummary[] {
    const services = groupBy(this.store.listServices());
    const decisions = groupBy(this.store.listDecisions());
    const roots = this.store.listRoots().map((r) => r.path);
    return this.store
      .listProjects()
      .map((r) => this.summarize(r, services.get(r.id) ?? [], decisions.get(r.id) ?? [], activityById[r.id] ?? null, roots));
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
    const record = this.store.getProject(id);
    if (!record) return null;
    const services = this.store.listServices(id);
    const decisions = this.store.listDecisions(id);
    const base = this.summarize(record, services, decisions);
    let git = null;
    if (base.folderState === 'ok' && record.path) {
      const [activity, info] = await Promise.all([this.activity(record.path), getGitInfo(record.path)]);
      base.activity = activity;
      git = info;
    }
    return { ...base, record, services, decisions, git };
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
    const services = groupBy(this.store.listServices());
    const decisions = groupBy(this.store.listDecisions());
    const roots = this.store.listRoots().map((r) => r.path);
    const docs: SearchDoc[] = this.store.listProjects().map((r) => {
      const s = this.summarize(r, services.get(r.id) ?? [], decisions.get(r.id) ?? [], null, roots);
      const fields: SearchDoc['fields'] = [
        { field: 'name', text: s.name, weight: 10 },
        { field: 'description', text: s.description, weight: 5 },
        { field: 'next_step', text: s.nextStep, weight: 5 },
        { field: 'status', text: s.status, weight: 2 },
        { field: 'stack', text: s.stack.map((x) => [x.label, ...x.details].join(' ')).join(', '), weight: 6 },
        { field: 'path', text: s.path ?? '', weight: 1 },
      ];
      if (r.prodUrl) fields.push({ field: 'production_url', text: r.prodUrl, weight: 3 });
      if (s.folderGroup) fields.push({ field: 'folder_group', text: s.folderGroup, weight: 2 });
      for (const sv of services.get(r.id) ?? [])
        fields.push({ field: `service:${sv.name}`, text: [sv.name, sv.purpose, sv.mcpId, sv.url].join(' — '), weight: 6 });
      for (const d of decisions.get(r.id) ?? [])
        fields.push({
          field: `decision:${d.decidedAt}`,
          text: [d.decision, d.why && `Why: ${d.why}`, d.rejected && `Rejected: ${d.rejected}`].filter(Boolean).join(' '),
          weight: 4,
        });
      if (s.folderState === 'ok' && r.path) {
        const readme = readReadme(createProjectFiles(r.path), 100 * 1024);
        if (readme) fields.push({ field: 'readme', text: readme, weight: 1 });
      }
      return { projectId: r.id, projectName: s.name, fields };
    });
    return searchDocs(docs, query, limit);
  }
}
