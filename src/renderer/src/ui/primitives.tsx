import { ArrowLeft, Check, Copy, Loader2, TriangleAlert } from 'lucide-react';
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
import type { Tone } from '../../../shared/technologies';
import { STATUS_LABELS, type ProjectStatus } from '../../../shared/types';
import { useToast } from './overlay';
import { DancingMascot, Mascot } from './graphics';
import { STATUS_TONE } from './project';

type ButtonVariant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: ReactNode;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, loading, children, className = '', disabled, ...rest },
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

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button className="back" onClick={onClick}>
      <ArrowLeft size={16} /> projects <span className="back__key">ESC</span>
    </button>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  return <span className={`dot tone--${tone}`} aria-hidden />;
}

export function StatusDot({ status }: { status: ProjectStatus }) {
  return <span className={`dot tone--${STATUS_TONE[status]}`} aria-label={STATUS_LABELS[status]} role="img" />;
}

export function Chip({ children, tone = 'gray', title }: { children: ReactNode; tone?: Tone; title?: string }) {
  return (
    <span className={`chip tone--${tone}`} title={title}>
      {children}
    </span>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 className="spin" size={size} aria-label="Loading" />;
}

/** Full-screen empty state: the mascot, a message and what to do next. */
export function NothingHere({
  mood,
  title,
  children,
  actions,
}: {
  mood: 'meh' | 'sad';
  title: string;
  children: ReactNode;
  actions: ReactNode;
}) {
  return (
    <div className="stage">
      <div className="nothing fade-in">
        <Mascot mood={mood} />
        <div className="nothing__title">{title}</div>
        <div className="nothing__text">{children}</div>
        <div className="nothing__actions">{actions}</div>
      </div>
    </div>
  );
}

export function Loading() {
  return (
    <div className="stage">
      <div className="loading" role="status">
        <span className="loading__bubble">
          <DancingMascot />
        </span>
        Loading...
      </div>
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
  options: { value: T; label: string; icon?: ReactNode }[];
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
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Two views of the same thing, shown as icons. */
export function IconToggle<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; icon: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="icon-toggle" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-label={o.label}
          title={o.label}
          className={`icon-toggle__item ${value === o.value ? 'icon-toggle__item--on' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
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
export function CopyButton({ value, label = 'Copy', toast = 'Copied' }: { value: string; label?: string; toast?: string }) {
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
    <div className="notice tone--red" role="alert">
      <TriangleAlert size={14} />
      <span>
        Looks like a secret: {kind}. Secrets don’t belong here. Link to the entry in your password manager or name the
        environment variable instead.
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
        aria-label={`${ariaLabel}: edit`}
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
