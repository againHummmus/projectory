// "Connect to Claude" in one click: writes our server into Claude Desktop config or registers it in Claude Code.
// We only touch our own entries ("projectory" and the old "project-organizer") and back up the file first.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app } from 'electron';
import { localAppDataDir, storePackageFamily } from '../core/paths';
import {
  LEGACY_MCP_SERVER_NAME as LEGACY_NAME,
  MCP_SERVER_NAME as SERVER_NAME,
  type ActionResult,
  type McpConnectionState,
  type McpStatus,
  type McpTarget,
} from '../shared/types';

export interface LaunchConfig {
  command: string;
  args: string[];
  env: Record<string, string>;
}

/** Must match the alias in build/appx-extensions.xml. */
const STORE_ALIAS = 'projectory.exe';

export function mcpLaunchConfig(dbPath: string): LaunchConfig {
  const env = { ELECTRON_RUN_AS_NODE: '1', PROJECTORY_DB: dbPath, PROJECTORY_VERSION: app.getVersion() };
  const family = storePackageFamily();
  if (family) {
    // The install folder of a Store package has the version in its name. The execution alias does not, and the
    // inline script finds the server next to whatever version it started, so the entry survives updates.
    return {
      command: path.join(localAppDataDir(), 'Microsoft', 'WindowsApps', family, STORE_ALIAS),
      args: ['-e', "require(process.resourcesPath + '/app.asar.unpacked/out/mcp/server.cjs')"],
      env,
    };
  }
  const script = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar.unpacked', 'out', 'mcp', 'server.cjs')
    : path.join(app.getAppPath(), 'out', 'mcp', 'server.cjs');
  return { command: process.execPath, args: [script], env };
}

const CONFIG_FILE = 'claude_desktop_config.json';

const isDir = (p: string) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const isFile = (p: string) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};
const subdirs = (dir: string, match: (name: string) => boolean) => {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && match(e.name))
      .map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
};

/**
 * Folders where Claude Desktop may keep its config, most specific first.
 * Windows has three layouts: the classic installer (%APPDATA%\Claude), the MSIX package with its virtualized
 * Roaming folder, and newer MSIX builds that keep user data in %LOCALAPPDATA%\Claude-Data\claude_<id>.
 */
function claudeDesktopDirs(): string[] {
  const home = os.homedir();
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const roaming = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return [
      ...subdirs(path.join(local, 'Claude-Data'), (n) => /^claude_/i.test(n)),
      ...subdirs(path.join(local, 'Packages'), (n) => /^Claude_/i.test(n)).map((p) =>
        path.join(p, 'LocalCache', 'Roaming', 'Claude'),
      ),
      path.join(roaming, 'Claude'),
    ];
  }
  if (process.platform === 'darwin') return [path.join(home, 'Library', 'Application Support', 'Claude')];
  return [path.join(process.env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude')];
}

/** The config Claude Desktop actually reads: the folder that already has a config wins, else the first existing one. */
function desktopConfigPath(): string | null {
  const dirs = claudeDesktopDirs().filter(isDir);
  const withConfig = dirs.find((d) => isFile(path.join(d, CONFIG_FILE)));
  const dir = withConfig ?? dirs[0];
  return dir ? path.join(dir, CONFIG_FILE) : null;
}

const claudeCodeConfigPath = () => path.join(os.homedir(), '.claude.json');

/**
 * Finds the Claude Code CLI. The app is started from the Start menu, so PATH may not have it, and some users
 * only have the binary bundled with the VS Code / Cursor extension.
 */
export function findClaudeCli(): string | null {
  const home = os.homedir();
  const win = process.platform === 'win32';
  const names = win ? ['claude.exe', 'claude.cmd'] : ['claude'];
  const candidates: string[] = [];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(Boolean)) {
    for (const n of names) candidates.push(path.join(dir, n));
  }
  candidates.push(
    ...names.map((n) => path.join(home, '.local', 'bin', n)),
    ...names.map((n) => path.join(home, '.claude', 'local', n)),
  );
  if (win)
    candidates.push(path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'npm', 'claude.cmd'));
  else candidates.push('/opt/homebrew/bin/claude', '/usr/local/bin/claude');
  // Binary bundled with the editor extension, newest version first.
  for (const editor of ['.vscode', '.vscode-insiders', '.cursor', '.windsurf']) {
    const exts = subdirs(path.join(home, editor, 'extensions'), (n) => n.startsWith('anthropic.claude-code-')).sort(
      (a, b) => b.localeCompare(a, undefined, { numeric: true }),
    );
    for (const ext of exts)
      candidates.push(path.join(ext, 'resources', 'native-binary', win ? 'claude.exe' : 'claude'));
  }
  return candidates.find(isFile) ?? null;
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function connectionState(json: Record<string, unknown> | null, expected: LaunchConfig): McpConnectionState {
  const servers = (json?.mcpServers ?? {}) as Record<string, { command?: string; args?: string[] } | undefined>;
  const entry = servers[SERVER_NAME];
  // An entry under the old name still reads the old database: ask the user to update it.
  if (servers[LEGACY_NAME]) return 'outdated';
  if (!entry || typeof entry !== 'object') return 'not-connected';
  const same = entry.command === expected.command && JSON.stringify(entry.args ?? []) === JSON.stringify(expected.args);
  return same ? 'connected' : 'outdated';
}

function shellQuote(s: string): string {
  return process.platform === 'win32' ? `"${s}"` : `'${s.replace(/'/g, `'\\''`)}'`;
}

function claudeCodeCommand(cfg: LaunchConfig): string {
  const env = Object.entries(cfg.env)
    .map(([k, v]) => `-e ${shellQuote(`${k}=${v}`)}`)
    .join(' ');
  return `claude mcp add --scope user ${SERVER_NAME} ${env} -- ${[cfg.command, ...cfg.args].map(shellQuote).join(' ')}`;
}

export function getMcpStatus(dbPath: string): McpStatus {
  const cfg = mcpLaunchConfig(dbPath);

  let desktop: McpConnectionState = 'not-installed';
  const desktopFile = desktopConfigPath();
  if (desktopFile) desktop = connectionState(readJson(desktopFile), cfg);

  const codeJson = readJson(claudeCodeConfigPath());
  const code: McpConnectionState = codeJson || findClaudeCli() ? connectionState(codeJson, cfg) : 'not-installed';

  return {
    desktop,
    code,
    snippet: JSON.stringify({ mcpServers: { [SERVER_NAME]: cfg } }, null, 2),
    codeCommand: claudeCodeCommand(cfg),
  };
}

/** Puts our entry into `mcpServers` of a JSON config. Backs the file up first and writes atomically. */
function mergeServerEntry(file: string, cfg: LaunchConfig, extra: Record<string, unknown> = {}): string | null {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let json: Record<string, unknown> = {};
  if (fs.existsSync(file)) {
    const raw = fs.readFileSync(file, 'utf8');
    try {
      json = JSON.parse(raw);
    } catch {
      return 'invalid-json';
    }
    fs.writeFileSync(`${file}.bak`, raw);
  }
  const servers = (json.mcpServers && typeof json.mcpServers === 'object' ? json.mcpServers : {}) as Record<
    string,
    unknown
  >;
  servers[SERVER_NAME] = { ...extra, ...cfg };
  delete servers[LEGACY_NAME];
  json.mcpServers = servers;
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(json, null, 2)}\n`);
  fs.renameSync(tmp, file);
  return null;
}

function connectDesktop(cfg: LaunchConfig): ActionResult {
  const file = desktopConfigPath();
  if (!file) return { ok: false, error: 'Claude Desktop was not found on this computer.' };
  try {
    if (mergeServerEntry(file, cfg))
      return {
        ok: false,
        error: 'The Claude Desktop config is corrupted (invalid JSON). Fix it by hand or copy the settings below.',
      };
    return { ok: true, message: 'Done. Fully quit Claude Desktop (including the tray icon) and open it again.' };
  } catch (err) {
    return { ok: false, error: `Could not write the Claude Desktop config: ${(err as Error).message}` };
  }
}

function run(command: string, args: string[]): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    // .cmd shims (npm installs) can only be started through a shell on Windows.
    const viaShell = /\.cmd$/i.test(command);
    const child = viaShell
      ? spawn([command, ...args].map((a) => `"${a}"`).join(' '), { shell: true, windowsHide: true })
      : spawn(command, args, { windowsHide: true });
    let output = '';
    child.stdout?.on('data', (d) => (output += d));
    child.stderr?.on('data', (d) => (output += d));
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: -1, output: 'timeout' });
    }, 30000);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: -1, output: e.message });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

async function connectCode(cfg: LaunchConfig): Promise<ActionResult> {
  const done: ActionResult = { ok: true, message: 'Done. New Claude Code sessions will see your projects.' };
  const cli = findClaudeCli();
  if (cli) {
    // Remove a stale entry first; "add" refuses to overwrite.
    await run(cli, ['mcp', 'remove', '--scope', 'user', SERVER_NAME]);
    const env = Object.entries(cfg.env).flatMap(([k, v]) => ['-e', `${k}=${v}`]);
    const res = await run(cli, ['mcp', 'add', '--scope', 'user', SERVER_NAME, ...env, '--', cfg.command, ...cfg.args]);
    if (res.code === 0) {
      await run(cli, ['mcp', 'remove', '--scope', 'user', LEGACY_NAME]); // fails harmlessly when there is no old entry
      return done;
    }
    if (!fs.existsSync(claudeCodeConfigPath()))
      return { ok: false, error: `Claude Code returned an error: ${res.output.trim().slice(0, 300)}` };
  }
  // No CLI (or it failed): user-scope servers live in ~/.claude.json, which is what `claude mcp add --scope user` edits.
  if (!fs.existsSync(claudeCodeConfigPath()))
    return { ok: false, error: 'Claude Code was not found. Install it or run the command below by hand.' };
  try {
    if (mergeServerEntry(claudeCodeConfigPath(), cfg, { type: 'stdio' }))
      return { ok: false, error: '~/.claude.json is corrupted (invalid JSON). Run the command below by hand.' };
    return done;
  } catch (err) {
    return { ok: false, error: `Could not write the Claude Code settings: ${(err as Error).message}` };
  }
}

export async function connectMcp(target: McpTarget, dbPath: string): Promise<ActionResult> {
  const cfg = mcpLaunchConfig(dbPath);
  return target === 'desktop' ? connectDesktop(cfg) : connectCode(cfg);
}
