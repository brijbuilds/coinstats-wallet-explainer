// Shared test data. Shapes follow real CoinStats API responses.

export const DAY_MS = 86400000;
export const FIXED_NOW = Date.parse('2026-12-28T20:00:00Z');

export const sampleRaw = {
  address: '0x72ee72e8445ab299e87727a12a5d3d2faad34da1',
  addressType: 'evm',
  chainsRequested: ['ethereum', 'base-wallet', 'arbitrum-wallet'],
  fetchedAt: new Date(FIXED_NOW).toISOString(),
  primaryChain: 'base-wallet',
  balances: [
    {
      coinId: 'ethereum', amount: 0.002662259053456326, chain: 'ethereum', connectionId: 'ethereum',
      name: 'Ethereum', symbol: 'ETH', price: 1556.76, pCh24h: -0.9, volume: 11000000000, rank: 2,
    },
    {
      coinId: 'ethereum', amount: 0.002263263206242524, chain: 'base', connectionId: 'base-wallet',
      name: 'Ethereum', symbol: 'ETH', price: 1556.76, pCh24h: -0.9, volume: 11000000000, rank: 2,
    },
    {
      coinId: 'usd-coin', amount: 2.326833, chain: 'base', connectionId: 'base-wallet',
      name: 'USD Coin', symbol: 'USDC', price: 0.9997, pCh24h: 0.01, volume: 5000000000, rank: 5,
    },
    {
      coinId: 'usd-coin', amount: 1.261593, chain: 'ethereum', connectionId: 'ethereum',
      name: 'USD Coin', symbol: 'USDC', price: 0.9997, pCh24h: 0.01, volume: 5000000000, rank: 5,
    },
    {
      coinId: 'aave', amount: 0.002887390249276976, chain: 'base', connectionId: 'base-wallet',
      name: 'Aave', symbol: 'AAVE', price: 93.61, pCh24h: 2.0, volume: 100000000, rank: 40,
    },
    {
      coinId: 'usd-coin', amount: 0.500129, chain: 'arbitrum-one', connectionId: 'arbitrum-wallet',
      name: 'USD Coin', symbol: 'USDC', price: 0.9997, pCh24h: 0.01, volume: 5000000000, rank: 5,
    },
    {
      coinId: 'dust', amount: 1000, chain: 'base', connectionId: 'base-wallet',
      name: 'Dust', symbol: 'DUST', price: 0, pCh24h: 0, volume: 10, rank: 9999,
    },
  ],
  chart: [
    [FIXED_NOW - 30 * DAY_MS, 7.0452],
    [FIXED_NOW - 23 * DAY_MS, 6.5154],
    [FIXED_NOW - 7 * DAY_MS, 6.5125],
    [FIXED_NOW - 1 * DAY_MS, 6.4],
    [FIXED_NOW, 6.2747],
  ],
  pnl: {
    summary: {
      totalValue: { USD: 6.2747 },
      totalCost: { USD: 8.2832 },
      profit: { realized: { USD: 0.05 }, unrealized: { USD: -2.0085 } },
    },
    result: [{ count: 0.002263263206242524, coin: { symbol: 'ETH' } }],
  },
  defi: null,
  transactions: [
    {
      type: 'Received', date: '2026-12-27T16:08:23.000Z', protocolName: null, methodName: 'transfer',
      coinData: { count: 0.00018639177730941602, symbol: 'ETH', currentValue: 0.29 },
      transactions: [{ action: 'Received', items: [{ count: 0.00018639177730941602, totalWorth: 0.29, fromAddress: '0xabc' }] }],
      hash: { id: '0x111', explorerUrl: 'https://basescan.org/tx/0x111' },
    },
    {
      type: 'Trade', date: '2026-12-26T10:00:00.000Z', protocolName: null, methodName: 'multicall',
      coinData: { count: 0.00996, symbol: 'USDC', currentValue: 0.01 },
      transactions: [{ action: 'Sent', items: [{ count: -0.00996, totalWorth: 0.01, toAddress: '0xdef' }] }],
      hash: { id: '0x222', explorerUrl: 'https://basescan.org/tx/0x222' },
    },
    {
      type: 'Sent', date: '2026-12-25T10:00:00.000Z', protocolName: null,
      methodName: 'swapAndStartBridgeTokensViaStargate',
      coinData: { count: -0.00018639177730941602, symbol: 'ETH', currentValue: 0.29 },
      transactions: [{ action: 'Sent', items: [{ count: -0.00018639177730941602, totalWorth: 0.29, toAddress: '0xdef' }] }],
      hash: { id: '0x333', explorerUrl: 'https://basescan.org/tx/0x333' },
    },
    {
      type: 'Approve', date: '2026-12-20T10:00:00.000Z', protocolName: 'Stargate', methodName: 'approve',
      coinData: { count: 0, symbol: 'USDC', currentValue: 0 },
      transactions: [{ action: 'Sent', items: [{ count: 0, totalWorth: 0, toAddress: '0xdef' }] }],
      hash: { id: '0x444', explorerUrl: 'https://basescan.org/tx/0x444' },
    },
  ],
  transactionsMeta: { limit: 100, meta: { page: 1, limit: 100 }, syncStarted: false },
  errors: {
    chart: null,
    pnl: null,
    defi: { code: 'plan_required', status: 403 },
    transactions: null,
  },
};

/** Same wallet with no tokens and no activity. */
export const emptyRaw = {
  address: '0x0000000000000000000000000000000000000001',
  addressType: 'evm',
  chainsRequested: ['ethereum', 'base-wallet', 'arbitrum-wallet'],
  fetchedAt: new Date(FIXED_NOW).toISOString(),
  primaryChain: 'ethereum',
  balances: [],
  chart: null,
  pnl: null,
  defi: null,
  transactions: [],
  transactionsMeta: { limit: 100, meta: { page: 1, limit: 100 }, syncStarted: false },
  errors: { chart: null, pnl: null, defi: { code: 'plan_required', status: 403 }, transactions: null },
};

/** Solana wallet whose API cost basis is broken (cost is far larger than value). */
export const brokenCostRaw = {
  ...sampleRaw,
  address: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
  addressType: 'solana',
  chainsRequested: ['solana'],
  primaryChain: 'solana',
  balances: [
    { coinId: 'solana', amount: 100, chain: 'solana', connectionId: 'solana', name: 'Solana', symbol: 'SOL', price: 150, pCh24h: -1, volume: 2000000000 },
    { coinId: 'usd-coin', amount: 500, chain: 'solana', connectionId: 'solana', name: 'USD Coin', symbol: 'USDC', price: 1, pCh24h: 0, volume: 5000000000 },
  ],
  pnl: { summary: { totalValue: { USD: 15500 }, totalCost: { USD: 5.6e22 } }, result: [] },
  errors: { chart: null, pnl: null, defi: { code: 'plan_required', status: 403 }, transactions: null },
};

export const sampleDefi = {
  totalAssets: { USD: 1234.5 },
  protocols: [
    {
      name: 'Aave V3', connectionId: 'base-wallet', totalValue: { USD: 1000 },
      investments: [{ name: 'Deposit', symbols: 'USDC', value: { USD: 1000 } }],
    },
    {
      name: 'Uniswap V3', connectionId: 'base-wallet', totalValue: { USD: 234.5 },
      investments: [{ name: 'Liquidity', symbols: 'ETH + USDC', value: { USD: 234.5 } }],
    },
  ],
  failedChains: [],
};
