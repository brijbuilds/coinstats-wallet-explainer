// Turns raw CoinStats API responses into one wallet profile.
// `fetchWalletData` does the network calls; `buildProfile` is pure and testable.

import { CoinstatsError } from './coinstats.js';
import { chainFromToken, chainLabel, resolveChains } from './chains.js';
import { cleanSymbol } from './format.js';

const DAY_MS = 86400000;

const STABLECOINS = new Set([
  'USDC', 'USDT', 'DAI', 'USD1', 'FDUSD', 'TUSD', 'USDS', 'USDE', 'PYUSD', 'BUSD',
  'GUSD', 'USDP', 'USDD', 'CRVUSD', 'GHO', 'LUSD', 'FRAX', 'RLUSD', 'USDG', 'EURC', 'EURT', 'UST', 'USTC',
]);

function num(value) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function isStablecoin(symbol) {
  return STABLECOINS.has(String(symbol ?? '').toUpperCase());
}

function tokenValue(token) {
  return num(token?.amount) * num(token?.price);
}

function toErrorInfo(err) {
  if (err instanceof CoinstatsError) {
    return { code: err.code, status: err.status, message: err.message };
  }
  return { code: 'error', status: 0, message: String(err?.message ?? err) };
}

/** Plain-English reason for a skipped or failed sub-request. */
export function reasonText(error) {
  if (!error) return '';
  switch (error.code) {
    case 'plan_required':
      return 'this CoinStats plan does not include that endpoint';
    case 'syncing':
      return 'CoinStats is still syncing this wallet';
    case 'not_synced':
      return 'transactions are not synced yet';
    case 'unauthorized':
      return 'the API key was rejected';
    case 'forbidden':
      return 'this CoinStats plan does not allow that request';
    case 'rate_limited':
      return 'the CoinStats rate limit was reached, try again shortly';
    case 'network':
      return 'the network request to CoinStats failed';
    case 'not_found':
      return 'CoinStats has no data for this wallet';
    default:
      return error.status ? `CoinStats returned HTTP ${error.status}` : 'CoinStats returned an error';
  }
}

/**
 * Fetch everything the explainer needs for one wallet.
 * Calls are made one by one, so the client's rate limiter keeps us under the
 * free plan limit of 2 requests per second.
 */
export async function fetchWalletData(
  client,
  {
    address,
    chain,
    chains,
    all = false,
    includeActivity = true,
    includeDefi = true,
    txLimit = 100,
    now = () => Date.now(),
    syncWaitMs = 20000,
    syncPollMs = 2500,
  } = {},
) {
  const trimmed = String(address ?? '').trim();
  const { type, chains: requested, primaryHint } = resolveChains(trimmed, { chain, chains, all });

  const balances = await client.balance(trimmed, requested.join(','));
  if (!Array.isArray(balances)) {
    throw new CoinstatsError('CoinStats returned an unexpected balance response.', {
      code: 'bad_response',
      endpoint: '/wallet/balance',
    });
  }

  // Rank chains by value so the follow-up calls (chart, P&L, activity, DeFi)
  // go to the chain that holds most of the wallet. Those endpoints take one chain.
  const totals = new Map();
  for (const token of balances) {
    const id = chainFromToken(token);
    totals.set(id, (totals.get(id) ?? 0) + tokenValue(token));
  }
  const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  let primaryChain = ranked.find(([, value]) => value > 0)?.[0];
  if (!primaryChain) primaryChain = primaryHint ?? (type === 'evm' ? 'ethereum' : type);

  const errors = { chart: null, pnl: null, defi: null, transactions: null };

  // Activity first: a first-time wallet needs a sync (PATCH), and the P&L
  // endpoint also wants synced transactions.
  let transactions = null;
  let transactionsMeta = null;
  if (includeActivity) {
    try {
      const data = await client.syncedTransactions(trimmed, primaryChain, {
        limit: txLimit,
        waitMs: syncWaitMs,
        pollMs: syncPollMs,
      });
      transactionsMeta = { limit: txLimit, meta: data.meta ?? null, syncStarted: !!data.syncStarted };
      if (data.synced) transactions = Array.isArray(data.result) ? data.result : [];
      else errors.transactions = { code: 'syncing', status: 0 };
    } catch (err) {
      errors.transactions = toErrorInfo(err);
    }
  }

  let chart = null;
  try {
    const data = await client.chart(trimmed, primaryChain, '1m');
    chart = Array.isArray(data?.result) ? data.result : Array.isArray(data) ? data : null;
  } catch (err) {
    errors.chart = toErrorInfo(err);
  }

  let pnl = null;
  try {
    pnl = await client.pnl(trimmed, primaryChain);
  } catch (err) {
    errors.pnl = toErrorInfo(err);
  }

  let defi = null;
  if (includeDefi) {
    try {
      defi = await client.defi(trimmed, primaryChain);
    } catch (err) {
      errors.defi = toErrorInfo(err);
    }
  }

  return {
    address: trimmed,
    addressType: type,
    chainsRequested: requested,
    fetchedAt: new Date(now()).toISOString(),
    balances,
    primaryChain,
    chart,
    pnl,
    defi,
    transactions,
    transactionsMeta,
    errors,
  };
}

function buildPerformance(chart, chainId) {
  const points = (Array.isArray(chart) ? chart : [])
    .map((point) =>
      Array.isArray(point) ? { ts: num(point[0]), usd: num(point[1]) } : null,
    )
    .filter((point) => point && point.ts > 0 && point.usd >= 0)
    .sort((a, b) => a.ts - b.ts);
  if (points.length < 2) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const changeUsd = last.usd - first.usd;
  const changePct = first.usd > 0 ? (changeUsd / first.usd) * 100 : null;

  // Value 7 days before the last point (the 1m chart has about one point per day).
  const weekTarget = last.ts - 7 * DAY_MS;
  let weekPoint = null;
  for (const point of points) {
    if (point.ts <= weekTarget) weekPoint = point;
    else break;
  }
  const change7dPct = weekPoint && weekPoint.usd > 0 ? (last.usd / weekPoint.usd - 1) * 100 : null;

  return {
    chain: chainId,
    chainLabel: chainLabel(chainId),
    periodDays: Math.max(1, Math.round((last.ts - first.ts) / DAY_MS)),
    startUsd: first.usd,
    endUsd: last.usd,
    changeUsd,
    changePct,
    change7dPct,
    from: new Date(first.ts).toISOString(),
    to: new Date(last.ts).toISOString(),
  };
}

function buildPnl(pnl, chainId) {
  const summary = pnl?.summary;
  if (!summary) return null;
  const totalValueUsd = num(summary.totalValue?.USD);
  const totalCostUsd = num(summary.totalCost?.USD);
  const hasCost = Number.isFinite(totalValueUsd) && Number.isFinite(totalCostUsd) && totalValueUsd > 0 && totalCostUsd > 0;
  // A cost basis more than 50x the current value is almost always broken data
  // (huge transfers in, airdrops, or spam tokens), not a real result.
  const usable = hasCost && totalCostUsd <= totalValueUsd * 50;
  const estimatedProfitUsd = usable ? totalValueUsd - totalCostUsd : null;
  const estimatedProfitPct = usable ? (estimatedProfitUsd / totalCostUsd) * 100 : null;
  const realized = summary.profit?.realized?.USD;
  return {
    chain: chainId,
    chainLabel: chainLabel(chainId),
    totalValueUsd,
    totalCostUsd: usable ? totalCostUsd : null,
    estimatedProfitUsd,
    estimatedProfitPct,
    costBasisUsable: usable,
    costBasisNote: usable ? null : hasCost ? 'implausible' : 'missing',
    realizedUsd: Number.isFinite(Number(realized)) ? Number(realized) : null,
    itemCount: Array.isArray(pnl.result) ? pnl.result.length : 0,
    // Very large moves usually mean airdrops, transfers in, or spam tokens.
    roughCostBasis: usable ? Math.abs(estimatedProfitPct) > 500 : false,
  };
}

function buildActivity(transactions, meta, chainId, nowMs) {
  const list = Array.isArray(transactions) ? transactions : [];
  const typeCounts = {};
  const symbolCounts = new Map();

  for (const tx of list) {
    const type = tx?.type ? String(tx.type) : 'Unknown';
    typeCounts[type] = (typeCounts[type] ?? 0) + 1;

    const symbol = cleanSymbol(tx?.coinData?.symbol ?? tx?.transactions?.[0]?.items?.[0]?.coin?.symbol);
    if (symbol !== 'unknown token') symbolCounts.set(symbol, (symbolCounts.get(symbol) ?? 0) + 1);
  }

  const sorted = [...list].sort((a, b) => new Date(b?.date ?? 0) - new Date(a?.date ?? 0));
  const recent = sorted.slice(0, 5).map((tx) => {
    const item = tx?.transactions?.[0]?.items?.[0] ?? {};
    const count = tx?.coinData?.count ?? item.count;
    const value = tx?.coinData?.currentValue ?? item.totalWorth;
    return {
      date: tx?.date ?? null,
      type: tx?.type ?? 'Unknown',
      symbol: cleanSymbol(tx?.coinData?.symbol ?? item.coin?.symbol, item.coin?.name),
      amount: Math.abs(num(count)),
      valueUsd: num(value),
      protocolName: tx?.protocolName ?? null,
      methodName: tx?.methodName ?? null,
      hash: tx?.hash?.id ?? null,
      explorerUrl: tx?.hash?.explorerUrl ?? null,
    };
  });

  const dates = list.map((tx) => new Date(tx?.date ?? 0).getTime()).filter((t) => Number.isFinite(t) && t > 0);
  const lastDate = dates.length ? new Date(Math.max(...dates)) : null;
  const firstDate = dates.length ? new Date(Math.min(...dates)) : null;
  const lastDaysAgo = lastDate ? Math.max(0, Math.floor((nowMs - lastDate.getTime()) / DAY_MS)) : null;
  const limit = meta?.limit ?? null;

  const received = (typeCounts.Received ?? 0) + (typeCounts.received ?? 0);
  const sent = (typeCounts.Sent ?? 0) + (typeCounts.sent ?? 0);
  const trades =
    (typeCounts.Trade ?? 0) + (typeCounts.Swap ?? 0) + (typeCounts.swap ?? 0) + (typeCounts.trade ?? 0);
  const approvals = (typeCounts.Approve ?? 0) + (typeCounts.Approval ?? 0) + (typeCounts.approve ?? 0);
  const other = Math.max(0, list.length - received - sent - trades - approvals);

  const topSymbols = [...symbolCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([symbol]) => symbol);

  return {
    chain: chainId,
    chainLabel: chainLabel(chainId),
    synced: true,
    count: list.length,
    hasMore: limit !== null && list.length >= limit,
    firstDate: firstDate ? firstDate.toISOString() : null,
    lastDate: lastDate ? lastDate.toISOString() : null,
    lastDaysAgo,
    spanDays: firstDate && lastDate ? Math.max(0, Math.round((lastDate - firstDate) / DAY_MS)) : 0,
    typeCounts,
    received,
    sent,
    trades,
    approvals,
    other,
    topSymbols,
    recent,
    syncStarted: !!meta?.syncStarted,
  };
}

function buildDefi(defi, defiError) {
  if (defiError) {
    return {
      available: false,
      reason: defiError.code === 'plan_required' ? 'plan_required' : 'error',
      totalUsd: 0,
      protocolCount: 0,
      protocols: [],
      failedChains: [],
    };
  }
  if (!defi) return { available: false, reason: 'skipped', totalUsd: 0, protocolCount: 0, protocols: [], failedChains: [] };

  const protocols = (Array.isArray(defi.protocols) ? defi.protocols : [])
    .map((protocol) => ({
      name: protocol?.name ?? 'Unknown protocol',
      chain: chainLabel(protocol?.connectionId ?? protocol?.chain),
      connectionId: protocol?.connectionId ?? null,
      valueUsd: num(protocol?.totalValue?.USD),
      investments: (Array.isArray(protocol?.investments) ? protocol.investments : []).map((inv) => ({
        name: inv?.name ?? 'Position',
        symbols: inv?.symbols ?? '',
        valueUsd: num(inv?.value?.USD),
      })),
    }))
    .filter((protocol) => protocol.valueUsd > 0)
    .sort((a, b) => b.valueUsd - a.valueUsd);

  return {
    available: true,
    reason: null,
    totalUsd: num(defi.totalAssets?.USD),
    protocolCount: protocols.length,
    protocols,
    failedChains: Array.isArray(defi.failedChains) ? defi.failedChains : [],
  };
}

/**
 * Build the structured wallet profile from `fetchWalletData` output.
 * `holdings` is capped at 20 entries; totals always cover every token.
 */
export function buildProfile(raw, { now = Date.now(), holdingLimit = 20 } = {}) {
  const balances = Array.isArray(raw?.balances) ? raw.balances : [];
  const allHoldings = balances
    .map((token) => {
      const amount = num(token?.amount);
      const price = num(token?.price);
      const connectionId = chainFromToken(token);
      const symbolRaw = token?.symbol || token?.name || '';
      return {
        symbol: cleanSymbol(token?.symbol, token?.name),
        name: token?.name ?? '',
        amount,
        price,
        valueUsd: amount * price,
        change24hPct: Number.isFinite(Number(token?.pCh24h)) ? Number(token.pCh24h) : null,
        volume24hUsd: Number.isFinite(Number(token?.volume)) ? Number(token.volume) : null,
        chain: chainLabel(connectionId),
        connectionId,
        contractAddress: token?.contractAddress ?? null,
        _stable: isStablecoin(symbolRaw),
      };
    })
    .filter((token) => token.amount > 0)
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const totalValueUsd = allHoldings.reduce((sum, token) => sum + token.valueUsd, 0);
  const share = (value) => (totalValueUsd > 0 ? value / totalValueUsd : 0);

  let stableValue = 0;
  let weightedSum = 0;
  let weightedBase = 0;
  const chainTotals = new Map();
  for (const token of allHoldings) {
    if (token._stable) stableValue += token.valueUsd;
    if (token.change24hPct !== null && token.valueUsd > 0) {
      weightedSum += token.valueUsd * token.change24hPct;
      weightedBase += token.valueUsd;
    }
    const current = chainTotals.get(token.connectionId) ?? { valueUsd: 0, tokenCount: 0 };
    current.valueUsd += token.valueUsd;
    current.tokenCount += 1;
    chainTotals.set(token.connectionId, current);
  }

  const chainsUsed = [...chainTotals.entries()]
    .map(([connectionId, info]) => ({
      connectionId,
      label: chainLabel(connectionId),
      valueUsd: info.valueUsd,
      tokenCount: info.tokenCount,
      share: share(info.valueUsd),
    }))
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const holdings = allHoldings.slice(0, holdingLimit).map(({ _stable, ...token }) => ({
    ...token,
    share: share(token.valueUsd),
  }));

  // Large holdings that barely trade are often airdropped or spam tokens whose
  // quoted price is not real money.
  const thinlyTraded = allHoldings
    .filter(
      (token) =>
        token.volume24hUsd !== null &&
        token.valueUsd >= 100 &&
        token.valueUsd >= totalValueUsd * 0.05 &&
        token.volume24hUsd < token.valueUsd * 0.02,
    )
    .map((token) => ({ symbol: token.symbol, valueUsd: token.valueUsd, volume24hUsd: token.volume24hUsd }));

  // Same symbol on several chains counts as one holding in the narrative.
  const symbolTotals = new Map();
  for (const token of allHoldings) {
    symbolTotals.set(token.symbol, (symbolTotals.get(token.symbol) ?? 0) + token.valueUsd);
  }
  const topSymbols = [...symbolTotals.entries()]
    .map(([symbol, valueUsd]) => ({ symbol, valueUsd, share: share(valueUsd) }))
    .sort((a, b) => b.valueUsd - a.valueUsd)
    .slice(0, 10);

  const primaryChain = raw.primaryChain ?? chainsUsed[0]?.connectionId ?? 'ethereum';
  const errorNotes = [];
  const errors = raw.errors ?? {};

  if (errors.transactions) {
    if (errors.transactions.code === 'syncing') {
      errorNotes.push('Transaction history is still syncing at CoinStats. Run the same request again in a minute to see activity.');
    } else {
      errorNotes.push(`Activity was skipped on ${chainLabel(primaryChain)}: ${reasonText(errors.transactions)}.`);
    }
  }
  if (errors.chart) {
    errorNotes.push(`30-day value history is not available on ${chainLabel(primaryChain)}: ${reasonText(errors.chart)}.`);
  }
  if (errors.pnl) {
    errorNotes.push(`Profit and loss is not available on ${chainLabel(primaryChain)}: ${reasonText(errors.pnl)}.`);
  }
  if (errors.defi) {
    errorNotes.push(
      errors.defi.code === 'plan_required'
        ? 'DeFi positions were skipped: this CoinStats plan does not include the DeFi endpoint.'
        : `DeFi positions could not be loaded on ${chainLabel(primaryChain)}: ${reasonText(errors.defi)}.`,
    );
  }
  if (chainsUsed.length > 1) {
    errorNotes.push(
      `30-day performance, profit and loss, activity and DeFi cover ${chainLabel(primaryChain)}, the chain with the largest value. Use --chain <name> to inspect another chain.`,
    );
  }

  const activity =
    errors.transactions || raw.transactions === null || raw.transactions === undefined
      ? null
      : buildActivity(raw.transactions, raw.transactionsMeta, primaryChain, now);

  return {
    address: raw.address,
    addressType: raw.addressType,
    generatedAt: raw.fetchedAt ?? new Date(now()).toISOString(),
    chainsChecked: raw.chainsRequested ?? [],
    primaryChain,
    totalValueUsd,
    tokenCount: allHoldings.length,
    dustCount: allHoldings.filter((token) => token.valueUsd < 0.01).length,
    holdingsTruncated: allHoldings.length > holdings.length,
    holdings,
    topSymbols,
    thinlyTraded,
    chainsUsed,
    chainsUsedCount: chainsUsed.length,
    stablecoinShare: share(stableValue),
    change24hPct: weightedBase > 0 ? weightedSum / weightedBase : null,
    performance: buildPerformance(raw.chart, primaryChain),
    pnl: buildPnl(raw.pnl, primaryChain),
    activity,
    defi: buildDefi(raw.defi, errors.defi),
    notes: errorNotes,
  };
}
