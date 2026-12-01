# Projectory

For people with 10+ projects who work with Claude. One window that shows all your projects, and Claude knows right away
where everything lives and which service does what.

- **Finds projects on its own.** Point it at your folders and it finds the projects, their icon, stack and libraries,
  git and last activity. Every launch picks up new ones. View them as folders or a list, grouped the same way as your
  folders on disk, and filter by status and technology.
- **Project card.** Links to production and staging, local tools (your editor, Unity and dev server are found for you),
  services (design, database, tracker…) with MCP IDs, rich text notes, uncommitted files and commits of any branch.
- **Open in…** Open a project in VS Code, VSCodium, Cursor, Windsurf, Unity or your own command.
- **Claude knows what you know.** A local read-only MCP server: `list_projects`, `get_project`, `search`.
  Connects to Claude Code or Claude Desktop in one click. You choose which notes Claude can read.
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
