// Dialogs for things on a project card: link, local tool, external service, hand-typed stack, repository URL.
import {
  ChevronDown,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  Link,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import type { Tone } from '../../../shared/technologies';
import { normalizeUrl, serviceNameFromUrl, serviceTypeFromUrl } from '../../../shared/text';
import {
  ENVIRONMENTS,
  ENVIRONMENT_LABELS,
  SERVICE_TYPES,
  TOOL_TYPES,
  type DetectedTool,
  type Environment,
  type ProjectLink,
  type ProjectLinkInput,
  type ProjectTool,
  type Service,
  type ServiceInput,
  type ServiceType,
  type ToolInput,
  type ToolType,
} from '../../../shared/types';
import { api } from '../lib/bridge';
import { Dialog, Menu, useToast } from './overlay';
import { Button, Dot, IconButton, SecretWarning, Segmented, Switch } from './primitives';

export const ENVIRONMENT_TONE: Record<Environment, Tone> = { production: 'green', staging: 'orange', other: 'gray' };

export const TOOL_TONE: Record<ToolType, Tone> = {
  editor: 'blue',
  engine: 'gray',
  server: 'green',
  app: 'pink',
  other: 'orange',
};

export const SERVICE_TONE: Record<ServiceType, Tone> = {
  design: 'pink',
  database: 'green',
  hosting: 'blue',
  tracker: 'orange',
  docs: 'gray',
  repository: 'gray',
  payments: 'green',
  analytics: 'orange',
  other: 'blue',
};

/** Resolves true when it worked; a failed save keeps the form open with everything typed in it. */
type Submit<T> = (value: T) => Promise<boolean>;

// ---------- Shared parts ----------

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <IconButton label="Close" size="sm" type="button" onClick={onClose}>
      <X size={18} />
    </IconButton>
  );
}

const PLUS_TILE = (
  <span className="tile tone--blue" aria-hidden>
    +
  </span>
);

function Header({
  tile,
  eyebrow,
  badge,
  title,
  children,
  onClose,
}: {
  tile: ReactNode;
  eyebrow: string;
  badge?: ReactNode;
  title: string;
  children?: ReactNode;
  onClose: () => void;
}) {
  return (
    <header className="item-head">
      {tile}
      <div className="item-head__titles">
        <div className="item-head__eyebrow">
          {eyebrow} {badge}
        </div>
        <h2 id="item-title" className="item-head__title">
          {title}
        </h2>
      </div>
      {children}
      <CloseButton onClose={onClose} />
    </header>
  );
}

const OpenButton = ({ onClick }: { onClick: () => void }) => (
  <Button variant="soft" type="button" onClick={onClick}>
    Open <ExternalLink size={14} />
  </Button>
);

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`field ${wide ? 'field--wide' : ''}`}>
      <span className="field__label">{label}</span>
      {children}
      {hint && <span className="field__hint">{hint}</span>}
    </label>
  );
}

/** A dropdown in our own menu: the system list of a native <select> can't be styled. */
function Select<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Record<T, string>;
  onChange: (v: T) => void;
}) {
  return (
    <Menu
      matchWidth
      items={(Object.keys(options) as T[]).map((k) => ({
        label: options[k],
        selected: k === value,
        onSelect: () => onChange(k),
      }))}
      trigger={(t) => (
        <button type="button" className="input select" aria-haspopup="menu" {...t}>
          <span className="select__value">{options[value]}</span>
          <ChevronDown className="select__chevron" size={16} />
        </button>
      )}
    />
  );
}

function NoteField({
  note,
  visible,
  placeholder,
  onNote,
  onVisible,
}: {
  note: string;
  visible: boolean;
  placeholder: string;
  onNote: (v: string) => void;
  onVisible: (v: boolean) => void;
}) {
  return (
    <div className="field">
      <div className="field__row">
        <label className="field__label" htmlFor="item-note">
          Note
        </label>
        <span className="field__switch">
          Visible to Claude
          <Switch checked={visible} onChange={onVisible} label="Visible to Claude" />
        </span>
      </div>
      <textarea
        id="item-note"
        className="input input--note"
        rows={3}
        value={note}
        placeholder={placeholder}
        onChange={(e) => onNote(e.target.value)}
      />
      <div className="notice tone--orange">
        <TriangleAlert size={14} />
        <span>Don’t put passwords, tokens or API keys here. When the note is visible, Claude can read it.</span>
      </div>
    </div>
  );
}

function NoteView({ note, visible }: { note: string; visible: boolean }) {
  return (
    <div className="field">
      <div className="field__row">
        <span className="field__label">Note</span>
        <span className="field__switch">
          {visible ? <Eye size={14} /> : <EyeOff size={14} />}
          {visible ? 'Visible to Claude' : 'Hidden from Claude'}
        </span>
      </div>
      <div className={`readonly readonly--note ${note ? '' : 'readonly--empty'}`}>{note || 'No note'}</div>
    </div>
  );
}

function Footer({
  submitLabel,
  busy,
  disabled,
  onCancel,
}: {
  submitLabel: string;
  busy: boolean;
  disabled: boolean;
  onCancel: () => void;
}) {
  return (
    <div className="item-foot">
      <Button type="button" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" variant="primary" loading={busy} disabled={disabled}>
        {submitLabel}
      </Button>
    </div>
  );
}

function ViewFooter({ onEdit, onDelete, onReset }: { onEdit: () => void; onDelete: () => void; onReset?: () => void }) {
  return (
    <div className="item-foot">
      <Button icon={<Pencil size={14} />} data-autofocus onClick={onEdit}>
        Edit
      </Button>
      <Button icon={<Trash2 size={14} />} className="item-foot__delete" onClick={onDelete}>
        Delete
      </Button>
      {onReset && (
        <IconButton label="Discard changes to this tool" onClick={onReset}>
          <RotateCcw size={15} />
        </IconButton>
      )}
    </div>
  );
}

function useSubmit<T>(submit: Submit<T>, value: T, valid: boolean) {
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    const ok = await submit(value);
    if (!ok) setBusy(false); // on success the dialog closes or switches to the view mode
  };
  return { busy, onSubmit };
}

function ItemDialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <Dialog open onClose={onClose} className="dialog--item" labelledBy="item-title">
      {children}
    </Dialog>
  );
}

// ---------- Tool ----------

const EMPTY_TOOL: ToolInput = { name: '', type: 'app', target: '', note: '', noteVisible: true };

function targetHint(type: ToolType, name: string): string {
  if (type === 'server') return 'Opens in your default browser.';
  if (type === 'editor') return `${name.trim() || 'The editor'} opens this folder as a workspace.`;
  if (type === 'engine')
    return 'Opens with the Unity version the project uses. Other engines open as a file or folder.';
  return 'Opens with the default app.';
}

export function ToolDialog({
  tool,
  tile,
  defaultPath,
  deleted,
  onClose,
  onSubmit,
  onOpen,
  onDelete,
  onReset,
  onRestore,
}: {
  /** null: add a new tool. */
  tool: ProjectTool | null;
  tile: ReactNode;
  defaultPath: string;
  /** Detected tools the user deleted. Offered when adding a tool. */
  deleted: DetectedTool[];
  onClose: () => void;
  onSubmit: Submit<ToolInput>;
  onOpen: () => void;
  onDelete: () => void;
  /** Only for a detected tool the user has edited. */
  onReset?: () => void;
  onRestore: (tool: DetectedTool) => void;
}) {
  const [editing, setEditing] = useState(!tool);

  if (tool && !editing) {
    return (
      <ItemDialog onClose={onClose}>
        <Header tile={tile} eyebrow={TOOL_TYPES[tool.type]} title={tool.name} onClose={onClose}>
          <OpenButton onClick={onOpen} />
        </Header>
        <div className="field">
          <span className="field__label">{tool.type === 'server' ? 'Address' : 'Path'}</span>
          <div className="readonly">
            {tool.type === 'server' ? <Link size={16} /> : <Folder size={16} />}
            <span className="readonly__value" title={tool.target}>
              {tool.displayTarget || 'Not set'}
            </span>
          </div>
          {tool.missing ? (
            <span className="field__hint field__hint--error">Not found on this computer.</span>
          ) : (
            <span className="field__hint">{targetHint(tool.type, tool.name)}</span>
          )}
        </div>
        <NoteView note={tool.note} visible={tool.noteVisible} />
        <ViewFooter onEdit={() => setEditing(true)} onDelete={onDelete} onReset={onReset} />
      </ItemDialog>
    );
  }

  return (
    <ItemDialog onClose={onClose}>
      <ToolForm
        tool={tool}
        tile={tile}
        initial={tool ?? { ...EMPTY_TOOL, target: defaultPath }}
        restore={
          !tool &&
          deleted.length > 0 && (
            <div className="field">
              <span className="field__label">Deleted earlier</span>
              <div className="item-restore">
                {deleted.map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    className="chip chip--button tone--gray"
                    title="Add back"
                    onClick={() => onRestore(d)}
                  >
                    <Plus size={12} /> {d.name}
                  </button>
                ))}
              </div>
            </div>
          )
        }
        onClose={onClose}
        onCancel={tool ? () => setEditing(false) : onClose}
        onOpen={onOpen}
        onSubmit={async (v) => {
          const ok = await onSubmit(v);
          if (ok) {
            if (tool) setEditing(false);
            else onClose();
          }
          return ok;
        }}
      />
    </ItemDialog>
  );
}

function ToolForm({
  tool,
  tile,
  initial,
  restore,
  onClose,
  onCancel,
  onOpen,
  onSubmit,
}: {
  tool: ProjectTool | null;
  tile: ReactNode;
  initial: ToolInput;
  restore: ReactNode;
  onClose: () => void;
  onCancel: () => void;
  onOpen: () => void;
  onSubmit: Submit<ToolInput>;
}) {
  const [v, setV] = useState<ToolInput>({
    name: initial.name,
    type: initial.type,
    target: initial.target,
    note: initial.note,
    noteVisible: initial.noteVisible,
  });
  const isServer = v.type === 'server';
  const valid = !!v.name.trim() && !!v.target.trim() && (!isServer || !!normalizeUrl(v.target));
  const form = useSubmit(onSubmit, v, valid);
  const browse = async () => {
    const dir = await api.pickFolder();
    if (dir) setV((prev) => ({ ...prev, target: dir }));
  };

  return (
    <form className="item-form" onSubmit={form.onSubmit}>
      {tool ? (
        <Header tile={tile} eyebrow={TOOL_TYPES[v.type]} title={tool.name} onClose={onClose}>
          <OpenButton onClick={onOpen} />
        </Header>
      ) : (
        <Header tile={PLUS_TILE} eyebrow="New tool" title="Add tool" onClose={onClose} />
      )}
      {restore}
      <div className="item-form__row">
        <Field label="Name">
          <input
            className="input"
            data-autofocus
            value={v.name}
            placeholder="VS Code"
            onChange={(e) => setV({ ...v, name: e.target.value })}
          />
        </Field>
        <Field label="Type">
          <Select
            value={v.type}
            options={TOOL_TYPES}
            onChange={(type) => {
              // A folder makes no sense as a server address and the other way round.
              const switched = (type === 'server') !== isServer;
              setV({ ...v, type, target: switched ? (type === 'server' ? 'localhost:3000' : '') : v.target });
            }}
          />
        </Field>
      </div>
      <div className="field">
        <label className="field__label" htmlFor="tool-target">
          {isServer ? 'Address' : 'Path'}
        </label>
        <div className="input-group">
          {isServer ? <Link size={16} /> : <Folder size={16} />}
          <input
            id="tool-target"
            className="input-group__input"
            value={v.target}
            placeholder={isServer ? 'localhost:3000' : 'Full path to a folder, file or app'}
            onChange={(e) => setV({ ...v, target: e.target.value })}
          />
          {!isServer && (
            <button type="button" className="input-group__btn" onClick={() => void browse()}>
              Browse
            </button>
          )}
        </div>
        <span className="field__hint">{targetHint(v.type, v.name)}</span>
      </div>
      <NoteField
        note={v.note}
        visible={v.noteVisible}
        placeholder="Main editor. Extensions are synced."
        onNote={(note) => setV({ ...v, note })}
        onVisible={(noteVisible) => setV({ ...v, noteVisible })}
      />
      <SecretWarning value={`${v.name} ${v.target} ${v.note}`} />
      <Footer submitLabel={tool ? 'Save changes' : 'Add tool'} busy={form.busy} disabled={!valid} onCancel={onCancel} />
    </form>
  );
}

// ---------- Service ----------

const EMPTY_SERVICE: ServiceInput = {
  name: '',
  url: '',
  type: 'other',
  environment: 'other',
  mcpId: '',
  note: '',
  noteVisible: true,
};

function CopyTextButton({ value }: { value: string }) {
  const { show } = useToast();
  return (
    <Button
      size="sm"
      icon={<Copy size={13} />}
      onClick={() =>
        void navigator.clipboard.writeText(value).then(
          () => show('Copied'),
          () => show('Could not copy', 'danger'),
        )
      }
    >
      Copy
    </Button>
  );
}

export function ServiceDialog({
  service,
  tile,
  onClose,
  onSubmit,
  onDelete,
}: {
  /** null: add a new service. */
  service: Service | null;
  tile: ReactNode;
  onClose: () => void;
  onSubmit: Submit<ServiceInput>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(!service);
  const url = service && normalizeUrl(service.url);

  if (service && !editing) {
    return (
      <ItemDialog onClose={onClose}>
        <Header
          tile={tile}
          eyebrow={SERVICE_TYPES[service.type]}
          badge={
            service.environment !== 'other' && (
              <span className={`badge tone--${ENVIRONMENT_TONE[service.environment]}`}>
                {ENVIRONMENT_LABELS[service.environment]}
              </span>
            )
          }
          title={service.name}
          onClose={onClose}
        >
          {url && <OpenButton onClick={() => void api.openUrl(url)} />}
        </Header>
        <div className="field">
          <span className="field__label">Link</span>
          <div className={`readonly ${service.url ? '' : 'readonly--empty'}`}>
            <Link size={16} />
            <span className="readonly__value" title={service.url}>
              {service.url || 'No link'}
            </span>
            {service.url && <CopyTextButton value={service.url} />}
          </div>
          {url && <span className="field__hint">Opens in your default browser.</span>}
        </div>
        {service.mcpId && (
          <div className="field">
            <span className="field__label">MCP ID</span>
            <div className="readonly">
              <span className="readonly__value mono" title={service.mcpId}>
                {service.mcpId}
              </span>
              <CopyTextButton value={service.mcpId} />
            </div>
          </div>
        )}
        <NoteView note={service.note} visible={service.noteVisible} />
        <ViewFooter onEdit={() => setEditing(true)} onDelete={onDelete} />
      </ItemDialog>
    );
  }

  return (
    <ItemDialog onClose={onClose}>
      <ServiceForm
        service={service}
        tile={tile}
        onClose={onClose}
        onCancel={service ? () => setEditing(false) : onClose}
        onSubmit={async (v) => {
          const ok = await onSubmit(v);
          if (ok) {
            if (service) setEditing(false);
            else onClose();
          }
          return ok;
        }}
      />
    </ItemDialog>
  );
}

function ServiceForm({
  service,
  tile,
  onClose,
  onCancel,
  onSubmit,
}: {
  service: Service | null;
  tile: ReactNode;
  onClose: () => void;
  onCancel: () => void;
  onSubmit: Submit<ServiceInput>;
}) {
  const initial = service ?? EMPTY_SERVICE;
  const [v, setV] = useState<ServiceInput>({
    name: initial.name,
    url: initial.url,
    type: initial.type,
    environment: initial.environment,
    mcpId: initial.mcpId,
    note: initial.note,
    noteVisible: initial.noteVisible,
  });
  const form = useSubmit(onSubmit, v, !!v.name.trim());

  return (
    <form className="item-form" onSubmit={form.onSubmit}>
      {service ? (
        <Header tile={tile} eyebrow={SERVICE_TYPES[v.type]} title={service.name} onClose={onClose}>
          {normalizeUrl(service.url) && <OpenButton onClick={() => void api.openUrl(service.url)} />}
        </Header>
      ) : (
        <Header tile={PLUS_TILE} eyebrow="New service" title="Add service" onClose={onClose} />
      )}
      <div className="item-form__row">
        <Field label="Name">
          <input
            className="input"
            value={v.name}
            placeholder="Supabase"
            onChange={(e) => setV({ ...v, name: e.target.value })}
          />
        </Field>
        <Field label="Type">
          <Select value={v.type} options={SERVICE_TYPES} onChange={(type) => setV({ ...v, type })} />
        </Field>
      </div>
      <Field label="Link" hint="Opens in your default browser.">
        <div className="input-group">
          <Link size={16} />
          <input
            className="input-group__input"
            data-autofocus
            value={v.url}
            placeholder="https://supabase.com/dashboard/project/…"
            onChange={(e) => {
              const url = e.target.value;
              // Pasting a Figma / Supabase / Linear link fills in the name and type, unless the user typed their own.
              const autoName = !v.name.trim() || v.name === serviceNameFromUrl(v.url);
              const autoType = v.type === 'other' || v.type === serviceTypeFromUrl(v.url);
              setV({
                ...v,
                url,
                name: (autoName && serviceNameFromUrl(url)) || v.name,
                type: (autoType && serviceTypeFromUrl(url)) || v.type,
              });
            }}
          />
        </div>
      </Field>
      <Field label="MCP ID" hint="Optional. Tells Claude which project to ask for in this service’s own MCP.">
        <input
          className="input mono"
          value={v.mcpId}
          placeholder="project id, team id…"
          onChange={(e) => setV({ ...v, mcpId: e.target.value })}
        />
      </Field>
      <div className="field">
        <span className="field__label">Environment</span>
        <Segmented<Environment>
          label="Environment"
          value={v.environment}
          options={ENVIRONMENTS.map((env) => ({
            value: env,
            label: ENVIRONMENT_LABELS[env],
            icon: <Dot tone={ENVIRONMENT_TONE[env]} />,
          }))}
          onChange={(environment) => setV({ ...v, environment })}
        />
      </div>
      <NoteField
        note={v.note}
        visible={v.noteVisible}
        placeholder="Database and auth."
        onNote={(note) => setV({ ...v, note })}
        onVisible={(noteVisible) => setV({ ...v, noteVisible })}
      />
      <SecretWarning value={`${v.mcpId} ${v.url} ${v.note} ${v.name}`} />
      <Footer
        submitLabel={service ? 'Save changes' : 'Add service'}
        busy={form.busy}
        disabled={!v.name.trim()}
        onCancel={onCancel}
      />
    </form>
  );
}

// ---------- Project link ----------

export function LinkDialog({
  link,
  onClose,
  onSubmit,
  onDelete,
}: {
  /** null: add a new link. */
  link: ProjectLink | null;
  onClose: () => void;
  onSubmit: Submit<ProjectLinkInput>;
  onDelete: () => void;
}) {
  const [v, setV] = useState<ProjectLinkInput>({ name: link?.name ?? 'production', url: link?.url ?? '' });
  const valid = !!v.name.trim() && !!normalizeUrl(v.url);
  const form = useSubmit(
    async (value: ProjectLinkInput) => {
      const ok = await onSubmit(value);
      if (ok) onClose();
      return ok;
    },
    v,
    valid,
  );
  return (
    <ItemDialog onClose={onClose}>
      <form className="item-form" onSubmit={form.onSubmit}>
        <header className="item-head">
          <h2 id="item-title" className="item-head__title item-head__titles">
            {link ? 'Edit link' : 'Add link'}
          </h2>
          {link && (
            <IconButton label="Delete link" size="sm" type="button" onClick={onDelete}>
              <Trash2 size={15} />
            </IconButton>
          )}
          <CloseButton onClose={onClose} />
        </header>
        <Field label="Name">
          <input
            className="input"
            value={v.name}
            placeholder="production, staging…"
            onChange={(e) => setV({ ...v, name: e.target.value })}
          />
        </Field>
        <Field label="Link">
          <input
            className="input"
            data-autofocus
            value={v.url}
            placeholder="https://myapp.com"
            onChange={(e) => setV({ ...v, url: e.target.value })}
          />
        </Field>
        <SecretWarning value={`${v.name} ${v.url}`} />
        <Footer
          submitLabel={link ? 'Save changes' : 'Add link'}
          busy={form.busy}
          disabled={!valid}
          onCancel={onClose}
        />
      </form>
    </ItemDialog>
  );
}

// ---------- One text field ----------

/** Used for the hand-typed stack and the repository URL. An empty value is allowed: it clears the field. */
export function TextDialog({
  title,
  label,
  hint,
  initial,
  placeholder,
  validate = () => true,
  onClose,
  onSubmit,
}: {
  title: string;
  label: string;
  hint: string;
  initial: string;
  placeholder: string;
  validate?: (v: string) => boolean;
  onClose: () => void;
  onSubmit: Submit<string>;
}) {
  const [value, setValue] = useState(initial);
  const valid = !value.trim() || validate(value);
  const form = useSubmit(
    async (v: string) => {
      const ok = await onSubmit(v);
      if (ok) onClose();
      return ok;
    },
    value,
    valid,
  );
  return (
    <ItemDialog onClose={onClose}>
      <form className="item-form" onSubmit={form.onSubmit}>
        <header className="item-head">
          <h2 id="item-title" className="item-head__title item-head__titles">
            {title}
          </h2>
          <CloseButton onClose={onClose} />
        </header>
        <Field label={label} hint={hint}>
          <input
            className="input"
            data-autofocus
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
          />
        </Field>
        <SecretWarning value={value} />
        <Footer submitLabel="Save" busy={form.busy} disabled={!valid} onCancel={onClose} />
      </form>
    </ItemDialog>
  );
}
