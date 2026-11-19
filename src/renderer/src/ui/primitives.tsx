import { Check, Copy, Loader2, TriangleAlert } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { detectSecret } from '../../../shared/secrets';
import { STATUS_LABELS, type ProjectStatus, type StackInfo } from '../../../shared/types';
import { useToast } from './overlay';

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  kbd?: string;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, kbd, loading, children, className = '', disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={`btn btn--${variant} btn--${size} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="spin" size={15} /> : icon}
      {children && <span className="btn__label">{children}</span>}
      {kbd && <Kbd subtle={variant !== 'primary'}>{kbd}</Kbd>}
    </button>
  );
});

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: 'sm' | 'md' }>(
  function IconButton({ label, size = 'md', className = '', children, ...rest }, ref) {
    return (
      <button ref={ref} className={`icon-btn icon-btn--${size} ${className}`} aria-label={label} title={label} {...rest}>
        {children}
      </button>
    );
  },
);

export function Kbd({ children, subtle }: { children: ReactNode; subtle?: boolean }) {
  return <kbd className={`kbd ${subtle ? 'kbd--subtle' : ''}`}>{children}</kbd>;
}

export function StatusDot({ status, size = 8 }: { status: ProjectStatus; size?: number }) {
  return (
    <span
      className={`status-dot status-dot--${status}`}
      style={{ width: size, height: size }}
      aria-label={STATUS_LABELS[status]}
      role="img"
    />
  );
}

export function Chip({ children, tone = 'neutral', title }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'warning'; title?: string }) {
  return (
    <span className={`chip chip--${tone}`} title={title}>
      {children}
    </span>
  );
}

export function StackChips({ stack, max = 3 }: { stack: StackInfo[]; max?: number }) {
  if (!stack.length) return null;
  const items = stack.flatMap((s) => [s.label, ...s.details]);
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  return (
    <span className="stack-chips">
      {shown.map((label, i) => (
        <Chip key={label} tone={i === 0 ? 'accent' : 'neutral'}>
          {label}
        </Chip>
      ))}
      {rest > 0 && <Chip title={items.slice(max).join(', ')}>+{rest}</Chip>}
    </span>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 className="spin" size={size} aria-label="Загрузка" />;
}

export function EmptyState({
  icon,
  title,
  children,
  actions,
  compact,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`empty ${compact ? 'empty--compact' : ''}`}>
      {icon && <div className="empty__icon">{icon}</div>}
      <div className="empty__title">{title}</div>
      {children && <div className="empty__text">{children}</div>}
      {actions && <div className="empty__actions">{actions}</div>}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'switch--on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="switch__thumb" />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`segmented__item ${value === o.value ? 'segmented__item--on' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      className={`checkbox ${checked ? 'checkbox--on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
    >
      {checked && <Check size={12} strokeWidth={3} />}
    </button>
  );
}

/** One-click copy with a check-mark confirmation and a toast. */
export function CopyButton({ value, label = 'Скопировать', toast = 'Скопировано' }: { value: string; label?: string; toast?: string }) {
  const [done, setDone] = useState(false);
  const { show } = useToast();
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1400);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <IconButton
      label={label}
      size="sm"
      className={`copy-btn ${done ? 'copy-btn--done' : ''}`}
      onClick={async (e) => {
        e.stopPropagation();
        await navigator.clipboard.writeText(value);
        setDone(true);
        show(toast);
      }}
    >
      {done ? <Check size={14} /> : <Copy size={14} />}
    </IconButton>
  );
}

export function SecretWarning({ value }: { value: string }) {
  const kind = detectSecret(value);
  if (!kind) return null;
  return (
    <div className="secret-warning" role="alert">
      <TriangleAlert size={14} />
      <span>
        Похоже на секрет: {kind}. Claude видит всё, что есть в карточке, поэтому секреты здесь не храним. Лучше дать
        ссылку на запись в менеджере паролей или имя переменной окружения.
      </span>
    </div>
  );
}

/** Textarea that grows with its content. */
export const AutoTextarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function AutoTextarea(
  { className = '', value, ...rest },
  forwarded,
) {
  const inner = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={(el) => {
        inner.current = el;
        if (typeof forwarded === 'function') forwarded(el);
        else if (forwarded) forwarded.current = el;
      }}
      className={`textarea ${className}`}
      value={value}
      rows={1}
      {...rest}
    />
  );
});

/**
 * Text that turns into an input on click, saves on blur/Enter, cancels on Escape.
 * Empty value shows a placeholder; `fallback` is what is displayed when the override is empty.
 */
export function InlineText({
  value,
  fallback,
  placeholder,
  onSave,
  className = '',
  multiline,
  ariaLabel,
  viewTransitionName,
}: {
  value: string;
  fallback?: string;
  placeholder: string;
  onSave: (v: string) => void;
  className?: string;
  multiline?: boolean;
  ariaLabel: string;
  viewTransitionName?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);
  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      ref.current?.select();
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    if (draft.trim() !== value.trim()) onSave(draft.trim());
  };
  const shown = value || fallback || '';

  if (!editing) {
    return (
      <button
        type="button"
        className={`inline-text ${className} ${shown ? '' : 'inline-text--empty'}`}
        onClick={() => setEditing(true)}
        aria-label={`${ariaLabel}: изменить`}
        style={viewTransitionName ? { viewTransitionName } : undefined}
      >
        {shown || placeholder}
      </button>
    );
  }

  const common = {
    ref,
    value: draft,
    'aria-label': ariaLabel,
    placeholder: fallback || placeholder,
    className: `inline-text__input ${className}`,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDraft(value);
        setEditing(false);
      } else if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        commit();
      }
    },
  };
  return multiline ? <AutoTextarea {...common} /> : <input {...common} />;
}
