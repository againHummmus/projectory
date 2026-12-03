import type { StackDetector } from './types';

export const dotnetDetector: StackDetector = {
  id: 'dotnet',
  rootOnly: true,
  detect(files) {
    const projects = files.find(/\.csproj$/i, 20);
    // A solution with only C++ projects is not .NET.
    if (!projects.length && (!files.find(/\.slnx?$/i).length || files.find(/\.vcxproj$/i).length)) return null;

    const sources = projects.map((p) => files.text(p, 64 * 1024) ?? '');
    const uses = (flag: string) => sources.some((s) => new RegExp(`<${flag}>\\s*true`, 'i').test(s));
    // net8.0, but not net48 (.NET Framework) or netstandard2.0.
    const versions = sources
      .flatMap((s) => [...s.matchAll(/<TargetFrameworks?>([^<]*)/gi)])
      .flatMap((m) => [...m[1].matchAll(/\bnet(\d+)\.\d/gi)])
      .map((m) => Number(m[1]));
    const details = ['C#'];
    if (uses('UseMaui')) details.push('.NET MAUI');
    if (uses('UseWPF')) details.push('WPF');
    if (uses('UseWindowsForms')) details.push('WinForms');
    return {
      id: 'dotnet',
      label: versions.length ? `.NET ${Math.max(...versions)}` : '.NET',
      details,
      category: 'platform',
    };
  },
};
