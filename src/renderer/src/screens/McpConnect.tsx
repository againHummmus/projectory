import { CheckCircle2, Circle, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { McpConnectionState, McpStatus, McpTarget } from '../../../shared/types';
import { api } from '../lib/bridge';
import { useToast } from '../ui/overlay';
import { Button, CopyButton, Spinner } from '../ui/primitives';

const TARGETS: { id: McpTarget; title: string; text: string }[] = [
  { id: 'code', title: 'Claude Code', text: 'Во всех сессиях, в любом репозитории' },
  { id: 'desktop', title: 'Claude Desktop', text: 'В приложении Claude для компьютера' },
];

const STATE_LABEL: Record<McpConnectionState, string> = {
  connected: 'Подключено',
  outdated: 'Нужно обновить',
  'not-connected': 'Не подключено',
  'not-installed': 'Не установлен',
};

export function McpConnect({ compact }: { compact?: boolean }) {
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [busy, setBusy] = useState<McpTarget | null>(null);
  const [showManual, setShowManual] = useState(false);
  const { show } = useToast();

  const refresh = useCallback(async () => setStatus(await api.getMcpStatus()), []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!status) return <Spinner />;

  const connect = async (t: McpTarget) => {
    setBusy(t);
    const res = await api.connectMcp(t);
    setBusy(null);
    if (res.ok) show(res.message ?? 'Подключено');
    else {
      show(res.error, 'danger');
      setShowManual(true);
    }
    await refresh();
  };

  return (
    <div className={`mcp ${compact ? 'mcp--compact' : ''}`}>
      {TARGETS.map((t) => {
        const state = status[t.id];
        return (
          <div key={t.id} className={`mcp-target mcp-target--${state}`}>
            <span className="mcp-target__icon">
              {state === 'connected' ? (
                <CheckCircle2 size={18} />
              ) : state === 'outdated' ? (
                <TriangleAlert size={18} />
              ) : (
                <Circle size={18} />
              )}
            </span>
            <div className="mcp-target__text">
              <div className="mcp-target__title">{t.title}</div>
              <div className="mcp-target__sub">
                {state === 'outdated'
                  ? 'Приложение переехало, путь в конфиге устарел'
                  : state === 'connected'
                    ? 'Claude видит ваши проекты'
                    : state === 'not-installed' && t.id === 'desktop'
                      ? 'Приложение Claude Desktop не найдено на этом компьютере'
                      : t.text}
              </div>
            </div>
            <span className={`mcp-target__state mcp-target__state--${state}`}>{STATE_LABEL[state]}</span>
            {state === 'not-installed' && t.id === 'desktop' ? null : state === 'connected' ? (
              <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} loading={busy === t.id} onClick={() => void connect(t.id)}>
                Переподключить
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                loading={busy === t.id}
                onClick={() => void connect(t.id)}
              >
                {state === 'outdated' ? 'Обновить' : 'Подключить'}
              </Button>
            )}
          </div>
        );
      })}

      <button className="mcp__manual-toggle" onClick={() => setShowManual((s) => !s)}>
        {showManual ? 'Скрыть ручную настройку' : 'Другой клиент или ручная настройка'}
      </button>
      {showManual && (
        <div className="mcp__manual">
          <div className="code-block">
            <div className="code-block__head">
              Claude Code, в терминале
              <CopyButton value={status.codeCommand} label="Скопировать команду" />
            </div>
            <pre>{status.codeCommand}</pre>
          </div>
          <div className="code-block">
            <div className="code-block__head">
              JSON для любого MCP-клиента
              <CopyButton value={status.snippet} label="Скопировать JSON" />
            </div>
            <pre>{status.snippet}</pre>
          </div>
        </div>
      )}
      <p className="mcp__note">
        Только чтение. Claude видит карточки проектов и ничего не может в них изменить. Секретов в приложении нет, данные не
        покидают компьютер.
      </p>
    </div>
  );
}
