// Chain helpers: address detection, chain names, and which chains to check.

export const EVM_DEFAULT_CHAINS = ['ethereum', 'base-wallet', 'arbitrum-wallet'];

export class WalletInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WalletInputError';
    this.code = 'bad_address';
  }
}

const CHAIN_LABELS = {
  ethereum: 'Ethereum',
  'base-wallet': 'Base',
  base: 'Base',
  'arbitrum-wallet': 'Arbitrum',
  'arbitrum-one': 'Arbitrum',
  'arbitrum-nova-wallet': 'Arbitrum Nova',
  'arbitrum-nova': 'Arbitrum Nova',
  'optimism-wallet': 'Optimism',
  'optimistic-ethereum': 'Optimism',
  'polygon-wallet': 'Polygon',
  'polygon-pos': 'Polygon',
  binancesmartchain: 'BNB Smart Chain',
  binance_smart: 'BNB Smart Chain',
  'avalanche-wallet': 'Avalanche',
  avalanche: 'Avalanche',
  'hyperevm-wallet': 'HyperEVM',
  'monad-wallet': 'Monad',
  'plasma-wallet': 'Plasma',
  'linea-wallet': 'Linea',
  'scroll-wallet': 'Scroll',
  'mantle-wallet': 'Mantle',
  'zksync-era-wallet': 'zkSync Era',
  zksync: 'zkSync Era',
  'gnosis-chain': 'Gnosis',
  xdai: 'Gnosis',
  solana: 'Solana',
  bitcoin: 'Bitcoin',
  tron: 'Tron',
  'sei-evm-wallet': 'Sei',
  'unichain-wallet': 'Unichain',
  'worldchain-wallet': 'World Chain',
  'sonic-wallet': 'Sonic',
  'berachain-wallet': 'Berachain',
  'celo-wallet': 'Celo',
  'cronos-wallet': 'Cronos',
  'ink-wallet': 'Ink',
  'soneium-wallet': 'Soneium',
  'zora-wallet': 'Zora',
  'mode-wallet': 'Mode',
  'blast-wallet': 'Blast',
};

const CHAIN_ALIASES = {
  eth: 'ethereum',
  ethereum: 'ethereum',
  mainnet: 'ethereum',
  base: 'base-wallet',
  'base-wallet': 'base-wallet',
  arb: 'arbitrum-wallet',
  arbitrum: 'arbitrum-wallet',
  'arbitrum-wallet': 'arbitrum-wallet',
  op: 'optimism-wallet',
  optimism: 'optimism-wallet',
  'optimism-wallet': 'optimism-wallet',
  polygon: 'polygon-wallet',
  matic: 'polygon-wallet',
  'polygon-wallet': 'polygon-wallet',
  bsc: 'binancesmartchain',
  bnb: 'binancesmartchain',
  binance: 'binancesmartchain',
  binancesmartchain: 'binancesmartchain',
  avax: 'avalanche-wallet',
  avalanche: 'avalanche-wallet',
  'avalanche-wallet': 'avalanche-wallet',
  sol: 'solana',
  solana: 'solana',
  btc: 'bitcoin',
  bitcoin: 'bitcoin',
};

// Maps the `chain` field some API responses use back to a connectionId.
const CHAIN_TO_CONNECTION = {
  ethereum: 'ethereum',
  base: 'base-wallet',
  'arbitrum-one': 'arbitrum-wallet',
  'arbitrum-nova': 'arbitrum-nova-wallet',
  'optimistic-ethereum': 'optimism-wallet',
  'polygon-pos': 'polygon-wallet',
  binance_smart: 'binancesmartchain',
  avalanche: 'avalanche-wallet',
  solana: 'solana',
  bitcoin: 'bitcoin',
  zksync: 'zksync-era-wallet',
  xdai: 'gnosis-chain',
};

function titleCase(value) {
  return String(value ?? '')
    .replace(/-wallet$/, '')
    .split(/[-_]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function chainLabel(connectionId) {
  if (!connectionId) return 'unknown chain';
  if (connectionId === 'all' || connectionId === 'forceall') return 'all chains';
  return CHAIN_LABELS[connectionId] ?? (titleCase(connectionId) || 'unknown chain');
}

export function normalizeChain(input) {
  const raw = String(input ?? '').trim().toLowerCase();
  if (!raw) return '';
  if (raw === 'all' || raw === 'forceall') return raw;
  return CHAIN_ALIASES[raw] ?? raw;
}

export function chainFromToken(token) {
  return token?.connectionId || CHAIN_TO_CONNECTION[token?.chain] || token?.chain || 'unknown';
}

export function detectAddressType(address) {
  const value = String(address ?? '').trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(value)) return 'evm';
  if (/^(bc1[a-z0-9]{20,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/.test(value)) return 'bitcoin';
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return 'solana';
  return 'unknown';
}

/**
 * Pick the chains to check for an address.
 * Returns { type, chains, primaryHint }. `primaryHint` is used when the balance
 * response has no value to rank chains by.
 */
export function resolveChains(address, { chain, chains, all } = {}) {
  const type = detectAddressType(address);
  if (type === 'unknown') {
    throw new WalletInputError(
      'This does not look like a wallet address. Expected an EVM address (0x + 40 hex characters), a Solana address, or a Bitcoin address. Do not pass ENS names or transaction hashes.',
    );
  }

  const nativeChain = type === 'evm' ? null : type === 'solana' ? 'solana' : 'bitcoin';
  const allowed = {
    evm: ['ethereum', 'base-wallet', 'arbitrum-wallet', 'optimism-wallet', 'polygon-wallet', 'binancesmartchain', 'avalanche-wallet'],
    solana: ['solana'],
    bitcoin: ['bitcoin'],
  };

  // "all" means every supported chain. Only EVM addresses exist on many chains,
  // so for Solana and Bitcoin it means that one native chain.
  const normalizeAll = (id) => (id === 'all' || id === 'forceall' ? (type === 'evm' ? 'all' : nativeChain) : id);

  const checkAllowed = (picked) => {
    if (type === 'evm') {
      // Other EVM chain names are passed through (CoinStats has 60+ of them),
      // but a Solana or Bitcoin chain can never fit an EVM address.
      const foreign = picked.filter((id) => id === 'solana' || id === 'bitcoin');
      if (foreign.length) {
        throw new WalletInputError(
          `This looks like an EVM address, so the chain "${foreign[0]}" does not fit. Leave --chain out, or use an EVM chain such as ethereum or base.`,
        );
      }
      return;
    }
    const bad = picked.filter((id) => !allowed[type].includes(id));
    if (bad.length) {
      const hint = type === 'solana' ? 'Solana' : 'Bitcoin';
      throw new WalletInputError(
        `This looks like a ${hint} address, so the chain "${bad[0]}" does not fit. Leave --chain out, or use ${nativeChain}.`,
      );
    }
  };

  if (chain) {
    const picked = normalizeAll(normalizeChain(chain));
    checkAllowed([picked]);
    return { type, chains: [picked], primaryHint: picked === 'all' ? null : picked };
  }

  if (chains) {
    const list = (Array.isArray(chains) ? chains : String(chains).split(','))
      .map((id) => normalizeAll(normalizeChain(id)))
      .filter(Boolean);
    const unique = [...new Set(list)];
    if (unique.length) {
      checkAllowed(unique);
      return {
        type,
        chains: unique,
        primaryHint: unique.includes('all') ? null : unique[0],
      };
    }
  }

  if (all) return { type, chains: [type === 'evm' ? 'all' : nativeChain], primaryHint: nativeChain };
  if (type === 'evm') return { type, chains: [...EVM_DEFAULT_CHAINS], primaryHint: null };
  if (type === 'solana') return { type, chains: ['solana'], primaryHint: 'solana' };
  return { type, chains: ['bitcoin'], primaryHint: 'bitcoin' };
}
