// Stack detection. One file = one stack. To add a stack: write a detector, add it to DETECTORS,
// add a fixture folder in test/fixtures and a case in test/detectors.test.ts.
import type { StackInfo } from '../../shared/types';
import { flutterDetector } from './flutter';
import { nodeDetector } from './node';
import { reactNativeDetector } from './react-native';
import { createProjectFiles, type ProjectFiles, type StackDetector } from './types';
import { unityDetector } from './unity';

export const DETECTORS: StackDetector[] = [unityDetector, flutterDetector, reactNativeDetector, nodeDetector];

export function detectStack(dirOrFiles: string | ProjectFiles): StackInfo[] {
  const files = typeof dirOrFiles === 'string' ? createProjectFiles(dirOrFiles) : dirOrFiles;
  const matched: { detector: StackDetector; info: StackInfo }[] = [];
  for (const detector of DETECTORS) {
    try {
      const info = detector.detect(files);
      if (info) matched.push({ detector, info });
    } catch {
      // A broken project file must never break the list.
    }
  }
  const hidden = new Set(matched.flatMap((m) => m.detector.supersedes ?? []));
  return matched.filter((m) => !hidden.has(m.detector.id)).map((m) => m.info);
}

export { createProjectFiles };
export type { ProjectFiles, StackDetector };
