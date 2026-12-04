import { ArrowRight, Lightbulb, RefreshCw, Search, Settings } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fuzzyScore } from '../../../shared/text';
import type { ProjectSummary } from '../../../shared/types';
import { modKey } from '../lib/bridge';
import { useChange } from '../lib/hooks';
import { Dialog } from '../ui/overlay';
import { Kbd, StatusDot } from '../ui/primitives';

interface Command {
  id: string;
  label: string;
  icon: ReactNode;
  run: () => void;
}

type Item = { kind: 'project'; project: ProjectSummary } | { kind: 'command'; command: Command };

export function CommandPalette({
  open,
  onClose,
  projects,
  onOpen,
  onOpenEditor,
  commands,
}: {
  open: boolean;
  onClose: () => void;
  projects: ProjectSummary[];
  onOpen: (id: string) => void;
  onOpenEditor: (id: string) => void;
  commands: { newIdea: () => void; settings: () => void; rescan: () => void };
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useChange([open], () => {
    if (!open) return;
    setQuery('');
    setActive(0);
  });

  const cmds: Command[] = useMemo(
    () => [
      { id: 'new', label: 'New idea (project without a folder)', icon: <Lightbulb size={15} />, run: commands.newIdea },
      { id: 'rescan', label: 'Rescan folders', icon: <RefreshCw size={15} />, run: commands.rescan },
      { id: 'settings', label: 'Settings', icon: <Settings size={15} />, run: commands.settings },
    ],
    [commands],
  );

  const items: Item[] = useMemo(() => {
    const q = query.trim();
    const recent = (p: ProjectSummary) => p.activity?.lastActivity ?? p.updatedAt;
    const projectItems = projects
      .map((p) => {
        const folder = p.path?.split(/[\\/]/).pop() ?? '';
        const score = q
          ? Math.max(
              fuzzyScore(q, p.name) ?? -1,
              (fuzzyScore(q, folder) ?? -1) - 50,
              p.keywords.includes(q.toLowerCase()) ? 50 : -1,
            )
          : 0;
        return { p, score };
      })
      .filter((x) => x.score >= 0)
      .sort(
        (a, b) =>
          b.score - a.score ||
          (a.p.status === 'abandoned' ? 1 : 0) - (b.p.status === 'abandoned' ? 1 : 0) ||
          recent(b.p).localeCompare(recent(a.p)),
      )
      .slice(0, 8)
      .map((x): Item => ({ kind: 'project', project: x.p }));
    const cmdItems = cmds
      .filter((c) => !q || fuzzyScore(q, c.label) !== null)
      .map((c): Item => ({ kind: 'command', command: c }));
    return [...projectItems, ...cmdItems];
  }, [query, projects, cmds]);

  useChange([query], () => setActive(0));
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (item: Item | undefined, editor = false) => {
    if (!item) return;
    onClose();
    if (item.kind === 'command') item.command.run();
    else if (editor && item.project.folderState === 'ok') onOpenEditor(item.project.id);
    else onOpen(item.project.id);
  };

  return (
    <Dialog open={open} onClose={onClose} className="palette" label="Quick switcher">
      <div className="palette__search">
        <Search size={16} />
        <input
          data-autofocus
          className="palette__input"
          placeholder="Project or command…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((a) => Math.min(a + 1, items.length - 1));
            else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
            else if (e.key === 'Enter') choose(items[active], e.ctrlKey || e.metaKey);
            else return;
            e.preventDefault();
          }}
          aria-label="Quick switcher"
        />
        <Kbd>Esc</Kbd>
      </div>
      {/* Kept when empty: its fixed height stops the dialog from jumping. An empty listbox is invalid. */}
      <div
        className="palette__list"
        role={items.length ? 'listbox' : undefined}
        aria-label={items.length ? 'Projects and commands' : undefined}
        ref={listRef}
        tabIndex={items.length ? 0 : undefined}
      >
        {items.length === 0 && <div className="palette__empty">Nothing found</div>}
        {items.map((item, i) => {
          const isActive = i === active;
          const first = i === 0 || items[i - 1].kind !== item.kind;
          return (
            <div key={item.kind === 'project' ? item.project.id : item.command.id}>
              {first && <div className="palette__group">{item.kind === 'project' ? 'Projects' : 'Commands'}</div>}
              <div
                role="option"
                aria-selected={isActive}
                className={`palette__item ${isActive ? 'palette__item--active' : ''}`}
                onMouseMove={() => !isActive && setActive(i)}
                onClick={() => choose(item)}
              >
                {item.kind === 'project' ? (
                  <>
                    <StatusDot status={item.project.status} />
                    <span className="palette__name">{item.project.name}</span>
                    {isActive && (
                      <span className="palette__hint">
                        <ArrowRight size={14} /> Enter
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="palette__cmd-icon">{item.command.icon}</span>
                    <span className="palette__name">{item.command.label}</span>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="palette__footer">
        <span>
          <Kbd>Enter</Kbd> project card
        </span>
        <span>
          <Kbd>{modKey}+Enter</Kbd> open in editor
        </span>
        <span>
          <Kbd>Esc</Kbd> close
        </span>
      </div>
    </Dialog>
  );
}
