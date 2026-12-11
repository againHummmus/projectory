import type { StackDetector } from './types';

export const unityDetector: StackDetector = {
  id: 'unity',
  implies: ['.NET'], // Unity generates the solution and the project files
  detect(files) {
    const version = files.text('ProjectSettings/ProjectVersion.txt');
    if (version == null) return null;
    const m = /m_EditorVersion:\s*(\S+)/.exec(version);
    const details: string[] = ['C#'];
    const manifest = files.json<{ dependencies?: Record<string, string> }>('Packages/manifest.json');
    const deps = manifest?.dependencies ?? {};
    if ('com.unity.render-pipelines.universal' in deps) details.push('URP');
    if ('com.unity.render-pipelines.high-definition' in deps) details.push('HDRP');
    if ('com.unity.inputsystem' in deps) details.push('Input System');
    return { id: 'unity', label: m ? `Unity ${m[1]}` : 'Unity', details, category: 'platform' };
  },
};
