// The "Settings" tab of a project. Members, sync, sharing, the own icon and MCP access are placeholders from
// lib/cloud-mock.ts: they show the design, their logic is not written yet.
import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ProjectDetail } from '../../../shared/types';
import { api } from '../lib/bridge';
import { MOCK_MCP_ACCESS, MOCK_MEMBERS, MOCK_SYNC, NOT_READY, ROLE_LABELS, type Member } from '../lib/cloud-mock';
import { useToast } from '../ui/overlay';
import { InlineText } from '../ui/primitives';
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
  const { show } = useToast();
  const notReady = () => show(NOT_READY);
  const update = (patch: Parameters<typeof api.updateProject>[1]) => run(() => api.updateProject(p.id, patch));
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
        <Row label="Icon" hint="Choose your own image">
          <button type="button" className="icon-change" aria-label="Change icon" onClick={notReady}>
            <ProjectIcon project={p} size="md" />
            <span className="icon-change__label" aria-hidden>
              Change
            </span>
          </button>
        </Row>
        <Row label="Status" hint="Decides which blocks the project page shows first">
          <StatusSelect status={p.status} onChange={(status) => void update({ status })} />
        </Row>
      </SettingsCard>

      <SettingsCard title="Members">
        {MOCK_MEMBERS.map((m) => (
          <div key={m.id} className="settings-row settings-row--compact">
            <div className="settings-row__person">
              <Avatar member={m} size="lg" />
              <div>
                <div className="settings-row__label">{m.you ? `${m.name} (you)` : m.name}</div>
                <div className="settings-row__hint">{m.email}</div>
              </div>
            </div>
            <div className="settings-row__value">
              {m.role === 'owner' ? (
                ROLE_LABELS[m.role]
              ) : (
                <button
                  type="button"
                  className="status-select"
                  aria-label={`Role: ${ROLE_LABELS[m.role]}`}
                  onClick={notReady}
                >
                  {ROLE_LABELS[m.role]}
                  <ChevronDown size={13} />
                </button>
              )}
            </div>
          </div>
        ))}
        <div className="settings-row settings-row--compact">
          <button type="button" className="settings-row__label text-button" onClick={notReady}>
            + Invite by email
          </button>
        </div>
      </SettingsCard>

      <SettingsCard title="Sync with the team">
        {MOCK_SYNC.map((s) => (
          <Row key={s.label} label={s.label} hint={s.hint}>
            <span className={s.tone ? `tone--${s.tone} settings-row__toned` : undefined}>{s.value}</span>
          </Row>
        ))}
      </SettingsCard>

      <SettingsCard title="Claude">
        <Row label="MCP access" hint="Claude Code and Claude Desktop can read this project">
          <button type="button" className="text-button" onClick={notReady}>
            {MOCK_MCP_ACCESS ? 'On' : 'Off'}
          </button>
        </Row>
        <Row label="Visible notes" hint="Private notes are never sent to Claude">
          {p.notes.length ? `${visibleNotes} of ${p.notes.length}` : 'No notes yet'}
        </Row>
      </SettingsCard>

      <SettingsCard title="Danger zone">
        <Row label="Stop sharing" hint="Members lose access, your data stays on this computer" danger>
          <button type="button" className="text-button text-button--gray" onClick={notReady}>
            Stop
          </button>
        </Row>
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

/** A member's initials in a circle of their color. */
export function Avatar({ member: m, size = 'md' }: { member: Member; size?: 'md' | 'lg' }) {
  return (
    <span className={`avatar avatar--${size} tone--${m.tone}`} title={m.you ? `${m.name} (you)` : m.name}>
      {m.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
