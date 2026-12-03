// Crash reports: written locally with the home folder redacted. Nothing leaves the computer unless the user
// opts in and then explicitly presses "send", which opens a pre-filled GitHub issue in the browser.
import fs from 'node:fs';
import path from 'node:path';
import { app, shell } from 'electron';
import { redactHome } from '../core/paths';
import type { CrashReport } from '../shared/types';

export const ISSUES_URL = 'https://github.com/againHummmus/projectory/issues/new';

let crashDir = '';

export function initCrashReporting(dataDir: string): void {
  crashDir = path.join(dataDir, 'crashes');
  process.on('uncaughtException', (err) => writeCrash('main', err));
  process.on('unhandledRejection', (reason) => writeCrash('main (promise)', reason));
  app.on('render-process-gone', (_e, _wc, details) => {
    if (details.reason !== 'clean-exit')
      writeCrash('renderer gone', new Error(`${details.reason} (exit ${details.exitCode})`));
  });
}

export function writeCrash(where: string, error: unknown): void {
  try {
    fs.mkdirSync(crashDir, { recursive: true });
    const err = error instanceof Error ? error : new Error(String(error));
    const text = redactHome(
      [
        `Where: ${where}`,
        `Version: ${app.getVersion()}`,
        `Platform: ${process.platform} ${process.arch}, Electron ${process.versions.electron}`,
        `Time: ${new Date().toISOString()}`,
        '',
        `${err.name}: ${err.message}`,
        err.stack ?? '',
      ].join('\n'),
    );
    fs.writeFileSync(path.join(crashDir, `${Date.now()}.log`), text);
  } catch {
    /* never crash while reporting a crash */
  }
}

export function pendingCrash(): CrashReport | null {
  try {
    const files = fs
      .readdirSync(crashDir)
      .filter((f) => f.endsWith('.log'))
      .sort();
    const last = files.at(-1);
    if (!last) return null;
    const id = last.replace(/\.log$/, '');
    return {
      id,
      createdAt: new Date(Number(id)).toISOString(),
      text: fs.readFileSync(path.join(crashDir, last), 'utf8'),
    };
  } catch {
    return null;
  }
}

/** Marks all pending reports as handled; optionally opens a pre-filled issue with the latest one. */
export async function resolveCrash(id: string, send: boolean): Promise<void> {
  const report = pendingCrash();
  if (send && report && report.id === id) {
    const body = `**What I was doing before the crash:**\n\n\n**Report:**\n\`\`\`\n${report.text.slice(0, 5000)}\n\`\`\``;
    await shell.openExternal(
      `${ISSUES_URL}?title=${encodeURIComponent('Crash report')}&body=${encodeURIComponent(body)}`,
    );
  }
  try {
    for (const f of fs.readdirSync(crashDir)) {
      if (f.endsWith('.log')) fs.renameSync(path.join(crashDir, f), path.join(crashDir, f.replace(/\.log$/, '.seen')));
    }
  } catch {
    /* ignore */
  }
}
