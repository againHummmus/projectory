import type { StackDetector } from './types';

const NOTABLE: [dep: string, label: string][] = [
  ['supabase_flutter', 'Supabase'],
  ['firebase_core', 'Firebase'],
  ['flutter_riverpod', 'Riverpod'],
  ['riverpod', 'Riverpod'],
  ['flutter_bloc', 'Bloc'],
  ['provider', 'Provider'],
  ['go_router', 'go_router'],
  ['get', 'GetX'],
  ['drift', 'Drift'],
  ['hive', 'Hive'],
  ['flame', 'Flame'],
  ['flutter_animate', 'flutter_animate'],
];

export const flutterDetector: StackDetector = {
  id: 'flutter',
  detect(files) {
    const pubspec = files.text('pubspec.yaml');
    if (pubspec == null) return null;

    const isFlutter = /^\s+flutter:\s*\r?\n\s+sdk:\s*flutter/m.test(pubspec);
    const details: string[] = [];
    const sdk = /^\s+sdk:\s*['"]?[\^>=<\s]*(\d+\.\d+)/m.exec(pubspec);
    if (sdk) details.push(`Dart ${sdk[1]}`);
    for (const [dep, label] of NOTABLE) {
      if (new RegExp(`^\\s+${dep}:`, 'm').test(pubspec) && !details.includes(label)) details.push(label);
    }
    return { id: isFlutter ? 'flutter' : 'dart', label: isFlutter ? 'Flutter' : 'Dart', details, category: 'platform' };
  },
};
