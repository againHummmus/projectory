# Project Organizer

Desktop app (Electron + React + TypeScript) that shows all of the user's projects in one window and exposes them
to Claude through a local read-only MCP server. UI is in Russian.

**Scope rule:** v1 = five things (project list, project card, services, decision log, read-only MCP). Do not add
features outside this list (tasks, time tracking, cloud, MCP write, design tokens editor, people, domains…) unless the
user explicitly asks — every new feature must answer a real pain after two weeks of use.

## Commands

```
npm run dev        # builds MCP server, then electron-vite dev with HMR
npm run build      # electron-vite build + MCP bundle (out/)
npm test           # vitest: detectors, store, reader, search, MCP (incl. stdio e2e if out/ is built)
npm run typecheck
npm run dist       # Windows NSIS installer into release/
```

Windows gotcha: run vitest from PowerShell or a shell whose cwd starts with uppercase `C:\`. A lowercase `c:`
cwd loads vitest twice and every suite fails with "Vitest failed to find the current suite".

## Architecture

```
src/shared/   types + Api contract + secrets detector + text helpers. No Node imports (used by renderer).
src/core/     pure Node, no Electron. The single data layer used by BOTH main and MCP.
  db.ts         node:sqlite (built into Node 22+/Electron 45 — no native modules), migrations by user_version
  store.ts      the only module with SQL
  reader.ts     read model: store + live disk/git data → ProjectSummary / ProjectDetail, resolve(), search()
  scanner.ts    finds project folders under roots
  detectors/    stack detection, ONE FILE = ONE STACK
  identity.ts   name/description from package.json / pubspec / Unity / README
  git.ts        git CLI wrapper + parsers
  activity.ts   last activity (git + mtimes)
src/main/     Electron main: window, IPC (api.ts implements Api), editor launch, MCP connect, crash logs
src/preload/  exposes window.bridge = { api, on, platform } — methods listed in API_METHODS
src/mcp/      MCP server (3 tools). Bundled standalone to out/mcp/server.cjs by vite.mcp.config.mts
src/renderer/ React UI. styles/tokens.css = design tokens; ui/ = components; screens/ = screens
test/         vitest; test/fixtures = sample project per stack
```

Rules:
- **Computable data is never stored.** Stack, git, last activity, auto name/description are read from disk live.
  SQLite stores only manual fields. Every table has a UUID `id` and `updated_at` (future cloud sync).
- **Claude sees what the user sees.** UI (via main) and MCP both read through `ProjectReader`. Never build a second
  read path for MCP.
- **MCP is read-only.** It opens SQLite with `readOnly: true`, per call. Three tools only: `list_projects`,
  `get_project`, `search`. Tool descriptions are UX — change them with care and keep `test/mcp.test.ts` green.
- **No secrets.** Never add fields for keys/tokens/passwords. `shared/secrets.ts` warns when something key-like is typed.
- **The app never modifies project folders.** Only reads them. Writes go to its own DB and (on explicit click) to
  Claude's MCP config.
- **Network:** the only outgoing requests are link previews (`main/link-preview.ts`): a GET of the URL the user typed
  plus its icon / og:image. No third-party unfurl or favicon services. Off switch in Settings (`linkPreviews`).
  Previews are a cache (`link-previews.json` next to the DB), never SQLite.
- **Links:** a project has only `prodUrl`. Design, database, tracker, hosting… are services (name, url, MCP id, purpose).
- **List grouping:** `folderGroup` = folder under the scan root (`core/paths.ts`), computed live, never stored.
- **Mac-ready:** paths via `path.join`, no Windows-only APIs; platform branches only in `core/paths.ts`,
  `main/mcp-connect.ts`, `main/editor.ts`, `main/index.ts` (window chrome).
- Renderer talks to main only through `window.bridge.api` (typed by `Api`). Adding a method: add to `Api`,
  `API_METHODS`, and `createApi` in main.
- UI uses only CSS variables from `tokens.css`; every screen state is designed (empty, scanning, missing folder,
  no git, no folder, MCP not connected).

## How MCP is launched

Claude runs the app's own executable in Node mode: `command = <app exe>`, `args = [<…>/out/mcp/server.cjs]`,
`env = { ELECTRON_RUN_AS_NODE: "1", PROJECT_ORGANIZER_DB: <db path> }`. In the packaged app the script lives in
`resources/app.asar.unpacked/out/mcp/`. The DB is `%APPDATA%\Project Organizer\projects.db`
(`~/Library/Application Support/Project Organizer/` on macOS). stdout of the MCP process belongs to the protocol:
never `console.log` there.

"Connect" in the app (`main/mcp-connect.ts`):
- Claude Desktop on Windows has three config locations, checked in order: `%LOCALAPPDATA%\Claude-Data\claude_<id>\`
  (current MSIX builds), `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude\` (older MSIX), `%APPDATA%\Claude\`.
- Claude Code: the `claude` CLI is searched in PATH, `~/.local/bin`, npm global and the binary bundled with the
  VS Code / Cursor extension (the app is started from the Start menu, so PATH often lacks it). Without a CLI we merge
  the entry into `mcpServers` of `~/.claude.json` (user scope), with a `.bak` backup.

## Adding a stack detector

1. `src/core/detectors/<stack>.ts` exporting a `StackDetector` (use `supersedes` to hide a more generic result).
2. Register it in `DETECTORS` in `detectors/index.ts`.
3. Add `test/fixtures/<sample>/` and a case in `test/detectors.test.ts`.

Libraries (Tailwind, UI kits, ORMs, state…) are not stacks: add them to `detectors/js-libraries.ts` (JS/TS) or the
`NOTABLE` list of the stack's detector. Only things you'd name when describing the project in one sentence — no
lint/test/format tooling or small utilities. Order in the list = display order.
