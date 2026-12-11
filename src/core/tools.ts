// Local tools of a project. Detected ones are computed from disk on every read and never stored; once the user
// edits a detected tool, the stored copy (same detected_key) replaces it in the list.
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectFiles } from './detectors/types';
import { redactHome } from './paths';
import { EDITOR_LABELS, type DetectedTool, type ProjectTool, type Settings, type Tool } from '../shared/types';

export function detectTools(files: ProjectFiles, settings: Pick<Settings, 'editor'>): DetectedTool[] {
  const tools: DetectedTool[] = [
    {
      key: 'editor',
      name: settings.editor === 'custom' ? 'Code editor' : EDITOR_LABELS[settings.editor],
      type: 'editor',
      target: files.dir,
    },
  ];
  // The project folder first, then its parts ("game", "apps/client").
  const unity = [files, ...files.parts()].find((f) => f.has('ProjectSettings/ProjectVersion.txt'));
  if (unity) tools.push({ key: 'unity', name: 'Unity', type: 'engine', target: unity.dir });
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
