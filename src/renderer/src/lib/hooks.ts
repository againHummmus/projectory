import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import type { ProjectActivity, ProjectSummary } from '../../../shared/types';
import { api, bridge, isMac } from './bridge';

/**
 * A ref that always holds the latest value, for event handlers and effects that must not re-run when it changes
 * (an inline callback from the parent). Updated after commit, never during render.
 */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/**
 * Calls `onChange` during render when one of `deps` changes: React's "adjusting state when a prop changes", which
 * resets state before the screen is painted, instead of an effect that paints the old state first.
 */
export function useChange(deps: unknown[], onChange: () => void) {
  const [prev, setPrev] = useState(deps);
  if (deps.length !== prev.length || deps.some((d, i) => !Object.is(d, prev[i]))) {
    setPrev(deps);
    onChange();
  }
}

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
  const ref = useLatest(shortcuts);
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      // A dialog on top owns the keyboard: Backspace on its button must not leave the screen behind it.
      if (e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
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
  }, [enabled, ref]);
}

/** Content width of an element, updated when it resizes. 0 until measured. */
export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

let quietTimer: number | undefined;

/**
 * A theme swap changes every color at once: with their transitions on, the whole window smears. Called on the
 * toggle (the swap comes back from main a moment later) and on the OS change itself.
 */
export function suppressTransitions() {
  const root = document.documentElement;
  root.classList.add('no-transitions');
  window.clearTimeout(quietTimer);
  quietTimer = window.setTimeout(() => root.classList.remove('no-transitions'), 300);
}

/** True while the dark theme is on screen, whether it was picked by hand or by the OS. */
export function useDarkTheme(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      suppressTransitions();
      setDark(query.matches);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return dark;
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
