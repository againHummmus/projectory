import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { ProjectActivity, ProjectSummary } from '../../../shared/types';
import { api, bridge, isMac } from './bridge';

/** Project list + live activity streamed from main. */
export function useProjects() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const activity = useRef<Record<string, ProjectActivity>>({});

  const reload = useCallback(async () => {
    const list = await api.listProjects();
    setProjects(list.map((p) => ({ ...p, activity: p.activity ?? activity.current[p.id] ?? null })));
  }, []);

  useEffect(() => {
    void reload().then(() => api.refreshActivity());
    const offChanged = bridge.on('projects:changed', () => void reload());
    const offActivity = bridge.on('activity', (batch) => {
      Object.assign(activity.current, batch);
      setProjects((prev) => prev?.map((p) => (batch[p.id] ? { ...p, activity: batch[p.id] } : p)) ?? prev);
    });
    // Refresh git state when the user comes back to the window.
    const onFocus = () => void api.refreshActivity();
    window.addEventListener('focus', onFocus);
    return () => {
      offChanged();
      offActivity();
      window.removeEventListener('focus', onFocus);
    };
  }, [reload]);

  return { projects, reload };
}

export interface Shortcut {
  /** e.g. "mod+k", "mod+enter", "escape", "/", "arrowdown" */
  key: string;
  handler: (e: KeyboardEvent) => void;
  /** Fire even when focus is in an input. */
  allowInInput?: boolean;
}

function matches(e: KeyboardEvent, combo: string): boolean {
  const parts = combo.toLowerCase().split('+');
  const key = parts.pop()!;
  const mod = parts.includes('mod');
  const shift = parts.includes('shift');
  const hasMod = isMac ? e.metaKey : e.ctrlKey;
  if (mod !== hasMod) return false;
  if (shift !== e.shiftKey) return false;
  if (e.altKey) return false;
  return e.key.toLowerCase() === key || e.code.toLowerCase() === `key${key}`;
}

export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

export function useShortcuts(shortcuts: Shortcut[], enabled = true) {
  const ref = useRef(shortcuts);
  ref.current = shortcuts;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      for (const s of ref.current) {
        if (!matches(e, s.key)) continue;
        if (!s.allowInInput && isTyping(e.target)) continue;
        e.preventDefault();
        s.handler(e);
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

export function useDebouncedCallback<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const timer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useCallback(
    (...args: A) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => fnRef.current(...args), ms);
    },
    [ms],
  );
}

/** Runs a state update inside a View Transition when supported and motion is allowed. */
export function withTransition(update: () => void) {
  type VT = { ready: Promise<void>; finished: Promise<void>; updateCallbackDone: Promise<void> };
  const doc = document as Document & { startViewTransition?: (cb: () => void) => VT };
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!doc.startViewTransition || reduce) {
    update();
    return;
  }
  const t = doc.startViewTransition(() => flushSync(update));
  // A newer transition skips the previous one (AbortError). That is expected, not a crash.
  const ignore = () => {};
  t.ready.catch(ignore);
  t.finished.catch(ignore);
  t.updateCallbackDone.catch(ignore);
}
