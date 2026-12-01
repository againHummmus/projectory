import { ArrowRight, Folder, FolderPlus, FolderSearch, Lightbulb, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ScanCandidate } from '../../../shared/types';
import { api, bridge, errorMessage } from '../lib/bridge';
import { plural, shortPath } from '../lib/format';
import { useToast } from '../ui/overlay';
import { Button, Checkbox, EmptyState, IconButton, StackChips, Switch } from '../ui/primitives';
import { McpConnect } from './McpConnect';

type Step = 'folders' | 'scanning' | 'results' | 'mcp';

export function Onboarding({ onDone }: { onDone: (crashReports: boolean) => void }) {
  const [step, setStep] = useState<Step>('folders');
  const [folders, setFolders] = useState<string[]>([]);
  const [found, setFound] = useState<ScanCandidate[]>([]);
  const [currentDir, setCurrentDir] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [crashReports, setCrashReports] = useState(false);
  const { show } = useToast();
  const scanStarted = useRef(0);

  useEffect(() => {
    void api.suggestRoots().then(setFolders);
  }, []);

  const addFolders = async () => {
    const picked = await api.pickFolders();
    if (picked.length) setFolders((f) => [...new Set([...f, ...picked])]);
  };

  const scan = async () => {
    setFound([]);
    setStep('scanning');
    scanStarted.current = Date.now();
    const off = bridge.on('scan:progress', (p) => {
      if (p.currentDir) setCurrentDir(p.currentDir);
      if (p.found.length) setFound((f) => [...f, ...p.found]);
    });
    try {
      await api.addRoots(folders);
      const all = await api.startScan(folders);
      // Let the animation breathe: a scan that takes 80 ms should still read as "scanning".
      const elapsed = Date.now() - scanStarted.current;
      if (elapsed < 1400) await new Promise((r) => setTimeout(r, 1400 - elapsed));
      setFound(all);
      setSelected(new Set(all.map((c) => c.path)));
      setStep('results');
    } catch (err) {
      show(errorMessage(err), 'danger');
      setStep('folders');
    } finally {
      off();
    }
  };

  const importSelected = async () => {
    const chosen = found.filter((c) => selected.has(c.path)).map((c) => c.path);
    const rejected = found.filter((c) => !selected.has(c.path)).map((c) => c.path);
    await api.importProjects(chosen, rejected);
    setStep('mcp');
  };

  return (
    <div className="onboarding">
      <div className="onboarding__drag" />
      <div className="onboarding__steps" aria-label="Steps">
        {(['folders', 'results', 'mcp'] as const).map((s, i) => (
          <span
            key={s}
            className={`onboarding__step ${
              step === s || (s === 'results' && step === 'scanning') ? 'onboarding__step--on' : ''
            }`}
          >
            {i + 1}
          </span>
        ))}
      </div>

      {step === 'folders' && (
        <div className="onboarding__panel fade-in">
          <h1 className="onboarding__title">All your projects in one window</h1>
          <p className="onboarding__lead">
            Show where your projects live. The app finds them on its own: stack, git, last activity. Nothing to type
            in.
          </p>
          <div className="folder-list">
            {folders.map((f) => (
              <div key={f} className="folder-item">
                <Folder size={16} />
                <span className="folder-item__path">{f}</span>
                <IconButton label="Remove" size="sm" onClick={() => setFolders((list) => list.filter((x) => x !== f))}>
                  <X size={14} />
                </IconButton>
              </div>
            ))}
            <button className="folder-add" onClick={() => void addFolders()}>
              <FolderPlus size={16} /> {folders.length ? 'Add another folder' : 'Choose a projects folder'}
            </button>
          </div>
          <div className="onboarding__actions">
            <Button variant="ghost" onClick={() => setStep('mcp')}>
              Skip
            </Button>
            <Button variant="primary" size="lg" icon={<FolderSearch size={16} />} disabled={!folders.length} onClick={() => void scan()}>
              Find projects
            </Button>
          </div>
        </div>
      )}

      {step === 'scanning' && (
        <div className="onboarding__panel fade-in">
          <div className="radar" aria-hidden>
            <span className="radar__ring" />
            <span className="radar__ring radar__ring--2" />
            <span className="radar__ring radar__ring--3" />
            <FolderSearch size={26} className="radar__icon" />
          </div>
          <h1 className="onboarding__title onboarding__title--center">
            {found.length ? `Found ${found.length} ${plural(found.length, 'project', 'projects')}` : 'Looking for projects…'}
          </h1>
          <p className="scan-path mono">{currentDir ? shortPath(currentDir, 70) : ' '}</p>
          <div className="scan-found">
            {found.slice(-6).map((c) => (
              <div key={c.path} className="scan-found__item">
                <span>{c.name}</span>
                <StackChips stack={c.stack} max={1} />
              </div>
            ))}
          </div>
          <div className="onboarding__actions onboarding__actions--center">
            <Button variant="ghost" onClick={() => void api.cancelScan()}>
              Stop
            </Button>
          </div>
        </div>
      )}

      {step === 'results' && (
        <Results
          found={found}
          selected={selected}
          setSelected={setSelected}
          onBack={() => setStep('folders')}
          onImport={() => void importSelected()}
          onSkip={() => setStep('mcp')}
        />
      )}

      {step === 'mcp' && (
        <div className="onboarding__panel fade-in">
          <h1 className="onboarding__title">Connect Claude</h1>
          <p className="onboarding__lead">
            One click, and Claude knows about your projects everything you do: where things live, which service does what,
            what was decided and what to do next.
          </p>
          <McpConnect />
          <label className="consent">
            <Switch checked={crashReports} onChange={setCrashReports} label="Crash reports" />
            <span>
              Offer to send a report if the app crashes. No personal data: the home folder path is stripped out, and
              you send it yourself.
            </span>
          </label>
          <div className="onboarding__actions">
            <Button variant="primary" size="lg" icon={<ArrowRight size={16} />} onClick={() => onDone(crashReports)}>
              Go to projects
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Results({
  found,
  selected,
  setSelected,
  onBack,
  onImport,
  onSkip,
}: {
  found: ScanCandidate[];
  selected: Set<string>;
  setSelected: (s: Set<string>) => void;
  onBack: () => void;
  onImport: () => void;
  onSkip: () => void;
}) {
  const sorted = useMemo(() => [...found].sort((a, b) => a.name.localeCompare(b.name)), [found]);
  const toggle = (p: string) => {
    const next = new Set(selected);
    if (next.has(p)) next.delete(p);
    else next.add(p);
    setSelected(next);
  };

  if (!found.length) {
    return (
      <div className="onboarding__panel fade-in">
        <EmptyState
          icon={<FolderSearch size={28} />}
          title="No projects found"
          actions={
            <>
              <Button variant="primary" onClick={onBack}>
                Choose other folders
              </Button>
              <Button icon={<Lightbulb size={15} />} onClick={onSkip}>
                Continue without them
              </Button>
            </>
          }
        >
          A project is a folder with git, package.json, pubspec.yaml, a Unity project and so on, at most four levels deep.
        </EmptyState>
      </div>
    );
  }

  const all = selected.size === found.length;
  return (
    <div className="onboarding__panel onboarding__panel--wide fade-in">
      <h1 className="onboarding__title">
        Found {found.length} {plural(found.length, 'project', 'projects')}
      </h1>
      <p className="onboarding__lead">Uncheck what you don’t need. The rest goes into the list; new folders get picked up automatically later.</p>
      <div className="results">
        <div className="results__head">
          <Checkbox checked={all} onChange={() => setSelected(all ? new Set() : new Set(found.map((c) => c.path)))} label="Select all" />
          <span>{all ? 'All selected' : `${selected.size} selected`}</span>
        </div>
        <div className="results__list">
          {sorted.map((c, i) => (
            <div
              key={c.path}
              className={`result ${selected.has(c.path) ? '' : 'result--off'}`}
              style={{ animationDelay: `${Math.min(i, 20) * 22}ms` }}
              onClick={() => toggle(c.path)}
            >
              <Checkbox checked={selected.has(c.path)} onChange={() => toggle(c.path)} label={c.name} />
              <div className="result__main">
                <div className="result__name">{c.name}</div>
                <div className="result__path mono">{shortPath(c.path, 60)}</div>
              </div>
              <StackChips stack={c.stack} max={2} />
            </div>
          ))}
        </div>
      </div>
      <div className="onboarding__actions">
        <Button variant="ghost" onClick={onBack}>
          Back
        </Button>
        <Button variant="primary" size="lg" disabled={!selected.size} onClick={onImport}>
          Add {selected.size} {plural(selected.size, 'project', 'projects')}
        </Button>
      </div>
    </div>
  );
}
