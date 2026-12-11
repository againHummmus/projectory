// The "Settings" tab of a project.
import { useState, type ReactNode } from 'react';
import type { ProjectDetail } from '../../../shared/types';
import { api } from '../lib/bridge';
import { InlineText, Switch } from '../ui/primitives';
import { ProjectIcon, StatusSelect } from '../ui/project';
import type { Runner } from './ProjectCard';

export function SettingsPanel({
  project: p,
  run,
  onDelete,
}: {
  project: ProjectDetail;
  run: Runner;
  onDelete: () => void;
}) {
  const update = (patch: Parameters<typeof api.updateProject>[1]) => run(() => api.updateProject(p.id, patch));
  // Moves at once; the reloaded card brings the same value.
  const [mcpVisible, setMcpVisible] = useState(p.record.mcpVisible);
  const setMcp = (v: boolean) => {
    setMcpVisible(v);
    void update({ mcpVisible: v }).then((ok) => ok || setMcpVisible(!v));
  };
  const visibleNotes = p.notes.filter((n) => n.visible !== false).length;

  return (
    <div className="settings-panel">
      <SettingsCard title="Project">
        <Row label="Name" hint="Shown in the project list and to Claude">
          <InlineText
            className="settings-row__inline"
            value={p.record.name ?? ''}
            fallback={p.name}
            placeholder="Name"
            ariaLabel="Name"
            onSave={(v) => void update({ name: v || null })}
          />
        </Row>
        <Row
          label="Icon"
          hint={p.customIconAt ? 'Your own image' : 'Found in the project folder. Choose your own image'}
        >
          <div className="icon-setting">
            {p.customIconAt && (
              <button
                type="button"
                className="text-button text-button--gray"
                onClick={() => void run(() => api.resetProjectIcon(p.id))}
              >
                Reset
              </button>
            )}
            <button
              type="button"
              className="icon-change"
              aria-label="Change icon"
              onClick={() => void run(() => api.chooseProjectIcon(p.id))}
            >
              <ProjectIcon project={p} size="md" />
              <span className="icon-change__label" aria-hidden>
                Change
              </span>
            </button>
          </div>
        </Row>
        <Row label="Status" hint="Decides which blocks the project page shows first">
          <StatusSelect status={p.status} onChange={(status) => void update({ status })} />
        </Row>
      </SettingsCard>

      <SettingsCard title="Claude">
        <Row
          label="MCP access"
          hint={
            mcpVisible
              ? 'Claude Code and Claude Desktop can read this project'
              : 'Claude does not see this project: not in the list, not in search'
          }
        >
          <Switch checked={mcpVisible} onChange={setMcp} label="MCP access" />
        </Row>
        <Row label="Visible notes" hint="Private notes are never sent to Claude">
          {!mcpVisible
            ? 'None, the project is hidden'
            : p.notes.length
              ? `${visibleNotes} of ${p.notes.length}`
              : 'No notes yet'}
        </Row>
      </SettingsCard>

      <SettingsCard title="Danger zone">
        <Row label="Remove from Projectory" hint="Files on disk are not touched" danger>
          <button type="button" className="text-button text-button--danger" onClick={onDelete}>
            Remove
          </button>
        </Row>
      </SettingsCard>
    </div>
  );
}

function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h2 className="section__title">{title}</h2>
      <div className="settings-block">{children}</div>
    </section>
  );
}

function Row({
  label,
  hint,
  danger,
  children,
}: {
  label: string;
  hint?: string;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="settings-row">
      <div className="settings-row__text">
        <div className={`settings-row__label ${danger ? 'settings-row__label--danger' : ''}`}>{label}</div>
        {hint && <div className="settings-row__hint">{hint}</div>}
      </div>
      <div className="settings-row__value">{children}</div>
    </div>
  );
}
