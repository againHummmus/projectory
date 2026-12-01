# Project Organizer

For people with 10+ projects who work with Claude. One window that shows all your projects, and Claude knows right away
where everything lives and which service does what.

- **Finds projects on its own.** Point it at your folders and it finds the projects, their stack and libraries, git and
  last activity. Every launch picks up new ones. The list is grouped the same way as your folders on disk.
- **Project card.** Next step, uncommitted files, prod link with a site preview, services (design, database, tracker…)
  with icons and MCP IDs, a decision log, and an "Open in VS Code" button.
- **Claude knows what you know.** A local read-only MCP server: `list_projects`, `get_project`, `search`.
  Connects to Claude Code or Claude Desktop in one click.
- **No secrets, no cloud.** Keys are never stored, data never leaves your computer, project folders are never modified.

Ctrl+K: jump to any project, Ctrl+O: open in editor, Ctrl+N: new idea.

## Development

```
npm install
npm run dev
npm test
npm run dist   # Windows installer into release/
```

Architecture and rules for working on the code are in [CLAUDE.md](CLAUDE.md).
