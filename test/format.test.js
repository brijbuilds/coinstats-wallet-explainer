import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExplanation,
  cleanSymbol,
  daysAgoText,
  formatAmount,
  formatDate,
  formatPct,
  formatUsd,
  joinList,
  shortAddress,
} from '../src/format.js';
import { buildProfile } from '../src/analyze.js';
import { brokenCostRaw, emptyRaw, FIXED_NOW, sampleDefi, sampleRaw } from './fixtures.js';

const profile = buildProfile({ ...sampleRaw, defi: null }, { now: FIXED_NOW });
const explanation = buildExplanation(profile);

test('formatUsd handles dollars, cents, negatives and compact values', () => {
  assert.equal(formatUsd(1234.5), '$1,234.50');
  assert.equal(formatUsd(-2.006), '-$2.01');
  assert.equal(formatUsd(0.001), '<$0.01');
  assert.equal(formatUsd(0), '$0');
  assert.equal(formatUsd(Number.NaN), 'n/a');
  assert.equal(formatUsd(12.0254), '$12.03');
  assert.equal(formatUsd(714922.77, { compact: true }), '$714,922.77');
  assert.equal(formatUsd(1_200_000, { compact: true }), '$1.2M');
  assert.equal(formatUsd(1_326_562_678.58, { compact: true }), '$1.33B');
  assert.equal(formatUsd(2_500_000_000_000, { compact: true }), '$2.5T');
});

test('formatPct adds a sign when asked and handles zero', () => {
  assert.equal(formatPct(4.12), '+4.1%');
  assert.equal(formatPct(-10.94), '-10.9%');
  assert.equal(formatPct(0), '0.0%');
  assert.equal(formatPct(-0.001), '0.0%');
  assert.equal(formatPct(63.47, { signed: false }), '63.5%');
  assert.equal(formatPct(Number.NaN), 'n/a');
});

test('formatAmount keeps small amounts readable and shortens large ones', () => {
  assert.equal(formatAmount(0.00018639177730941602, 'ETH'), '0.000186 ETH');
  assert.equal(formatAmount(24_362_396.82, 'MEGA'), '24.36M MEGA');
  assert.equal(formatAmount(15, 'SOL'), '15 SOL');
  assert.equal(formatAmount(-50, 'LA'), '-50 LA');
  assert.equal(formatAmount(0.5, 'X'), '0.5 X');
  assert.equal(formatAmount(0.0000001, 'X'), '<0.000001 X');
  assert.equal(formatAmount(0, 'USDC'), '0 USDC');
  assert.equal(formatAmount(Number.NaN, 'ETH'), 'unknown ETH');
});

test('date, address and list helpers', () => {
  assert.equal(formatDate('2026-12-27T16:08:23.000Z'), '27 Dec 2026');
  assert.equal(formatDate('nonsense'), 'an unknown date');
  assert.equal(shortAddress('0x72ee72e8445ab299e87727a12a5d3d2faad34da1'), '0x72ee…4da1');
  assert.equal(shortAddress('9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM'), '9WzD…AWWM');
  assert.equal(shortAddress('short'), 'short');
  assert.equal(joinList([]), '');
  assert.equal(joinList(['A']), 'A');
  assert.equal(joinList(['A', 'B']), 'A and B');
  assert.equal(joinList(['A', 'B', 'C']), 'A, B and C');
  assert.equal(daysAgoText(0), 'less than a day ago');
  assert.equal(daysAgoText(1), 'yesterday');
  assert.equal(daysAgoText(9), '9 days ago');
});

test('cleanSymbol strips spoof characters and hides contract-address symbols', () => {
  assert.equal(cleanSymbol('ᑌ\u200b\u200cЅ\u200b\u200cD\u200b\u200cᏟ'), 'ᑌЅDᏟ');
  assert.equal(cleanSymbol('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'), 'unknown token');
  assert.equal(cleanSymbol('0xff7d196021deab33ff4599f1f3fe67b3d2b36655'), 'unknown token');
  assert.equal(cleanSymbol('', 'Some Coin'), 'Some Coin');
  assert.equal(cleanSymbol('', ''), 'unknown token');
  assert.equal(cleanSymbol('Averyveryverylongsymbol'), 'Averyveryver…');
});

test('headline and one-liner match the target style', () => {
  assert.equal(explanation.headline, 'This wallet holds about $12.03, mostly ETH and USDC.');
  assert.equal(
    explanation.oneLiner,
    'This wallet holds about $12.03, mostly ETH; down 10.9% in the last 30 days on Base; last active on Base yesterday.',
  );
});

test('explanation text covers holdings, chains, performance, P&L and activity', () => {
  const text = explanation.text;
  assert.ok(text.startsWith('# Wallet 0x72ee…4da1'));
  assert.ok(text.includes('Chains checked: Ethereum, Base and Arbitrum'));
  assert.ok(text.includes('**This wallet holds about $12.03, mostly ETH; down 10.9% in the last 30 days on Base; last active on Base yesterday.**'));
  assert.ok(text.includes('**In short:** It is active: the last move on Base was yesterday. Its value on Base fell 10.9% in the last 30 days.'));

  assert.ok(text.includes('## Holdings'));
  assert.ok(text.includes('Total value: $12.03 across 3 chains in 7 tokens.'));
  assert.ok(text.includes('Most of the value is in ETH (63.8%). The next largest is USDC (34.0%).'));
  assert.ok(text.includes('By chain: Base 50.9%, Ethereum 45.0% and Arbitrum 4.2%.'));
  assert.ok(text.includes('Stablecoins make up about 34.0% of the value.'));

  assert.ok(text.includes('## Performance'));
  assert.ok(text.includes('Base: $7.05 to $6.27 in the last 30 days, down 10.9%.'));
  assert.ok(text.includes('Over the last 7 days it went down 3.7%.'));
  assert.ok(text.includes('In the last 24 hours, the holdings moved down about 0.5% (weighted by value).'));
  assert.ok(text.includes("CoinStats' profit and loss tracker for Base: cost basis $8.28, current value $6.27. That is an unrealized loss of about $2.01 (24.2%)."));
});

test('explanation text describes recent activity in plain words', () => {
  const text = explanation.text;
  assert.ok(text.includes('## Activity'));
  assert.ok(text.includes('On Base, CoinStats returned 4 transactions, from 20 Dec 2026 to 27 Dec 2026.'));
  assert.ok(text.includes('The most recent move was yesterday (27 Dec 2026).'));
  assert.ok(text.includes('Mix: 1 received, 1 trade, 1 sent and 1 approval.'));
  assert.ok(text.includes('Tokens seen most often: ETH and USDC.'));
  assert.ok(text.includes('- 27 Dec 2026: Received 0.000186 ETH (about $0.29)'));
  assert.ok(text.includes('- 26 Dec 2026: Traded 0.00996 USDC (about $0.01)'));
  assert.ok(text.includes('- 25 Dec 2026: Sent 0.000186 ETH (about $0.29) (swapAndStartBridgeTokensViaStargate)'));
  assert.ok(text.includes('- 20 Dec 2026: Approved 0 USDC via Stargate'));
});

test('explanation lists skipped parts and chain coverage notes', () => {
  const notes = explanation.notes.join('\n');
  assert.ok(explanation.text.includes('## Notes'));
  assert.ok(notes.includes('DeFi positions were skipped: this CoinStats plan does not include the DeFi endpoint.'));
  assert.ok(notes.includes('30-day performance, profit and loss, activity and DeFi cover Base, the chain with the largest value. Use --chain <name> to inspect another chain.'));
});

test('explanation text never leaks NaN, undefined or null', () => {
  for (const bad of ['NaN', 'undefined', 'null', '$Infinity']) {
    assert.ok(!explanation.text.includes(bad), `text should not contain ${bad}`);
  }
});

test('a wallet with no tokens gets an empty-wallet explanation', () => {
  const empty = buildExplanation(buildProfile(emptyRaw, { now: FIXED_NOW }));
  assert.equal(empty.headline, 'This wallet looks empty on the chains checked.');
  assert.equal(empty.oneLiner, 'This wallet holds no tokens on the chains checked.');
  assert.ok(empty.text.includes('No token balances were found on Ethereum, Base and Arbitrum.'));
  assert.ok(empty.text.includes('No performance figures: the wallet holds no tokens.'));
  assert.ok(empty.text.includes('No transactions were found on Ethereum.'));
  assert.ok(empty.text.includes('DeFi positions were skipped'));
  assert.ok(!empty.text.includes('NaN'));
  assert.ok(!empty.text.includes('Infinity'));
});

test('a dust-only wallet is described as dust, without meaningless percentages', () => {
  const dustRaw = {
    ...emptyRaw,
    balances: [{ coinId: 'dust', amount: 9, chain: 'base', connectionId: 'base-wallet', name: 'SpaceX', symbol: 'SPCX', price: 0, pCh24h: -100, volume: 424738 }],
    chart: [[FIXED_NOW - 5 * 86400000, 0.0002], [FIXED_NOW, 0.0001]],
  };
  const dust = buildExplanation(buildProfile(dustRaw, { now: FIXED_NOW }));
  assert.equal(dust.headline, 'This wallet holds only dust: every token is worth less than a cent.');
  assert.ok(dust.oneLiner.startsWith('This wallet holds only dust'));
  assert.ok(dust.text.includes('Total value is under $0.01: the wallet holds only dust (1 token on 1 chain).'));
  assert.ok(dust.text.includes('The total value is under $0.01, so performance figures are not meaningful.'));
  assert.ok(!dust.text.includes('%'));
});

test('a broken cost basis is called out instead of printing huge numbers', () => {
  const broken = buildExplanation(buildProfile({ ...brokenCostRaw, defi: null }, { now: FIXED_NOW }));
  assert.ok(broken.text.includes("CoinStats' cost basis for Solana looks unreliable"));
  assert.ok(broken.text.includes('no profit and loss figure is shown.'));
  assert.ok(!broken.text.includes('56515397'));
  assert.ok(broken.text.includes('This wallet holds about $15,500.00, mostly SOL;'));
});

test('a huge gain with a suspicious cost basis carries a caveat', () => {
  const raw = {
    ...sampleRaw,
    defi: null,
    pnl: { summary: { totalValue: { USD: 12.0 }, totalCost: { USD: 0.2 } }, result: [] },
  };
  const text = buildExplanation(buildProfile(raw, { now: FIXED_NOW })).text;
  assert.ok(text.includes('unrealized gain of about $11.80 (5900.0%)'));
  assert.ok(text.includes('Treat the cost basis as rough'));
});

test('thinly traded large holdings add a warning note', () => {
  const spam = {
    coinId: 'spam', amount: 1_000_000, chain: 'base', connectionId: 'base-wallet',
    name: 'Spam', symbol: 'SPAM', price: 0.01, pCh24h: 0, volume: 5,
  };
  const raw = { ...sampleRaw, balances: [...sampleRaw.balances, spam], defi: null };
  const result = buildExplanation(buildProfile(raw, { now: FIXED_NOW }));
  assert.ok(result.notes[0].startsWith('Heads up: SPAM is a large share of the value but trade very little in 24 hours.'));
  assert.ok(result.text.includes('## Notes'));
});

test('DeFi positions are listed when the API returns them', () => {
  const raw = { ...sampleRaw, defi: sampleDefi, errors: { ...sampleRaw.errors, defi: null } };
  const result = buildExplanation(buildProfile(raw, { now: FIXED_NOW }));
  assert.ok(result.text.includes('## DeFi'));
  assert.ok(result.text.includes('DeFi positions total $1,234.50 across 2 protocols.'));
  assert.ok(result.text.includes('- Aave V3 on Base: $1,000.00 (deposit USDC)'));
  assert.ok(result.text.includes('- Uniswap V3 on Base: $234.50 (liquidity ETH + USDC)'));
});

test('syncing and missing-data notes show up in the text', () => {
  const raw = {
    ...sampleRaw,
    defi: null,
    transactions: null,
    chart: null,
    pnl: null,
    errors: {
      chart: { code: 'not_found', status: 404 },
      pnl: { code: 'not_synced', status: 409 },
      defi: { code: 'plan_required', status: 403 },
      transactions: { code: 'syncing', status: 0 },
    },
  };
  const result = buildExplanation(buildProfile(raw, { now: FIXED_NOW }));
  assert.ok(result.text.includes('Activity is not available for this wallet right now.'));
  assert.ok(result.text.includes('30-day value history is not available for this wallet.'));
  assert.ok(result.text.includes('Transaction history is still syncing at CoinStats'));
  assert.ok(result.sections.every((section) => Array.isArray(section.lines)));
});

test('a single-chain wallet does not mention other chains', () => {
  const raw = {
    ...sampleRaw,
    chainsRequested: ['base-wallet'],
    balances: sampleRaw.balances.filter((t) => t.connectionId === 'base-wallet'),
    defi: null,
  };
  const result = buildExplanation(buildProfile(raw, { now: FIXED_NOW }));
  assert.ok(result.text.includes('_Chains checked: Base ·'));
  assert.ok(result.text.includes('across 1 chain in 4 tokens.'));
  assert.ok(!result.text.includes('By chain:'));
  assert.ok(!result.text.includes('the chain with the largest value'));
});

test('a flat wallet says "almost flat" instead of up or down', () => {
  const raw = {
    ...sampleRaw,
    defi: null,
    chart: [[FIXED_NOW - 30 * 86400000, 6.2], [FIXED_NOW - 7 * 86400000, 6.2], [FIXED_NOW, 6.20001]],
  };
  const result = buildExplanation(buildProfile(raw, { now: FIXED_NOW }));
  assert.ok(result.oneLiner.includes('almost flat in the last 30 days on Base'));
  assert.ok(result.text.includes('Base: $6.20 to $6.20 in the last 30 days, almost no change.'));
  assert.ok(result.text.includes('Over the last 7 days it was almost flat.'));
});
