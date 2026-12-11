// Placeholders for what the design already shows but the app cannot do yet: the cloud (members, sync, sharing),
// a project's own icon and MCP access per project. Everything that has no logic lives here, so wiring it up later
// means replacing these values and `notReady` calls.
import type { Tone } from '../../../shared/technologies';

export type MemberRole = 'owner' | 'editor' | 'viewer';

export interface Member {
  id: string;
  name: string;
  email: string;
  tone: Tone;
  role: MemberRole;
  you?: boolean;
}

export const ROLE_LABELS: Record<MemberRole, string> = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

export const MOCK_MEMBERS: Member[] = [
  { id: 'me', name: 'Alex Morgan', email: 'alex@example.com', tone: 'blue', role: 'owner', you: true },
  { id: 'ilya', name: 'Ilya', email: 'ilya@example.com', tone: 'orange', role: 'editor' },
];

export interface SyncRow {
  label: string;
  hint: string;
  value: string;
  tone?: Tone;
}

export const MOCK_SYNC: SyncRow[] = [
  {
    label: 'Notes, links, services',
    hint: 'Everyone in the project sees the same version',
    value: 'Shared',
    tone: 'green',
  },
  { label: 'Private notes', hint: 'Stay only with you and are hidden from Claude', value: 'Only you' },
  { label: 'Local tools, paths, ports', hint: 'Different on every computer, so never synced', value: 'Never synced' },
];

/** Whether Claude can read this project over MCP. Today every project is readable. */
export const MOCK_MCP_ACCESS = true;

/** What a control without logic says when it is clicked. */
export const NOT_READY = 'Coming soon';
