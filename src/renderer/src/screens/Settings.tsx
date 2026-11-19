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
      show(added ? `Добавлено ${added} ${plural(added, 'новый проект', 'новых проекта', 'новых проектов')}` : 'Новых проектов нет');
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
          <ArrowLeft size={15} /> Проекты <Kbd subtle>Esc</Kbd>
        </button>
      </div>
      <h1 className="page-title">Настройки</h1>

      <section className="settings-group">
        <div className="settings-group__head">
          <h2>Папки с проектами</h2>
          <p>Приложение ищет проекты в этих папках при каждом запуске. Удалённые вручную проекты не возвращаются.</p>
        </div>
        <div className="folder-list">
          {roots.map((r) => (
            <div key={r.id} className="folder-item">
              <Folder size={16} />
              <span className="folder-item__path">{r.path}</span>
              <IconButton label="Убрать папку" size="sm" onClick={async () => setRoots(await api.removeRoot(r.id))}>
                <X size={14} />
              </IconButton>
            </div>
          ))}
          {!roots.length && <div className="folder-item folder-item--empty">Папки не выбраны</div>}
        </div>
        <div className="settings-row__actions">
          <Button icon={<FolderPlus size={15} />} onClick={() => void addRoots()}>
            Добавить папку
          </Button>
          <Button variant="ghost" icon={<RefreshCw size={14} />} loading={scanning} disabled={!roots.length} onClick={() => void rescan()}>
            Пересканировать
          </Button>
        </div>
      </section>

      <section className="settings-group">
        <div className="settings-group__head">
          <h2>Редактор кода</h2>
          <p>Куда открывать проект по кнопке и по Ctrl+O.</p>
        </div>
        <Segmented<EditorId>
          label="Редактор"
          value={settings.editor}
          options={(Object.keys(EDITOR_LABELS) as EditorId[]).map((id) => ({ value: id, label: EDITOR_LABELS[id] }))}
          onChange={(editor) => onChange({ editor })}
        />
        {settings.editor === 'custom' && (
          <label className="field field--inline">
            <span className="field__label">Команда, {'{path}'} заменится на папку проекта</span>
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
          <p>Локальный MCP-сервер, только чтение. Три инструмента: список проектов, карточка, поиск.</p>
        </div>
        <McpConnect compact />
      </section>

      <section className="settings-group">
        <div className="settings-group__head">
          <h2>Тема</h2>
        </div>
        <Segmented<ThemeSetting>
          label="Тема"
          value={settings.theme}
          options={[
            { value: 'system', label: 'Как в системе' },
            { value: 'light', label: 'Светлая' },
            { value: 'dark', label: 'Тёмная' },
          ]}
          onChange={(theme) => onChange({ theme })}
        />
      </section>

      <section className="settings-group">
        <div className="settings-group__head settings-group__head--row">
          <div>
            <h2>Превью ссылок</h2>
            <p>
              Название, иконка и картинка сайта у сервисов и прода. Приложение запрашивает только саму страницу по ссылке, без
              сторонних сервисов. Ваши данные никуда не отправляются.
            </p>
          </div>
          <Switch checked={settings.linkPreviews} onChange={(v) => onChange({ linkPreviews: v })} label="Превью ссылок" />
        </div>
      </section>

      <section className="settings-group">
        <div className="settings-group__head settings-group__head--row">
          <div>
            <h2>Отчёты об ошибках</h2>
            <p>Если приложение упадёт, при следующем запуске предложим отправить отчёт. Без личных данных, отправляете вы сами.</p>
          </div>
          <Switch checked={!!settings.crashReports} onChange={(v) => onChange({ crashReports: v })} label="Отчёты об ошибках" />
        </div>
      </section>

      {info && (
        <section className="settings-group settings-group--about">
          <div className="about-row">
            <span>Версия</span>
            <span className="mono">{info.version}</span>
          </div>
          <div className="about-row">
            <span>База</span>
            <span className="mono about-row__path">{info.dbPath}</span>
            <CopyButton value={info.dbPath} label="Скопировать путь" />
            <IconButton label="Открыть папку с данными" size="sm" onClick={() => void api.openDataFolder()}>
              <FolderOpen size={14} />
            </IconButton>
          </div>
        </section>
      )}
    </div>
  );
}
