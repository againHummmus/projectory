import { CheckCircle2, Circle, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { McpConnectionState, McpStatus, McpTarget } from '../../../shared/types';
import { api } from '../lib/bridge';
import { useToast } from '../ui/overlay';
import { Button, CopyButton, Spinner } from '../ui/primitives';

const TARGETS: { id: McpTarget; title: string; text: string }[] = [
  { id: 'code', title: 'Claude Code', text: 'In every session, in any repository' },
  { id: 'desktop', title: 'Claude Desktop', text: 'In the Claude desktop app' },
];

const STATE_LABEL: Record<McpConnectionState, string> = {
  connected: 'Connected',
  outdated: 'Needs update',
  'not-connected': 'Not connected',
  'not-installed': 'Not installed',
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
    if (res.ok) show(res.message ?? 'Connected');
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
                  ? 'The app has moved, the path in the config is out of date'
                  : state === 'connected'
                    ? 'Claude sees your projects'
                    : state === 'not-installed' && t.id === 'desktop'
                      ? 'The Claude Desktop app was not found on this computer'
                      : t.text}
              </div>
            </div>
            <span className={`mcp-target__state mcp-target__state--${state}`}>{STATE_LABEL[state]}</span>
            {state === 'not-installed' && t.id === 'desktop' ? null : state === 'connected' ? (
              <Button size="sm" variant="ghost" icon={<RefreshCw size={13} />} loading={busy === t.id} onClick={() => void connect(t.id)}>
                Reconnect
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                loading={busy === t.id}
                onClick={() => void connect(t.id)}
              >
                {state === 'outdated' ? 'Update' : 'Connect'}
              </Button>
            )}
          </div>
        );
      })}

      <button className="mcp__manual-toggle" onClick={() => setShowManual((s) => !s)}>
        {showManual ? 'Hide manual setup' : 'Another client or manual setup'}
      </button>
      {showManual && (
        <div className="mcp__manual">
          <div className="code-block">
            <div className="code-block__head">
              Claude Code, in a terminal
              <CopyButton value={status.codeCommand} label="Copy command" />
            </div>
            <pre>{status.codeCommand}</pre>
          </div>
          <div className="code-block">
            <div className="code-block__head">
              JSON for any MCP client
              <CopyButton value={status.snippet} label="Copy JSON" />
            </div>
            <pre>{status.snippet}</pre>
          </div>
        </div>
      )}
      <p className="mcp__note">
        Read-only. Claude sees your project cards and cannot change anything in them. The app holds no secrets, and your data
        never leaves your computer.
      </p>
    </div>
  );
}
