// Pure text formatting and the plain-language explanation builder.
// No network access here, so everything in this file is easy to test.

import { chainLabel } from './chains.js';

const ZERO_WIDTH = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EXPLORER_LIKE = /^(0x[0-9a-fA-F]{16,}|[1-9A-HJ-NP-Za-km-z]{32,})$/;
const COMMON_METHODS = new Set([
  'transfer',
  'transferfrom',
  'transferFrom',
  'approve',
  'increaseAllowance',
  'multicall',
  'execute',
  'deposit',
  'withdraw',
  'claim',
  'swap',
]);

function num(value) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function trimZeros(text) {
  return text.replace(/\.?0+$/, '') || '0';
}

/** Clean a token symbol for display. Hides zero-width spoof characters and contract-like "symbols". */
export function cleanSymbol(symbol, name = '') {
  const clean = (v) => String(v ?? '').replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
  let s = clean(symbol);
  if (!s) s = clean(name);
  if (!s || EXPLORER_LIKE.test(s)) return 'unknown token';
  if (s.length > 14) return `${s.slice(0, 12)}…`;
  return s;
}

export function formatUsd(value, { compact = false } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'n/a';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs === 0) return '$0';
  if (compact && abs >= 1e6) {
    if (abs >= 1e12) return `${sign}$${trimZeros((abs / 1e12).toFixed(2))}T`;
    if (abs >= 1e9) return `${sign}$${trimZeros((abs / 1e9).toFixed(2))}B`;
    return `${sign}$${trimZeros((abs / 1e6).toFixed(2))}M`;
  }
  if (abs < 0.01) return `${sign}<$0.01`;
  return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPct(value, { signed = true, digits = 1 } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'n/a';
  const rounded = Number(n.toFixed(digits));
  const body = `${Math.abs(rounded).toFixed(digits)}%`;
  if (!signed) return `${rounded < 0 ? '-' : ''}${body}`;
  if (rounded > 0) return `+${body}`;
  if (rounded < 0) return `-${body}`;
  return body;
}

export function formatAmount(value, symbol = '') {
  const n = Number(value);
  const suffix = symbol ? ` ${symbol}` : '';
  if (!Number.isFinite(n)) return `unknown${suffix}`;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  let str;
  if (abs >= 1e9) str = `${trimZeros((abs / 1e9).toFixed(2))}B`;
  else if (abs >= 1e6) str = `${trimZeros((abs / 1e6).toFixed(2))}M`;
  else if (abs >= 1000) str = abs.toLocaleString('en-US', { maximumFractionDigits: 2 });
  else if (abs >= 1) str = trimZeros(abs.toFixed(4));
  else if (abs >= 0.000001) str = trimZeros(abs.toFixed(6));
  else if (abs > 0) str = '<0.000001';
  else str = '0';
  return `${sign}${str}${suffix}`;
}

export function formatDate(value) {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return 'an unknown date';
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function shortAddress(address) {
  const a = String(address ?? '');
  if (!a) return 'unknown';
  if (a.length <= 14) return a;
  if (/^0x/i.test(a)) return `${a.slice(0, 6)}…${a.slice(-4)}`;
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

export function joinList(items, conjunction = 'and') {
  const list = items.filter((item) => item !== undefined && item !== null && item !== '');
  if (list.length === 0) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} ${conjunction} ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} ${conjunction} ${list[list.length - 1]}`;
}

export function daysAgoText(days) {
  const n = Number(days);
  if (!Number.isFinite(n) || n < 0) return 'recently';
  if (n === 0) return 'less than a day ago';
  if (n === 1) return 'yesterday';
  return `${n} days ago`;
}

function direction(value, flatAt = 0.05) {
  if (value > flatAt) return 'up';
  if (value < -flatAt) return 'down';
  return 'flat';
}

function periodText(days) {
  const n = Math.round(Number(days) || 0);
  return n >= 27 && n <= 32 ? 'in the last 30 days' : `over the last ${n} days`;
}

function chainsCheckedText(chains) {
  if (!chains || chains.length === 0) return '';
  if (chains.includes('all') || chains.includes('forceall')) return 'all supported chains';
  return joinList(chains.map((id) => chainLabel(id)));
}

function tokenCountText(n) {
  return `${n} token${n === 1 ? '' : 's'}`;
}

/** One entry per symbol, chains merged. Uses profile.topSymbols when present. */
function symbolBreakdown(profile) {
  if (Array.isArray(profile?.topSymbols) && profile.topSymbols.length) return profile.topSymbols;
  const holdings = Array.isArray(profile?.holdings) ? profile.holdings : [];
  const total = num(profile?.totalValueUsd);
  const merged = new Map();
  for (const token of holdings) {
    const symbol = token?.symbol || 'unknown token';
    merged.set(symbol, (merged.get(symbol) ?? 0) + num(token?.valueUsd));
  }
  return [...merged.entries()]
    .map(([symbol, valueUsd]) => ({ symbol, valueUsd, share: total > 0 ? valueUsd / total : 0 }))
    .sort((a, b) => b.valueUsd - a.valueUsd);
}

function chainCountText(n) {
  return `${n} chain${n === 1 ? '' : 's'}`;
}

const TX_GROUPS = {
  received: 'received',
  sent: 'sent',
  trade: 'trades',
  trades: 'trades',
  swap: 'trades',
  swapped: 'trades',
  approve: 'approvals',
  approval: 'approvals',
  approvals: 'approvals',
  mint: 'mints',
  minted: 'mints',
  burn: 'burns',
  burned: 'burns',
};

function typeMixText(typeCounts = {}) {
  const groups = new Map();
  for (const [type, count] of Object.entries(typeCounts)) {
    const lower = String(type).toLowerCase();
    const group = TX_GROUPS[lower] ?? lower;
    groups.set(group, (groups.get(group) ?? 0) + count);
  }
  const parts = [...groups.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([group, count]) => {
      const word = count === 1 && ['trades', 'approvals', 'mints', 'burns'].includes(group) ? group.slice(0, -1) : group;
      return `${count} ${word}`;
    });
  return joinList(parts);
}

const VERBS = {
  received: 'Received',
  sent: 'Sent',
  trade: 'Traded',
  swap: 'Swapped',
  swapped: 'Swapped',
  approve: 'Approved',
  approval: 'Approved',
  mint: 'Minted',
  burn: 'Burned',
  deposit: 'Deposited',
  withdraw: 'Withdrew',
};

function recentMoveText(move) {
  const lower = String(move.type ?? '').toLowerCase();
  const verb = VERBS[lower] ?? (move.type ? String(move.type) : 'Moved');
  const symbol = cleanSymbol(move.symbol);
  let line = `${verb} ${formatAmount(move.amount, symbol)}`;
  if (Number(move.valueUsd) >= 0.01) line += ` (about ${formatUsd(move.valueUsd)})`;
  if (move.protocolName) line += ` via ${move.protocolName}`;
  else if (move.methodName && !COMMON_METHODS.has(move.methodName)) line += ` (${move.methodName})`;
  return line;
}

/**
 * Turn a wallet profile (see analyze.js) into a plain-language explanation.
 * Returns { headline, oneLiner, sections, notes, text }.
 */
export function buildExplanation(profile) {
  const p = profile ?? {};
  const total = num(p.totalValueUsd);
  const hasValue = total >= 0.01;
  const holdings = Array.isArray(p.holdings) ? p.holdings : [];
  // One entry per symbol, with chains merged (ETH on two chains is one holding here).
  const symbolTop = symbolBreakdown(p).slice(0, 3);
  const chains = Array.isArray(p.chainsUsed) ? p.chainsUsed : [];
  const notes = [...(p.notes ?? [])];
  const thin = Array.isArray(p.thinlyTraded) ? p.thinlyTraded : [];
  if (thin.length) {
    const symbols = [...new Set(thin.map((t) => t.symbol))];
    notes.unshift(
      `Heads up: ${joinList(symbols)} ${symbols.length === 1 ? 'is' : 'are'} a large share of the value but trade very little in 24 hours. That dollar value may be hard to realise.`,
    );
  }
  const perf = p.performance ?? null;
  const act = p.activity ?? null;
  const pnl = p.pnl ?? null;
  const defi = p.defi ?? null;
  const stableShare = num(p.stablecoinShare);
  const dustCount = num(p.dustCount);

  // ---- Headline ----
  let headline;
  if (holdings.length === 0) headline = 'This wallet looks empty on the chains checked.';
  else if (total < 0.01) headline = 'This wallet holds only dust: every token is worth less than a cent.';
  else {
    const names = symbolTop.slice(0, 2).map((h) => h.symbol || 'unknown token');
    headline = `This wallet holds about ${formatUsd(total, { compact: true })}, mostly ${joinList(names)}.`;
  }

  // ---- One-liner ----
  const oneParts = [];
  if (holdings.length === 0) {
    oneParts.push('holds no tokens on the chains checked');
  } else if (total >= 0.01) {
    oneParts.push(`holds about ${formatUsd(total, { compact: true })}, mostly ${symbolTop[0]?.symbol || 'unknown token'}`);
  } else {
    oneParts.push('holds only dust: no token is worth more than a cent');
  }
  if (hasValue && perf && perf.changePct !== null && perf.changePct !== undefined) {
    const dir = direction(perf.changePct, 5);
    const move = dir === 'flat' ? `almost flat ${periodText(perf.periodDays)}` : `${dir} ${formatPct(Math.abs(perf.changePct), { signed: false })} ${periodText(perf.periodDays)}`;
    oneParts.push(`${move} on ${perf.chainLabel}`);
  }
  if (act && act.count > 0) oneParts.push(`last active on ${act.chainLabel} ${daysAgoText(act.lastDaysAgo)}`);
  const oneLiner = `This wallet ${oneParts.join('; ')}.`;

  // ---- In short ----
  const short = [];
  if (holdings.length && symbolTop[0] && total >= 0.01) {
    if (symbolTop[0].share >= 0.7) short.push(`It is a concentrated wallet: most of its value moves with ${symbolTop[0].symbol}.`);
    else if (symbolTop[0].share <= 0.3 && symbolTop.length >= 4) short.push('It is fairly spread out: no single token is more than 30% of the value.');
    if (stableShare >= 0.5) short.push('Most of it sits in stablecoins.');
  }
  if (act && act.count > 0) {
    if (act.lastDaysAgo <= 7) short.push(`It is active: the last move on ${act.chainLabel} was ${daysAgoText(act.lastDaysAgo)}.`);
    else if (act.lastDaysAgo <= 30) short.push(`It is lightly active: the last move on ${act.chainLabel} was ${act.lastDaysAgo} days ago.`);
    else short.push(`It has been quiet for ${act.lastDaysAgo} days on ${act.chainLabel}.`);
  }
  if (hasValue && perf && perf.changePct !== null && perf.changePct !== undefined) {
    const dir = direction(perf.changePct, 5);
    if (dir === 'up') short.push(`Its value on ${perf.chainLabel} rose ${formatPct(perf.changePct, { signed: false })} ${periodText(perf.periodDays)}.`);
    else if (dir === 'down') short.push(`Its value on ${perf.chainLabel} fell ${formatPct(Math.abs(perf.changePct), { signed: false })} ${periodText(perf.periodDays)}.`);
    else short.push(`Its value on ${perf.chainLabel} was almost flat ${periodText(perf.periodDays)}.`);
  }
  if (short.length === 0) short.push('CoinStats returned little data for this wallet.');

  // ---- Holdings ----
  const holdingsLines = [];
  const tokenCount = p.tokenCount ?? holdings.length;
  if (holdings.length === 0) {
    holdingsLines.push(`No token balances were found on ${chainsCheckedText(p.chainsChecked) || 'the chains checked'}.`);
  } else if (total < 0.01) {
    holdingsLines.push(
      `Total value is under $0.01: the wallet holds only dust (${tokenCountText(tokenCount)} on ${chainCountText(p.chainsUsedCount ?? chains.length)}).`,
    );
  } else {
    let first = `Total value: ${formatUsd(total)} across ${chainCountText(p.chainsUsedCount ?? chains.length)} in ${tokenCountText(tokenCount)}.`;
    if (dustCount >= 10 && dustCount / holdings.length >= 0.25) {
      first += ` ${dustCount} of them are worth less than a cent each.`;
    }
    holdingsLines.push(first);

    if (symbolTop[0].share >= 0.5) {
      let line = `Most of the value is in ${symbolTop[0].symbol} (${formatPct(symbolTop[0].share * 100, { signed: false })}).`;
      if (symbolTop[1]) line += ` The next largest is ${symbolTop[1].symbol} (${formatPct(symbolTop[1].share * 100, { signed: false })}).`;
      holdingsLines.push(line);
    } else {
      holdingsLines.push(`The largest holdings are ${joinList(symbolTop.map((h) => `${h.symbol} (${formatPct(h.share * 100, { signed: false })})`))}.`);
    }

    if (chains.length > 1) {
      holdingsLines.push(`By chain: ${joinList(chains.map((c) => `${c.label} ${formatPct(c.share * 100, { signed: false })}`))}.`);
    }
    if (stableShare >= 0.5) {
      holdingsLines.push(`About ${formatPct(stableShare * 100, { signed: false })} of the value is in stablecoins, so most of the wallet behaves like cash.`);
    } else if (stableShare >= 0.1) {
      holdingsLines.push(`Stablecoins make up about ${formatPct(stableShare * 100, { signed: false })} of the value.`);
    }
  }

  // ---- Performance ----
  const perfLines = [];
  if (holdings.length === 0) {
    perfLines.push('No performance figures: the wallet holds no tokens.');
  } else if (!hasValue) {
    perfLines.push('The total value is under $0.01, so performance figures are not meaningful.');
  } else {
    if (perf && perf.changePct !== null && perf.changePct !== undefined) {
      const dir = direction(perf.changePct);
      let line = `${perf.chainLabel}: ${formatUsd(perf.startUsd)} to ${formatUsd(perf.endUsd)} ${periodText(perf.periodDays)}, `;
      line += dir === 'flat' ? 'almost no change.' : `${dir} ${formatPct(Math.abs(perf.changePct), { signed: false })}.`;
      perfLines.push(line);
      if (perf.change7dPct !== null && perf.change7dPct !== undefined) {
        const dir7 = direction(perf.change7dPct);
        perfLines.push(
          dir7 === 'flat'
            ? 'Over the last 7 days it was almost flat.'
            : `Over the last 7 days it went ${dir7} ${formatPct(Math.abs(perf.change7dPct), { signed: false })}.`,
        );
      }
    } else if (!perf) {
      perfLines.push('30-day value history is not available for this wallet.');
    }
    if (p.change24hPct !== null && p.change24hPct !== undefined) {
      const dir = direction(p.change24hPct);
      perfLines.push(
        dir === 'flat'
          ? 'In the last 24 hours, the holdings were almost flat (weighted by value).'
          : `In the last 24 hours, the holdings moved ${dir} about ${formatPct(Math.abs(p.change24hPct), { signed: false })} (weighted by value).`,
      );
    }
    if (pnl && pnl.estimatedProfitUsd !== null && pnl.estimatedProfitUsd !== undefined) {
      const kind = pnl.estimatedProfitUsd >= 0 ? 'gain' : 'loss';
      perfLines.push(
        `CoinStats' profit and loss tracker for ${pnl.chainLabel}: cost basis ${formatUsd(pnl.totalCostUsd)}, current value ${formatUsd(pnl.totalValueUsd)}. That is an unrealized ${kind} of about ${formatUsd(Math.abs(pnl.estimatedProfitUsd))} (${formatPct(Math.abs(pnl.estimatedProfitPct), { signed: false })}).`,
      );
      if (pnl.roughCostBasis) {
        perfLines.push('Treat the cost basis as rough: it comes from synced transactions, so transfers in, airdrops and spam tokens can distort it.');
      }
    } else if (pnl && pnl.costBasisNote === 'implausible') {
      perfLines.push(`CoinStats' cost basis for ${pnl.chainLabel} looks unreliable (this happens when tokens arrive by transfer or airdrop), so no profit and loss figure is shown.`);
    } else if (pnl) {
      perfLines.push(`CoinStats has no usable cost basis for this wallet on ${pnl.chainLabel}, so no profit and loss figure is shown.`);
    }
  }

  // ---- Activity ----
  const actLines = [];
  if (act && act.count > 0) {
    const scope = act.hasMore
      ? `returned the latest ${act.count} transactions (there may be more)`
      : `returned ${act.count} transaction${act.count === 1 ? '' : 's'}`;
    actLines.push(`On ${act.chainLabel}, CoinStats ${scope}, from ${formatDate(act.firstDate)} to ${formatDate(act.lastDate)}.`);
    actLines.push(`The most recent move was ${daysAgoText(act.lastDaysAgo)} (${formatDate(act.lastDate)}).`);
    const mix = typeMixText(act.typeCounts);
    if (mix) actLines.push(`Mix: ${mix}.`);
    if (act.topSymbols?.length) actLines.push(`Tokens seen most often: ${joinList(act.topSymbols)}.`);
    if (act.recent?.length) {
      actLines.push('Latest moves:');
      for (const move of act.recent.slice(0, 4)) actLines.push(`- ${formatDate(move.date)}: ${recentMoveText(move)}`);
    }
  } else if (act && act.count === 0) {
    actLines.push(`No transactions were found on ${act.chainLabel}.`);
  } else {
    actLines.push('Activity is not available for this wallet right now.');
  }

  // ---- DeFi ----
  const defiLines = [];
  if (defi?.available && defi.protocols?.length) {
    defiLines.push(
      `DeFi positions total ${formatUsd(defi.totalUsd, { compact: true })} across ${defi.protocolCount} protocol${defi.protocolCount === 1 ? '' : 's'}.`,
    );
    for (const protocol of defi.protocols.slice(0, 5)) {
      const parts = (protocol.investments ?? [])
        .slice(0, 3)
        .map((inv) => `${String(inv.name ?? '').toLowerCase()}${inv.symbols ? ` ${inv.symbols}` : ''}`.trim());
      let line = `- ${protocol.name} on ${protocol.chain}: ${formatUsd(protocol.valueUsd)}`;
      if (parts.length) line += ` (${parts.join(', ')})`;
      defiLines.push(line);
    }
  } else if (defi?.available) {
    defiLines.push('CoinStats found no DeFi positions for this wallet.');
  }

  const sections = [
    { title: 'Holdings', lines: holdingsLines },
    { title: 'Performance', lines: perfLines },
    { title: 'Activity', lines: actLines },
  ];
  if (defiLines.length) sections.push({ title: 'DeFi', lines: defiLines });

  // ---- Text ----
  const out = [];
  out.push(`# Wallet ${shortAddress(p.address)}`);
  const metaBits = [];
  const checked = chainsCheckedText(p.chainsChecked);
  if (checked) metaBits.push(`Chains checked: ${checked}`);
  if (p.generatedAt) metaBits.push(`CoinStats data from ${formatDate(p.generatedAt)}`);
  if (metaBits.length) out.push(`_${metaBits.join(' · ')}_`);
  out.push('');
  out.push(`**${oneLiner}**`);
  out.push('');
  out.push(`**In short:** ${short.join(' ')}`);
  for (const section of sections) {
    if (!section.lines.length) continue;
    out.push('', `## ${section.title}`);
    for (const line of section.lines) out.push(line);
  }
  if (notes.length) {
    out.push('', '## Notes');
    for (const note of notes) out.push(`- ${note}`);
  }

  return { headline, oneLiner, sections, notes, text: out.join('\n') };
}
