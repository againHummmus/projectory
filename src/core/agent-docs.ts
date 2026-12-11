// Instructions for AI agents that live in the project folder (CLAUDE.md, AGENTS.md). They are read live and shown
// next to the notes, never stored and never written: the project owns them, and they are edited in an editor.
import type { ProjectFiles } from './detectors';
import type { AgentDoc } from '../shared/types';

/** In the order they are shown. The paths Claude Code reads at the project root, then the cross-agent file. */
export const AGENT_DOC_FILES = ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md'] as const;

const MAX_BYTES = 256 * 1024;

export function readAgentDocs(files: ProjectFiles): AgentDoc[] {
  const docs: AgentDoc[] = [];
  for (const file of AGENT_DOC_FILES) {
    const text = files.text(file, MAX_BYTES)?.replace(/^﻿/, '');
    if (text?.trim()) docs.push({ file, text });
  }
  return docs;
}
