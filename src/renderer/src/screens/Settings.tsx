import { Folder, FolderOpen, FolderPlus, Monitor, Moon, RefreshCw, Sun, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { EDITOR_LABELS, type AppInfo, type EditorId, type Root, type Settings as SettingsT, type ThemeSetting } from '../../../shared/types';
import { api, errorMessage, modKey } from '../lib/bridge';
import { plural } from '../lib/format';
import { useShortcuts } from '../lib/hooks';
import { useToast } from '../ui/overlay';
import { BackLink, Button, CopyButton, IconButton, Segmented, Switch } from '../ui/primitives';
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
    <div className="page page--column">
      <BackLink onClick={onBack} />
      <h1 className="page-title">Settings</h1>

      <Group title="Project folders" text="The app scans these folders for projects at every launch. Manually removed projects will not reappear.">
        {roots.map((r) => (
          <div key={r.id} className="inset-row">
            <Folder size={14} />
            <span className="inset-row__main inset-row__path">{r.path}</span>
            <IconButton label={`Remove folder ${r.path}`} size="sm" onClick={async () => setRoots(await api.removeRoot(r.id))}>
              <X size={14} />
            </IconButton>
          </div>
        ))}
        {!roots.length && <div className="inset-row inset-row--empty">No folders selected</div>}
        <div className="settings-actions">
          <Button icon={<FolderPlus size={14} />} onClick={() => void addRoots()}>
            Add folder
          </Button>
          <Button icon={<RefreshCw size={14} />} loading={scanning} disabled={!roots.length} onClick={() => void rescan()}>
            Rescan
          </Button>
        </div>
      </Group>

      <Group title="Code editor" text={`The default editor: ${modKey}+O opens a project in it.`}>
        <Segmented<EditorId>
          label="Editor"
          value={settings.editor}
          options={(Object.keys(EDITOR_LABELS) as EditorId[]).map((id) => ({ value: id, label: EDITOR_LABELS[id] }))}
          onChange={(editor) => onChange({ editor })}
        />
        {settings.editor === 'custom' && (
          <label className="field">
            <span className="field__label">Command; {'{path}'} is replaced with the project folder</span>
            <input
              className="input mono"
              value={command}
              placeholder="zed {path}"
              onChange={(e) => setCommand(e.target.value)}
              onBlur={() => command !== settings.customEditorCommand && onChange({ customEditorCommand: command })}
            />
          </label>
        )}
      </Group>

      <Group title="Claude" text="Local, read-only MCP server. Three tools: project list, project card, and search.">
        <McpConnect />
      </Group>

      <Group title="Theme">
        <Segmented<ThemeSetting>
          label="Theme"
          value={settings.theme}
          options={[
            { value: 'system', label: 'System', icon: <Monitor size={14} /> },
            { value: 'light', label: 'Light', icon: <Sun size={14} /> },
            { value: 'dark', label: 'Dark', icon: <Moon size={14} /> },
          ]}
          onChange={(theme) => onChange({ theme })}
        />
      </Group>

      <Group title="Link previews">
        <SwitchRow label="Link previews" checked={settings.linkPreviews} onChange={(v) => onChange({ linkPreviews: v })}>
          Site title and icon for services. The app requests only the linked page itself, with no third-party services. Your
          data is not sent anywhere.
        </SwitchRow>
      </Group>

      <Group title="Crash reports">
        <SwitchRow label="Crash reports" checked={!!settings.crashReports} onChange={(v) => onChange({ crashReports: v })}>
          If the app crashes, you will be offered the option to send a report at the next launch. No personal data; you choose
          whether to send it.
        </SwitchRow>
      </Group>

      {info && (
        <Group title="About">
          <div className="about-row">
            <span>Version</span>
            <span className="mono">{info.version}</span>
          </div>
          <div className="about-row">
            <span>Database</span>
            <span className="about-row__value">
              <span className="mono about-row__path" title={info.dbPath}>
                {info.dbPath}
              </span>
              <CopyButton value={info.dbPath} label="Copy path" />
              <IconButton label="Open data folder" size="sm" onClick={() => void api.openDataFolder()}>
                <FolderOpen size={14} />
              </IconButton>
            </span>
          </div>
        </Group>
      )}
    </div>
  );
}

function Group({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section className="settings-group">
      <div>
        <h2 className="section__title">{title}</h2>
        {text && <p className="settings-group__text">{text}</p>}
      </div>
      <div className="settings-card">{children}</div>
    </section>
  );
}

function SwitchRow({
  label,
  checked,
  onChange,
  children,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className="switch-row">
      <p>{children}</p>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}
