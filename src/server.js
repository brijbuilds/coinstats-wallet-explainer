// MCP server tools. The transport is attached in mcp.js (stdio) or in tests (in-memory).

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { explainWallet } from './explain.js';

export const SERVER_NAME = 'coinstats-wallet-explainer';
export const SERVER_VERSION = '1.0.0';

function toolError(prefix, err) {
  return {
    content: [{ type: 'text', text: `${prefix} ${err?.message || String(err)}` }],
    isError: true,
  };
}

/**
 * @param {{ getClient: () => import('./coinstats.js').CoinstatsClient }} deps
 */
export function createServer({ getClient }) {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  const addressSchema = z
    .string()
    .describe('Wallet address. EVM (0x + 40 hex characters) or Solana (base58). Bitcoin is also supported.');
  const chainSchema = z
    .string()
    .optional()
    .describe(
      'Check one chain only: ethereum, base, arbitrum, optimism, polygon, bsc, avalanche, solana, bitcoin, or all. Leave out to check ethereum, base and arbitrum (EVM) or solana (Solana).',
    );
  const chainsSchema = z
    .array(z.string())
    .optional()
    .describe('Check several chains together, for EVM addresses. Example: ["ethereum", "base"].');
  const activitySchema = z
    .boolean()
    .optional()
    .describe('Include recent transactions. Starts a CoinStats sync for never-synced wallets. Default true.');
  const defiSchema = z
    .boolean()
    .optional()
    .describe('Include DeFi positions. Needs a CoinStats plan with the DeFi endpoint; the free plan returns 403 and the result notes that.');

  server.registerTool(
    'explain_wallet',
    {
      title: 'Explain a crypto wallet in plain language',
      description:
        'Explain any EVM or Solana wallet in plain language with the CoinStats API. Returns what the wallet holds, its top tokens and chains, the 30-day and 24-hour change, profit and loss, recent activity and DeFi positions. Costs CoinStats credits (about 200-300 per call with the default EVM chains; fewer for Solana). Use `chain` to inspect one chain.',
      inputSchema: {
        address: addressSchema,
        chain: chainSchema,
        chains: chainsSchema,
        includeActivity: activitySchema,
        includeDefi: defiSchema,
      },
    },
    async ({ address, chain, chains, includeActivity = true, includeDefi = true }) => {
      try {
        const { explanation } = await explainWallet(getClient(), {
          address,
          chain,
          chains,
          activity: includeActivity,
          defi: includeDefi,
        });
        return { content: [{ type: 'text', text: explanation.text }] };
      } catch (err) {
        return toolError('Could not explain this wallet:', err);
      }
    },
  );

  server.registerTool(
    'get_wallet_profile',
    {
      title: 'Get structured wallet data',
      description:
        'Return the structured CoinStats data behind explain_wallet as JSON: total value, top holdings with shares, chain split, 24h and 30-day change, cost basis and P&L, activity counts and recent transactions, DeFi positions, and notes. Use this when you need exact numbers for follow-up questions.',
      inputSchema: {
        address: addressSchema,
        chain: chainSchema,
        chains: chainsSchema,
        includeActivity: activitySchema,
        includeDefi: defiSchema,
      },
    },
    async ({ address, chain, chains, includeActivity = true, includeDefi = true }) => {
      try {
        const { profile } = await explainWallet(getClient(), {
          address,
          chain,
          chains,
          activity: includeActivity,
          defi: includeDefi,
        });
        return { content: [{ type: 'text', text: JSON.stringify(profile, null, 2) }] };
      } catch (err) {
        return toolError('Could not load this wallet:', err);
      }
    },
  );

  server.registerTool(
    'get_coinstats_credits',
    {
      title: 'Check CoinStats API credits',
      description: 'Return how many CoinStats API credits are used, remaining, and the current plan name. Costs no credits.',
      inputSchema: {},
    },
    async () => {
      try {
        const usage = await getClient().usage();
        const text = `CoinStats credits: ${usage.usedCredits} used of ${usage.totalCredits} (${usage.remainingCredits} left) on the ${usage.subscription} plan.`;
        return { content: [{ type: 'text', text }] };
      } catch (err) {
        return toolError('Could not read CoinStats credit usage:', err);
      }
    },
  );

  return server;
}
