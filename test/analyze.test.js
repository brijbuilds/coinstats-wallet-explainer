import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProfile, fetchWalletData, isStablecoin, reasonText } from '../src/analyze.js';
import { CoinstatsClient, CoinstatsError } from '../src/coinstats.js';
import {
  brokenCostRaw,
  emptyRaw,
  FIXED_NOW,
  sampleDefi,
  sampleRaw,
} from './fixtures.js';

const close = (actual, expected, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `expected ${actual} to be close to ${expected}`);

function fakeClient(overrides = {}) {
  const calls = [];
  const base = {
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
    async defi(address, connectionId) {
      calls.push(['defi', address, connectionId]);
      throw new CoinstatsError('CoinStats API error (403) at /wallet/defi: This endpoint requires subscription', {
        status: 403,
        code: 'plan_required',
      });
    },
    ...overrides,
  };
  return { client: base, calls };
}

test('fetchWalletData picks the chain with the largest value for follow-up calls', async () => {
  const { client, calls } = fakeClient();
  const raw = await fetchWalletData(client, { address: sampleRaw.address, now: () => FIXED_NOW });

  assert.equal(raw.primaryChain, 'base-wallet');
  assert.deepEqual(raw.chainsRequested, ['ethereum', 'base-wallet', 'arbitrum-wallet']);
  assert.deepEqual(calls[0], ['balance', sampleRaw.address, 'ethereum,base-wallet,arbitrum-wallet']);
  assert.deepEqual(calls[1].slice(0, 3), ['syncedTransactions', sampleRaw.address, 'base-wallet']);
  assert.deepEqual(calls[2], ['chart', sampleRaw.address, 'base-wallet', '1m']);
  assert.deepEqual(calls[3], ['pnl', sampleRaw.address, 'base-wallet']);
  assert.deepEqual(calls[4], ['defi', sampleRaw.address, 'base-wallet']);
  assert.equal(raw.errors.defi.code, 'plan_required');
  assert.equal(raw.chart.length, 5);
  assert.equal(raw.transactions.length, 4);
});

test('fetchWalletData respects the include flags and a single chain', async () => {
  const { client, calls } = fakeClient();
  await fetchWalletData(client, {
    address: sampleRaw.address,
    chain: 'ethereum',
    includeActivity: false,
    includeDefi: false,
    now: () => FIXED_NOW,
  });
  assert.deepEqual(calls.map((c) => c[0]), ['balance', 'chart', 'pnl']);
  assert.deepEqual(calls[0], ['balance', sampleRaw.address, 'ethereum']);
  // Only ethereum tokens are in the fixture for ethereum? No: the fixture still
  // returns all chains, so the largest chain is still Base. The balance query is
  // what matters here.
});

test('fetchWalletData falls back to the primary hint when there is no value', async () => {
  const { client } = fakeClient({ balance: async () => [] });
  const raw = await fetchWalletData(client, { address: sampleRaw.address, chain: 'base', now: () => FIXED_NOW });
  assert.equal(raw.primaryChain, 'base-wallet');
});

test('fetchWalletData records sub-request failures without throwing', async () => {
  const { client } = fakeClient({
    syncedTransactions: async () => ({ result: [], meta: null, synced: false, syncStarted: true }),
    chart: async () => {
      throw new CoinstatsError('not found', { status: 404, code: 'not_found' });
    },
    pnl: async () => {
      throw new CoinstatsError('not synced', { status: 409, code: 'not_synced' });
    },
  });
  const raw = await fetchWalletData(client, { address: sampleRaw.address, now: () => FIXED_NOW });
  assert.equal(raw.errors.transactions.code, 'syncing');
  assert.equal(raw.transactions, null);
  assert.equal(raw.errors.chart.code, 'not_found');
  assert.equal(raw.errors.pnl.code, 'not_synced');
  assert.equal(raw.chart, null);
  assert.equal(raw.pnl, null);
});

test('fetchWalletData rejects a malformed balance response', async () => {
  const { client } = fakeClient({ balance: async () => ({ message: 'oops' }) });
  await assert.rejects(
    () => fetchWalletData(client, { address: sampleRaw.address }),
    (err) => err instanceof CoinstatsError && err.code === 'bad_response',
  );
});

test('fetchWalletData throws a clear error for a bad address', async () => {
  const { client } = fakeClient();
  await assert.rejects(() => fetchWalletData(client, { address: 'nope' }), /does not look like a wallet address/);
});

test('buildProfile adds up holdings, chains, shares and 24h change', () => {
  const raw = { ...sampleRaw, defi: null };
  const profile = buildProfile(raw, { now: FIXED_NOW });

  const expectedTotal = sampleRaw.balances.reduce((sum, t) => sum + t.amount * t.price, 0);
  close(profile.totalValueUsd, expectedTotal);
  assert.equal(profile.tokenCount, 7);
  assert.equal(profile.dustCount, 1);
  assert.equal(profile.holdingsTruncated, false);

  // Holdings are sorted by value and carry a share of the total.
  assert.equal(profile.holdings[0].symbol, 'ETH');
  assert.equal(profile.holdings[0].chain, 'Ethereum');
  assert.equal(profile.holdings[1].chain, 'Base');
  close(profile.holdings[0].share, 4.144494 / expectedTotal, 1e-4);

  // Same symbol on two chains is merged for the narrative.
  assert.equal(profile.topSymbols[0].symbol, 'ETH');
  close(profile.topSymbols[0].share, (4.144494 + 3.523258) / expectedTotal, 1e-3);
  assert.equal(profile.topSymbols[1].symbol, 'USDC');

  // Chains are ranked by value.
  assert.equal(profile.chainsUsed[0].connectionId, 'base-wallet');
  assert.equal(profile.chainsUsed[0].label, 'Base');
  assert.equal(profile.chainsUsed.length, 3);
  close(profile.chainsUsed.reduce((sum, c) => sum + c.share, 0), 1, 1e-9);

  close(profile.stablecoinShare, (2.326833 + 1.261593 + 0.500129) * 0.9997 / expectedTotal, 1e-3);
  close(profile.change24hPct, (-0.9 * (4.144494 + 3.523258) + 0.01 * 4.087329 + 2.0 * 0.27029) / expectedTotal, 1e-2);
});

test('buildProfile computes 30-day and 7-day change from the chart', () => {
  const profile = buildProfile({ ...sampleRaw, defi: null }, { now: FIXED_NOW });
  const perf = profile.performance;
  assert.equal(perf.chain, 'base-wallet');
  assert.equal(perf.chainLabel, 'Base');
  assert.equal(perf.periodDays, 30);
  close(perf.startUsd, 7.0452);
  close(perf.endUsd, 6.2747);
  close(perf.changePct, (6.2747 / 7.0452 - 1) * 100, 1e-9);
  close(perf.change7dPct, (6.2747 / 6.5125 - 1) * 100, 1e-9);
});

test('buildProfile turns cost basis into an estimated P/L and flags a broken one', () => {
  const profile = buildProfile({ ...sampleRaw, defi: null }, { now: FIXED_NOW });
  assert.equal(profile.pnl.chainLabel, 'Base');
  close(profile.pnl.estimatedProfitUsd, 6.2747 - 8.2832, 1e-9);
  close(profile.pnl.estimatedProfitPct, ((6.2747 - 8.2832) / 8.2832) * 100, 1e-9);
  assert.equal(profile.pnl.costBasisUsable, true);
  assert.equal(profile.pnl.roughCostBasis, false);
  assert.equal(profile.pnl.costBasisNote, null);
  close(profile.pnl.realizedUsd, 0.05);

  const broken = buildProfile({ ...brokenCostRaw, defi: null }, { now: FIXED_NOW });
  assert.equal(broken.pnl.estimatedProfitUsd, null);
  assert.equal(broken.pnl.estimatedProfitPct, null);
  assert.equal(broken.pnl.totalCostUsd, null);
  assert.equal(broken.pnl.costBasisUsable, false);
  assert.equal(broken.pnl.costBasisNote, 'implausible');
});

test('buildProfile summarises activity by type, token and recency', () => {
  const profile = buildProfile({ ...sampleRaw, defi: null }, { now: FIXED_NOW });
  const act = profile.activity;
  assert.equal(act.chain, 'base-wallet');
  assert.equal(act.chainLabel, 'Base');
  assert.equal(act.count, 4);
  assert.equal(act.hasMore, false);
  assert.equal(act.received, 1);
  assert.equal(act.sent, 1);
  assert.equal(act.trades, 1);
  assert.equal(act.approvals, 1);
  assert.equal(act.other, 0);
  assert.equal(act.lastDaysAgo, 1);
  assert.equal(act.firstDate, '2026-12-20T10:00:00.000Z');
  assert.equal(act.lastDate, '2026-12-27T16:08:23.000Z');
  assert.deepEqual(act.topSymbols, ['ETH', 'USDC']);
  assert.equal(act.recent[0].type, 'Received');
  assert.equal(act.recent[0].symbol, 'ETH');
  close(act.recent[0].amount, 0.00018639177730941602, 1e-12);
  assert.equal(act.recent[2].methodName, 'swapAndStartBridgeTokensViaStargate');
  assert.equal(act.recent[3].protocolName, 'Stargate');
});

test('buildProfile marks a full page of transactions as possibly incomplete', () => {
  const raw = { ...sampleRaw, defi: null, transactionsMeta: { limit: 4, meta: { page: 1, limit: 4 } } };
  const profile = buildProfile(raw, { now: FIXED_NOW });
  assert.equal(profile.activity.hasMore, true);
});

test('buildProfile handles a wallet with no tokens and no activity', () => {
  const profile = buildProfile(emptyRaw, { now: FIXED_NOW });
  assert.equal(profile.totalValueUsd, 0);
  assert.deepEqual(profile.holdings, []);
  assert.deepEqual(profile.topSymbols, []);
  assert.deepEqual(profile.chainsUsed, []);
  assert.equal(profile.performance, null);
  assert.equal(profile.pnl, null);
  assert.equal(profile.activity.count, 0);
  assert.equal(profile.primaryChain, 'ethereum');
});

test('buildProfile explains skipped parts in plain notes', () => {
  const profile = buildProfile(
    {
      ...sampleRaw,
      chart: null,
      defi: null,
      transactions: null,
      errors: {
        chart: { code: 'not_found', status: 404 },
        pnl: { code: 'not_synced', status: 409 },
        defi: { code: 'plan_required', status: 403 },
        transactions: { code: 'syncing', status: 0 },
      },
    },
    { now: FIXED_NOW },
  );
  assert.equal(profile.activity, null);
  const notes = profile.notes.join(' | ');
  assert.match(notes, /Transaction history is still syncing/);
  assert.match(notes, /30-day value history is not available on Base: CoinStats has no data/);
  assert.match(notes, /Profit and loss is not available on Base: transactions are not synced yet/);
  assert.match(notes, /DeFi positions were skipped: this CoinStats plan does not include the DeFi endpoint/);
  assert.match(notes, /cover Base, the chain with the largest value/);
});

test('buildProfile does not warn about other chains when only one chain is used', () => {
  const raw = {
    ...sampleRaw,
    chainsRequested: ['base-wallet'],
    balances: sampleRaw.balances.filter((t) => t.connectionId === 'base-wallet'),
    defi: null,
  };
  const profile = buildProfile(raw, { now: FIXED_NOW });
  assert.equal(profile.chainsUsed.length, 1);
  assert.ok(!profile.notes.some((n) => n.includes('the chain with the largest value')));
});

test('buildProfile flags large holdings that barely trade', () => {
  const spam = {
    coinId: 'spam', amount: 1_000_000, chain: 'base', connectionId: 'base-wallet',
    name: 'Spam', symbol: 'SPAM', price: 0.01, pCh24h: 0, volume: 5,
  };
  const raw = { ...sampleRaw, balances: [...sampleRaw.balances, spam], defi: null };
  const profile = buildProfile(raw, { now: FIXED_NOW });
  assert.equal(profile.thinlyTraded.length, 1);
  assert.equal(profile.thinlyTraded[0].symbol, 'SPAM');
});

test('buildProfile reads DeFi positions when the plan allows them', () => {
  const raw = { ...sampleRaw, defi: sampleDefi, errors: { ...sampleRaw.errors, defi: null } };
  const profile = buildProfile(raw, { now: FIXED_NOW });
  assert.equal(profile.defi.available, true);
  close(profile.defi.totalUsd, 1234.5);
  assert.equal(profile.defi.protocolCount, 2);
  assert.equal(profile.defi.protocols[0].name, 'Aave V3');
  assert.equal(profile.defi.protocols[0].chain, 'Base');
  assert.equal(profile.defi.protocols[0].investments[0].symbols, 'USDC');
  assert.ok(!profile.notes.some((n) => n.includes('DeFi positions')));
});

test('buildProfile caps the holdings list but keeps full totals', () => {
  const profile = buildProfile({ ...sampleRaw, defi: null }, { now: FIXED_NOW, holdingLimit: 2 });
  assert.equal(profile.holdings.length, 2);
  assert.equal(profile.holdingsTruncated, true);
  assert.equal(profile.tokenCount, 7);
  close(profile.totalValueUsd, sampleRaw.balances.reduce((sum, t) => sum + t.amount * t.price, 0));
});

test('helpers: stablecoin detection, reason text', () => {
  assert.equal(isStablecoin('usdc'), true);
  assert.equal(isStablecoin('USD1'), true);
  assert.equal(isStablecoin('ETH'), false);
  assert.equal(reasonText({ code: 'plan_required' }), 'this CoinStats plan does not include that endpoint');
  assert.equal(reasonText({ code: 'api_error', status: 500 }), 'CoinStats returned HTTP 500');
  assert.equal(reasonText(null), '');
});
