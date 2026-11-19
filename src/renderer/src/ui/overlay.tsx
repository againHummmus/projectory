import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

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
            <div key={t.id} className={`toast toast--${t.tone}`}>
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

/** Simple anchored menu with keyboard navigation. */
export function Menu({
  trigger,
  items,
  align = 'start',
}: {
  trigger: (props: { onClick: () => void; 'aria-expanded': boolean; ref: React.Ref<HTMLButtonElement> }) => ReactNode;
  items: MenuItem[];
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const anchor = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    if (!open || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const width = menu.current?.offsetWidth ?? 200;
    const height = menu.current?.offsetHeight ?? 200;
    let left = align === 'end' ? r.right - width : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = r.bottom + 6;
    if (top + height > window.innerHeight - 8) top = r.top - height - 6;
    setPos({ top, left });
    setActive(Math.max(0, items.findIndex((i) => i.selected)));
    menu.current?.focus();
  }, [open, align, items]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const choose = (i: number) => {
    setOpen(false);
    anchor.current?.focus();
    items[i]?.onSelect();
  };

  return (
    <>
      {trigger({ onClick: () => setOpen((o) => !o), 'aria-expanded': open, ref: anchor })}
      {open &&
        createPortal(
          <div
            ref={menu}
            className="menu"
            role="menu"
            tabIndex={-1}
            style={{ top: pos.top, left: pos.left }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setActive((a) => (a + 1) % items.length);
              else if (e.key === 'ArrowUp') setActive((a) => (a - 1 + items.length) % items.length);
              else if (e.key === 'Enter' || e.key === ' ') choose(active);
              else if (e.key === 'Escape' || e.key === 'Tab') {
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
              </button>
            ))}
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
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  labelledBy?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    restoreFocus.current = document.activeElement as HTMLElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => {
      const first = panel.current?.querySelector<HTMLElement>('[data-autofocus], input, button');
      first?.focus();
    });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      restoreFocus.current?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} className={`dialog ${className}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Promise-based confirm used for destructive actions. */
export function useConfirm() {
  const [state, setState] = useState<{ title: string; text: string; action: string; resolve: (v: boolean) => void } | null>(null);
  const confirm = useCallback(
    (title: string, text: string, action = 'Удалить') => new Promise<boolean>((resolve) => setState({ title, text, action, resolve })),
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
          <span className="btn__label">Отмена</span>
        </button>
        <button className="btn btn--danger btn--md" data-autofocus onClick={() => close(true)}>
          <span className="btn__label">{state?.action}</span>
        </button>
      </div>
    </Dialog>
  );
  return { confirm, element };
}
