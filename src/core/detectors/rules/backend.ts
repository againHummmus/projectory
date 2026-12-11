// Backend languages and frameworks. Python, .NET, Java / Kotlin and C / C++ have their own files.
import { depsOf, type ProjectFiles } from '../types';
import { contains, file, rule } from './rule';

/** Adds the version found in a file: "Go 1.22" from go.mod. The file itself is optional. */
const versionFrom = (label: string, name: string, re: RegExp) => (f: ProjectFiles) => {
  const version = f.has(name) ? re.exec(f.text(name) ?? '')?.[1] : undefined;
  return version ? `${label} ${version}` : label;
};

const laravel = versionFrom('Laravel', 'composer.json', /"laravel\/framework"\s*:\s*"\D*(\d+)/);
const go = versionFrom('Go', 'go.mod', /^go\s+(\d+\.\d+)/m);

export const BACKEND = [
  rule('platform', 'Laravel', (f) => f.has('artisan') && laravel(f)),
  rule('platform', 'Symfony', file('symfony.lock', 'bin/console')),
  rule('platform', 'PHP', file('composer.json')),
  rule('platform', 'Rails', file('config/application.rb')),
  // Every React Native project has a Gemfile: it installs CocoaPods.
  rule('platform', 'Ruby', (f) => f.has('Gemfile') && !('react-native' in depsOf(f))),
  rule('platform', 'Go', (f) => f.has('go.mod') && go(f)),
  rule('platform', 'Bevy', contains(['Cargo.toml'], /^\s*bevy\s*=|^\s*\[(workspace\.)?dependencies\.bevy\]/m)),
  rule('platform', 'Rust', file('Cargo.toml')),
  rule('platform', 'Phoenix', contains(['mix.exs'], /\{\s*:phoenix\s*,/)),
  rule('platform', 'Elixir', file('mix.exs')),
  rule('platform', 'Zig', file('build.zig')),
];
