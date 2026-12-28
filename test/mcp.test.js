import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer, SERVER_NAME } from '../src/server.js';
import { CoinstatsError } from '../src/coinstats.js';
import { sampleRaw } from './fixtures.js';

function makeFakeClient() {
  const calls = [];
  return {
    calls,
    async balance(address, connectionId) {
      calls.push(['balance', address, connectionId]);
      return sampleRaw.balances;
    },
    async syncedTransactions(address, connectionId, options) {
      calls.push(['syncedTransactions', address, connectionId, options.limit]);
      return { result: sampleRaw.transactions, meta: { page: 1, limit: options.limit }, synced: true, syncStarted: false };
    },
    async chart(address, connectionId, type) {
      calls.push(['chart', address, connectionId, type]);
      return { result: sampleRaw.chart };
    },
    async pnl(address, connectionId) {
      calls.push(['pnl', address, connectionId]);
      return sampleRaw.pnl;
    },
    async defi() {
      throw new CoinstatsError('CoinStats API error (403) at /wallet/defi: This endpoint requires subscription', {
        status: 403,
        code: 'plan_required',
      });
    },
    async usage() {
      return { totalCredits: 20000, usedCredits: 100, remainingCredits: 19900, subscription: 'free' };
    },
  };
}

async function connect(fake) {
  const server = createServer({ getClient: () => fake });
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

test('MCP server lists its tools', async () => {
  const fake = makeFakeClient();
  const { client, close } = await connect(fake);
  try {
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, ['explain_wallet', 'get_coinstats_credits', 'get_wallet_profile']);
    const explain = tools.find((tool) => tool.name === 'explain_wallet');
    assert.ok(explain.description.includes('plain language'));
    assert.ok(explain.inputSchema.properties.address);
    const credits = tools.find((tool) => tool.name === 'get_coinstats_credits');
    assert.equal(credits.description.includes('no credits'), true);
  } finally {
    await close();
  }
});

test('explain_wallet returns the plain-language explanation and cleans up the tool error', async () => {
  const fake = makeFakeClient();
  const { client, close } = await connect(fake);
  try {
    const result = await client.callTool({ name: 'explain_wallet', arguments: { address: sampleRaw.address } });
    assert.ok(!result.isError);
    const text = result.content[0].text;
    assert.ok(text.includes('# Wallet 0x72ee…4da1'));
    assert.ok(text.includes('This wallet holds about $12.03, mostly ETH; down 10.9% in the last 30 days on Base'));
    assert.ok(text.includes('## Holdings'));
    assert.ok(text.includes('## Performance'));
    assert.ok(text.includes('## Activity'));
    assert.ok(text.includes('DeFi positions were skipped'));

    // Default EVM chains: ethereum, base and arbitrum; follow-ups go to Base.
    assert.deepEqual(fake.calls[0], ['balance', sampleRaw.address, 'ethereum,base-wallet,arbitrum-wallet']);
    assert.deepEqual(fake.calls[1].slice(0, 3), ['syncedTransactions', sampleRaw.address, 'base-wallet']);

    const bad = await client.callTool({ name: 'explain_wallet', arguments: { address: 'nope' } });
    assert.equal(bad.isError, true);
    assert.ok(bad.content[0].text.includes('Could not explain this wallet:'));
    assert.ok(bad.content[0].text.includes('does not look like a wallet address'));
  } finally {
    await close();
  }
});

test('get_wallet_profile returns parseable structured data and respects options', async () => {
  const fake = makeFakeClient();
  const { client, close } = await connect(fake);
  try {
    const result = await client.callTool({
      name: 'get_wallet_profile',
      arguments: { address: sampleRaw.address, chain: 'base', includeActivity: false, includeDefi: false },
    });
    assert.ok(!result.isError);
    const profile = JSON.parse(result.content[0].text);
    assert.equal(profile.address, sampleRaw.address);
    assert.equal(profile.primaryChain, 'base-wallet');
    assert.ok(Math.abs(profile.totalValueUsd - 12.0254) < 0.01);
    assert.equal(profile.topSymbols[0].symbol, 'ETH');
    assert.equal(profile.holdings.length, 7);
    assert.equal(profile.performance.chainLabel, 'Base');
    assert.equal(profile.pnl.costBasisUsable, true);
    assert.equal(profile.defi.available, false);
    assert.equal(profile.defi.reason, 'skipped');
    assert.ok(!profile.notes.some((note) => note.includes('DeFi positions')));

    // chain: base, activity and DeFi switched off.
    assert.deepEqual(fake.calls.map((c) => c[0]), ['balance', 'chart', 'pnl']);
    assert.deepEqual(fake.calls[0], ['balance', sampleRaw.address, 'base-wallet']);
    assert.equal(profile.activity, null);
  } finally {
    await close();
  }
});

test('get_coinstats_credits reports remaining credits', async () => {
  const fake = makeFakeClient();
  const { client, close } = await connect(fake);
  try {
    const result = await client.callTool({ name: 'get_coinstats_credits', arguments: {} });
    assert.ok(!result.isError);
    assert.equal(result.content[0].text, 'CoinStats credits: 100 used of 20000 (19900 left) on the free plan.');
  } finally {
    await close();
  }
});

test('tool errors are returned as text, not thrown', async () => {
  const failing = {
    async usage() {
      throw new CoinstatsError('COINSTATS_API_KEY is not set.', { code: 'missing_key' });
    },
    async balance() {
      throw new CoinstatsError('CoinStats request failed: network down', { code: 'network' });
    },
  };
  const { client, close } = await connect(failing);
  try {
    const credits = await client.callTool({ name: 'get_coinstats_credits', arguments: {} });
    assert.equal(credits.isError, true);
    assert.ok(credits.content[0].text.includes('COINSTATS_API_KEY is not set.'));
    const wallet = await client.callTool({ name: 'explain_wallet', arguments: { address: sampleRaw.address } });
    assert.equal(wallet.isError, true);
    assert.ok(wallet.content[0].text.includes('CoinStats request failed: network down'));
  } finally {
    await close();
  }
});

test('server info uses the project name', () => {
  assert.equal(SERVER_NAME, 'coinstats-wallet-explainer');
});
