import { ArrowLeft, Folder, FolderOpen, FolderPlus, RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EDITOR_LABELS, type AppInfo, type EditorId, type Root, type Settings as SettingsT, type ThemeSetting } from '../../../shared/types';
import { api, errorMessage } from '../lib/bridge';
import { plural } from '../lib/format';
import { useShortcuts } from '../lib/hooks';
import { useToast } from '../ui/overlay';
import { Button, CopyButton, IconButton, Kbd, Segmented, Switch } from '../ui/primitives';
import { McpConnect } from './McpConnect';

export function Settings({
  settings,
  onChange,
  onBack,
}: {
  settings: SettingsT;
  onChange: (patch: Partial<SettingsT>) => void;
  onBack: () => void;
}) {
  const [roots, setRoots] = useState<Root[]>([]);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [scanning, setScanning] = useState(false);
  const [command, setCommand] = useState(settings.customEditorCommand);
  const { show } = useToast();

  useEffect(() => {
    void api.listRoots().then(setRoots);
    void api.getAppInfo().then(setInfo);
  }, []);

  useShortcuts([{ key: 'escape', handler: onBack }]);

  const addRoots = async () => {
    const picked = await api.pickFolders();
    if (!picked.length) return;
    setRoots(await api.addRoots(picked));
    await rescan();
  };

  const rescan = async () => {
    setScanning(true);
    try {
      const added = await api.rescanRoots();
      show(added ? `Added ${added} ${plural(added, 'new project', 'new projects')}` : 'No new projects');
    } catch (err) {
      show(errorMessage(err), 'danger');
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="page page--card">
      <div className="card-top">
        <button className="back" onClick={onBack}>
          <ArrowLeft size={15} /> Projects <Kbd subtle>Esc</Kbd>
        </button>
      </div>
      <h1 className="page-title">Settings</h1>

      <section className="settings-group">
        <div className="settings-group__head">
          <h2>Project folders</h2>
          <p>The app looks for projects in these folders on every launch. Projects you deleted by hand don’t come back.</p>
        </div>
        <div className="folder-list">
          {roots.map((r) => (
            <div key={r.id} className="folder-item">
              <Folder size={16} />
              <span className="folder-item__path">{r.path}</span>
              <IconButton label="Remove folder" size="sm" onClick={async () => setRoots(await api.removeRoot(r.id))}>
                <X size={14} />
              </IconButton>
            </div>
          ))}
          {!roots.length && <div className="folder-item folder-item--empty">No folders selected</div>}
        </div>
        <div className="settings-row__actions">
          <Button icon={<FolderPlus size={15} />} onClick={() => void addRoots()}>
            Add folder
          </Button>
          <Button variant="ghost" icon={<RefreshCw size={14} />} loading={scanning} disabled={!roots.length} onClick={() => void rescan()}>
            Rescan
          </Button>
        </div>
      </section>

      <section className="settings-group">
        <div className="settings-group__head">
          <h2>Code editor</h2>
          <p>Where the button and Ctrl+O open a project.</p>
        </div>
        <Segmented<EditorId>
          label="Editor"
          value={settings.editor}
          options={(Object.keys(EDITOR_LABELS) as EditorId[]).map((id) => ({ value: id, label: EDITOR_LABELS[id] }))}
          onChange={(editor) => onChange({ editor })}
        />
        {settings.editor === 'custom' && (
          <label className="field field--inline">
            <span className="field__label">Command; {'{path}'} is replaced with the project folder</span>
            <input
              className="input mono"
              value={command}
              placeholder='zed {path}'
              onChange={(e) => setCommand(e.target.value)}
              onBlur={() => command !== settings.customEditorCommand && onChange({ customEditorCommand: command })}
            />
          </label>
        )}
      </section>

      <section className="settings-group">
        <div className="settings-group__head">
          <h2>Claude</h2>
          <p>Local read-only MCP server. Three tools: project list, project card, search.</p>
        </div>
        <McpConnect compact />
      </section>

      <section className="settings-group">
        <div className="settings-group__head">
          <h2>Theme</h2>
        </div>
        <Segmented<ThemeSetting>
          label="Theme"
          value={settings.theme}
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          onChange={(theme) => onChange({ theme })}
        />
      </section>

      <section className="settings-group">
        <div className="settings-group__head settings-group__head--row">
          <div>
            <h2>Link previews</h2>
            <p>
              Site title, icon and image for services and the prod link. The app requests only the linked page itself, with no
              third-party services. Your data is not sent anywhere.
            </p>
          </div>
          <Switch checked={settings.linkPreviews} onChange={(v) => onChange({ linkPreviews: v })} label="Link previews" />
        </div>
      </section>

      <section className="settings-group">
        <div className="settings-group__head settings-group__head--row">
          <div>
            <h2>Crash reports</h2>
            <p>If the app crashes, it offers to send a report on the next launch. No personal data, and you send it yourself.</p>
          </div>
          <Switch checked={!!settings.crashReports} onChange={(v) => onChange({ crashReports: v })} label="Crash reports" />
        </div>
      </section>

      {info && (
        <section className="settings-group settings-group--about">
          <div className="about-row">
            <span>Version</span>
            <span className="mono">{info.version}</span>
          </div>
          <div className="about-row">
            <span>Database</span>
            <span className="mono about-row__path">{info.dbPath}</span>
            <CopyButton value={info.dbPath} label="Copy path" />
            <IconButton label="Open data folder" size="sm" onClick={() => void api.openDataFolder()}>
              <FolderOpen size={14} />
            </IconButton>
          </div>
        </section>
      )}
    </div>
  );
}
