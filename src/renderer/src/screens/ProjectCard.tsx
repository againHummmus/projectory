import {
  ArrowDown,
  BookMarked,
  Check,
  ChevronDown,
  CircleAlert,
  ExternalLink,
  FolderOpen,
  FolderX,
  GitBranch,
  Info,
  Link,
  Monitor,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  Unlink,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { hasMainStack } from '../../../shared/technologies';
import { linkEnvironment, normalizeUrl, prettyUrl } from '../../../shared/text';
import {
  STATUSES,
  STATUS_LABELS,
  type DetectedTool,
  type GitChangeKind,
  type GitCommit,
  type GitInfo,
  type ProjectDetail,
  type ProjectLink,
  type ProjectTool,
  type Service,
} from '../../../shared/types';
import { api, bridge, errorMessage } from '../lib/bridge';
import { plural, relativeTime } from '../lib/format';
import { useShortcuts } from '../lib/hooks';
import { WaveDivider } from '../ui/graphics';
import { ENVIRONMENT_TONE, LinkDialog, SERVICE_TONE, ServiceDialog, TextDialog, TOOL_TONE, ToolDialog } from '../ui/item-dialogs';
import { useLinkPreview } from '../ui/link';
import { Notes } from '../ui/notes';
import { Menu, Popover, useConfirm, useToast } from '../ui/overlay';
import { BackLink, Button, Dot, IconButton, InlineText, Loading, NothingHere, StatusDot } from '../ui/primitives';
import { ProjectIcon, ServiceTile, ToolTile } from '../ui/project';
import { StackChips } from '../ui/stack';

/** Resolves false after showing the error, so a dialog can stay open. */
type Runner = (fn: () => Promise<unknown>, success?: string) => Promise<boolean>;
type Confirm = (title: string, text: string, action?: string) => Promise<boolean>;

export function ProjectCard({ id, onBack, onOpenEditor }: { id: string; onBack: () => void; onOpenEditor: (id: string) => void }) {
  const [detail, setDetail] = useState<ProjectDetail | null | undefined>(undefined);
  const [hero, setHero] = useState<HTMLElement | null>(null);
  const { show } = useToast();
  const { confirm, element: confirmElement } = useConfirm();

  // Saving a note reloads the card: a slow older answer must not replace a newer one.
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    const next = await api.getProject(id);
    if (current === request.current) setDetail(next);
  }, [id]);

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

  const run: Runner = async (fn, success) => {
    try {
      await fn();
      if (success) show(success);
      return true;
    } catch (err) {
      show(errorMessage(err), 'danger');
      return false;
    }
  };

  useShortcuts([
    { key: 'escape', handler: onBack },
    { key: 'backspace', handler: onBack },
    { key: 'mod+o', handler: () => detail?.folderState === 'ok' && onOpenEditor(id), allowInInput: true },
  ]);

  if (detail === undefined) return <Loading />;
  if (detail === null) {
    return (
      <NothingHere mood="sad" title="Project not found" actions={<Button onClick={onBack}>Back to projects</Button>}>
        It may have been deleted.
      </NothingHere>
    );
  }

  const p = detail;
  const relink = () => void run(() => api.relinkProject(id));

  return (
    <div className="project">
      {confirmElement}
      <TopBar project={p} hero={hero} run={run} confirm={confirm} onBack={onBack} onRelink={relink} />
      <Hero project={p} run={run} confirm={confirm} ref={setHero} />
      <WaveDivider />
      <div className="project__sections">
        {p.folderState === 'missing' && (
          <div className="banner tone--orange">
            <FolderX size={16} />
            <div className="banner__text">
              <strong>Folder not found.</strong> It was moved, renamed or deleted: <span className="mono">{p.path}</span>
            </div>
            <Button onClick={relink}>Choose new location</Button>
            <Button variant="ghost" onClick={() => void run(() => api.unlinkProject(id), 'This project now has no folder')}>
              Keep without a folder
            </Button>
          </div>
        )}
        <Tools project={p} run={run} confirm={confirm} onRelink={relink} />
        <Services project={p} run={run} confirm={confirm} />
        <Notes projectId={id} notes={p.notes} confirm={confirm} />
        <Activity project={p} run={run} onRelink={relink} />
      </div>
    </div>
  );
}

// ---------- Header ----------

const TITLEBAR_HEIGHT = 48;

/** Stays on top while the page scrolls. Takes the color of what is under it: the header first, the canvas after. */
function TopBar({
  project: p,
  hero,
  run,
  confirm,
  onBack,
  onRelink,
}: {
  project: ProjectDetail;
  hero: HTMLElement | null;
  run: Runner;
  confirm: Confirm;
  onBack: () => void;
  onRelink: () => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [pastHero, setPastHero] = useState(false);
  const update = (patch: Parameters<typeof api.updateProject>[1]) => run(() => api.updateProject(p.id, patch));

  useEffect(() => {
    if (!hero || !bar.current) return;
    const covered = TITLEBAR_HEIGHT + bar.current.offsetHeight;
    const observer = new IntersectionObserver(([entry]) => setPastHero(!entry.isIntersecting), { rootMargin: `-${covered}px 0px 0px` });
    observer.observe(hero);
    return () => observer.disconnect();
  }, [hero]);

  return (
    <div className={`project-bar ${pastHero ? 'project-bar--canvas' : ''}`} ref={bar}>
      <div className="project-bar__inner">
        <BackLink onClick={onBack} />
        <div className="project-bar__actions">
            <Menu
              align="end"
              items={STATUSES.map((s) => ({
                label: STATUS_LABELS[s],
                icon: <StatusDot status={s} />,
                selected: s === p.status,
                hint: s === p.status ? <Check size={14} /> : undefined,
                onSelect: () => void update({ status: s }),
              }))}
              trigger={(t) => (
                <button className="status-select" aria-label={`Status: ${STATUS_LABELS[p.status]}`} {...t}>
                  <StatusDot status={p.status} />
                  {STATUS_LABELS[p.status]}
                  <ChevronDown size={13} />
                </button>
              )}
            />
            <Menu
              align="end"
              items={[
                {
                  label: p.folderState === 'none' ? 'Link folder' : 'Choose another folder',
                  icon: <FolderOpen size={14} />,
                  onSelect: onRelink,
                },
                ...(p.folderState === 'none'
                  ? []
                  : [
                      {
                        label: 'Unlink folder',
                        icon: <Unlink size={14} />,
                        onSelect: () => void run(() => api.unlinkProject(p.id), 'Folder unlinked'),
                      },
                    ]),
                {
                  label: 'Delete project',
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onSelect: async () => {
                    const text = 'The card, its links, tools, services and notes will be deleted. The folder on disk stays untouched.';
                    if (!(await confirm(`Delete “${p.name}”?`, text))) return;
                    if (await run(() => api.deleteProject(p.id), 'Project deleted')) onBack();
                  },
                },
              ]}
              trigger={(t) => (
                <IconButton label="More" size="sm" {...t}>
                  <MoreHorizontal size={16} />
                </IconButton>
              )}
            />
        </div>
      </div>
    </div>
  );
}

function Hero({
  project: p,
  run,
  confirm,
  ref,
}: {
  project: ProjectDetail;
  run: Runner;
  confirm: Confirm;
  ref: Ref<HTMLElement>;
}) {
  const [editingStack, setEditingStack] = useState(false);
  const update = (patch: Parameters<typeof api.updateProject>[1]) => run(() => api.updateProject(p.id, patch));
  const manual = p.stack[0]?.id === 'manual';

  return (
    <header className="hero" ref={ref}>
      <div className="hero__inner">
        <div className="hero__main">
          <ProjectIcon project={p} size="lg" />
          <div className="hero__info">
            <div className="hero__stack">
              <StackChips stack={p.stack} />
              {(manual || !hasMainStack(p.stack)) && (
                <button className="chip chip--button tone--gray" onClick={() => setEditingStack(true)}>
                  {manual ? 'Edit' : '+ Add stack'}
                </button>
              )}
            </div>
            <div className="hero__title-row">
              <InlineText
                className="hero__title"
                value={p.record.name ?? ''}
                fallback={p.name}
                placeholder="Name"
                ariaLabel="Name"
                onSave={(v) => void update({ name: v || null })}
                viewTransitionName="project-title"
              />
              {p.folderState === 'ok' && (
                <IconButton label={`Show folder: ${p.path}`} onClick={() => void api.revealFolder(p.id)}>
                  <FolderOpen size={22} />
                </IconButton>
              )}
            </div>
            <InlineText
              className="hero__desc"
              value={p.record.description ?? ''}
              fallback={p.description}
              placeholder="Add a few words about the project — what it does and who it’s for"
              ariaLabel="Description"
              onSave={(v) => void update({ description: v || null })}
            />
            <Links project={p} run={run} confirm={confirm} />
          </div>
        </div>
      </div>

      {editingStack && (
        <TextDialog
          title="Stack"
          label="Technologies, separated by commas"
          hint="Used until a linked folder shows the real stack."
          initial={p.record.manualStack.join(', ')}
          placeholder="Expo, TypeScript, Supabase"
          onClose={() => setEditingStack(false)}
          onSubmit={(v) => update({ manualStack: v.split(',') })}
        />
      )}
    </header>
  );
}

function Links({ project: p, run, confirm }: { project: ProjectDetail; run: Runner; confirm: Confirm }) {
  const [editing, setEditing] = useState<ProjectLink | 'new' | null>(null);
  const link = editing === 'new' ? null : editing;
  const close = () => setEditing(null);

  return (
    <div className="app-links">
      {p.links.map((l) => (
        <span key={l.id} className="app-link">
          <button className="app-link__open" title={l.url} onClick={() => void api.openUrl(l.url)}>
            <Dot tone={ENVIRONMENT_TONE[linkEnvironment(l.name)]} />
            {l.name}
            <span className="app-link__arrow" aria-hidden>
              ↗
            </span>
          </button>
          <button className="app-link__edit" aria-label={`Edit link ${l.name}`} title="Edit link" onClick={() => setEditing(l)}>
            <Pencil size={12} />
          </button>
        </span>
      ))}
      <button className="round-add" aria-label="Add link" title="Add link" onClick={() => setEditing('new')}>
        <Plus size={13} />
      </button>
      {!p.links.length && <span className="app-links__hint">Add a link to production or staging</span>}

      {editing && (
        <LinkDialog
          link={link}
          onClose={close}
          onSubmit={(v) => run(() => (link ? api.updateLink(link.id, v) : api.addLink(p.id, v)))}
          onDelete={async () => {
            if (!link) return;
            close();
            if (await confirm(`Delete link “${link.name}”?`, link.url)) await run(() => api.deleteLink(link.id), 'Link deleted');
          }}
        />
      )}
    </div>
  );
}

// ---------- Cards shared by tools and services ----------

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section__head">
        <h2 className="section__title">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function EmptyRow({ icon: Icon, title, text, actions }: { icon: LucideIcon; title: string; text: string; actions: ReactNode }) {
  return (
    <div className="empty-row">
      <span className="empty-icon">
        <Icon size={20} />
      </span>
      <div className="empty-row__text">
        <div className="empty-row__title">{title}</div>
        <div className="empty-row__sub">{text}</div>
      </div>
      <div className="empty-row__actions">{actions}</div>
    </div>
  );
}

function ItemCard({
  tile,
  name,
  icon: Icon,
  sub,
  error,
  title,
  onOpen,
  onInfo,
}: {
  tile: ReactNode;
  name: string;
  icon?: LucideIcon;
  sub: string;
  error?: boolean;
  title?: string;
  onOpen: () => void;
  onInfo: () => void;
}) {
  return (
    <div className={`item-card ${error ? 'item-card--error' : ''}`}>
      <button className="item-card__open" title={title} onClick={onOpen}>
        {tile}
        <span className="item-card__text">
          <span className="item-card__name">
            <span className="item-card__label">{name}</span>
            {Icon && <Icon size={15} />}
          </span>
          <span className="item-card__sub">
            {error && <CircleAlert size={13} />}
            <span className="item-card__label">{sub}</span>
          </span>
        </span>
      </button>
      <button className="item-card__info" aria-label={`Details: ${name}`} title="Details" onClick={onInfo}>
        <Info size={14} />
      </button>
    </div>
  );
}

function AddCard({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="item-card item-card--add" onClick={onClick}>
      <span className="item-card__plus">
        <Plus size={22} strokeWidth={1.5} />
      </span>
      {label}
    </button>
  );
}

// ---------- Local tools ----------

function Tools({ project: p, run, confirm, onRelink }: { project: ProjectDetail; run: Runner; confirm: Confirm; onRelink: () => void }) {
  // Remembered by key as well: editing a detected tool stores it under a new id.
  const [open, setOpen] = useState<{ id: string; key: string | null } | 'new' | null>(null);
  const [deleted, setDeleted] = useState<DetectedTool[]>([]);
  const { show } = useToast();
  const tool =
    open && open !== 'new' ? p.tools.find((t) => t.id === open.id || (open.key !== null && t.detectedKey === open.key)) : undefined;
  const close = () => setOpen(null);

  const openTool = async (t: ProjectTool) => {
    const res = await api.openTool(p.id, t.id);
    if (!res.ok) show(res.error, 'danger');
  };

  // Loaded before the dialog opens, so its height does not jump.
  const add = async () => {
    setDeleted(await api.getDeletedTools(p.id).catch(() => []));
    setOpen('new');
  };

  const remove = async (t: ProjectTool) => {
    close();
    const key = t.detectedKey;
    const lost = key && t.stored ? ' Your changes to it will be lost.' : '';
    const text = key ? `Nothing changes on disk. You can add it back in “Add tool”.${lost}` : 'Only the entry is deleted, nothing changes on disk.';
    if (!(await confirm(`Delete tool “${t.name}”?`, text))) return;
    await run(() => (key ? api.deleteDetectedTool(p.id, key) : api.deleteTool(t.id)), 'Tool deleted');
  };

  const reset = async (t: ProjectTool) => {
    close();
    const text = 'Its name, path and note go back to what the app finds on disk.';
    if (await confirm(`Discard changes to “${t.name}”?`, text, 'Discard')) await run(() => api.deleteTool(t.id), 'Changes discarded');
  };

  const restore = async (t: DetectedTool) => {
    if (await run(() => api.restoreDetectedTool(p.id, t.key), 'Tool added back')) close();
  };

  return (
    <Section title="Local tools">
      {p.tools.length ? (
        <div className="item-grid">
          {p.tools.map((t) => (
            <ItemCard
              key={t.id}
              tile={<ToolTile projectId={p.id} tool={t} tone={TOOL_TONE[t.type]} />}
              name={t.name}
              icon={Monitor}
              sub={t.missing ? `${t.displayTarget} · not found` : t.displayTarget}
              error={t.missing}
              title={t.target}
              onOpen={() => void openTool(t)}
              onInfo={() => setOpen({ id: t.id, key: t.detectedKey })}
            />
          ))}
          <AddCard label="Add tool" onClick={() => void add()} />
        </div>
      ) : p.folderState === 'ok' ? (
        <EmptyRow
          icon={Monitor}
          title="No local tools"
          text="Add an app, a folder or a dev server. Tools you deleted can be added back."
          actions={
            <Button variant="primary" onClick={() => void add()}>
              Add tool
            </Button>
          }
        />
      ) : (
        <EmptyRow
          icon={Monitor}
          title="No local tools yet"
          text="Pick the project folder — your editor, Unity and dev servers are found automatically."
          actions={
            <>
              <Button onClick={() => void add()}>Add manually</Button>
              <Button variant="primary" onClick={onRelink}>
                Choose folder
              </Button>
            </>
          }
        />
      )}

      {(tool || open === 'new') && (
        <ToolDialog
          key={open === 'new' ? 'new' : 'tool'}
          tool={tool ?? null}
          tile={tool && <ToolTile projectId={p.id} tool={tool} tone={TOOL_TONE[tool.type]} />}
          defaultPath={p.folderState === 'ok' ? (p.path ?? '') : ''}
          onClose={close}
          onOpen={() => tool && void openTool(tool)}
          onSubmit={(v) => run(() => (tool ? api.saveTool(p.id, tool.id, v) : api.addTool(p.id, v)))}
          deleted={deleted}
          onDelete={() => tool && void remove(tool)}
          onReset={tool?.stored && tool.detectedKey ? () => void reset(tool) : undefined}
          onRestore={(t) => void restore(t)}
        />
      )}
    </Section>
  );
}

// ---------- External services ----------

function Services({ project: p, run, confirm }: { project: ProjectDetail; run: Runner; confirm: Confirm }) {
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const service = p.services.find((s) => s.id === open);
  const close = () => setOpen(null);

  return (
    <Section title="External services">
      {p.services.length ? (
        <div className="item-grid">
          {p.services.map((s) => (
            <ServiceCard key={s.id} service={s} onInfo={() => setOpen(s.id)} />
          ))}
          <AddCard label="Add service" onClick={() => setOpen('new')} />
        </div>
      ) : (
        <EmptyRow
          icon={Link}
          title="No external services connected"
          text="Paste a link to Notion, Figma or YouTrack — the service is detected from the URL."
          actions={
            <Button variant="primary" onClick={() => setOpen('new')}>
              Add link
            </Button>
          }
        />
      )}

      {(service || open === 'new') && (
        <ServiceDialog
          key={open}
          service={service ?? null}
          tile={service && <ServiceTile service={service} tone={SERVICE_TONE[service.type]} />}
          onClose={close}
          onSubmit={(v) => run(() => (service ? api.updateService(service.id, v) : api.addService(p.id, v)))}
          onDelete={async () => {
            if (!service) return;
            close();
            if (await confirm(`Delete service “${service.name}”?`, 'Claude will no longer see its ID and note.')) {
              await run(() => api.deleteService(service.id), 'Service deleted');
            }
          }}
        />
      )}
    </Section>
  );
}

function ServiceCard({ service: s, onInfo }: { service: Service; onInfo: () => void }) {
  const url = normalizeUrl(s.url);
  const preview = useLinkPreview(url);
  const broken = !!s.url && !url;
  const pageTitle = preview?.title && preview.title !== s.name ? preview.title : null;
  return (
    <ItemCard
      tile={<ServiceTile service={s} tone={SERVICE_TONE[s.type]} />}
      name={s.name || 'Untitled'}
      icon={url ? ExternalLink : undefined}
      sub={broken ? `${s.url} · not a link` : (pageTitle ?? (url ? prettyUrl(url) : s.note || 'No link'))}
      error={broken}
      title={url ?? undefined}
      onOpen={() => (url ? void api.openUrl(url) : onInfo())}
      onInfo={onInfo}
    />
  );
}

// ---------- Activity ----------

const COLLAPSED = 5;
const EXPANDED = 50;

function Activity({ project: p, run, onRelink }: { project: ProjectDetail; run: Runner; onRelink: () => void }) {
  const [editingRepo, setEditingRepo] = useState(false);
  const [branch, setBranch] = useState<string | null>(null);
  const git = p.git;
  const repoUrl = git?.webUrl ?? normalizeUrl(p.record.repoUrl);
  // The picked branch may be deleted while the card is open.
  const shown = branch && git?.branches.includes(branch) ? branch : (git?.branch ?? null);

  return (
    <Section
      title="Activity"
      aside={
        <>
          {git && (git.changedFiles > 0 || !!git.ahead) && <Uncommitted git={git} />}
          <span className="section__spacer" />
          {repoUrl && (
            <button className="git-chip" title={repoUrl} onClick={() => void api.openUrl(repoUrl)}>
              <BookMarked size={14} />
              <span className="git-chip__label">{prettyUrl(repoUrl)}</span>
              <span aria-hidden>↗</span>
            </button>
          )}
          {git && shown && (
            <Menu
              align="end"
              className="menu--branches"
              items={git.branches.map((b) => ({
                label: b,
                selected: b === shown,
                hint: b === shown ? <Check size={14} /> : undefined,
                onSelect: () => setBranch(b),
              }))}
              trigger={(t) => (
                <button className="git-chip" title="Show commits of another branch" disabled={!git.branches.length} {...t}>
                  <GitBranch size={14} />
                  <span className="git-chip__label">{shown}</span>
                  <ChevronDown size={12} />
                </button>
              )}
            />
          )}
        </>
      }
    >
      {git ? (
        <Timeline key={shown ?? ''} projectId={p.id} git={git} branch={shown} />
      ) : (
        <NoRepository project={p} hasUrl={!!repoUrl} onPaste={() => setEditingRepo(true)} onRelink={onRelink} />
      )}

      {editingRepo && (
        <TextDialog
          title="Repository"
          label="Repository URL"
          hint="A shortcut to the repository. Commits are read from the local folder."
          initial={p.record.repoUrl}
          placeholder="https://github.com/me/project"
          validate={(v) => !!normalizeUrl(v)}
          onClose={() => setEditingRepo(false)}
          onSubmit={(v) => run(() => api.updateProject(p.id, { repoUrl: v }))}
        />
      )}
    </Section>
  );
}

function NoRepository({
  project: p,
  hasUrl,
  onPaste,
  onRelink,
}: {
  project: ProjectDetail;
  hasUrl: boolean;
  onPaste: () => void;
  onRelink: () => void;
}) {
  const unreadable = p.folderState === 'ok' && p.activity?.hasGit;
  return (
    <div className="empty-card">
      <span className="empty-icon">
        <GitBranch size={20} />
      </span>
      <div className="empty-row__title">{unreadable ? 'Could not read the repository' : 'No repository connected'}</div>
      <div className="empty-row__sub empty-card__text">
        {unreadable
          ? 'Make sure git is installed and works in this folder.'
          : p.folderState === 'ok'
            ? 'This folder is not a git repository. Commits show up here after “git init”.'
            : 'Link the project folder to see its commits for the selected branch.'}
      </div>
      <div className="empty-row__actions">
        <Button onClick={onPaste}>{hasUrl ? 'Edit repository URL' : 'Paste repository URL'}</Button>
        {p.folderState !== 'ok' && (
          <Button variant="primary" onClick={onRelink}>
            Choose project folder
          </Button>
        )}
      </div>
    </div>
  );
}

const CHANGE_LABEL: Record<GitChangeKind, string> = {
  modified: 'modified',
  added: 'new',
  untracked: 'new',
  deleted: 'deleted',
  renamed: 'renamed',
  conflict: 'conflict',
};

function Uncommitted({ git }: { git: GitInfo }) {
  const unpushed = git.ahead ? `${git.ahead} unpushed ${plural(git.ahead, 'commit', 'commits')}` : null;
  const label = git.changedFiles ? `${git.changedFiles} ${plural(git.changedFiles, 'change', 'changes')} uncommitted` : unpushed;
  const hidden = git.changedFiles - git.changes.length;
  return (
    <Popover
      label="Uncommitted changes"
      className="changes"
      trigger={(t) => (
        <button className="uncommitted tone--orange" {...t}>
          <CircleAlert size={16} />
          {label}
        </button>
      )}
    >
      {() => (
        <>
          <ul className="changes__list">
            {git.changes.map((c) => (
              <li key={c.path} className="changes__item">
                <span className={`changes__kind changes__kind--${c.kind}`}>{CHANGE_LABEL[c.kind]}</span>
                <span className="mono changes__path" title={c.path}>
                  {c.path}
                </span>
              </li>
            ))}
          </ul>
          {hidden > 0 && <div className="changes__foot">and {hidden} more</div>}
          {unpushed && <div className="changes__foot">{unpushed}</div>}
        </>
      )}
    </Popover>
  );
}

function Timeline({ projectId, git, branch }: { projectId: string; git: GitInfo; branch: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const isCurrent = branch === git.branch;
  // The card already carries the latest commits of the checked out branch.
  const [loaded, setLoaded] = useState<GitCommit[] | null>(null);
  const head = git.commits[0]?.hash;
  const needsLoad = !!branch && (expanded || !isCurrent);

  useEffect(() => {
    if (!needsLoad || !branch) return;
    let alive = true;
    void api.getCommits(projectId, branch, EXPANDED).then(
      (list) => alive && setLoaded(list),
      () => alive && setLoaded([]),
    );
    return () => {
      alive = false;
    };
  }, [projectId, branch, needsLoad, head]);

  const all = loaded ?? (isCurrent ? git.commits : null);
  if (!all) return <div className="timeline timeline--empty">Loading…</div>;
  if (!all.length) return <div className="timeline timeline--empty">No commits yet.</div>;

  const commits = expanded ? all : all.slice(0, COLLAPSED);
  // A full page most likely has more commits behind it.
  const canExpand = !!branch && (loaded ? loaded.length > COLLAPSED : all.length >= COLLAPSED);
  return (
    <div className={`timeline ${canExpand && !expanded ? 'timeline--faded' : ''}`}>
      <ol>
        {commits.map((c) => (
          <li key={c.hash} className="commit">
            <span className="commit__rail" aria-hidden />
            <span className="commit__kind" title={c.hash}>
              commit
            </span>
            <span className="commit__subject" title={`${c.subject} — ${c.author}`}>
              {c.subject}
            </span>
            <time className="commit__date" dateTime={c.date} title={new Date(c.date).toLocaleString('en')}>
              {relativeTime(c.date)}
            </time>
          </li>
        ))}
      </ol>
      {canExpand && <ScrollHint expanded={expanded} onClick={() => setExpanded((e) => !e)} />}
    </div>
  );
}

function ScrollHint({ expanded, onClick }: { expanded: boolean; onClick: () => void }) {
  const [bob, setBob] = useState(false);
  const hovered = useRef(false);
  const label = expanded ? 'Show fewer commits' : 'Show more commits';
  return (
    <button
      className={`scroll-hint ${expanded ? 'scroll-hint--up' : ''} ${bob ? 'scroll-hint--bob' : ''}`}
      aria-label={label}
      title={label}
      aria-expanded={expanded}
      onClick={onClick}
      onMouseEnter={() => {
        hovered.current = true;
        setBob(true);
      }}
      onMouseLeave={() => {
        hovered.current = false;
      }}
      // The end of a round: the arrow is in the center, so stopping here does not make it jump.
      onAnimationIteration={() => !hovered.current && setBob(false)}
    >
      <ArrowDown size={20} strokeWidth={1.5} />
    </button>
  );
}
