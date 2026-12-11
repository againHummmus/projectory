// MCP entry point. Claude launches it as: <app executable> server.cjs  (env ELECTRON_RUN_AS_NODE=1).
// stdout belongs to the MCP protocol: never console.log here.
import fs from 'node:fs';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { openDatabase, SCHEMA_VERSION } from '../core/db';
import { defaultDbPath } from '../core/paths';
import { ProjectReader } from '../core/reader';
import { Store } from '../core/store';
import { createMcpServer } from './server';

// node:sqlite prints an ExperimentalWarning to stderr; harmless, but noisy in Claude's MCP logs.
process.removeAllListeners('warning');

const dbPath = process.env.PROJECTORY_DB || defaultDbPath();

const server = createMcpServer(
  () => {
    if (!fs.existsSync(dbPath)) return null;
    // Opened per call: always fresh data, and a read-only handle can never modify anything.
    const store = new Store(openDatabase(dbPath, { readOnly: true }));
    return { reader: new ProjectReader(store, undefined, 'claude'), close: () => store.close() };
  },
  process.env.PROJECTORY_VERSION || '0.1.0',
  () => {
    if (!fs.existsSync(dbPath)) return null;
    // Writes are opened only for the call that writes. A database from a newer app would lose what this one does
    // not know about: such writes wait until Claude restarts the server from the updated app.
    const probe = openDatabase(dbPath, { readOnly: true });
    const { user_version } = probe.prepare('PRAGMA user_version').get() as { user_version: number };
    probe.close();
    if (user_version > SCHEMA_VERSION)
      return 'Projectory was updated: restart Claude so it uses the new version, then try again.';
    const store = new Store(openDatabase(dbPath));
    return { reader: new ProjectReader(store, undefined, 'claude'), store, close: () => store.close() };
  },
);

server.connect(new StdioServerTransport()).catch((err) => {
  process.stderr.write(`projectory MCP failed to start: ${String(err)}\n`);
  process.exit(1);
});
