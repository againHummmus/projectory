import { spawn } from 'node:child_process';
import { shell } from 'electron';
import type { ActionResult, EditorId, Settings } from '../shared/types';
import { EDITOR_LABELS } from '../shared/types';

const EDITORS: Record<Exclude<EditorId, 'custom'>, { cli: string; scheme: string }> = {
  vscode: { cli: 'code', scheme: 'vscode' },
  cursor: { cli: 'cursor', scheme: 'cursor' },
  windsurf: { cli: 'windsurf', scheme: 'windsurf' },
};

/** Paths on Windows and macOS cannot contain a double quote, so quoting is safe here. */
const quote = (s: string) => `"${s.replace(/"/g, '')}"`;

/**
 * Runs a shell command and resolves true when it started fine: still running after 1.5 s, or exited with 0.
 * Editor CLIs (code, cursor) are .cmd shims on Windows, hence shell: true.
 */
function runDetached(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const child = spawn(command, { shell: true, detached: true, stdio: 'ignore', windowsHide: true });
      child.on('error', () => done(false));
      child.on('exit', (code) => done(code === 0));
      child.unref();
      setTimeout(() => done(true), 1500);
    } catch {
      done(false);
    }
  });
}

export async function openInEditor(dir: string, settings: Settings): Promise<ActionResult> {
  if (settings.editor === 'custom') {
    const tpl = settings.customEditorCommand.trim();
    if (!tpl) return { ok: false, error: 'Команда редактора не задана. Укажите её в настройках.' };
    const cmd = tpl.includes('{path}') ? tpl.split('{path}').join(quote(dir)) : `${tpl} ${quote(dir)}`;
    return (await runDetached(cmd)) ? { ok: true } : { ok: false, error: `Команда не запустилась: ${tpl}` };
  }

  const editor = EDITORS[settings.editor];
  if (await runDetached(`${editor.cli} ${quote(dir)}`)) return { ok: true };

  // CLI is not in PATH (common on macOS for GUI apps): fall back to the editor's URL scheme.
  try {
    await shell.openExternal(`${editor.scheme}://file/${encodeURI(dir.replace(/\\/g, '/'))}`);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: `Не получилось открыть ${EDITOR_LABELS[settings.editor]}. Проверьте, что он установлен, или выберите другой редактор в настройках.`,
    };
  }
}
