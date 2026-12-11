// Stack detection.
// - A technology recognized by a file, a folder or a dependency: one line in rules/<topic>.ts.
// - One that needs parsing (versions, libraries): its own file here, one file = one stack, listed in DETECTORS.
// Either way add a case to test/detectors.test.ts.
import { technologyKey } from '../../shared/technologies';
import { STACK_CATEGORIES, type StackInfo } from '../../shared/types';
import { dotnetDetector } from './dotnet';
import { flutterDetector } from './flutter';
import { jvmDetector } from './jvm';
import { nativeDetector } from './native';
import { nodeDetector } from './node';
import { pythonDetector } from './python';
import { reactNativeDetector } from './react-native';
import { APPS } from './rules/apps';
import { BACKEND } from './rules/backend';
import { DATA } from './rules/data';
import { DESIGN } from './rules/design';
import { GAMES } from './rules/games';
import { INFRASTRUCTURE } from './rules/infrastructure';
import { TOOLING } from './rules/tooling';
import { WEB } from './rules/web';
import { createProjectFiles, depsOf, type ProjectFiles, type StackDetector } from './types';
import { unityDetector } from './unity';

/** Order inside a category = display order. Detectors that know versions go before the rules that do not. */
export const DETECTORS: StackDetector[] = [
  unityDetector,
  ...GAMES,
  flutterDetector,
  reactNativeDetector,
  nodeDetector,
  ...APPS,
  ...WEB,
  pythonDetector,
  ...BACKEND,
  jvmDetector,
  dotnetDetector,
  nativeDetector,
  ...DATA,
  ...DESIGN,
  ...INFRASTRUCTURE,
  ...TOOLING,
];

interface Match {
  detector: StackDetector;
  info: StackInfo;
}

function detectIn(files: ProjectFiles): Match[] {
  const matched: Match[] = [];
  for (const detector of DETECTORS) {
    if (files.rel && detector.rootOnly) continue;
    try {
      const info = detector.detect(files);
      if (info) matched.push({ detector, info: files.rel ? { ...info, folder: files.rel } : info });
    } catch {
      // A broken project file must never break the list.
    }
  }
  const hidden = new Set(matched.flatMap((m) => m.detector.supersedes ?? []));
  return matched.filter((m) => !hidden.has(m.detector.id));
}

const SHELLS = new Set(['android', 'ios', 'macos', 'windows', 'linux', 'web']);

/** Cross-platform frameworks generate native projects: that is output, not a choice of Kotlin, Swift or CMake. */
function generatesShells(files: ProjectFiles): boolean {
  if (files.has('pubspec.yaml') || files.glob('capacitor.config.*').length) return true;
  const deps = depsOf(files);
  return 'react-native' in deps || 'expo' in deps || '@capacitor/core' in deps;
}

function ownParts(root: ProjectFiles): ProjectFiles[] {
  const parts = root.parts();
  const hosts = [root, ...parts].filter(generatesShells).map((f) => (f.rel ? `${f.rel}/` : ''));
  return parts.filter(
    (p) => !hosts.some((h) => p.rel.startsWith(h) && SHELLS.has(p.rel.slice(h.length).split('/', 1)[0])),
  );
}

/** Everything found in the project folder and its parts: the most telling first, every technology once. */
export function detectStack(dirOrFiles: string | ProjectFiles): StackInfo[] {
  const root = typeof dirOrFiles === 'string' ? createProjectFiles(dirOrFiles) : dirOrFiles;
  return merge([root, ...ownParts(root)].flatMap(detectIn));
}

const NODE = technologyKey('Node.js');
const JS_APPS = new Set(['node', 'react-native', 'expo']);

function merge(all: Match[]): StackInfo[] {
  // A package.json without a framework usually only holds scripts when there is a real JS app next to it.
  const isBareNode = (m: Match) => m.info.id === 'node' && technologyKey(m.info.label) === NODE;
  const hasJsApp = all.some((m) => JS_APPS.has(m.info.id) && !isBareNode(m));

  const isImplied = ({ detector, info }: Match, name: string) =>
    all.some(
      (m) =>
        // Next.js in web/ says nothing about a React app in admin/, but rootOnly detectors look at all of it.
        (detector.rootOnly || m.info.folder === info.folder) &&
        m.detector !== detector &&
        m.detector.implies?.some((i) => technologyKey(i) === technologyKey(name)),
    );

  const order = (m: Match) => STACK_CATEGORIES.indexOf(m.info.category);
  const sorted = [...all].sort((a, b) => order(a) - order(b)); // stable: the order inside a category stays
  // An app in its own folder keeps its entry even when another app lists the same name among its libraries.
  const platforms = new Set(
    sorted.filter((m) => m.info.category === 'platform').map((m) => technologyKey(m.info.label)),
  );

  const byKey = new Map<string, StackInfo>();
  const result: StackInfo[] = [];
  const orphans: { folder?: string; details: string[] }[] = [];
  for (const match of sorted) {
    const { info } = match;
    const key = technologyKey(info.label);
    const details = info.details.filter((d) => {
      const k = technologyKey(d);
      return !byKey.has(k) && !platforms.has(k) && !isImplied(match, d);
    });
    const known = byKey.get(key);
    const hidden = (hasJsApp && isBareNode(match)) || isImplied(match, info.label);
    if (known) known.details.push(...details);
    else if (hidden) orphans.push({ folder: info.folder, details });
    else {
      const added = { ...info, details };
      result.push(added);
      byKey.set(key, added);
    }
    const owner = byKey.get(key);
    for (const d of details) byKey.set(technologyKey(d), owner ?? info);
  }

  // The name went without saying, the libraries found with it did not.
  for (const { folder, details } of orphans) {
    if (!details.length || !result.length) continue;
    (result.find((r) => r.folder === folder && r.category === 'platform') ?? result[0]).details.push(...details);
  }
  return result;
}

export { createProjectFiles };
export type { ProjectFiles, StackDetector };
