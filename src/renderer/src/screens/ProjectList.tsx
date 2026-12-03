import { ChevronRight, Folder, FolderX, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { technologyName, technologyTone } from '../../../shared/technologies';
import {
  STATUSES,
  STATUS_GROUP_LABELS,
  STATUS_LABELS,
  type ProjectStatus,
  type ProjectSummary,
  type Settings,
} from '../../../shared/types';
import { modKey } from '../lib/bridge';
import { useChange, useShortcuts, useWidth } from '../lib/hooks';
import { FilterIcon, FOLDER_HEIGHT, folderPath, GridViewIcon, ListViewIcon } from '../ui/graphics';
import { Popover } from '../ui/overlay';
import {
  Button,
  Checkbox,
  Chip,
  IconButton,
  IconToggle,
  Kbd,
  NothingHere,
  Segmented,
  StatusDot,
} from '../ui/primitives';
import { BrandLogo, findBrand } from '../ui/brands';
import { LastActivity, lastActivityOf, OpenInButton, ProjectIcon, STATUS_TONE } from '../ui/project';
import { FittedStack, stackLabels } from '../ui/stack';

type GroupBy = Settings['groupBy'];
type View = Settings['view'];

export interface ListFilters {
  statuses: ProjectStatus[];
  technologies: string[];
}

export const NO_FILTERS: ListFilters = { statuses: [], technologies: [] };

interface Group {
  key: string;
  label: string;
  /** Set when grouped by status. */
  status?: ProjectStatus;
  items: ProjectSummary[];
}

const NO_FOLDER = 'No folder';

/** Most recent first; abandoned projects sink to the bottom of a folder. */
function sortProjects(list: ProjectSummary[]): ProjectSummary[] {
  const time = (p: ProjectSummary) => lastActivityOf(p) ?? p.updatedAt;
  return [...list].sort(
    (a, b) => Number(a.status === 'abandoned') - Number(b.status === 'abandoned') || time(b).localeCompare(time(a)),
  );
}

function buildGroups(list: ProjectSummary[], by: GroupBy): Group[] {
  if (by === 'status') {
    return STATUSES.map((status) => ({
      key: status,
      label: STATUS_GROUP_LABELS[status],
      status,
      items: sortProjects(list.filter((p) => p.status === status)),
    })).filter((g) => g.items.length);
  }
  const m = new Map<string, ProjectSummary[]>();
  for (const p of list) {
    const k = p.folderGroup ?? NO_FOLDER;
    m.set(k, [...(m.get(k) ?? []), p]);
  }
  return [...m.entries()]
    .sort(([a], [b]) =>
      a === NO_FOLDER ? 1 : b === NO_FOLDER ? -1 : a.localeCompare(b, 'en', { sensitivity: 'base' }),
    )
    .map(([key, items]) => ({ key, label: key, items: sortProjects(items) }));
}

function matchesQuery(p: ProjectSummary, q: string): boolean {
  const hay = `${p.name} ${p.description} ${p.keywords}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => hay.includes(t));
}

/** Technologies of a project without versions: "Next.js 15" -> "Next.js". */
function technologiesOf(p: ProjectSummary): Set<string> {
  return new Set(stackLabels(p.stack).map(technologyName));
}

/** A project passes with any of the picked statuses and any of the picked technologies. */
function matchesFilters(p: ProjectSummary, f: ListFilters): boolean {
  if (f.statuses.length && !f.statuses.includes(p.status)) return false;
  if (!f.technologies.length) return true;
  const own = technologiesOf(p);
  return f.technologies.some((t) => own.has(t));
}

const toggle = <T,>(list: T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

export function ProjectList({
  projects,
  filters,
  onFilters,
  groupBy,
  onGroupBy,
  view,
  onView,
  onOpen,
  onOpenEditor,
  onNew,
  onAddFolders,
  onRescan,
}: {
  projects: ProjectSummary[];
  filters: ListFilters;
  onFilters: (f: ListFilters) => void;
  groupBy: GroupBy;
  onGroupBy: (g: GroupBy) => void;
  view: View;
  onView: (v: View) => void;
  onOpen: (id: string) => void;
  onOpenEditor: (id: string) => void;
  onNew: () => void;
  onAddFolders: () => void;
  onRescan: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [showAbandoned, setShowAbandoned] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  // The keyboard selection is drawn only while the keyboard is in use; the mouse gets plain :hover.
  const [keyboard, setKeyboard] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(
    () => projects.filter((p) => matchesFilters(p, filters) && matchesQuery(p, query)),
    [projects, filters, query],
  );
  const groups = useMemo(() => buildGroups(filtered, groupBy), [filtered, groupBy]);

  // Abandoned stays collapsed unless the user is filtering/searching for it; folders collapse on click.
  const searching = !!query.trim();
  const abandonedOpen = showAbandoned || filters.statuses.includes('abandoned') || searching;
  const isCollapsed = (g: Group) =>
    g.status === 'abandoned' ? !abandonedOpen : !g.status && !searching && collapsed.has(g.key);
  const toggleGroup = (g: Group) => {
    if (g.status === 'abandoned') setShowAbandoned((v) => !v);
    else if (!g.status)
      setCollapsed((prev) => {
        const next = new Set(prev);
        if (next.has(g.key)) next.delete(g.key);
        else next.add(g.key);
        return next;
      });
  };
  const visible = groups.flatMap((g) => (isCollapsed(g) ? [] : g.items));
  const current = visible.find((p) => p.id === selectedId) ?? visible[0];

  // A new search, filter or grouping starts the selection over; typing a search selects with the keyboard.
  useChange([query, filters, groupBy], () => setSelectedId(null));
  useChange([query], () => setKeyboard(!!query.trim()));

  const select = (id: string) => {
    setKeyboard(true);
    setSelectedId(id);
    listRef.current?.querySelector(`[data-project="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const step = (delta: number) => {
    // The first press only shows where the selection starts.
    if (!selectedId && current) return select(current.id);
    const index = visible.findIndex((p) => p.id === current?.id);
    const next = visible[Math.max(0, Math.min(index + delta, visible.length - 1))];
    if (next) select(next.id);
  };
  /** Up/down go to the nearest project in the row above/below, whatever the view and the groups are. */
  const moveVertically = (dir: 1 | -1) => {
    if (view === 'list' || !selectedId) return step(dir);
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-project]') ?? [])];
    const from = cards.find((el) => el.dataset.project === current?.id)?.getBoundingClientRect();
    if (!from) return;
    let best: { id: string; score: number } | null = null;
    for (const el of cards) {
      const r = el.getBoundingClientRect();
      const dy = (r.top - from.top) * dir;
      if (dy < 1) continue;
      const score = dy * 1000 + Math.abs(r.left - from.left);
      if (!best || score < best.score) best = { id: el.dataset.project!, score };
    }
    if (best) select(best.id);
  };

  useShortcuts([
    { key: '/', handler: () => searchRef.current?.focus() },
    { key: 'arrowdown', handler: () => moveVertically(1) },
    { key: 'arrowup', handler: () => moveVertically(-1) },
    { key: 'arrowright', handler: () => view === 'grid' && step(1) },
    { key: 'arrowleft', handler: () => view === 'grid' && step(-1) },
    { key: 'j', handler: () => moveVertically(1) },
    { key: 'k', handler: () => moveVertically(-1) },
    {
      key: 'enter',
      handler: (e) => {
        // Enter on a focused button must press that button.
        if ((e.target as HTMLElement).closest('button')) (e.target as HTMLElement).click();
        else if (current) onOpen(current.id);
      },
    },
    { key: 'mod+o', handler: () => current && onOpenEditor(current.id), allowInInput: true },
  ]);

  if (!projects.length) {
    return (
      <NothingHere
        mood="meh"
        title="No projects yet!"
        actions={
          <>
            <Button onClick={onNew}>Add manually</Button>
            <Button variant="primary" onClick={onAddFolders}>
              Choose folder
            </Button>
          </>
        }
      >
        Pick the project folder — projects are found automatically.
      </NothingHere>
    );
  }

  const rescan = async () => {
    setRescanning(true);
    await onRescan();
    setRescanning(false);
  };

  return (
    <div className="page page--list">
      <div className="list-head">
        <div className="list-toolbar">
          <div className="search">
            <Search size={15} className="search__icon" />
            <input
              ref={searchRef}
              className="search__input"
              placeholder="Search projects, services, notes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  if (query) setQuery('');
                  else searchRef.current?.blur();
                  e.stopPropagation();
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  moveVertically(1);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  moveVertically(-1);
                } else if (e.key === 'Enter' && current) {
                  onOpen(current.id);
                }
              }}
              aria-label="Search"
            />
            {query ? (
              <IconButton label="Clear" size="sm" onClick={() => setQuery('')}>
                <X size={14} />
              </IconButton>
            ) : (
              <Kbd>/</Kbd>
            )}
          </div>
          <Button icon={<Plus size={15} />} onClick={onNew} title={`New project without a folder (${modKey}+N)`}>
            Idea
          </Button>
        </div>

        <div className="filters">
          <FilterBar projects={projects} filters={filters} onFilters={onFilters} />
          <span className="section__spacer" />
          <Segmented<GroupBy>
            label="Group by"
            value={groupBy}
            options={[
              { value: 'folder', label: 'Folder' },
              { value: 'status', label: 'Status' },
            ]}
            onChange={onGroupBy}
          />
          <IconToggle<View>
            label="View"
            value={view}
            options={[
              { value: 'grid', label: 'Folders', icon: <GridViewIcon /> },
              { value: 'list', label: 'List', icon: <ListViewIcon /> },
            ]}
            onChange={onView}
          />
        </div>
      </div>

      {!filtered.length ? (
        <NothingHere
          mood="sad"
          title="No projects found!"
          actions={
            <>
              <Button onClick={onNew}>Add manually</Button>
              <Button
                variant="primary"
                icon={<RefreshCw size={14} />}
                loading={rescanning}
                onClick={() => void rescan()}
              >
                Rescan folder
              </Button>
            </>
          }
        >
          You can add it manually or rescan folder if it was added recently.
        </NothingHere>
      ) : (
        <div
          className="project-groups"
          role="listbox"
          aria-label="Projects"
          ref={listRef}
          // Scrolling to the selected project moves it under a still mouse: that is not mouse use.
          onMouseMove={(e) => keyboard && (e.movementX || e.movementY) && setKeyboard(false)}
        >
          {groups.map((g) => {
            const closed = isCollapsed(g);
            const collapsible = !g.status || g.status === 'abandoned';
            const Items = view === 'grid' ? FolderGrid : RowList;
            return (
              <section key={g.key} className="group">
                <button
                  className="group__header"
                  onClick={() => toggleGroup(g)}
                  disabled={!collapsible}
                  aria-expanded={!closed}
                >
                  {collapsible && (
                    <ChevronRight size={14} className={`group__chevron ${closed ? '' : 'group__chevron--open'}`} />
                  )}
                  {g.status ? <StatusDot status={g.status} /> : <Folder size={14} />}
                  {g.label}
                  <span className="group__count">{g.items.length}</span>
                </button>
                {!closed && (
                  <Items
                    items={g.items}
                    currentId={current?.id}
                    keyboard={keyboard}
                    onHover={(id) => !keyboard && setSelectedId(id)}
                    onOpen={onOpen}
                  />
                )}
              </section>
            );
          })}
        </div>
      )}

      <div className="list-footer">
        <span>
          <Kbd>{view === 'grid' ? '← ↑ ↓ →' : '↑ ↓'}</Kbd> select
        </span>
        <span>
          <Kbd>Enter</Kbd> project card
        </span>
        <span>
          <Kbd>{modKey}+O</Kbd> open in editor
        </span>
        <span>
          <Kbd>{modKey}+K</Kbd> quick switcher
        </span>
      </div>
    </div>
  );
}

// ---------- Filters ----------

function FilterBar({
  projects,
  filters,
  onFilters,
}: {
  projects: ProjectSummary[];
  filters: ListFilters;
  onFilters: (f: ListFilters) => void;
}) {
  const count = filters.statuses.length + filters.technologies.length;
  return (
    <>
      <Popover
        label="Filters"
        className="filter-popover"
        trigger={(t) => (
          <button className={`filter-btn ${count ? 'filter-btn--on' : ''}`} {...t}>
            <FilterIcon />
            Filters
            {count > 0 && <span className="filter-btn__count">{count}</span>}
          </button>
        )}
      >
        {(close) => (
          <FilterPanel
            projects={projects}
            initial={filters}
            onApply={(f) => {
              onFilters(f);
              close();
            }}
          />
        )}
      </Popover>
      {filters.statuses.map((s) => (
        <button
          key={s}
          className="applied applied--status"
          aria-label={`Remove filter ${STATUS_LABELS[s]}`}
          onClick={() => onFilters({ ...filters, statuses: toggle(filters.statuses, s) })}
        >
          <StatusDot status={s} />
          {STATUS_LABELS[s]}
          <X size={11} />
        </button>
      ))}
      {filters.statuses.length > 0 && filters.technologies.length > 0 && <span className="filters__sep" />}
      {filters.technologies.map((t) => (
        <button
          key={t}
          className={`applied applied--tech tone--${technologyTone(t)}`}
          aria-label={`Remove filter ${t}`}
          onClick={() => onFilters({ ...filters, technologies: toggle(filters.technologies, t) })}
        >
          <TechLogo name={t} size={11} />
          {t}
          <X size={11} />
        </button>
      ))}
      {count > 0 && (
        <button className="filters__clear" onClick={() => onFilters(NO_FILTERS)}>
          Clear all
        </button>
      )}
    </>
  );
}

function TechLogo({ name, size }: { name: string; size: number }) {
  const brand = findBrand(name);
  return brand && <BrandLogo brand={brand} size={size} />;
}

type FilterTab = 'status' | 'technologies';

/** Choices are applied together with the button; closing the panel discards them. */
function FilterPanel({
  projects,
  initial,
  onApply,
}: {
  projects: ProjectSummary[];
  initial: ListFilters;
  onApply: (f: ListFilters) => void;
}) {
  const [tab, setTab] = useState<FilterTab>('status');
  const [draft, setDraft] = useState(initial);

  const technologies = useMemo(() => {
    const m = new Map<string, number>(initial.technologies.map((t) => [t, 0]));
    for (const p of projects) for (const t of technologiesOf(p)) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [projects, initial]);

  const option = (
    key: string,
    label: string,
    count: number,
    checked: boolean,
    onToggle: () => void,
    dot?: ReactNode,
  ) => (
    <div key={key} className="filter-option" onClick={onToggle}>
      <Checkbox checked={checked} onChange={onToggle} label={label} />
      {dot}
      <span className="filter-option__label">{label}</span>
      <span className="filter-option__count">{count}</span>
    </div>
  );

  return (
    <>
      <Segmented<FilterTab>
        label="Filter by"
        value={tab}
        options={[
          { value: 'status', label: 'Status' },
          { value: 'technologies', label: 'Technologies' },
        ]}
        onChange={setTab}
      />
      <div className="filter-popover__list">
        {tab === 'status'
          ? STATUSES.map((s) =>
              option(
                s,
                STATUS_LABELS[s],
                projects.filter((p) => p.status === s).length,
                draft.statuses.includes(s),
                () => setDraft({ ...draft, statuses: toggle(draft.statuses, s) }),
                <StatusDot status={s} />,
              ),
            )
          : technologies.map(([t, n]) =>
              option(
                t,
                t,
                n,
                draft.technologies.includes(t),
                () => setDraft({ ...draft, technologies: toggle(draft.technologies, t) }),
                <span className={`filter-option__logo tone--${technologyTone(t)}`}>
                  <TechLogo name={t} size={13} />
                </span>,
              ),
            )}
        {tab === 'technologies' && !technologies.length && (
          <div className="filter-popover__empty">Nothing detected yet</div>
        )}
      </div>
      <div className="filter-popover__foot">
        <button className="filters__clear" onClick={() => setDraft(NO_FILTERS)}>
          Reset
        </button>
        <Button variant="primary" onClick={() => onApply(draft)}>
          Apply
        </Button>
      </div>
    </>
  );
}

// ---------- Projects ----------

interface ItemsProps {
  items: ProjectSummary[];
  currentId: string | undefined;
  keyboard: boolean;
  onHover: (id: string) => void;
  onOpen: (id: string) => void;
}

interface ItemProps {
  project: ProjectSummary;
  /** Target of Enter / Ctrl+O and of the title transition into the card. */
  current: boolean;
  keyboard: boolean;
  onHover: () => void;
  onOpen: () => void;
}

/** Attributes both views share. */
const itemProps = ({ project, current, keyboard, onHover, onOpen }: ItemProps, className: string) => ({
  className: `${className} tone--${STATUS_TONE[project.status]} ${current && keyboard ? `${className}--selected` : ''}`,
  role: 'option',
  'aria-selected': current && keyboard,
  'data-project': project.id,
  onMouseEnter: onHover,
  onClick: onOpen,
});

const titleProps = ({ project }: ItemProps) => ({
  title: project.description || project.name,
});

/** undefined (not an empty element) when there is nothing to show: FittedStack measures what it gets. */
const missingChip = (p: ProjectSummary) =>
  p.folderState === 'missing' ? (
    <Chip tone="red" title={p.path ?? ''}>
      <FolderX size={11} /> folder missing
    </Chip>
  ) : undefined;

const MIN_FOLDER = 300;
const MAX_FOLDER = 400;
const FOLDER_GAP = 32;

function FolderGrid({ items, currentId, keyboard, onHover, onOpen }: ItemsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const total = useWidth(ref);
  // The outline is drawn for an exact width, so the column width is computed here and not by CSS.
  const columns = Math.max(1, Math.floor((total + FOLDER_GAP) / (MIN_FOLDER + FOLDER_GAP)));
  const width = Math.min(MAX_FOLDER, Math.floor((total - FOLDER_GAP * (columns - 1)) / columns));
  return (
    <div className="folder-grid" ref={ref}>
      {width > 0 &&
        items.map((p) => (
          <FolderCard
            key={p.id}
            width={width}
            project={p}
            current={p.id === currentId}
            keyboard={keyboard}
            onHover={() => onHover(p.id)}
            onOpen={() => onOpen(p.id)}
          />
        ))}
    </div>
  );
}

function FolderCard({ width, ...props }: ItemProps & { width: number }) {
  const p = props.project;
  const outline = folderPath(width);
  return (
    <div {...itemProps(props, 'folder')} style={{ width, height: FOLDER_HEIGHT }}>
      <span className="folder__paper" />
      <span className="folder__front" style={{ clipPath: `path("${outline}")` }} />
      <svg className="folder__outline" width={width} height={FOLDER_HEIGHT} aria-hidden>
        <path d={outline} />
      </svg>
      <span className="folder__time">
        <StatusDot status={p.status} />
        <LastActivity project={p} />
      </span>
      <span className="folder__icon">
        <ProjectIcon project={p} />
      </span>
      <div className="folder__body">
        <div className="folder__title" {...titleProps(props)}>
          {p.name}
        </div>
        <FittedStack
          stack={p.stack}
          lead={missingChip(p)}
          aside={p.folderState === 'ok' && <OpenInButton project={p} variant="solid" />}
        />
      </div>
    </div>
  );
}

function RowList({ items, currentId, keyboard, onHover, onOpen }: ItemsProps) {
  return (
    <div className="row-list">
      {items.map((p) => (
        <ProjectRow
          key={p.id}
          project={p}
          current={p.id === currentId}
          keyboard={keyboard}
          onHover={() => onHover(p.id)}
          onOpen={() => onOpen(p.id)}
        />
      ))}
    </div>
  );
}

function ProjectRow(props: ItemProps) {
  const p = props.project;
  return (
    <div {...itemProps(props, 'row')}>
      <ProjectIcon project={p} size="sm" />
      <div className="row__title" {...titleProps(props)}>
        {p.name}
      </div>
      <span className="row__bullet" />
      <div className="row__time">
        <LastActivity project={p} />
      </div>
      <FittedStack className="fitted--end" stack={p.stack} lead={missingChip(p)} />
      {p.folderState === 'ok' && <span className="row__sep" />}
      <OpenInButton project={p} variant="soft" />
    </div>
  );
}
