import { ArrowRight, ChevronRight, CircleDashed, Code2, Folder, FolderSearch, FolderX, GitBranch, Lightbulb, Plus, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { STATUSES, STATUS_GROUP_LABELS, type ProjectStatus, type ProjectSummary, type Settings } from '../../../shared/types';
import { modKey } from '../lib/bridge';
import { daysSince, plural, relativeTime } from '../lib/format';
import { useShortcuts } from '../lib/hooks';
import { Button, Chip, EmptyState, IconButton, Kbd, Segmented, StackChips, StatusDot } from '../ui/primitives';

type Filter = 'all' | ProjectStatus;

const activityTime = (p: ProjectSummary) => p.activity?.lastActivity ?? p.updatedAt;

type GroupBy = Settings['groupBy'];

interface Group {
  key: string;
  label: string;
  /** Set when grouped by status. */
  status?: ProjectStatus;
  items: ProjectSummary[];
}

const NO_FOLDER = 'Без папки';

/** Most recent first; abandoned projects sink to the bottom of a folder. */
function sortProjects(list: ProjectSummary[]): ProjectSummary[] {
  return [...list].sort(
    (a, b) =>
      Number(a.status === 'abandoned') - Number(b.status === 'abandoned') || activityTime(b).localeCompare(activityTime(a)),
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
    .sort(([a], [b]) => (a === NO_FOLDER ? 1 : b === NO_FOLDER ? -1 : a.localeCompare(b, 'ru', { sensitivity: 'base' })))
    .map(([key, items]) => ({ key, label: key, items: sortProjects(items) }));
}

export function matchesQuery(p: ProjectSummary, q: string): boolean {
  if (!q) return true;
  const hay = `${p.name} ${p.description} ${p.nextStep} ${p.keywords}`.toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => hay.includes(t));
}

export function ProjectList({
  projects,
  onOpen,
  onOpenEditor,
  onNew,
  onAddFolders,
  groupBy,
  onGroupBy,
}: {
  groupBy: GroupBy;
  onGroupBy: (g: GroupBy) => void;
  projects: ProjectSummary[];
  onOpen: (id: string) => void;
  onOpenEditor: (id: string) => void;
  onNew: () => void;
  onAddFolders: () => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [stack, setStack] = useState<string | null>(null);
  const [showAbandoned, setShowAbandoned] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState(0);
  // The keyboard selection is drawn only while the keyboard is in use; the mouse gets plain :hover.
  const [keyboard, setKeyboard] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: projects.length, active: 0, idea: 0, paused: 0, shipped: 0, abandoned: 0 };
    for (const p of projects) c[p.status]++;
    return c;
  }, [projects]);

  const stacks = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of projects) {
      const main = p.stack[0]?.label.replace(/\s[\d.]+$/, '');
      if (main) m.set(main, (m.get(main) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [projects]);

  const filtered = useMemo(
    () =>
      projects.filter(
        (p) =>
          (filter === 'all' || p.status === filter) &&
          (!stack || p.stack[0]?.label.startsWith(stack)) &&
          matchesQuery(p, query.trim()),
      ),
    [projects, filter, stack, query],
  );

  const groups = useMemo(() => buildGroups(filtered, groupBy), [filtered, groupBy]);

  // Abandoned stays collapsed unless the user is filtering/searching for it; folders collapse on click.
  const searching = !!query.trim();
  const abandonedOpen = showAbandoned || filter === 'abandoned' || searching;
  const isCollapsed = (g: Group) => (g.status === 'abandoned' ? !abandonedOpen : !g.status && !searching && collapsed.has(g.key));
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
  const visible = useMemo(
    () => groups.flatMap((g) => (isCollapsed(g) ? [] : g.items)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, abandonedOpen, collapsed, searching],
  );

  useEffect(() => setSelected(0), [query, filter, stack, groupBy]);
  useEffect(() => setKeyboard(!!query.trim()), [query]);
  useEffect(() => {
    if (selected >= visible.length) setSelected(Math.max(0, visible.length - 1));
  }, [visible.length, selected]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const current = visible[selected];
  const move = (delta: number) => {
    setKeyboard(true);
    setSelected((s) => Math.max(0, Math.min(s + delta, visible.length - 1)));
  };

  useShortcuts([
    { key: '/', handler: () => searchRef.current?.focus() },
    { key: 'arrowdown', handler: () => move(1) },
    { key: 'arrowup', handler: () => move(-1) },
    { key: 'j', handler: () => move(1) },
    { key: 'k', handler: () => move(-1) },
    { key: 'enter', handler: () => current && onOpen(current.id) },
    { key: 'mod+o', handler: () => current && onOpenEditor(current.id), allowInInput: true },
  ]);

  if (!projects.length) {
    return (
      <div className="page page--center">
        <EmptyState
          icon={<FolderSearch size={28} />}
          title="Пока ни одного проекта"
          actions={
            <>
              <Button variant="primary" icon={<FolderSearch size={15} />} onClick={onAddFolders}>
                Указать папки с проектами
              </Button>
              <Button icon={<Lightbulb size={15} />} onClick={onNew}>
                Записать идею
              </Button>
            </>
          }
        >
          Укажите, где лежат ваши проекты, и приложение найдёт их само. Или запишите идею, у которой ещё нет папки.
        </EmptyState>
      </div>
    );
  }

  let index = -1;

  return (
    <div className="page">
      <div className="list-toolbar">
        <div className="search">
          <Search size={15} className="search__icon" />
          <input
            ref={searchRef}
            className="search__input"
            placeholder="Поиск по проектам, сервисам, решениям"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (query) setQuery('');
                else searchRef.current?.blur();
                e.stopPropagation();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                move(1);
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                move(-1);
              } else if (e.key === 'Enter' && current) {
                onOpen(current.id);
              }
            }}
            aria-label="Поиск"
          />
          {query ? (
            <IconButton label="Очистить" size="sm" onClick={() => setQuery('')}>
              <X size={14} />
            </IconButton>
          ) : (
            <Kbd subtle>/</Kbd>
          )}
        </div>
        <Button icon={<Plus size={15} />} onClick={onNew} title={`Новый проект без папки (${modKey}+N)`}>
          Идея
        </Button>
      </div>

      <div className="filters" role="toolbar" aria-label="Фильтры">
        {(['all', ...STATUSES] as Filter[]).map((f) =>
          f === 'all' || counts[f] ? (
            <button
              key={f}
              className={`filter ${filter === f ? 'filter--on' : ''}`}
              onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)}
            >
              {f !== 'all' && <StatusDot status={f} size={7} />}
              {f === 'all' ? 'Все' : STATUS_GROUP_LABELS[f]}
              <span className="filter__count">{counts[f]}</span>
            </button>
          ) : null,
        )}
        {stacks.length > 1 && <span className="filters__sep" />}
        {stacks.length > 1 &&
          stacks.map(([label]) => (
            <button key={label} className={`filter ${stack === label ? 'filter--on' : ''}`} onClick={() => setStack(stack === label ? null : label)}>
              {label}
            </button>
          ))}
        <span className="filters__spacer" />
        <Segmented<GroupBy>
          label="Группировать"
          value={groupBy}
          options={[
            { value: 'folder', label: 'По папкам' },
            { value: 'status', label: 'По статусу' },
          ]}
          onChange={onGroupBy}
        />
      </div>

      {!filtered.length ? (
        <EmptyState
          compact
          icon={<Search size={22} />}
          title={query ? `Ничего не нашлось по «${query}»` : 'В этом фильтре пусто'}
          actions={
            <Button
              size="sm"
              onClick={() => {
                setQuery('');
                setFilter('all');
                setStack(null);
              }}
            >
              Сбросить фильтры
            </Button>
          }
        />
      ) : (
        <div
          className="project-list"
          role="listbox"
          aria-label="Проекты"
          ref={listRef}
          onMouseMove={() => keyboard && setKeyboard(false)}
        >
          {groups.map((g) => {
            const closed = isCollapsed(g);
            const collapsible = !g.status || g.status === 'abandoned';
            return (
              <section key={g.key} className={`group ${g.status ? `group--${g.status}` : 'group--folder'}`}>
                <button className="group__header" onClick={() => toggleGroup(g)} disabled={!collapsible} aria-expanded={!closed}>
                  {collapsible && <ChevronRight size={14} className={`group__chevron ${closed ? '' : 'group__chevron--open'}`} />}
                  {!g.status && <Folder size={13} className="group__icon" />}
                  <span className={g.status ? '' : 'group__label--folder'}>{g.label}</span>
                  <span className="group__count">{g.items.length}</span>
                </button>
                {!closed &&
                  g.items.map((p) => {
                    index++;
                    const i = index;
                    return (
                      <ProjectRow
                        key={p.id}
                        project={p}
                        selected={keyboard && i === selected}
                        current={i === selected}
                        onHover={() => i !== selected && setSelected(i)}
                        onOpen={() => onOpen(p.id)}
                        onOpenEditor={() => onOpenEditor(p.id)}
                      />
                    );
                  })}
              </section>
            );
          })}
        </div>
      )}

      <div className="list-footer">
        <span>
          <Kbd subtle>↑</Kbd>
          <Kbd subtle>↓</Kbd> выбрать
        </span>
        <span>
          <Kbd subtle>Enter</Kbd> карточка
        </span>
        <span>
          <Kbd subtle>{modKey}+O</Kbd> открыть в редакторе
        </span>
        <span>
          <Kbd subtle>{modKey}+K</Kbd> быстрый переход
        </span>
      </div>
    </div>
  );
}

function ProjectRow({
  project: p,
  selected,
  current,
  onHover,
  onOpen,
  onOpenEditor,
}: {
  project: ProjectSummary;
  selected: boolean;
  /** Target of Enter / Ctrl+O and of the title transition into the card. */
  current: boolean;
  onHover: () => void;
  onOpen: () => void;
  onOpenEditor: () => void;
}) {
  const last = p.activity?.lastActivity;
  const stale = p.status === 'active' && daysSince(last) > 21 && last;
  return (
    <div
      className={`row row--${p.status} ${selected ? 'row--selected' : ''}`}
      role="option"
      aria-selected={selected}
      onMouseEnter={onHover}
      onClick={onOpen}
    >
      <StatusDot status={p.status} />
      <div className="row__main">
        <div className="row__name">
          <span className="row__title" style={{ viewTransitionName: current ? 'project-title' : undefined }}>
            {p.name}
          </span>
          {p.folderState === 'missing' && (
            <Chip tone="warning" title={p.path ?? ''}>
              <FolderX size={11} /> папка пропала
            </Chip>
          )}
          {p.folderState === 'none' && p.status !== 'idea' && (
            <Chip>
              <CircleDashed size={11} /> без папки
            </Chip>
          )}
        </div>
        {p.description && <div className="row__desc">{p.description}</div>}
      </div>
      <div className={`row__next ${p.nextStep ? '' : 'row__next--empty'}`}>
        {p.nextStep ? (
          <>
            <ArrowRight size={13} className="row__next-icon" />
            <span>{p.nextStep}</span>
          </>
        ) : (
          <span>Следующий шаг не задан</span>
        )}
      </div>
      <div className="row__stack">
        <StackChips stack={p.stack} max={2} />
      </div>
      <div className={`row__meta ${stale ? 'row__meta--stale' : ''}`} title={last ? new Date(last).toLocaleString('ru') : undefined}>
        {p.activity?.changedFiles ? (
          <span className="row__dirty" title={`${p.activity.changedFiles} ${plural(p.activity.changedFiles, 'незакоммиченный файл', 'незакоммиченных файла', 'незакоммиченных файлов')}`}>
            <GitBranch size={11} />
            {p.activity.changedFiles}
          </span>
        ) : null}
        <span>{last ? relativeTime(last) : p.folderState === 'ok' ? '…' : ''}</span>
      </div>
      <div className="row__actions">
        {p.folderState === 'ok' && (
          <IconButton
            label="Открыть в редакторе"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              onOpenEditor();
            }}
          >
            <Code2 size={15} />
          </IconButton>
        )}
      </div>
    </div>
  );
}
