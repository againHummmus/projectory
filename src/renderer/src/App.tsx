import { Moon, Settings as SettingsIcon, Sun } from './ui/icons';
import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { type CrashReport, type Settings as SettingsT } from '../../shared/types';
import { api, errorMessage, isMac, modKey } from './lib/bridge';
import { plural } from './lib/format';
import { suppressTransitions, useChange, useDarkTheme, useProjects, useShortcuts, withTransition } from './lib/hooks';
import { CommandPalette } from './screens/CommandPalette';
import { Onboarding } from './screens/Onboarding';
import { ProjectCard } from './screens/ProjectCard';
import { NO_FILTERS, ProjectList, type ListFilters } from './screens/ProjectList';
import { Settings } from './screens/Settings';
import logo from './assets/logo.png';
import { Dialog, ToastProvider, useToast } from './ui/overlay';
import { Button, Kbd, Loading, NothingHere } from './ui/primitives';

type Route = { name: 'list' } | { name: 'project'; id: string } | { name: 'settings' };

export function App() {
  const [settings, setSettings] = useState<SettingsT | null>(null);
  useEffect(() => {
    void api.getSettings().then(setSettings);
  }, []);

  return (
    <ErrorBoundary>
      <ToastProvider>
        {!settings ? (
          <Loading />
        ) : !settings.onboarded ? (
          <Onboarding
            onDone={async (crashReports) => {
              const s = await api.updateSettings({ onboarded: true, crashReports });
              withTransition(() => setSettings(s));
            }}
          />
        ) : (
          <Shell settings={settings} setSettings={setSettings} />
        )}
      </ToastProvider>
    </ErrorBoundary>
  );
}

function Shell({ settings, setSettings }: { settings: SettingsT; setSettings: (s: SettingsT) => void }) {
  const { projects } = useProjects();
  const [route, setRoute] = useState<Route>({ name: 'list' });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [crash, setCrash] = useState<CrashReport | null>(null);
  // Kept here so the filters survive a visit to a project.
  const [filters, setFilters] = useState<ListFilters>(NO_FILTERS);
  const dark = useDarkTheme();
  const { show } = useToast();

  const go = useCallback((r: Route) => withTransition(() => setRoute(r)), []);

  const openEditor = useCallback(
    async (id: string) => {
      const res = await api.openProject(id);
      if (!res.ok) show(res.error, 'danger');
    },
    [show],
  );

  const rescan = useCallback(async () => {
    try {
      const added = await api.rescanRoots();
      show(added ? `New projects found: ${added}` : 'No new projects');
    } catch (err) {
      show(errorMessage(err), 'danger');
    }
  }, [show]);

  const addFolders = useCallback(async () => {
    const picked = await api.pickFolders();
    if (!picked.length) return;
    await api.addRoots(picked);
    await rescan();
  }, [rescan]);

  // Every launch rescans the saved folders in the background and picks up new projects.
  useEffect(() => {
    void api
      .rescanRoots()
      .then((added) => added && show(`Found ${added} ${plural(added, 'new project', 'new projects')}`))
      .catch(() => {});
    void api.getPendingCrash().then(setCrash);
  }, [show]); // show is stable: this runs once per launch

  const updateSettings = async (patch: Partial<SettingsT>) => setSettings(await api.updateSettings(patch));

  useShortcuts(
    [
      { key: 'mod+k', handler: () => setPaletteOpen((o) => !o), allowInInput: true },
      { key: 'mod+p', handler: () => setPaletteOpen((o) => !o), allowInInput: true },
      { key: 'mod+n', handler: () => setNewOpen(true), allowInInput: true },
      { key: 'mod+,', handler: () => go({ name: 'settings' }), allowInInput: true },
    ],
    !paletteOpen && !newOpen,
  );

  const commands = useMemo(
    () => ({ newIdea: () => setNewOpen(true), settings: () => go({ name: 'settings' }), rescan: () => void rescan() }),
    [go, rescan],
  );

  return (
    <div className="app">
      <header className={`titlebar ${isMac ? 'titlebar--mac' : ''}`}>
        <button className="titlebar__brand" onClick={() => go({ name: 'list' })}>
          <img className="titlebar__logo" src={logo} alt="" />
          Projectory
          {projects && <span className="titlebar__count">{projects.length}</span>}
        </button>
        <div className="titlebar__spacer" />
        <button className="titlebar__search" onClick={() => setPaletteOpen(true)}>
          View projects
          <Kbd>{modKey}+K</Kbd>
        </button>
        <button
          className={`theme-toggle ${dark ? 'theme-toggle--dark' : ''}`}
          onClick={() => {
            suppressTransitions();
            void updateSettings({ theme: dark ? 'light' : 'dark' });
          }}
          aria-label={dark ? 'Switch to the light theme' : 'Switch to the dark theme'}
          title={dark ? 'Switch to the light theme' : 'Switch to the dark theme'}
        >
          <Sun className="theme-toggle__sun" size={22} />
          <Moon className="theme-toggle__moon" size={20} />
        </button>
        <button
          className={`titlebar__icon ${route.name === 'settings' ? 'titlebar__icon--on' : ''}`}
          onClick={() => go(route.name === 'settings' ? { name: 'list' } : { name: 'settings' })}
          aria-label="Settings"
          title={`Settings (${modKey}+,)`}
        >
          <SettingsIcon size={16} />
        </button>
      </header>

      <main className="content" key={route.name === 'project' ? route.id : route.name}>
        {!projects ? (
          <Loading />
        ) : route.name === 'list' ? (
          <ProjectList
            projects={projects}
            filters={filters}
            onFilters={setFilters}
            groupBy={settings.groupBy}
            onGroupBy={(groupBy) => void updateSettings({ groupBy })}
            view={settings.view}
            onView={(view) => void updateSettings({ view })}
            onOpen={(id) => go({ name: 'project', id })}
            onOpenEditor={(id) => void openEditor(id)}
            onNew={() => setNewOpen(true)}
            onAddFolders={() => void addFolders()}
            onRescan={rescan}
          />
        ) : route.name === 'project' ? (
          <ProjectCard id={route.id} onBack={() => go({ name: 'list' })} onOpenEditor={(id) => void openEditor(id)} />
        ) : (
          <Settings settings={settings} onChange={(p) => void updateSettings(p)} onBack={() => go({ name: 'list' })} />
        )}
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        projects={projects ?? []}
        onOpen={(id) => go({ name: 'project', id })}
        onOpenEditor={(id) => void openEditor(id)}
        commands={commands}
      />

      <NewIdeaDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(id) => {
          setNewOpen(false);
          go({ name: 'project', id });
        }}
      />

      <Dialog
        open={!!crash}
        onClose={() => crash && void api.resolveCrash(crash.id, false).then(() => setCrash(null))}
        labelledBy="crash-title"
      >
        <h2 id="crash-title" className="dialog__title">
          The app crashed last time
        </h2>
        <p className="dialog__text">
          You can send a report: GitHub opens with the text filled in, and you see everything before it is sent. Your
          home folder path is already stripped out.
        </p>
        <pre className="crash-preview">{crash?.text.slice(0, 600)}</pre>
        <div className="dialog__actions">
          <Button onClick={() => crash && void api.resolveCrash(crash.id, false).then(() => setCrash(null))}>
            Don’t send
          </Button>
          <Button
            variant="primary"
            data-autofocus
            onClick={() => crash && void api.resolveCrash(crash.id, true).then(() => setCrash(null))}
          >
            Open report
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function NewIdeaDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState('');
  useChange([open], () => open && setName(''));
  const create = async () => {
    if (!name.trim()) return;
    const p = await api.createProject({ name });
    onCreated(p.id);
  };
  return (
    <Dialog open={open} onClose={onClose} labelledBy="new-title" className="dialog--small">
      <h2 id="new-title" className="dialog__title">
        New idea
      </h2>
      <p className="dialog__text">A project without a folder. You can link one later, once you start writing code.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <input
          className="input input--lg"
          data-autofocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
        />
        <div className="dialog__actions">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!name.trim()}>
            Create
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    void api.reportRendererError(error.message, error.stack ?? '');
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <NothingHere
        mood="sad"
        title="Something broke"
        actions={
          <Button variant="primary" onClick={() => location.reload()}>
            Reload window
          </Button>
        }
      >
        The report was saved locally. Your data is fine: it is stored separately from the UI.
      </NothingHere>
    );
  }
}
