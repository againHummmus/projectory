import { Check } from 'lucide-react';
import { useLatest } from '../lib/hooks';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

// ---------- Fading out ----------

const FADE_MS = 100; // --dur-fast

/**
 * A ref for things that float above the page. React removes them at once, whichever component closes them, so the
 * removed element itself goes back on the page for a moment, can't be used, and fades out.
 */
function fadeOut(el: HTMLElement | null) {
  if (!el) return;
  // Runs right before React removes the element, while it still has a place and a scroll position.
  return () => {
    const { left, top, width } = el.getBoundingClientRect();
    const fixed = getComputedStyle(el).position === 'fixed';
    const scrolled = [el, ...el.querySelectorAll('*')]
      .filter((e) => e.scrollTop > 0)
      .map((e) => [e, e.scrollTop] as const);
    queueMicrotask(() => {
      if (el.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return; // StrictMode only pretends
      if (!fixed)
        Object.assign(el.style, {
          position: 'fixed',
          left: `${left}px`,
          top: `${top}px`,
          width: `${width}px`,
          zIndex: '60',
        });
      el.classList.add('leaving');
      el.inert = true;
      document.body.append(el);
      for (const [e, scrollTop] of scrolled) e.scrollTop = scrollTop;
      el.animate({ opacity: [1, 0] }, { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' });
      setTimeout(() => el.remove(), FADE_MS); // animations never finish while the window is hidden
    });
  };
}

/** The same, for an element that also needs a ref of its own. */
function useFadeOut(ref: RefObject<HTMLDivElement | null>) {
  return useCallback(
    (el: HTMLDivElement | null) => {
      ref.current = el;
      const leave = fadeOut(el);
      return () => {
        ref.current = null;
        leave?.();
      };
    },
    [ref],
  );
}

// ---------- Toasts ----------

interface Toast {
  id: number;
  text: string;
  tone: 'neutral' | 'danger';
}

const ToastContext = createContext<{ show: (text: string, tone?: Toast['tone']) => void }>({ show: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const show = useCallback((text: string, tone: Toast['tone'] = 'neutral') => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'danger' ? 5000 : 2200);
  }, []);
  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      {createPortal(
        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} ref={fadeOut} className={`toast toast--${t.tone}`}>
              {t.text}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

// ---------- Popover menu ----------

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  hint?: ReactNode;
  danger?: boolean;
  selected?: boolean;
  onSelect: () => void;
}

type Align = 'start' | 'center' | 'end';
type Placement = 'top' | 'bottom';
type TriggerProps = { onClick: () => void; 'aria-expanded': boolean; ref: React.Ref<HTMLButtonElement> };

const GAP = 6;
const EDGE = 8;

/** Keeps a floating panel next to its anchor and inside the window; closes on an outside click, scroll or resize. */
function useFloating(open: boolean, close: () => void, align: Align, preferred: Placement, content: unknown) {
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelRef = useFadeOut(panel);
  const [pos, setPos] = useState({ top: 0, left: 0, placement: preferred, tail: 0 });
  const closeRef = useLatest(close);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !panel.current) return;
    const r = anchor.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = panel.current;
    const center = r.left + r.width / 2;
    const wanted = align === 'end' ? r.right - width : align === 'center' ? center - width / 2 : r.left;
    const left = Math.max(EDGE, Math.min(wanted, window.innerWidth - width - EDGE));
    const above = r.top - height - GAP;
    const below = r.bottom + GAP;
    const fitsBelow = below + height <= window.innerHeight - EDGE;
    const placement: Placement =
      preferred === 'top' ? (above >= EDGE ? 'top' : 'bottom') : fitsBelow || above < EDGE ? 'bottom' : 'top';
    setPos({ top: placement === 'top' ? above : below, left, placement, tail: center - left });
  }, [open, align, preferred, content]);

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) =>
      t instanceof Node && (!!panel.current?.contains(t) || !!anchor.current?.contains(t));
    const onDown = (e: Event) => !inside(e.target) && closeRef.current();
    const onScroll = (e: Event) =>
      !(e.target instanceof Node && panel.current?.contains(e.target)) && closeRef.current();
    const onResize = () => closeRef.current();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, closeRef]);

  return { anchor, panel, panelRef, pos };
}

/** Simple anchored menu with keyboard navigation. */
export function Menu({
  trigger,
  items,
  align = 'start',
  placement = 'bottom',
  className = '',
  matchWidth,
  onOpen,
}: {
  trigger: (props: TriggerProps) => ReactNode;
  items: MenuItem[];
  align?: Align;
  placement?: Placement;
  className?: string;
  /** At least as wide as the trigger (a dropdown under a form field). */
  matchWidth?: boolean;
  /** Loads the items; the menu appears once they are ready. */
  onOpen?: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  // Nothing is highlighted (-1) until the mouse or the arrows pick an item, except the current value.
  const [active, setActive] = useState(-1);
  const current = items.findIndex((i) => i.selected);
  const { anchor, panel: menu, panelRef, pos } = useFloating(open, () => setOpen(false), align, placement, items);

  useLayoutEffect(() => {
    if (!open) return;
    setActive(current);
    menu.current?.focus({ preventScroll: true });
    // Only when it opens: items are often a new array on every render of the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = async () => {
    if (open) return setOpen(false);
    await onOpen?.();
    setOpen(true);
  };

  const choose = (i: number) => {
    setOpen(false);
    anchor.current?.focus();
    items[i]?.onSelect();
  };

  return (
    <>
      {trigger({ onClick: () => void toggle(), 'aria-expanded': open, ref: anchor })}
      {open &&
        createPortal(
          <div
            ref={panelRef}
            className={`menu menu--${pos.placement} ${className}`}
            role="menu"
            tabIndex={-1}
            onMouseLeave={() => setActive(current)}
            style={
              {
                top: pos.top,
                left: pos.left,
                minWidth: matchWidth ? anchor.current?.offsetWidth : undefined,
                '--tail': `${pos.tail}px`,
              } as React.CSSProperties
            }
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setActive((a) => (a + 1) % items.length);
              else if (e.key === 'ArrowUp') setActive((a) => (a <= 0 ? items.length : a) - 1);
              else if (e.key === 'Enter' || e.key === ' ') {
                if (active >= 0) choose(active);
              } else if (e.key === 'Escape' || e.key === 'Tab') {
                setOpen(false);
                anchor.current?.focus();
              } else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            {items.map((it, i) => (
              <button
                key={it.label}
                role="menuitem"
                className={`menu__item ${i === active ? 'menu__item--active' : ''} ${it.danger ? 'menu__item--danger' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(i)}
                tabIndex={-1}
              >
                {it.icon && <span className="menu__icon">{it.icon}</span>}
                <span className="menu__label">{it.label}</span>
                {it.hint && <span className="menu__hint">{it.hint}</span>}
                {matchWidth && it.selected && <Check className="menu__check" size={14} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

// ---------- Popover ----------

/** Anchored panel with any content. Escape or a click outside closes it. */
export function Popover({
  trigger,
  children,
  align = 'start',
  className = '',
  label,
}: {
  trigger: (props: TriggerProps) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: Align;
  className?: string;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const { anchor, panel, panelRef, pos } = useFloating(open, () => setOpen(false), align, 'bottom', null);

  useEffect(() => {
    if (!open) return;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      anchor.current?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, anchor, panel]);

  return (
    <>
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, ref: anchor })}
      {open &&
        createPortal(
          <div
            ref={panelRef}
            className={`popover ${className}`}
            role="dialog"
            aria-label={label}
            tabIndex={-1}
            style={{ top: pos.top, left: pos.left }}
            // Arrows and Enter belong to the panel, not to the list behind it.
            onKeyDown={(e) => e.stopPropagation()}
          >
            {children(() => setOpen(false))}
          </div>,
          document.body,
        )}
    </>
  );
}

// ---------- Dialog ----------

export function Dialog({
  open,
  onClose,
  children,
  className = '',
  labelledBy,
  label,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  labelledBy?: string;
  /** Accessible name when there is no visible title (use labelledBy otherwise). */
  label?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  // Kept in a ref: with an inline onClose the effect below would move the focus on every keystroke.
  const onCloseRef = useLatest(onClose);

  useEffect(() => {
    if (!open) return;
    restoreFocus.current = document.activeElement as HTMLElement;
    const onKey = (e: KeyboardEvent) => {
      // A menu or popover opened from the dialog closes itself first.
      if ((e.target as Element | null)?.closest?.('.menu, .popover')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => {
      const el = panel.current;
      (el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>('input, button'))?.focus();
    });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      restoreFocus.current?.focus?.();
    };
  }, [open, onCloseRef]);

  if (!open) return null;
  return createPortal(
    <div ref={fadeOut} className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={panel}
        className={`dialog ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={label}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Promise-based confirm used for destructive actions. */
export function useConfirm() {
  const [state, setState] = useState<{
    title: string;
    text: string;
    action: string;
    resolve: (v: boolean) => void;
  } | null>(null);
  const confirm = useCallback(
    (title: string, text: string, action = 'Delete') =>
      new Promise<boolean>((resolve) => setState({ title, text, action, resolve })),
    [],
  );
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const element = (
    <Dialog open={!!state} onClose={() => close(false)} className="dialog--confirm" labelledBy="confirm-title">
      <h2 id="confirm-title" className="dialog__title">
        {state?.title}
      </h2>
      <p className="dialog__text">{state?.text}</p>
      <div className="dialog__actions">
        <button className="btn btn--secondary btn--md" onClick={() => close(false)}>
          <span className="btn__label">Cancel</span>
        </button>
        <button className="btn btn--danger btn--md" data-autofocus onClick={() => close(true)}>
          <span className="btn__label">{state?.action}</span>
        </button>
      </div>
    </Dialog>
  );
  return { confirm, element };
}
