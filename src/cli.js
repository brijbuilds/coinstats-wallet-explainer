#!/usr/bin/env node
// CLI entry point.

import { pathToFileURL } from 'node:url';
import { loadEnv, getConfig, maskKey } from './config.js';
import { CoinstatsClient } from './coinstats.js';
import { explainWallet } from './explain.js';

const HELP = `Wallet Explainer: plain-language explanations of crypto wallets, powered by the CoinStats API.

Usage:
  wallet-explain <address> [options]
  node src/cli.js <address> [options]

Address:
  EVM (0x + 40 hex characters), Solana (base58), or Bitcoin.

Options:
  --chain <name>      Check one chain, for example ethereum, base, arbitrum,
                      optimism, polygon, bsc, avalanche, solana, bitcoin, or all.
  --chains <a,b>      Check several EVM chains together, for example ethereum,base.
  --all               Check every chain the API supports (costs more credits).
  --no-activity       Skip transactions, so no sync is started.
  --no-defi           Skip DeFi positions.
  --json              Print the structured profile and explanation as JSON.
  --credits           Also print the remaining CoinStats credits.
  -h, --help          Show this help.

Defaults:
  EVM address:     ethereum, base and arbitrum (3 chains, 120 balance credits)
  Solana address:  solana
  Bitcoin address: bitcoin

Environment:
  COINSTATS_API_KEY   Required. A local .env file is read if present.
  COINSTATS_BASE_URL  Optional. Default https://api.coinstats.app/v1

Examples:
  wallet-explain 0x72ee72e8445ab299e87727a12a5d3d2faad34da1
  wallet-explain 9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM
  wallet-explain 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 --chain ethereum --json
`;

function requireValue(argv, index, flag) {
  const value = argv[index];
  if (value === undefined || value.startsWith('-')) throw new Error(`Option ${flag} needs a value.`);
  return value;
}

export function parseArgs(argv) {
  const opts = { activity: true, defi: true, json: false, showCredits: false, all: false, help: false };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '--json':
        opts.json = true;
        break;
      case '--credits':
        opts.showCredits = true;
        break;
      case '--all':
        opts.all = true;
        break;
      case '--no-activity':
        opts.activity = false;
        break;
      case '--no-defi':
        opts.defi = false;
        break;
      case '--chain':
        opts.chain = requireValue(argv, ++i, '--chain');
        break;
      case '--chains':
        opts.chains = requireValue(argv, ++i, '--chains');
        break;
      default:
        if (arg.startsWith('--chain=')) opts.chain = arg.slice('--chain='.length);
        else if (arg.startsWith('--chains=')) opts.chains = arg.slice('--chains='.length);
        else if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}. Run with --help to see options.`);
        else positional.push(arg);
    }
  }
  opts.address = positional[0];
  return opts;
}

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
    return;
  }

  if (opts.help) {
    console.log(HELP);
    return;
  }
  if (!opts.address) {
    console.error('Error: give a wallet address. Run with --help to see options.');
    console.error(`Example: wallet-explain 0x72ee72e8445ab299e87727a12a5d3d2faad34da1`);
    process.exitCode = 2;
    return;
  }

  loadEnv();
  const config = getConfig();
  if (!config.apiKey) {
    console.error('Error: COINSTATS_API_KEY is not set.');
    console.error('Get a free key at https://openapi.coinstats.app, then run:');
    console.error('  export COINSTATS_API_KEY="your-key"');
    console.error('or copy .env.example to .env and put the key there.');
    process.exitCode = 1;
    return;
  }

  const client = new CoinstatsClient(config);
  try {
    const { profile, explanation } = await explainWallet(client, {
      address: opts.address,
      chain: opts.chain,
      chains: opts.chains,
      all: opts.all,
      activity: opts.activity,
      defi: opts.defi,
    });

    let usage = null;
    if (opts.showCredits) {
      try {
        usage = await client.usage();
      } catch (err) {
        console.error(`Could not read credits: ${err.message}`);
      }
    }

    if (opts.json) {
      const output = {
        explanation: {
          headline: explanation.headline,
          oneLiner: explanation.oneLiner,
          text: explanation.text,
        },
        profile,
        ...(usage ? { credits: usage } : {}),
      };
      console.log(JSON.stringify(output, null, 2));
    } else {
      console.log(explanation.text);
      if (usage) {
        console.log(
          `\nCoinStats credits: ${usage.usedCredits} used of ${usage.totalCredits} (${usage.remainingCredits} left) on the ${usage.subscription} plan.`,
        );
      }
    }
  } catch (err) {
    // Client errors already have the API key redacted.
    console.error(`Error: ${err?.message || String(err)}`);
    if (config.apiKey && String(err?.message || '').includes(config.apiKey)) {
      console.error('(The API key was found in an error message and was hidden.)');
    }
    process.exitCode = 1;
  }
}

// Run only when executed directly (not when imported by tests).
const invokedDirectly = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;
if (invokedDirectly) {
  await main();
}

export { main, maskKey };
