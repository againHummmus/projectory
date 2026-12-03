// Mobile and desktop apps, browser and editor extensions, plugins.
import type { PackageJson } from '../types';
import { all, any, contains, dep, file, manifest, rule } from './rule';

const GRADLE = ['build.gradle', 'build.gradle.kts'];

export const APPS = [
  rule(
    'platform',
    'Kotlin Multiplatform',
    contains(GRADLE, /kotlin\(\s*["']multiplatform["']\s*\)|kotlin[.-]?multiplatform/i),
    { implies: ['Kotlin'] },
  ),
  rule(
    'platform',
    'Android',
    all(file(...GRADLE), (f) => f.find(/(^|\/)AndroidManifest\.xml$/).length > 0),
  ),
  rule('platform', 'iOS / macOS', file('*.xcodeproj', '*.xcworkspace', 'Package.swift')),
  rule('platform', 'Capacitor', file('capacitor.config.*')),
  rule('platform', 'Ionic', any(file('ionic.config.json'), dep('@ionic/react', '@ionic/angular', '@ionic/vue'))),
  rule('platform', 'Tauri', file('src-tauri/tauri.conf.json', 'tauri.conf.json')),

  rule('platform', 'Chrome extension', manifest('manifest_version')),
  rule('platform', 'Figma plugin', manifest('api', 'main')),
  rule('platform', 'Obsidian plugin', manifest('minAppVersion')),
  rule('platform', 'VS Code extension', (f) => !!f.json<PackageJson>('package.json')?.engines?.vscode),
  rule('platform', 'Raycast extension', dep('@raycast/api')),
];
