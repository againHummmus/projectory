import {
  ArrowLeft,
  Check,
  ChevronDown,
  CircleDashed,
  Code2,
  ExternalLink,
  FileDiff,
  FolderOpen,
  FolderX,
  GitBranch,
  GitCommitHorizontal,
  Globe,
  Upload,
  MoreHorizontal,
  Pencil,
  Plus,
  Scale,
  Server,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { hostOf, normalizeUrl, prettyUrl, serviceNameFromUrl, todayIso } from '../../../shared/text';
import {
  STATUSES,
  STATUS_LABELS,
  type Decision,
  type DecisionInput,
  type GitChangeKind,
  type ProjectDetail,
  type Service,
  type ServiceInput,
} from '../../../shared/types';
import { api, bridge, errorMessage, modKey } from '../lib/bridge';
import { plural, relativeTime, shortDate } from '../lib/format';
import { useDebouncedCallback, useShortcuts } from '../lib/hooks';
import { Favicon, LinkCard, useLinkPreview } from '../ui/link';
import { Menu, useConfirm, useToast } from '../ui/overlay';
import {
  AutoTextarea,
  Button,
  CopyButton,
  EmptyState,
  IconButton,
  InlineText,
  Kbd,
  SecretWarning,
  Spinner,
  StackChips,
  StatusDot,
} from '../ui/primitives';

export function ProjectCard({
  id,
  editorLabel,
  onBack,
  onOpenEditor,
}: {
  id: string;
  editorLabel: string;
  onBack: () => void;
  onOpenEditor: (id: string) => void;
}) {
  const [detail, setDetail] = useState<ProjectDetail | null | undefined>(undefined);
  const { show } = useToast();
  const { confirm, element: confirmElement } = useConfirm();

  const load = useCallback(async () => setDetail(await api.getProject(id)), [id]);

  useEffect(() => {
    void load();
    const off = bridge.on('projects:changed', () => void load());
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => {
      off();
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  const run = async (fn: () => Promise<unknown>, success?: string) => {
    try {
      await fn();
      if (success) show(success);
    } catch (err) {
      show(errorMessage(err), 'danger');
    }
  };

  useShortcuts([
    { key: 'escape', handler: onBack },
    { key: 'backspace', handler: onBack },
    { key: 'mod+o', handler: () => detail?.folderState === 'ok' && onOpenEditor(id), allowInInput: true },
  ]);

  if (detail === undefined) {
    return (
      <div className="page page--center">
        <Spinner />
      </div>
    );
  }
  if (detail === null) {
    return (
      <div className="page page--center">
        <EmptyState title="Проект не найден" actions={<Button onClick={onBack}>К списку</Button>}>
          Возможно, его удалили в другом окне.
        </EmptyState>
      </div>
    );
  }

  const p = detail;
  const update = (patch: Parameters<typeof api.updateProject>[1]) => run(() => api.updateProject(id, patch));

  return (
    <div className="page page--card">
      {confirmElement}
      <div className="card-top">
        <button className="back" onClick={onBack}>
          <ArrowLeft size={15} /> Проекты <Kbd subtle>Esc</Kbd>
        </button>
      </div>

      {/* ---------- Header ---------- */}
      <header className="card-header">
        <div className="card-header__text">
          <InlineText
            className="card-title"
            value={p.record.name ?? ''}
            fallback={p.name}
            placeholder="Название"
            ariaLabel="Название"
            onSave={(v) => update({ name: v || null })}
            viewTransitionName="project-title"
          />
          <InlineText
            className="card-desc"
            value={p.record.description ?? ''}
            fallback={p.description}
            placeholder="Описание в одну строку"
            ariaLabel="Описание"
            onSave={(v) => update({ description: v || null })}
          />
          <div className="card-meta">
            <Menu
              items={STATUSES.map((s) => ({
                label: STATUS_LABELS[s],
                icon: <StatusDot status={s} />,
                selected: s === p.status,
                hint: s === p.status ? <Check size={14} /> : undefined,
                onSelect: () => void update({ status: s }),
              }))}
              trigger={(t) => (
                <button className={`status-select status-select--${p.status}`} {...t}>
                  <StatusDot status={p.status} />
                  {STATUS_LABELS[p.status]}
                  <ChevronDown size={13} />
                </button>
              )}
            />
            <StackChips stack={p.stack} max={14} />
          </div>
        </div>
        <div className="card-actions">
          {p.folderState === 'ok' && (
            <>
              <Button variant="primary" icon={<Code2 size={15} />} kbd={`${modKey}+O`} onClick={() => onOpenEditor(id)}>
                Открыть в {editorLabel}
              </Button>
              <IconButton label="Показать папку" onClick={() => void api.revealFolder(id)}>
                <FolderOpen size={16} />
              </IconButton>
            </>
          )}
          <Menu
            align="end"
            items={[
              ...(p.folderState !== 'none'
                ? [
                    {
                      label: 'Указать другую папку',
                      icon: <FolderOpen size={14} />,
                      onSelect: () => void run(() => api.relinkProject(id)),
                    },
                    {
                      label: 'Отвязать папку',
                      icon: <Unlink size={14} />,
                      onSelect: () => void run(() => api.unlinkProject(id), 'Папка отвязана'),
                    },
                  ]
                : [
                    {
                      label: 'Привязать папку',
                      icon: <FolderOpen size={14} />,
                      onSelect: () => void run(() => api.relinkProject(id)),
                    },
                  ]),
              {
                label: 'Удалить проект',
                icon: <Trash2 size={14} />,
                danger: true,
                onSelect: async () => {
                  const ok = await confirm(
                    `Удалить «${p.name}»?`,
                    'Карточка, сервисы и журнал решений будут удалены. Папка на диске останется нетронутой.',
                  );
                  if (ok) {
                    await run(() => api.deleteProject(id), 'Проект удалён');
                    onBack();
                  }
                },
              },
            ]}
            trigger={(t) => (
              <IconButton label="Ещё" {...t}>
                <MoreHorizontal size={16} />
              </IconButton>
            )}
          />
        </div>
      </header>

      {p.folderState === 'missing' && (
        <div className="banner banner--warning">
          <FolderX size={16} />
          <div className="banner__text">
            <strong>Папка не найдена.</strong> Её переместили, переименовали или удалили:{' '}
            <span className="mono">{p.path}</span>
          </div>
          <Button size="sm" onClick={() => void run(() => api.relinkProject(id))}>
            Указать новое место
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void run(() => api.unlinkProject(id), 'Теперь это проект без папки')}>
            Оставить без папки
          </Button>
        </div>
      )}

      {/* ---------- Что делать ---------- */}
      <NextStep value={p.nextStep} onSave={(v) => update({ nextStep: v })} />

      {p.git && (p.git.changedFiles > 0 || !!p.git.ahead) && <Uncommitted detail={p} />}

      {/* ---------- Где что ---------- */}
      <ProdLink value={p.record.prodUrl} onSave={(v) => update({ prodUrl: v })} />

      <Services projectId={id} services={p.services} run={run} confirm={confirm} />

      {/* ---------- Что было ---------- */}
      <GitSection detail={p} onRelink={() => void run(() => api.relinkProject(id))} />
      <Decisions projectId={id} decisions={p.decisions} run={run} confirm={confirm} />

      {p.path && p.folderState === 'ok' && (
        <div className="card-path">
          <span className="mono">{p.path}</span>
          <CopyButton value={p.path} label="Скопировать путь" toast="Путь скопирован" />
        </div>
      )}
    </div>
  );
}

// ---------- Next step ----------

function NextStep({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);
  const save = useDebouncedCallback((v: string) => {
    onSave(v);
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  }, 600);
  return (
    <section className={`next-step ${focused ? 'next-step--focused' : ''} ${draft ? '' : 'next-step--empty'}`}>
      <div className="next-step__label">
        Следующий шаг
        <span className={`saved ${saved ? 'saved--on' : ''}`}>
          <Check size={12} /> сохранено
        </span>
      </div>
      <AutoTextarea
        className="next-step__input"
        value={draft}
        placeholder="Что сделать, когда вернёшься к проекту? Например: «Доделать экран оплаты, начать с ошибки валидации»"
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (draft !== value) onSave(draft);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          save(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur();
        }}
        aria-label="Следующий шаг"
      />
    </section>
  );
}

// ---------- Production link ----------

function ProdLink({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const url = normalizeUrl(value);

  let body: React.ReactNode;
  if (editing) {
    body = (
      <div className="link link--editing">
        <input
          className="input input--sm"
          autoFocus
          value={draft}
          placeholder="https://myapp.com"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setEditing(false);
            if (draft !== value) onSave(draft);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              e.stopPropagation();
              setDraft(value);
              setEditing(false);
            }
          }}
        />
        <SecretWarning value={draft} />
      </div>
    );
  } else if (url) {
    body = (
      <LinkCard
        url={url}
        onOpen={() => void api.openUrl(url)}
        actions={
          <IconButton label="Изменить" size="sm" onClick={() => setEditing(true)}>
            <Pencil size={13} />
          </IconButton>
        }
      />
    );
  } else if (value) {
    body = (
      <div className="link">
        <span className="link__value link__value--text">{value}</span>
        <IconButton label="Изменить" size="sm" className="link__edit" onClick={() => setEditing(true)}>
          <Pencil size={13} />
        </IconButton>
      </div>
    );
  } else {
    body = (
      <button className="link link--empty link__add" onClick={() => setEditing(true)}>
        <Plus size={13} /> Ссылка на прод
      </button>
    );
  }

  return (
    <section className="section">
      <h2 className="section__title">
        <Globe size={14} /> Прод
      </h2>
      {body}
    </section>
  );
}

// ---------- Uncommitted changes ----------

const CHANGE_LABEL: Record<GitChangeKind, string> = {
  modified: 'изменён',
  added: 'новый',
  untracked: 'новый',
  deleted: 'удалён',
  renamed: 'переименован',
  conflict: 'конфликт',
};

function Uncommitted({ detail: p }: { detail: ProjectDetail }) {
  const g = p.git!;
  const [all, setAll] = useState(false);
  const LIMIT = 8;
  const shown = all ? g.changes : g.changes.slice(0, LIMIT);
  const rest = g.changedFiles - shown.length;
  return (
    <section className="uncommitted">
      <div className="uncommitted__head">
        <FileDiff size={16} />
        <strong>
          {g.changedFiles > 0
            ? `${g.changedFiles} ${plural(g.changedFiles, 'файл не закоммичен', 'файла не закоммичено', 'файлов не закоммичено')}`
            : 'Всё закоммичено'}
        </strong>
        {!!g.ahead && (
          <span className="uncommitted__ahead">
            <Upload size={13} /> {g.ahead} {plural(g.ahead, 'коммит не запушен', 'коммита не запушено', 'коммитов не запушено')}
          </span>
        )}
        {g.branch && <span className="uncommitted__branch mono">{g.branch}</span>}
      </div>
      {shown.length > 0 && (
        <ul className="uncommitted__files">
          {shown.map((c) => (
            <li key={c.path} className={`uncommitted__file uncommitted__file--${c.kind}`}>
              <span className="uncommitted__kind">{CHANGE_LABEL[c.kind]}</span>
              <span className="mono uncommitted__path" title={c.path}>
                {c.path}
              </span>
            </li>
          ))}
        </ul>
      )}
      {rest > 0 && !all && g.changes.length > LIMIT && (
        <button className="uncommitted__more" onClick={() => setAll(true)}>
          Показать ещё {Math.min(rest, g.changes.length - shown.length)}
        </button>
      )}
    </section>
  );
}

// ---------- Services ----------

type Runner = (fn: () => Promise<unknown>, success?: string) => Promise<void>;
type Confirm = (title: string, text: string, action?: string) => Promise<boolean>;

const EMPTY_SERVICE: ServiceInput = { name: '', url: '', mcpId: '', purpose: '' };

function Services({ projectId, services, run, confirm }: { projectId: string; services: Service[]; run: Runner; confirm: Confirm }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <section className="section">
      <h2 className="section__title">
        <Server size={14} /> Сервисы
        {services.length > 0 && <span className="section__count">{services.length}</span>}
        <span className="section__spacer" />
        {!adding && services.length > 0 && (
          <Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setAdding(true)}>
            Добавить
          </Button>
        )}
      </h2>

      {services.length === 0 && !adding && (
        <div className="hint-box">
          <p>
            Это то, что делает Claude умнее. Дизайн в Figma, база, трекер, хостинг: укажите ссылку, зачем каждый сервис и
            его ID для MCP.
            Например: Supabase, project id <span className="mono">abcd1234</span>, «база и авторизация». Тогда на вопрос «где
            база?» Claude сам пойдёт в подключённый Supabase MCP.
          </p>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>
            Добавить сервис
          </Button>
        </div>
      )}

      {services.length > 0 && (
        <div className="services">
          {services.map((s) =>
            editingId === s.id ? (
              <ServiceForm
                key={s.id}
                initial={s}
                submitLabel="Сохранить"
                onCancel={() => setEditingId(null)}
                onSubmit={async (v) => {
                  await run(() => api.updateService(s.id, v));
                  setEditingId(null);
                }}
              />
            ) : (
              <ServiceRow
                key={s.id}
                service={s}
                onEdit={() => setEditingId(s.id)}
                onDelete={async () => {
                  if (await confirm(`Удалить сервис «${s.name}»?`, 'Claude перестанет видеть его ID и назначение.')) {
                    await run(() => api.deleteService(s.id), 'Сервис удалён');
                  }
                }}
              />
            ),
          )}
        </div>
      )}

      {adding && (
        <ServiceForm
          initial={EMPTY_SERVICE}
          submitLabel="Добавить"
          onCancel={() => setAdding(false)}
          onSubmit={async (v) => {
            await run(() => api.addService(projectId, v), 'Сервис добавлен');
            setAdding(false);
          }}
        />
      )}
    </section>
  );
}

function ServiceRow({ service: s, onEdit, onDelete }: { service: Service; onEdit: () => void; onDelete: () => void }) {
  const url = normalizeUrl(s.url);
  const preview = useLinkPreview(url);
  const title = preview?.title && preview.title !== s.name ? preview.title : null;
  return (
              <div className={`service ${url ? 'service--link' : ''}`}>
                <Favicon preview={url ? preview : null} size={28} />
                <div className="service__main">
                  <div className="service__name">
                    {url ? (
                      <button className="service__link" onClick={() => void api.openUrl(url)} title={url}>
                        {s.name || 'Без названия'}
                        <ExternalLink size={12} />
                      </button>
                    ) : (
                      s.name || 'Без названия'
                    )}
                    {s.purpose && <span className="service__purpose">{s.purpose}</span>}
                  </div>
                  {url && (
                    <div className="service__page" title={url}>
                      {title ? (
                        <>
                          <span className="service__page-title">{title}</span>
                          <span className="service__host"> · {hostOf(url)}</span>
                        </>
                      ) : (
                        <span className="service__host">{prettyUrl(url)}</span>
                      )}
                    </div>
                  )}
                </div>
                {preview?.image ? <img className="service__thumb" src={preview.image} alt="" /> : <span />}
                {s.mcpId ? (
                  <div className="service__id">
                    <span className="mono" title="ID для MCP">
                      {s.mcpId}
                    </span>
                    <CopyButton value={s.mcpId} label="Скопировать ID" toast="ID скопирован" />
                  </div>
                ) : (
                  <span className="service__id service__id--empty">нет ID</span>
                )}
                <div className="service__actions">
                  <IconButton label="Изменить" size="sm" onClick={onEdit}>
                    <Pencil size={13} />
                  </IconButton>
                  <IconButton label="Удалить" size="sm" onClick={onDelete}>
                    <Trash2 size={13} />
                  </IconButton>
                </div>
              </div>
  );
}

function ServiceForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: ServiceInput;
  submitLabel: string;
  onSubmit: (v: ServiceInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [v, setV] = useState<ServiceInput>({ name: initial.name, url: initial.url, mcpId: initial.mcpId, purpose: initial.purpose });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof ServiceInput) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const submit = async () => {
    if (!v.name.trim()) return;
    setBusy(true);
    await onSubmit(v);
    setBusy(false);
  };
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="form__grid">
        <label className="field">
          <span className="field__label">Название</span>
          <input className="input" autoFocus value={v.name} onChange={set('name')} placeholder="Supabase" />
        </label>
        <label className="field">
          <span className="field__label">ID для MCP</span>
          <input className="input mono" value={v.mcpId} onChange={set('mcpId')} placeholder="project id, team id…" />
        </label>
        <label className="field field--wide">
          <span className="field__label">Зачем</span>
          <input className="input" value={v.purpose} onChange={set('purpose')} placeholder="База данных и авторизация" />
        </label>
        <label className="field field--wide">
          <span className="field__label">Ссылка</span>
          <input
            className="input"
            value={v.url}
            onChange={(e) => {
              const url = e.target.value;
              // Pasting a Figma / Supabase / Linear link names the service by itself.
              const known = !v.name.trim() || v.name === serviceNameFromUrl(v.url) ? serviceNameFromUrl(url) : null;
              setV({ ...v, url, name: known ?? v.name });
            }}
            placeholder="https://supabase.com/dashboard/project/…"
          />
        </label>
      </div>
      <SecretWarning value={`${v.mcpId} ${v.url} ${v.purpose} ${v.name}`} />
      <div className="form__actions">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Отмена
        </Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!v.name.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

// ---------- Git ----------

function GitSection({ detail: p, onRelink }: { detail: ProjectDetail; onRelink: () => void }) {
  let body: React.ReactNode;
  if (p.folderState === 'none') {
    body = (
      <div className="muted-row">
        <CircleDashed size={14} /> У проекта пока нет папки.
        <Button size="sm" variant="ghost" onClick={onRelink}>
          Привязать папку
        </Button>
      </div>
    );
  } else if (p.folderState === 'missing') {
    body = (
      <div className="muted-row">
        <FolderX size={14} /> Папка не найдена, git недоступен.
      </div>
    );
  } else if (!p.git) {
    body = (
      <div className="muted-row">
        <GitBranch size={14} /> {p.activity?.hasGit ? 'Не удалось прочитать репозиторий. Установлен ли git?' : 'Нет git-репозитория.'}
        {p.activity?.lastActivity && <span className="muted-row__aside">Файлы менялись {relativeTime(p.activity.lastActivity)}</span>}
      </div>
    );
  } else {
    const g = p.git;
    body = (
      <>
        <div className="git-head">
          {g.branch && (
            <span className="git-branch">
              <GitBranch size={13} /> {g.branch}
            </span>
          )}
          <span className={`git-changes ${g.changedFiles ? 'git-changes--dirty' : ''}`}>
            {g.changedFiles
              ? `${g.changedFiles} ${plural(g.changedFiles, 'незакоммиченный файл', 'незакоммиченных файла', 'незакоммиченных файлов')}`
              : 'Всё закоммичено'}
          </span>
          {g.webUrl && (
            <button className="git-remote" onClick={() => void api.openUrl(g.webUrl!)}>
              {prettyUrl(g.webUrl)} <ExternalLink size={12} />
            </button>
          )}
        </div>
        {g.commits.length ? (
          <ol className="commits">
            {g.commits.map((c) => (
              <li key={c.hash} className="commit">
                <GitCommitHorizontal size={14} className="commit__icon" />
                <span className="commit__subject">{c.subject}</span>
                <span className="commit__hash mono">{c.hash}</span>
                <span className="commit__date">{relativeTime(c.date)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="muted-row">Коммитов ещё нет.</div>
        )}
      </>
    );
  }
  return (
    <section className="section">
      <h2 className="section__title">
        <GitBranch size={14} /> Git
      </h2>
      {body}
    </section>
  );
}

// ---------- Decisions ----------

function Decisions({ projectId, decisions, run, confirm }: { projectId: string; decisions: Decision[]; run: Runner; confirm: Confirm }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  return (
    <section className="section">
      <h2 className="section__title">
        <Scale size={14} /> Журнал решений
        {decisions.length > 0 && <span className="section__count">{decisions.length}</span>}
        <span className="section__spacer" />
        {!adding && decisions.length > 0 && (
          <Button size="sm" variant="ghost" icon={<Plus size={14} />} onClick={() => setAdding(true)}>
            Записать решение
          </Button>
        )}
      </h2>

      {adding && (
        <DecisionForm
          initial={{ decision: '', why: '', rejected: '', decidedAt: todayIso() }}
          submitLabel="Записать"
          onCancel={() => setAdding(false)}
          onSubmit={async (v) => {
            await run(() => api.addDecision(projectId, v), 'Решение записано');
            setAdding(false);
          }}
        />
      )}

      {decisions.length === 0 && !adding ? (
        <div className="hint-box">
          <p>Что решили, почему и что отвергли. Через месяц вы и Claude не будете спорить с собой прошлым.</p>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setAdding(true)}>
            Записать решение
          </Button>
        </div>
      ) : (
        <ol className="decisions">
          {decisions.map((d) =>
            editingId === d.id ? (
              <li key={d.id}>
                <DecisionForm
                  initial={d}
                  submitLabel="Сохранить"
                  onCancel={() => setEditingId(null)}
                  onSubmit={async (v) => {
                    await run(() => api.updateDecision(d.id, v));
                    setEditingId(null);
                  }}
                />
              </li>
            ) : (
              <li key={d.id} className="decision">
                <div className="decision__date">{shortDate(d.decidedAt)}</div>
                <div className="decision__body">
                  <div className="decision__what">{d.decision}</div>
                  {d.why && (
                    <div className="decision__line">
                      <span className="decision__key">Почему</span>
                      {d.why}
                    </div>
                  )}
                  {d.rejected && (
                    <div className="decision__line">
                      <span className="decision__key">Отвергли</span>
                      {d.rejected}
                    </div>
                  )}
                </div>
                <div className="decision__actions">
                  <IconButton label="Изменить" size="sm" onClick={() => setEditingId(d.id)}>
                    <Pencil size={13} />
                  </IconButton>
                  <IconButton
                    label="Удалить"
                    size="sm"
                    onClick={async () => {
                      if (await confirm('Удалить решение?', d.decision)) await run(() => api.deleteDecision(d.id), 'Решение удалено');
                    }}
                  >
                    <Trash2 size={13} />
                  </IconButton>
                </div>
              </li>
            ),
          )}
        </ol>
      )}
    </section>
  );
}

function DecisionForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: DecisionInput;
  submitLabel: string;
  onSubmit: (v: DecisionInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [v, setV] = useState<DecisionInput>({ decision: initial.decision, why: initial.why, rejected: initial.rejected, decidedAt: initial.decidedAt });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!v.decision.trim()) return;
    setBusy(true);
    await onSubmit(v);
    setBusy(false);
  };
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel();
        }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          void submit();
        }
      }}
    >
      <div className="form__grid">
        <label className="field field--wide">
          <span className="field__label">Что решили</span>
          <AutoTextarea autoFocus className="input" value={v.decision} onChange={(e) => setV({ ...v, decision: e.target.value })} placeholder="Авторизация через Supabase Auth" />
        </label>
        <label className="field field--wide">
          <span className="field__label">Почему</span>
          <AutoTextarea className="input" value={v.why} onChange={(e) => setV({ ...v, why: e.target.value })} placeholder="База уже в Supabase, не нужен ещё один сервис" />
        </label>
        <label className="field">
          <span className="field__label">Что отвергли</span>
          <input className="input" value={v.rejected} onChange={(e) => setV({ ...v, rejected: e.target.value })} placeholder="Clerk: дорого на нашем объёме" />
        </label>
        <label className="field">
          <span className="field__label">Дата</span>
          <input className="input" type="date" value={v.decidedAt} onChange={(e) => setV({ ...v, decidedAt: e.target.value || todayIso() })} />
        </label>
      </div>
      <SecretWarning value={`${v.decision} ${v.why} ${v.rejected}`} />
      <div className="form__actions">
        <span className="form__hint">
          <Kbd subtle>{modKey}+Enter</Kbd>
        </span>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Отмена
        </Button>
        <Button type="submit" variant="primary" loading={busy} disabled={!v.decision.trim()}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
