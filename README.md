# Projectory

**A free desktop project manager for developers with a local MCP server for Claude.**
All your dev projects in one window, and Claude Code and Claude Desktop know them too.

[Website](https://projectory.website/) · [Download from Microsoft Store](https://apps.microsoft.com/detail/9PKV8TM804N4) · [Docs](https://projectory.website/docs/) · [Guides](https://projectory.website/guides/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/list-dark.png">
  <img alt="Projectory main window: project folders grouped by folder on disk, each with its stack and last activity" src="docs/list-light.png">
</picture>

## Why

Ten projects in, and you lose track of where things live: the prod link is in a bookmark, the database ID in a chat,
the design file in Slack. And every new Claude session starts from zero. Projectory keeps one card per project,
for you and for Claude.

## Features

- **Finds projects on its own.** Point it at your folders and it finds the projects, their icon, stack and libraries,
  git and last activity. Every launch picks up new ones. View them as folders or a list, grouped the same way as your
  folders on disk, and filter by status and technology.
- **One card per project.** Links to production and staging, rich text notes, local tools (your editor and Unity are
  found for you), services (design, database, tracker…) with MCP IDs, and the project's CLAUDE.md / AGENTS.md.

  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/card-dark.png">
    <img alt="A project card: links, notes with CLAUDE.md and AGENTS.md, services with MCP IDs and local tools" src="docs/card-light.png">
  </picture>

- **Git at a glance, read-only.** Uncommitted files with line counts, unpushed commits and the commits of any branch.
- **Open in…** Open a project in VS Code, VSCodium, Cursor, Windsurf or Unity.
- **Claude knows what you know.** A local MCP server: `list_projects`, `get_project`, `search` to read, and
  `add_note`, `update_note`, `add_link`, `add_tool`, `update_project` to write down what you ask it to. It never
  deletes anything. Connects to Claude Code or Claude Desktop in one click. You choose which notes and projects Claude
  can see.

  ![Claude asks Projectory for a project's folder and Supabase ID, then queries the database](docs/claude.png)

- **Keyboard first.** `Ctrl+K` jump to any project, `Ctrl+O` open in editor, `Ctrl+N` new idea.

Stack detection covers 100+ technologies: JavaScript and TypeScript frameworks with notable libraries, React Native,
Flutter, Unity, Godot, Laravel, Rust and more. See [Stack detection](https://projectory.website/docs/stack-detection/).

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
