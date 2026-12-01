// Local tools of a project. Detected ones are computed from disk on every read and never stored; once the user
// edits a detected tool, the stored copy (same detected_key) replaces it in the list.
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectFiles } from './detectors/types';
import { allDeps, type PackageJson } from './detectors/types';
import { redactHome } from './paths';
import { EDITOR_LABELS, type DetectedTool, type ProjectTool, type Settings, type Tool } from '../shared/types';

/** Default dev server ports. First match wins, so meta-frameworks go before the bundler they use. */
const DEV_SERVERS: [dep: string, port: number][] = [
  ['next', 3000],
  ['nuxt', 3000],
  ['astro', 4321],
  ['@remix-run/dev', 5173],
  ['@sveltejs/kit', 5173],
  ['@angular/cli', 4200],
  ['gatsby', 8000],
  ['expo', 8081],
  ['react-scripts', 3000],
  ['vite', 5173],
];

function detectDevServer(files: ProjectFiles): DetectedTool | null {
  const pkg = files.json<PackageJson>('package.json');
  const script = pkg?.scripts?.dev ?? pkg?.scripts?.start;
  if (!pkg || typeof script !== 'string') return null;
  const deps = allDeps(pkg);
  if (deps.electron) return null; // the dev server is internal, the app opens its own window
  const known = DEV_SERVERS.find(([dep]) => deps[dep]);
  if (!known) return null;
  const custom = /(?:--port[ =]|-p )(\d{2,5})\b/.exec(script)?.[1];
  return { key: 'dev-server', name: 'Dev server', type: 'server', target: `localhost:${custom ?? known[1]}` };
}

export function detectTools(files: ProjectFiles, settings: Pick<Settings, 'editor'>): DetectedTool[] {
  const tools: DetectedTool[] = [
    {
      key: 'editor',
      name: settings.editor === 'custom' ? 'Code editor' : EDITOR_LABELS[settings.editor],
      type: 'editor',
      target: files.dir,
    },
  ];
  // The project folder first, then its parts ("web", "apps/site"). One of each kind is enough.
  const places = [files, ...files.parts()];
  const unity = places.find((f) => f.has('ProjectSettings/ProjectVersion.txt'));
  if (unity) tools.push({ key: 'unity', name: 'Unity', type: 'engine', target: unity.dir });
  for (const place of places) {
    const server = detectDevServer(place);
    if (!server) continue;
    tools.push(server);
    break;
  }
  return tools;
}

/** Only absolute paths can be checked: addresses and "~/…" typed by hand are left alone. */
function isMissing(type: Tool['type'], target: string): boolean {
  return type !== 'server' && path.isAbsolute(target) && !fs.existsSync(target);
}

export function mergeTools(detected: DetectedTool[], stored: Tool[]): ProjectTool[] {
  const overrides = new Map(stored.filter((t) => t.detectedKey).map((t) => [t.detectedKey!, t]));
  const fromStored = (t: Tool): ProjectTool => ({
    id: t.id,
    name: t.name,
    type: t.type,
    target: t.target,
    note: t.note,
    noteVisible: t.noteVisible,
    detectedKey: t.detectedKey,
    stored: true,
    displayTarget: redactHome(t.target),
    missing: isMissing(t.type, t.target),
  });
  const keys = new Set(detected.map((d) => d.key));
  return [
    ...detected.map((d): ProjectTool => {
      const own = overrides.get(d.key);
      if (own) return fromStored(own);
      return {
        id: `detected:${d.key}`,
        name: d.name,
        type: d.type,
        target: d.target,
        note: '',
        noteVisible: true,
        detectedKey: d.key,
        stored: false,
        displayTarget: redactHome(d.target),
        missing: false,
      };
    }),
    ...stored.filter((t) => !t.detectedKey || !keys.has(t.detectedKey)).map(fromStored),
  ];
}
