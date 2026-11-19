// MCP entry point. Claude launches it as: <app executable> server.cjs  (env ELECTRON_RUN_AS_NODE=1).
// stdout belongs to the MCP protocol: never console.log here.
import fs from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { openDatabase } from '../core/db';
import { defaultDbPath } from '../core/paths';
import { ProjectReader } from '../core/reader';
import { Store } from '../core/store';
import { createMcpServer } from './server';

// node:sqlite prints an ExperimentalWarning to stderr; harmless, but noisy in Claude's MCP logs.
process.removeAllListeners('warning');

const dbPath = process.env.PROJECT_ORGANIZER_DB || defaultDbPath();

const server = createMcpServer(() => {
  if (!fs.existsSync(dbPath)) return null;
  // Opened per call: always fresh data, and a read-only handle can never modify anything.
  const store = new Store(openDatabase(dbPath, { readOnly: true }));
  return { reader: new ProjectReader(store), close: () => store.close() };
}, process.env.PROJECT_ORGANIZER_VERSION || '0.1.0');

server.connect(new StdioServerTransport()).catch((err) => {
  process.stderr.write(`project-organizer MCP failed to start: ${String(err)}\n`);
  process.exit(1);
});
