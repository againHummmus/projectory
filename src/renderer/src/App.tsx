import { Command, Settings as SettingsIcon } from 'lucide-react';
import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { EDITOR_LABELS, type CrashReport, type Settings as SettingsT } from '../../shared/types';
import { api, errorMessage, isMac, modKey } from './lib/bridge';
import { plural } from './lib/format';
import { useProjects, useShortcuts, withTransition } from './lib/hooks';
import { CommandPalette } from './screens/CommandPalette';
import { Onboarding } from './screens/Onboarding';
import { ProjectCard } from './screens/ProjectCard';
import { ProjectList } from './screens/ProjectList';
import { Settings } from './screens/Settings';
import { Dialog, ToastProvider, useToast } from './ui/overlay';
import { Button, Kbd, Spinner } from './ui/primitives';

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
          <div className="app-loading">
            <Spinner />
          </div>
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
  const { show } = useToast();

  const go = useCallback((r: Route) => withTransition(() => setRoute(r)), []);
  const editorLabel = settings.editor === 'custom' ? 'editor' : EDITOR_LABELS[settings.editor];

  const openEditor = useCallback(
    async (id: string) => {
      const res = await api.openInEditor(id);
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

  // Every launch rescans the saved folders in the background and picks up new projects.
  useEffect(() => {
    void api
      .rescanRoots()
      .then((added) => added && show(`Found ${added} ${plural(added, 'new project', 'new projects')}`))
      .catch(() => {});
    void api.getPendingCrash().then(setCrash);
  }, []);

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

  const crumb =
    route.name === 'project' ? projects?.find((p) => p.id === route.id)?.name : route.name === 'settings' ? 'Settings' : null;

  return (
    <div className="app">
      <header className={`titlebar ${isMac ? 'titlebar--mac' : ''}`}>
        <button className="titlebar__brand" onClick={() => go({ name: 'list' })}>
          <span className="logo" aria-hidden />
          Projects
          {projects && route.name === 'list' && <span className="titlebar__count">{projects.length}</span>}
        </button>
        {crumb && (
          <>
            <span className="titlebar__sep">/</span>
            <span className="titlebar__crumb">{crumb}</span>
          </>
        )}
        <div className="titlebar__spacer" />
        <button className="titlebar__search" onClick={() => setPaletteOpen(true)}>
          <Command size={13} />
          Quick switch
          <Kbd subtle>{modKey}+K</Kbd>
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
          <div className="page page--center">
            <Spinner />
          </div>
        ) : route.name === 'list' ? (
          <ProjectList
            projects={projects}
            onOpen={(id) => go({ name: 'project', id })}
            onOpenEditor={(id) => void openEditor(id)}
            onNew={() => setNewOpen(true)}
            onAddFolders={() => go({ name: 'settings' })}
            groupBy={settings.groupBy}
            onGroupBy={(groupBy) => void updateSettings({ groupBy })}
          />
        ) : route.name === 'project' ? (
          <ProjectCard id={route.id} editorLabel={editorLabel} onBack={() => go({ name: 'list' })} onOpenEditor={(id) => void openEditor(id)} />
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

      <Dialog open={!!crash} onClose={() => crash && void api.resolveCrash(crash.id, false).then(() => setCrash(null))} labelledBy="crash-title">
        <h2 id="crash-title" className="dialog__title">
          The app crashed last time
        </h2>
        <p className="dialog__text">
          You can send a report: GitHub opens with the text filled in, and you see everything before it is sent. Your home
          folder path is already stripped out.
        </p>
        <pre className="crash-preview">{crash?.text.slice(0, 600)}</pre>
        <div className="dialog__actions">
          <Button onClick={() => crash && void api.resolveCrash(crash.id, false).then(() => setCrash(null))}>Don’t send</Button>
          <Button variant="primary" data-autofocus onClick={() => crash && void api.resolveCrash(crash.id, true).then(() => setCrash(null))}>
            Open report
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function NewIdeaDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('');
  useEffect(() => {
    if (open) setName('');
  }, [open]);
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
        <input className="input input--lg" data-autofocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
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
      <div className="app-loading">
        <div className="empty">
          <div className="empty__title">Something broke</div>
          <div className="empty__text">The report was saved locally. Your data is fine: it is stored separately from the UI.</div>
          <div className="empty__actions">
            <Button variant="primary" onClick={() => location.reload()}>
              Reload window
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
