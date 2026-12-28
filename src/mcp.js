#!/usr/bin/env node
// MCP server entry point (stdio transport).
// Configure it in Claude, Cursor, Codex, VS Code or any MCP client:
//   command: node
//   args: ["/absolute/path/to/coinstats-wallet-explainer/src/mcp.js"]
//   env: { "COINSTATS_API_KEY": "your-key" }

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { loadEnv, getConfig } from './config.js';
import { CoinstatsClient } from './coinstats.js';
import { createServer, SERVER_NAME, SERVER_VERSION } from './server.js';

loadEnv();

const server = createServer({ getClient: () => new CoinstatsClient(getConfig()) });
const transport = new StdioServerTransport();
await server.connect(transport);

// stderr only: stdout carries the MCP protocol.
console.error(`${SERVER_NAME} ${SERVER_VERSION} is running on stdio.`);
if (!process.env.COINSTATS_API_KEY) {
  console.error('COINSTATS_API_KEY is not set. Tools will return an error until it is.');
}
