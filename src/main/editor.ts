// Opening projects and local tools in other apps. All per-platform knowledge about those apps lives here.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shell } from 'electron';
import { normalizeUrl } from '../shared/text';
import {
  EDITOR_LABELS,
  type ActionResult,
  type EditorId,
  type OpenAppId,
  type OpenTarget,
  type ProjectTool,
  type Settings,
} from '../shared/types';

type KnownEditor = Exclude<EditorId, 'custom'>;

interface EditorApp {
  cli: string;
  scheme: string;
  /** Program path under "Program Files" / "AppData\Local\Programs" on Windows. */
  winExe: [dir: string, exe: string];
  /** Bundle name in /Applications on macOS. */
  macApp: string;
}

const EDITORS: Record<KnownEditor, EditorApp> = {
  vscode: { cli: 'code', scheme: 'vscode', winExe: ['Microsoft VS Code', 'Code.exe'], macApp: 'Visual Studio Code' },
  vscodium: { cli: 'codium', scheme: 'vscodium', winExe: ['VSCodium', 'VSCodium.exe'], macApp: 'VSCodium' },
  cursor: { cli: 'cursor', scheme: 'cursor', winExe: ['cursor', 'Cursor.exe'], macApp: 'Cursor' },
  windsurf: { cli: 'windsurf', scheme: 'windsurf', winExe: ['Windsurf', 'Windsurf.exe'], macApp: 'Windsurf' },
};

const win = process.platform === 'win32';
const mac = process.platform === 'darwin';

/** Windows paths cannot contain a double quote. Elsewhere single quotes also stop $(…) from being expanded. */
const quote = (s: string) => (win ? `"${s.replace(/"/g, '')}"` : `'${s.replace(/'/g, `'\\''`)}'`);

/** Resolves true when the process started fine: still running after 1.5 s, or exited with 0. */
function started(start: () => ReturnType<typeof spawn>): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = start();
      child.on('error', () => resolve(false));
      child.on('exit', (code) => resolve(code === 0));
      child.unref();
      setTimeout(() => resolve(true), 1500);
    } catch {
      resolve(false);
    }
  });
}

/** Editor CLIs (code, cursor) are .cmd shims on Windows, hence shell: true. */
const runDetached = (command: string) =>
  started(() => spawn(command, { shell: true, detached: true, stdio: 'ignore', windowsHide: true }));

// ---------- Which apps are installed ----------

const programFiles = () => process.env.ProgramFiles || 'C:\\Program Files';
const firstExisting = (files: string[]) => files.find((f) => fs.existsSync(f)) ?? null;

/** Folder in PATH that has the command-line launcher. */
function cliDir(cli: string): string | null {
  const names = win ? [`${cli}.cmd`, `${cli}.exe`] : [cli];
  const dirs = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  return dirs.find((dir) => names.some((n) => fs.existsSync(path.join(dir, n)))) ?? null;
}

/** The program itself (.exe or .app), not its command-line launcher. */
function editorProgram(id: KnownEditor): string | null {
  const e = EDITORS[id];
  if (mac) {
    return firstExisting(
      ['/Applications', path.join(os.homedir(), 'Applications')].map((p) => path.join(p, `${e.macApp}.app`)),
    );
  }
  if (!win) return null;
  const [dir, exe] = e.winExe;
  const programs = [
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs'),
    programFiles(),
  ];
  const candidates = programs.map((p) => path.join(p, dir, exe));
  // A custom install folder: the launcher sits in bin or resources\app\bin next to the program.
  const launcher = cliDir(e.cli);
  if (launcher) for (const up of ['.', '..', '../..', '../../..']) candidates.push(path.join(launcher, up, exe));
  return firstExisting(candidates);
}

const isInstalled = (id: KnownEditor) => !!cliDir(EDITORS[id].cli) || !!editorProgram(id);

/** "C:\Apps\zed.exe" {path} -> C:\Apps\zed.exe; null for a bare command name. */
function customProgram(settings: Settings): string | null {
  const m = /^\s*(?:"([^"]+)"|(\S+))/.exec(settings.customEditorCommand);
  const program = m?.[1] ?? m?.[2];
  return program && path.isAbsolute(program) ? firstExisting([program]) : null;
}

/** Unity Hub stands in when the exact Unity version is not installed. */
function unityProgram(dir: string | null): string | null {
  const editor = dir && findUnity(dir)?.executable;
  if (editor) return mac ? editor.replace(/\.app\/.*$/, '.app') : editor;
  return firstExisting(
    win ? [path.join(programFiles(), 'Unity Hub', 'Unity Hub.exe')] : mac ? ['/Applications/Unity Hub.app'] : [],
  );
}

function appProgram(app: OpenAppId, dir: string | null, settings: Settings): string | null {
  if (app === 'unity') return unityProgram(dir);
  return app === 'custom' ? customProgram(settings) : editorProgram(app);
}

/** The Unity editor of exactly the version the project was made with, as installed by Unity Hub. */
function findUnity(dir: string): { version: string; executable: string | null } | null {
  let version: string | undefined;
  try {
    const text = fs.readFileSync(path.join(dir, 'ProjectSettings', 'ProjectVersion.txt'), 'utf8');
    version = /^m_EditorVersion:\s*([\w.]+)\s*$/m.exec(text)?.[1];
  } catch {
    return null;
  }
  if (!version) return null;
  const executable = win
    ? path.join(programFiles(), 'Unity', 'Hub', 'Editor', version, 'Editor', 'Unity.exe')
    : mac
      ? `/Applications/Unity/Hub/Editor/${version}/Unity.app/Contents/MacOS/Unity`
      : path.join(os.homedir(), 'Unity', 'Hub', 'Editor', version, 'Editor', 'Unity');
  return { version, executable: fs.existsSync(executable) ? executable : null };
}

/** Apps for the "Open in…" menu. The default editor is always there, even when it could not be found. */
export function findOpenTargets(
  dir: string | null,
  settings: Settings,
): (Omit<OpenTarget, 'icon'> & { program: string | null })[] {
  const ids: OpenAppId[] = (Object.keys(EDITORS) as KnownEditor[]).filter(
    (id) => id === settings.editor || isInstalled(id),
  );
  if (settings.customEditorCommand.trim()) ids.push('custom');
  if (dir && findUnity(dir)?.executable) ids.unshift('unity');
  return ids.map((id) => ({
    id,
    label: id === 'unity' ? 'Unity' : EDITOR_LABELS[id],
    program: appProgram(id, dir, settings),
  }));
}

// ---------- Opening ----------

async function openInUnity(dir: string): Promise<ActionResult> {
  const unity = findUnity(dir);
  if (!unity) return { ok: false, error: 'This folder is not a Unity project' };
  if (!unity.executable) return { ok: false, error: `Unity ${unity.version} was not found. Install it in Unity Hub.` };
  const { executable } = unity;
  const ok = await started(() => spawn(executable, ['-projectPath', dir], { detached: true, stdio: 'ignore' }));
  return ok ? { ok: true } : { ok: false, error: `Unity ${unity.version} failed to start` };
}

/** `file`, inside `dir`, is opened too: editors show it in the project's window. */
export async function openInApp(app: OpenAppId, dir: string, settings: Settings, file?: string): Promise<ActionResult> {
  // Unity and a custom command know only folders: the file goes to the app the system opens it with.
  if (file && (app === 'unity' || app === 'custom')) {
    const error = await shell.openPath(file);
    return error ? { ok: false, error } : { ok: true };
  }
  if (app === 'unity') return openInUnity(dir);

  if (app === 'custom') {
    const tpl = settings.customEditorCommand.trim();
    if (!tpl) return { ok: false, error: 'No editor command set. Pick another editor in “Open in…”.' };
    const cmd = tpl.includes('{path}') ? tpl.split('{path}').join(quote(dir)) : `${tpl} ${quote(dir)}`;
    return (await runDetached(cmd)) ? { ok: true } : { ok: false, error: `The command failed to start: ${tpl}` };
  }

  const editor = EDITORS[app];
  if (!editor) return { ok: false, error: 'Unknown app' };
  if (await runDetached(`${editor.cli} ${quote(dir)}${file ? ` ${quote(file)}` : ''}`)) return { ok: true };

  // CLI is not in PATH (common on macOS for GUI apps): fall back to the editor's URL scheme.
  try {
    await shell.openExternal(`${editor.scheme}://file/${encodeURI((file ?? dir).replace(/\\/g, '/'))}`);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: `Could not open ${EDITOR_LABELS[app]}. Make sure it is installed, or pick another editor in “Open in…”.`,
    };
  }
}

export const openInEditor = (dir: string, settings: Settings, file?: string) =>
  openInApp(settings.editor, dir, settings, file);

/** "VS Code" -> vscode; null when the name is not an editor we know. */
function editorByName(name: string): EditorId | null {
  const n = name.trim().toLowerCase();
  if (n === 'visual studio code') return 'vscode';
  return (Object.keys(EDITORS) as KnownEditor[]).find((id) => EDITOR_LABELS[id].toLowerCase() === n) ?? null;
}

const expandHome = (target: string) => target.replace(/^~(?=[\\/]|$)/, os.homedir());

/** The file whose icon stands for a tool: the program that opens it, or the program / document it points to. */
export function toolProgram(tool: ProjectTool, settings: Settings): string | null {
  if (tool.type === 'server') return null;
  const target = expandHome(tool.target);
  if (tool.type === 'editor') {
    const known = editorByName(tool.name);
    // Another name with the default editor's icon would be misleading, unless the app named the tool itself.
    if (known || tool.detectedKey === 'editor') return appProgram(known ?? settings.editor, null, settings);
  }
  if (tool.type === 'engine' && (tool.detectedKey === 'unity' || /^unity\b/i.test(tool.name)))
    return unityProgram(target);
  try {
    const isProgram = path.isAbsolute(target) && (fs.statSync(target).isFile() || target.endsWith('.app'));
    return isProgram ? target : null; // a plain folder icon says nothing
  } catch {
    return null;
  }
}

export async function openTool(tool: ProjectTool, settings: Settings): Promise<ActionResult> {
  if (tool.type === 'server') {
    const url = normalizeUrl(tool.target);
    if (!url) return { ok: false, error: `Not an address: ${tool.target}` };
    await shell.openExternal(url);
    return { ok: true };
  }

  const target = expandHome(tool.target);
  if (!target || !path.isAbsolute(target)) return { ok: false, error: 'Set a full path for this tool first' };
  if (!fs.existsSync(target)) return { ok: false, error: `Not found: ${tool.displayTarget}` };
  if (tool.type === 'editor') return openInApp(editorByName(tool.name) ?? settings.editor, target, settings);
  if (tool.type === 'engine' && findUnity(target)) return openInUnity(target);
  const error = await shell.openPath(target);
  return error ? { ok: false, error } : { ok: true };
}
