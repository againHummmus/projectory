import { ChevronDown, Monitor, Terminal, type IconComponent } from '../ui/icons';
import { useCallback, useEffect, useState } from 'react';
import type { McpConnectionState, McpStatus, McpTarget } from '../../../shared/types';
import { api } from '../lib/bridge';
import { useToast } from '../ui/overlay';
import { Button, CopyButton, Dot, Spinner } from '../ui/primitives';
import type { Tone } from '../../../shared/technologies';

const TARGETS: { id: McpTarget; title: string; text: string; Icon: IconComponent }[] = [
  { id: 'code', title: 'Claude Code', text: 'In every session, in any repository', Icon: Terminal },
  { id: 'desktop', title: 'Claude Desktop', text: 'In the Claude desktop app', Icon: Monitor },
];

const STATE_TONE: Record<McpConnectionState, Tone> = {
  connected: 'green',
  outdated: 'orange',
  'not-connected': 'gray',
  'not-installed': 'gray',
};

const STATE_LABEL: Record<McpConnectionState, string> = {
  connected: 'Connected',
  outdated: 'Needs update',
  'not-connected': 'Not connected',
  'not-installed': 'Not installed',
};

export function McpConnect() {
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [busy, setBusy] = useState<McpTarget | null>(null);
  const [showManual, setShowManual] = useState(false);
  const { show } = useToast();

  const refresh = useCallback(async () => setStatus(await api.getMcpStatus()), []);
  useEffect(() => {
    let alive = true;
    void api.getMcpStatus().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, []);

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
    <div className="mcp">
      {TARGETS.map(({ id, title, text, Icon }) => {
        const state = status[id];
        const missing = state === 'not-installed' && id === 'desktop';
        return (
          <div key={id} className="inset-row inset-row--tall">
            <Icon size={14} />
            <div className="inset-row__main">
              <div className="inset-row__title">{title}</div>
              <div className="inset-row__sub">
                {state === 'outdated'
                  ? 'The app was moved or renamed, its entry in the config is out of date'
                  : state === 'connected'
                    ? 'Claude can see your projects'
                    : missing
                      ? 'Claude Desktop was not found on this computer'
                      : text}
              </div>
            </div>
            <span className={`state-badge tone--${STATE_TONE[state]}`}>
              <Dot tone={STATE_TONE[state]} />
              {STATE_LABEL[state]}
            </span>
            {!missing && (
              <Button
                variant={state === 'connected' ? 'secondary' : 'primary'}
                loading={busy === id}
                onClick={() => void connect(id)}
              >
                {state === 'connected' ? 'Reconnect' : state === 'outdated' ? 'Update' : 'Connect'}
              </Button>
            )}
          </div>
        );
      })}

      <button className="mcp__manual-toggle" aria-expanded={showManual} onClick={() => setShowManual((s) => !s)}>
        {showManual ? 'Hide manual setup' : 'Other client or manual setup'}
        <ChevronDown size={14} />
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
        Claude can read your project cards, except the notes and projects you hide from it. When you ask, it can add
        notes, links and tools, edit notes and rename a project. It never stores keys or touches project folders.
      </p>
    </div>
  );
}
