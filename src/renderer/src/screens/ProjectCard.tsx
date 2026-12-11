import { ExternalLink, FolderOpen, FolderX, Monitor, MoreHorizontal, Pencil, Plus, Trash2, Unlink } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { linkEnvironment, normalizeUrl, prettyUrl } from '../../../shared/text';
import type { DetectedTool, ProjectDetail, ProjectLink, ProjectTool, Service } from '../../../shared/types';
import { api, bridge, errorMessage } from '../lib/bridge';
import { MOCK_MEMBERS, NOT_READY } from '../lib/cloud-mock';
import { useShortcuts } from '../lib/hooks';
import {
  ENVIRONMENT_TONE,
  LinkDialog,
  SERVICE_TONE,
  ServiceDialog,
  TextDialog,
  TOOL_TONE,
  ToolDialog,
} from '../ui/item-dialogs';
import { useLinkPreview } from '../ui/link';
import { Notes } from '../ui/notes';
import { Menu, useConfirm, useToast } from '../ui/overlay';
import { BackLink, Button, Dot, IconButton, InlineText, Loading, NothingHere } from '../ui/primitives';
import { AddCard, ItemCard, ProjectIcon, ServiceTile, StatusSelect, ToolTile } from '../ui/project';
import { StackChips } from '../ui/stack';
import { GitPanel } from './ProjectGit';
import { Avatar, SettingsPanel } from './ProjectSettings';

/** Resolves false after showing the error, so a dialog can stay open. */
export type Runner = (fn: () => Promise<unknown>, success?: string) => Promise<boolean>;
export type Confirm = (title: string, text: string, action?: string) => Promise<boolean>;

type TabId = 'notes' | 'git' | 'settings';

export function ProjectCard({
  id,
  onBack,
  onOpenEditor,
}: {
  id: string;
  onBack: () => void;
  onOpenEditor: (id: string) => void;
}) {
  const [detail, setDetail] = useState<ProjectDetail | null | undefined>(undefined);
  const [tab, setTab] = useState<TabId>('notes');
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
  const remove = async () => {
    const text = 'The card, its links, tools, services and notes will be deleted. The folder on disk stays untouched.';
    if (!(await confirm(`Delete “${p.name}”?`, text))) return;
    if (await run(() => api.deleteProject(p.id), 'Project deleted')) onBack();
  };

  return (
    <div className="project">
      {confirmElement}
      <TopBar project={p} run={run} onBack={onBack} onRelink={relink} onDelete={() => void remove()} />
      <Hero project={p} run={run} confirm={confirm} />
      <div className="project__body">
        {p.folderState === 'missing' && (
          <div className="banner tone--orange">
            <FolderX size={16} />
            <div className="banner__text">
              <strong>Folder not found.</strong> It was moved, renamed or deleted:{' '}
              <span className="mono">{p.path}</span>
            </div>
            <Button onClick={relink}>Choose new location</Button>
            <Button
              variant="ghost"
              onClick={() => void run(() => api.unlinkProject(id), 'This project now has no folder')}
            >
              Keep without a folder
            </Button>
          </div>
        )}
        <div className="project__columns">
          <section className="panel project__main">
            <Tabs project={p} tab={tab} onTab={setTab} />
            {/* Notes stay mounted: the editor keeps its text, selection and unsaved changes between tabs. */}
            <div
              className="tab-panel"
              role="tabpanel"
              id="tab-notes"
              aria-labelledby="tab-notes-tab"
              hidden={tab !== 'notes'}
            >
              <Notes projectId={id} notes={p.notes} confirm={confirm} />
            </div>
            {tab === 'git' && (
              <div className="tab-panel" role="tabpanel" id="tab-git" aria-labelledby="tab-git-tab">
                <GitPanel project={p} run={run} onRelink={relink} />
              </div>
            )}
            {tab === 'settings' && (
              <div className="tab-panel" role="tabpanel" id="tab-settings" aria-labelledby="tab-settings-tab">
                <SettingsPanel project={p} run={run} onDelete={() => void remove()} />
              </div>
            )}
          </section>
          <aside className="panel project__rail">
            <Services project={p} run={run} confirm={confirm} />
            <Tools project={p} run={run} confirm={confirm} onRelink={relink} />
          </aside>
        </div>
      </div>
    </div>
  );
}

// ---------- Header ----------

/** Stays on top while the page scrolls. */
function TopBar({
  project: p,
  run,
  onBack,
  onRelink,
  onDelete,
}: {
  project: ProjectDetail;
  run: Runner;
  onBack: () => void;
  onRelink: () => void;
  onDelete: () => void;
}) {
  const { show } = useToast();
  return (
    <div className="project-bar">
      <div className="project-bar__inner">
        <BackLink onClick={onBack} />
        <div className="project-bar__actions">
          <div className="members" role="group" aria-label="Members">
            {MOCK_MEMBERS.map((m) => (
              <Avatar key={m.id} member={m} />
            ))}
            <button
              type="button"
              className="avatar avatar--add"
              aria-label="Invite to the project"
              title="Invite to the project"
              onClick={() => show(NOT_READY)}
            >
              <Plus size={14} />
            </button>
          </div>
          <StatusSelect status={p.status} onChange={(status) => void run(() => api.updateProject(p.id, { status }))} />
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
              { label: 'Delete project', icon: <Trash2 size={14} />, danger: true, onSelect: onDelete },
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

function Hero({ project: p, run, confirm }: { project: ProjectDetail; run: Runner; confirm: Confirm }) {
  const [editingStack, setEditingStack] = useState(false);
  const update = (patch: Parameters<typeof api.updateProject>[1]) => run(() => api.updateProject(p.id, patch));

  return (
    <header className="hero">
      <div className="hero__inner">
        <div className="hero__main">
          <ProjectIcon project={p} size="lg" />
          <div className="hero__info">
            <div className="hero__stack">
              <StackChips stack={p.stack} />
              <button className="chip chip--button tone--gray" onClick={() => setEditingStack(true)}>
                {p.record.manualStack.length ? 'Edit stack' : '+ Add stack'}
              </button>
            </div>
            <div className="hero__title-row">
              <InlineText
                className="hero__title"
                value={p.record.name ?? ''}
                fallback={p.name}
                placeholder="Name"
                ariaLabel="Name"
                onSave={(v) => void update({ name: v || null })}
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
          hint="Shown together with what is found in the project folder."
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
          <button
            className="app-link__edit"
            aria-label={`Edit link ${l.name}`}
            title="Edit link"
            onClick={() => setEditing(l)}
          >
            <Pencil size={12} />
          </button>
        </span>
      ))}
      <button className="round-add" aria-label="Add link" title="Add link" onClick={() => setEditing('new')}>
        <Plus size={16} strokeWidth={1.5} />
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
            if (await confirm(`Delete link “${link.name}”?`, link.url))
              await run(() => api.deleteLink(link.id), 'Link deleted');
          }}
        />
      )}
    </div>
  );
}

// ---------- Tabs ----------

const TAB_IDS: TabId[] = ['notes', 'git', 'settings'];
const TAB_LABELS: Record<TabId, string> = { notes: 'Notes', git: 'Git', settings: 'Settings' };

function Tabs({ project: p, tab, onTab }: { project: ProjectDetail; tab: TabId; onTab: (t: TabId) => void }) {
  const changed = p.git?.changedFiles ?? 0;
  const badges: Record<TabId, ReactNode> = {
    notes: p.notes.length > 0 && <span className="count-badge">{p.notes.length}</span>,
    git: changed > 0 && (
      <span className="count-badge count-badge--warning" title={`${changed} uncommitted`}>
        {changed}
      </span>
    ),
    settings: null,
  };

  // Arrows move between tabs, as in any tab list.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TAB_IDS[(TAB_IDS.indexOf(tab) + step + TAB_IDS.length) % TAB_IDS.length];
    onTab(next);
    document.getElementById(`tab-${next}-tab`)?.focus();
  };

  // One underline that slides to the selected tab. It is measured, because a badge changes a tab's width.
  const list = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState<{ left: number; width: number; moved: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el) return;
    const measure = () => setInk((prev) => ({ left: el.offsetLeft, width: el.offsetWidth, moved: prev !== null }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [tab]);

  return (
    <div className="tabs" role="tablist" aria-label="Project" onKeyDown={onKeyDown} ref={list}>
      {ink && (
        <span
          className={`tabs__ink ${ink.moved ? 'tabs__ink--moving' : ''}`}
          style={{ width: ink.width, transform: `translateX(${ink.left}px)` }}
          aria-hidden
        />
      )}
      {TAB_IDS.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          id={`tab-${t}-tab`}
          aria-selected={t === tab}
          aria-controls={`tab-${t}`}
          tabIndex={t === tab ? 0 : -1}
          className={`tab ${t === tab ? 'tab--on' : ''}`}
          onClick={() => onTab(t)}
        >
          {TAB_LABELS[t]}
          {badges[t]}
        </button>
      ))}
    </div>
  );
}

// ---------- Right column: services and local tools ----------

function RailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rail-section">
      <h2 className="section__title">{title}</h2>
      {children}
    </section>
  );
}

/** A list with nothing in it yet: what goes here, and how to add it. */
function RailEmpty({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="rail-empty">
      <div className="rail-empty__title">{title}</div>
      <div className="rail-empty__text">{text}</div>
      <div className="rail-empty__actions">{children}</div>
    </div>
  );
}

function Tools({
  project: p,
  run,
  confirm,
  onRelink,
}: {
  project: ProjectDetail;
  run: Runner;
  confirm: Confirm;
  onRelink: () => void;
}) {
  // Remembered by key as well: editing a detected tool stores it under a new id.
  const [open, setOpen] = useState<{ id: string; key: string | null } | 'new' | null>(null);
  const [deleted, setDeleted] = useState<DetectedTool[]>([]);
  const { show } = useToast();
  const tool =
    open && open !== 'new'
      ? p.tools.find((t) => t.id === open.id || (open.key !== null && t.detectedKey === open.key))
      : undefined;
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
    const text = key
      ? `Nothing changes on disk. You can add it back in “Add tool”.${lost}`
      : 'Only the entry is deleted, nothing changes on disk.';
    if (!(await confirm(`Delete tool “${t.name}”?`, text))) return;
    await run(() => (key ? api.deleteDetectedTool(p.id, key) : api.deleteTool(t.id)), 'Tool deleted');
  };

  const reset = async (t: ProjectTool) => {
    close();
    const text = 'Its name, path and note go back to what the app finds on disk.';
    if (await confirm(`Discard changes to “${t.name}”?`, text, 'Discard'))
      await run(() => api.deleteTool(t.id), 'Changes discarded');
  };

  const restore = async (t: DetectedTool) => {
    if (await run(() => api.restoreDetectedTool(p.id, t.key), 'Tool added back')) close();
  };

  return (
    <RailSection title="Local tools · this computer">
      {p.tools.length ? (
        <div className="item-list">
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
        <RailEmpty
          title="No local tools"
          text="Add an app, a folder or a dev server. Tools you deleted can be added back."
        >
          <AddCard label="Add tool" onClick={() => void add()} />
        </RailEmpty>
      ) : (
        <RailEmpty
          title="No local tools yet"
          text="Pick the project folder — your editor and Unity are found automatically."
        >
          <Button variant="primary" onClick={onRelink}>
            Choose folder
          </Button>
          <Button onClick={() => void add()}>Add manually</Button>
        </RailEmpty>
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
    </RailSection>
  );
}

function Services({ project: p, run, confirm }: { project: ProjectDetail; run: Runner; confirm: Confirm }) {
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const service = p.services.find((s) => s.id === open);
  const close = () => setOpen(null);

  return (
    <RailSection title="Services · shared">
      {p.services.length ? (
        <div className="item-list">
          {p.services.map((s) => (
            <ServiceCard key={s.id} service={s} onInfo={() => setOpen(s.id)} />
          ))}
          <AddCard label="Add service" onClick={() => setOpen('new')} />
        </div>
      ) : (
        <RailEmpty
          title="No services yet"
          text="Paste a link to Notion, Figma or YouTrack — the service is detected from the URL."
        >
          <AddCard label="Add service" onClick={() => setOpen('new')} />
        </RailEmpty>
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
    </RailSection>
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
