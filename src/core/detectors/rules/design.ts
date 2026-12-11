// Design and media files, and notes kept next to the code. Shared extensions are told apart by the first bytes.
import type { ProjectFiles } from '../types';
import { any, extension, folder, rule, type Check } from './rule';

const root = { rootOnly: true };

/** Files with this extension, except the ones that start with another format's signature. */
const unless =
  (re: RegExp, signature: string): Check =>
  (f: ProjectFiles) =>
    f.find(re, 20).some((name) => f.text(name, signature.length) !== signature);

export const DESIGN = [
  rule('design', 'Blender', extension('blend'), root),
  rule('design', 'Aseprite', any(extension('aseprite'), unless(/\.ase$/i, 'ASEF')), root), // ASEF: Adobe color swatches
  rule('design', 'Photoshop', extension('psd'), root),
  rule('design', 'Affinity', extension('afdesign', 'afphoto', 'afpub'), root),
  rule('design', 'Krita', extension('kra'), root),
  rule('design', 'Figma file', unless(/\.fig$/i, 'MATLAB'), root), // MATLAB saves figures as .fig
  rule('design', 'Rive', extension('riv'), root),
  rule('design', 'Obsidian vault', folder('.obsidian')),
  rule('design', 'Logseq', folder('logseq')),
];
