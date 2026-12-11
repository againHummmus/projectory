// Game engines. Unity has its own file, Bevy is next to Rust in backend.ts.
import type { ProjectFiles } from '../types';
import { all, depVersion, extension, file, rule } from './rule';

function unreal(f: ProjectFiles): boolean | string {
  const [project] = f.glob('*.uproject');
  if (!project) return false;
  // Engine builds from source have a GUID here instead of a version.
  const version = /^\d+(\.\d+)?$/.exec(f.json<{ EngineAssociation?: string }>(project)?.EngineAssociation ?? '')?.[0];
  return version ? `Unreal Engine ${version}` : true;
}

function godot(f: ProjectFiles): boolean | string {
  if (!f.has('project.godot')) return false;
  const version = /^config\/features\s*=.*?"(\d+\.\d+)"/m.exec(f.text('project.godot') ?? '')?.[1];
  return version ? `Godot ${version}` : true;
}

/** *.p8 is also how Apple names private keys, so the first bytes decide. Nothing else is read. */
const pico8 = (f: ProjectFiles) =>
  f.find(/\.p8\.png$/i).length > 0 || f.find(/\.p8$/i, 20).some((name) => f.text(name, 16) === 'pico-8 cartridge');

export const GAMES = [
  rule('platform', 'Unreal Engine', unreal, { implies: ['.NET', 'C#'] }), // its build scripts are C#
  rule('platform', 'Godot', godot),
  rule('platform', 'GameMaker', file('*.yyp')),
  rule('platform', 'Defold', file('game.project')),
  rule('platform', "Ren'Py", (f) => f.find(/^game\/.*\.rpy$/).length > 0),
  rule('platform', 'LÖVE', all(file('main.lua'), file('conf.lua'))),
  rule('platform', 'Phaser', depVersion('Phaser', 'phaser')),
  rule('platform', 'RPG Maker MZ', file('*.rmmzproject')),
  rule('platform', 'Construct 3', extension('c3p', 'c3proj'), { rootOnly: true }),
  rule('platform', 'PICO-8', pico8, { rootOnly: true }),
  rule('platform', 'Roblox', file('default.project.json')),
];
