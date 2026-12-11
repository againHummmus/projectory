# Projectory

**A free desktop project manager for developers with a local MCP server for Claude.**
All your dev projects in one window, and Claude Code and Claude Desktop know them too.

[Website](https://projectory.website/) · [Download from Microsoft Store](https://apps.microsoft.com/detail/9PKV8TM804N4) · [Docs](https://projectory.website/docs/) · [Guides](https://projectory.website/guides/)

<!-- Add a screenshot or a short GIF of the main window here, e.g. ![Projectory main window](docs/screenshot.png) -->

## Why

Ten projects in, and you lose track of where things live: the prod link is in a bookmark, the database ID in a chat,
the design file in Slack. And every new Claude session starts from zero. Projectory keeps one card per project,
for you and for Claude.

## Features

- **Finds projects on its own.** Point it at your folders and it finds the projects, their stack and libraries,
  git and last activity. Every launch picks up new ones. The list is grouped the same way as your folders on disk.
- **One card per project.** Next step, uncommitted files, prod link with a site preview, services (design,
  database, tracker…) with icons and MCP IDs, a decision log, and an "Open in VS Code" button.
- **Git at a glance, read-only.** Uncommitted changes, unpushed commits and recent commits for every project.
- **Claude knows what you know.** A local read-only MCP server with three tools: `list_projects`, `get_project`,
  `search`. Connects to Claude Code or Claude Desktop in one click. Hidden notes stay hidden from Claude.
- **Keyboard first.** `Ctrl+K` jump to any project, `Ctrl+O` open in editor, `Ctrl+N` new idea.

Stack detection currently covers Node.js / JavaScript and TypeScript (with notable libraries), React Native,
Flutter and Unity.

## Privacy

No account and no cloud. Data never leaves your computer, project folders are never modified, and keys or
passwords are never stored. The only outgoing requests are link previews for URLs you type, and you can turn
them off in Settings.

## Install

Projectory runs on Windows. Get it free from the
[Microsoft Store](https://apps.microsoft.com/detail/9PKV8TM804N4). Git is needed for commit history;
Claude is optional. Setup takes about a minute: choose your projects folder, keep the projects you want,
connect Claude. Step-by-step: [Installation](https://projectory.website/docs/installation/) and
[Connecting Claude](https://projectory.website/docs/claude/).

## Development

```
npm install
npm run dev
npm test
npm run dist   # Windows installer into release/
```

Architecture and rules for working on the code are in [CLAUDE.md](CLAUDE.md).

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/againHummmus/projectory/issues).
Answers to common problems are in the [FAQ](https://projectory.website/docs/faq/).

## License

MIT. Made by [Yana Pridannikova](https://yana-pridannikova.site).
