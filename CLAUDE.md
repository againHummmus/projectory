# Projectory

Desktop app (Electron + React + TypeScript) that shows all of the user's projects in one window and exposes them
to Claude through a local MCP server. UI is in English.

**Scope rule:** the product = project list, project card (links, local tools, external services, notes, commits) and
MCP (read, plus writing notes, links, tools, a project's name and visibility). Do not add features outside this list (tasks, deploys, time tracking, cloud, design tokens
editor, people, domains…) unless the user explicitly asks — every new feature must answer a real pain after two weeks
of use. The Figma activity feed also shows tasks and deploys: left out on purpose, they need third-party APIs and tokens.
The cloud and other people in a project (members, invites, sync, sharing) are in the Figma design but were dropped:
no avatars, roles or sync anywhere in the UI.

**Design:** Figma page "Redesign" (light + dark). Tokens come from its variables (Scale, theme-light, theme-dark).
Kept on purpose although the mockups do not have them: grouping by folder/status, MCP ID, link previews
in Settings and the "…" menu on the project screen. The project screen = header, then tabs (Notes, Git, Settings) on the
left and services + local tools on the right ("Project — tabs · Notes / Git / Settings").

## Commands

```
npm run dev        # builds MCP server, then electron-vite dev with HMR
npm run build      # electron-vite build + MCP bundle (out/)
npm test           # vitest: detectors, store, reader, search, MCP (incl. stdio e2e if out/ is built)
npm run typecheck
npm run lint       # oxlint (React hooks rules included); warnings fail too
npm run format     # prettier --write .   (format:check in CI)
npm run check      # typecheck + lint + format:check + tests, what CI runs (plus build)
npm run dist       # Windows NSIS installer into release/
npm run gallery    # every screen state × light/dark + axe audit → .gallery/index.html (scripts/gallery/)
```

The gallery runs the renderer in Edge/Chromium against a fake `window.bridge` (`scripts/gallery/mock-bridge.ts`, one
scenario per state). A new screen state = a scenario there + a shot in `scripts/gallery/run.mts`.

Lint is Oxlint, not ESLint: TypeScript 7 has no JS API, so typescript-eslint can't run. Config in `.oxlintrc.json`,
formatting in `.prettierrc.json` (120 columns, single quotes, LF). Dense data lists keep `// prettier-ignore`. CI
(`.github/workflows/ci.yml`) runs the checks and the build on Windows and macOS for every push.

Windows gotcha: run vitest from PowerShell or a shell whose cwd starts with uppercase `C:\`. A lowercase `c:`
cwd loads vitest twice and every suite fails with "Vitest failed to find the current suite".

## Architecture

```
src/shared/   types + Api contract + secrets detector + text helpers + notes (JSON → title / text / Markdown). No Node imports (used by renderer).
src/core/     pure Node, no Electron. The single data layer used by BOTH main and MCP.
  db.ts         node:sqlite (built into Node 22+/Electron 45 — no native modules), migrations by user_version
  store.ts      the only module with SQL
  reader.ts     read model: store + live disk/git data → ProjectSummary / ProjectDetail, resolve(), search()
  tools.ts      local tools: detects editor / Unity, merges them with the user's edits
  icon.ts       finds the project's own icon in its folder
  agent-docs.ts reads CLAUDE.md / AGENTS.md from the project folder
  legacy.ts     first launch after the rename: copies the "Project Organizer" database
  scanner.ts    finds project folders under roots
  detectors/    stack detection: rules/ = one line per technology, other files = one file per parsed stack
  identity.ts   name/description from package.json / pubspec / Unity / README
  git.ts        git CLI wrapper + parsers
  activity.ts   last activity (git + mtimes)
src/main/     Electron main: window, IPC (api.ts implements Api), editor launch, MCP connect, crash logs
src/preload/  exposes window.bridge = { api, on, platform } — methods listed in API_METHODS
src/mcp/      MCP server (3 read tools, 5 write tools). Bundled standalone to out/mcp/server.cjs by vite.mcp.config.mts
src/renderer/ React UI. styles/tokens.css = design tokens; ui/ = components (icons.tsx = every UI icon, from
              Hugeicons; graphics.tsx = folder, mascot;
              brands.tsx = Simple Icons registry; stack.tsx = tags; project.tsx = icons and logos; notes.tsx = TipTap
              editor; item-dialogs.tsx = link/tool/service dialogs); screens/ = screens (ProjectCard.tsx = project
              screen, its Git and Settings tabs in ProjectGit.tsx / ProjectSettings.tsx)
test/         vitest; test/fixtures = sample project per stack
```

Rules:
- **Computable data is never stored.** Stack, git, last activity, icons, detected tools, auto name/description are read
  from disk live; a note's title (first line) and a link's environment (its name) are derived too. SQLite stores only
  manual fields. Editing a detected tool stores a copy with `detected_key`, which replaces it in the list. Deleting one
  adds its key to `projects.deleted_tools` (and removes the copy); "Add tool" offers to add it back. Every table has a UUID `id` and `updated_at` (future cloud sync).
- **Claude sees what the user sees**, except tool, service and project notes with "Visible to Claude" off and projects
  with "MCP access" off (Settings tab). UI (via main) and MCP both read through `ProjectReader`; MCP passes
  `audience: 'claude'`, hidden projects are removed in one place (`records` / `record`) and hidden notes in another
  (`loadItems`). Never build a second read path for MCP. Hiding a note is saved at once, before any waiting text, and a
  draft hidden before its first save is created hidden.
- **CLAUDE.md / AGENTS.md** (`core/agent-docs.ts`) are read live from the folder and shown read-only under the notes
  ("In the project folder"), in MCP `get_project` (`instruction_files`) and in `search`. Never copied into SQLite, never
  written: "Open in editor" opens the file with the project (`openAgentDoc` accepts only `AGENT_DOC_FILES`).
- **Retired data:** `projects.next_step` and the `decisions` table are no longer shown anywhere (UI or MCP), but their
  data stays in the database. Do not drop them.
- **MCP reads, and writes only what the user asks.** Read tools (`list_projects`, `get_project`, `search`) open SQLite
  with `readOnly: true`, per call. Write tools (`add_note`, `update_note`, `add_link`, `add_tool`, `update_project`)
  open it read-write for that one call, find projects and notes through Claude's `ProjectReader` (so nothing hidden can
  be changed), go through `Store`, and refuse text that `detectSecret` flags. They can't delete anything, and "visible"
  only goes to false: what Claude hides, only the user shows again. Notes arrive as Markdown (`markdownToNote` in
  `shared/notes.ts`, checked against the editor's schema in `test/markdown-notes.test.ts`). The window notices these
  writes by polling `PRAGMA data_version` (`main/api.ts`); an open note takes Claude's text only if the user has nothing
  unsaved in it. Tool descriptions are UX — change them with care and keep `test/mcp.test.ts` green.
- **No secrets.** Never add fields for keys/tokens/passwords. `shared/secrets.ts` warns when something key-like is typed.
- **The app never modifies project folders.** Only reads them. Writes go to its own DB and (on explicit click) to
  Claude's MCP config.
- **Network:** the only outgoing requests are link previews (`main/link-preview.ts`): a GET of the URL the user typed
  plus its icon / og:image. No third-party unfurl or favicon services. Off switch in Settings (`linkPreviews`).
  Previews are a cache (`link-previews.json` next to the DB), never SQLite.
- **Links:** project links are where the project itself runs (production, staging…). Design, database, tracker,
  hosting… are services (name, type, url, MCP id, environment, note).
- **Git is only read.** The branch picker shows another branch's log, it never checks anything out. Line counts of
  uncommitted files come from `git diff HEAD --numstat` (none for untracked and binary files).
- **Stack tags:** color and logo depend only on the technology's name (`shared/technologies.ts`), never on the project
  or the position. Project cards and rows show up to three tags in one line (`FittedStack`), the rest is an accent
  "+N" with their names in a tooltip. The project screen shows all of them.
- **Project icon:** an image the user picks in the Settings tab wins: a copy (PNG/JPEG shrunk to 320 px) is kept in
  `project_icons`, the original file is not needed afterwards; "Reset" deletes the copy. Otherwise only icons with enough real pixels for their place at the current display scale are shown (118 px
  on the project screen, 52 px on cards; rows use the cards' limit so both views match), otherwise the next file is
  tried and then the letter. Real means without enlargement: a 20 px drawing saved as 180×180 is 20 px
  (`core/image.ts`).
- **Logos:** programs use their own icon (`main/app-icon.ts`, `app.getFileIcon`) → Simple Icons → letter. Services use
  Simple Icons (by link, then by exact name) → site icon from the link preview → letter in a circle. Import only the
  icons listed in `brands.tsx`, and check an icon's title: slugs can belong to another brand ("sharp" is not C#).
- **Icons:** Hugeicons (free set) only, imported from `ui/icons.tsx`, never from the package in a screen. Pick an icon by
  its drawing: the names can say the opposite (Hugeicons' `PanelLeftClose` points right).
- **Fonts** (Inter, Archivo) are bundled from @fontsource-variable. Nothing is loaded from the web.
- **Note editor:** after the first render the open notes live in the component, not in the loaded card: never reset them
  from a reload. Saves go through one queue (`useNoteSaver`) and are flushed when the screen closes. The Notes tab stays
  mounted (hidden) while another tab is open. The first line is shown as the note's title. Formatting is a toolbar always
  above the text (sticky under the project bar, as in Word); blocks also come from "/" at the start of a line.
- **List grouping:** `folderGroup` = folder under the scan root (`core/paths.ts`), computed live, never stored.
- **Mac-ready:** paths via `path.join`, no Windows-only APIs; platform branches only in `core/paths.ts`,
  `main/mcp-connect.ts`, `main/editor.ts`, `main/index.ts` (window chrome).
- Renderer talks to main only through `window.bridge.api` (typed by `Api`). Adding a method: add to `Api`,
  `API_METHODS`, and `createApi` in main.
- **Default editor** (Ctrl+O, the detected editor tool) = the editor picked last in "Open in…". It is not in Settings.
- Dialogs are centered over a 10% black backdrop (`--overlay`) in both themes. Scroll containers keep a stable
  scrollbar gutter, so the page never changes width.
- The dotted background is `fixed`; the sticky list bar repeats it, so the dots line up. The project bar is `--surface`. Hover effects follow the Figma
  variants: do not add motion that is not there.
- **Hover system** — the hover follows how the control looks at rest (tokens in `tokens.css`):
  ghost (no border, no fill) → `--hover-fill` + `--text`; outline (gray border) → border `--border-strong`, fill
  unchanged; text field → border `--border-input`; soft (blue) → border `--accent` (inset shadow if it has no border);
  solid → `--accent-hover` / `--red-hover`. "On" / selected is always `--accent-soft` + `--accent`, never the
  same as hover. Lists to choose from (menus, filters, Ctrl+K, onboarding results) → `--accent-soft`. Text links:
  gray → `--text`, blue → `--accent-hover`. Remove / delete → `--red-text`. Cards (folders, rows, tool and service
  cards) keep their Figma variants (150 ms, status or accent color).
- **Motion is smooth:** hover, focus and selection use `var(--dissolve)` (100 ms). Buttons, selects and options get it
  in `base.css`; a rule with its own `transition` must include it, anything else that changes must add it. No
  overshoot. Menus, popovers, dialogs and toasts fade out when closed (`fadeOut` in `ui/overlay.tsx`).
- UI uses only CSS variables from `tokens.css`; colors by meaning (status, type, environment) go through the
  `.tone--*` classes. Every screen state is designed (loading, empty, nothing found, missing folder, missing tool,
  no git, no folder, MCP not connected).

## How MCP is launched

Claude runs the app's own executable in Node mode: `command = <app exe>`, `args = [<…>/out/mcp/server.cjs]`,
`env = { ELECTRON_RUN_AS_NODE: "1", PROJECTORY_DB: <db path> }`. In the packaged app the script lives in
`resources/app.asar.unpacked/out/mcp/`. The DB is `%APPDATA%\Projectory\projects.db`
(`~/Library/Application Support/Projectory/` on macOS). stdout of the MCP process belongs to the protocol:
never `console.log` there.

The app used to be called "Project Organizer". The first launch copies that database (the old folder is never changed).
The MCP entry is `projectory`; an old `project-organizer` entry shows up as "Needs update", and Connect replaces it.
`appId` in electron-builder.yml keeps the old value so the installer upgrades the old app instead of adding a second one.

**Microsoft Store** (`npm run dist:store` → `release/*.appx`, the Store signs it; identity in `electron-builder.yml`):
- The data folder is the package's `LocalState` (`core/paths.ts`): what a package writes to AppData is hidden from
  Claude. The first launch copies the data of a regular install.
- Claude starts the server through the execution alias (`build/appx-extensions.xml`), because the install folder has the
  version in its name: `args = ['-e', "require(process.resourcesPath + …/server.cjs)"]`.
- The Store rejects versions that start with 0. Tile icons are in `build/appx/`.

"Connect" in the app (`main/mcp-connect.ts`):
- Claude Desktop on Windows has three config locations, checked in order: `%LOCALAPPDATA%\Claude-Data\claude_<id>\`
  (current MSIX builds), `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude\` (older MSIX), `%APPDATA%\Claude\`.
- Claude Code: the `claude` CLI is searched in PATH, `~/.local/bin`, npm global and the binary bundled with the
  VS Code / Cursor extension (the app is started from the Start menu, so PATH often lacks it). Without a CLI we merge
  the entry into `mcpServers` of `~/.claude.json` (user scope), with a `.bak` backup.

## Stack detection

`detectStack` looks at the project folder and at its parts: folders up to two levels deep ("web", "apps/api"). Tests,
examples, build output, cloned repositories and the native folders generated by React Native / Flutter / Capacitor are
skipped. Results are sorted by `STACK_CATEGORIES` (platform, library, data, design, infrastructure, tooling), each
technology appears once, and `folder` says which part it came from. Technologies typed by hand ("+ Add stack") are
shown together with the detected ones, without repeats (`withManualStack`).

To add a technology:
- Recognized by a file, a folder or a dependency → one line in `detectors/rules/<topic>.ts`.
- Needs parsing (versions, libraries) → `detectors/<stack>.ts` exporting a `StackDetector`, one file = one stack,
  registered in `DETECTORS`. `supersedes` hides a more generic result in the same folder, `implies` hides a name that
  goes without saying ("React" next to Next.js), also only in the same folder.
- Searching by extension (`find`, `extension`) uses one bounded walk of the project. Make such rules `rootOnly`, and if
  other programs use the extension, check the first bytes (*.p8 is also how Apple names private keys).
- Add a case to `test/stack-rules.test.ts`, and to its look-alikes if it can be confused with something. Give it a color
  in `shared/technologies.ts` (gray for anything outside the stack itself) and a logo in `brands.tsx`.
- If such a folder is a project even without git, add its main file to `PROJECT_MARKERS` / `PROJECT_FILE` in
  `scanner.ts`. Every launch adds what the scanner finds, so only unmistakable files belong there.

Libraries (Tailwind, UI kits, ORMs, state…) are not stacks: add them to `detectors/js-libraries.ts` (JS/TS) or the
`NOTABLE` list of the stack's detector. Only things you'd name when describing the project in one sentence — no
lint/test/format tooling or small utilities. Order in the list = display order.
