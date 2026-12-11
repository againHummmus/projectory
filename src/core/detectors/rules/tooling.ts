// How the project is put together: monorepo, package managers, AI instructions, git. Always shown last.
import { any, contains, dep, file, folder, rule } from './rule';

export const TOOLING = [
  rule('tooling', 'Turborepo', any(file('turbo.json'), dep('turbo'))),
  rule('tooling', 'Nx', any(file('nx.json'), dep('nx'))),
  rule('tooling', 'Lerna', file('lerna.json')),
  rule('tooling', 'pnpm workspaces', file('pnpm-workspace.yaml')),

  rule('tooling', 'npm', file('package-lock.json')),
  rule('tooling', 'Yarn', file('yarn.lock')),
  rule('tooling', 'pnpm', file('pnpm-lock.yaml')),
  rule('tooling', 'Bun', file('bun.lock', 'bun.lockb')),
  rule('tooling', 'Poetry', file('poetry.lock')),
  rule('tooling', 'uv', file('uv.lock')),
  rule('tooling', 'pip', file('requirements.txt')),

  rule('tooling', 'Claude Code', any(file('CLAUDE.md'), folder('.claude'))),
  rule('tooling', 'MCP', file('.mcp.json')),
  rule('tooling', 'AGENTS.md', file('AGENTS.md')),
  rule('tooling', 'Cursor', any(file('.cursorrules'), folder('.cursor/rules'))),
  rule('tooling', 'GitHub Copilot', file('.github/copilot-instructions.md')),
  rule('tooling', 'Windsurf', file('.windsurfrules')),

  rule('tooling', 'Git', file('.git'), { rootOnly: true }),
  rule('tooling', 'Git LFS', contains(['.gitattributes'], /^[^#\n]*filter=lfs/m)),
];
