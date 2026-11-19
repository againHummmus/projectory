import { defineConfig } from 'vite';

// The MCP server is bundled into one self-contained file (no node_modules at runtime).
// It is launched by Claude as: <app executable> out/mcp/server.cjs, with ELECTRON_RUN_AS_NODE=1.
export default defineConfig({
  build: {
    ssr: 'src/mcp/main.ts',
    outDir: 'out/mcp',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: {
      output: { format: 'cjs', entryFileNames: 'server.cjs' },
    },
  },
  ssr: { noExternal: true, target: 'node' },
});
