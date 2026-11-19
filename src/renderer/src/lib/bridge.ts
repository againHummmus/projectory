import type { Bridge } from '../../../shared/api';

declare global {
  interface Window {
    bridge: Bridge;
  }
}

export const bridge = window.bridge;
export const api = bridge.api;
export const isMac = bridge.platform === 'darwin';
export const modKey = isMac ? '⌘' : 'Ctrl';

/** Strips Electron's "Error invoking remote method 'api': Error: " prefix. */
export function errorMessage(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}
