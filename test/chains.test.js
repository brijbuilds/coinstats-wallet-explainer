import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chainFromToken,
  chainLabel,
  detectAddressType,
  EVM_DEFAULT_CHAINS,
  normalizeChain,
  resolveChains,
  WalletInputError,
} from '../src/chains.js';

const EVM = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045';
const SOL = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM';
const BTC = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';

test('detectAddressType recognises EVM, Solana and Bitcoin addresses', () => {
  assert.equal(detectAddressType(EVM), 'evm');
  assert.equal(detectAddressType(SOL), 'solana');
  assert.equal(detectAddressType(BTC), 'bitcoin');
  assert.equal(detectAddressType('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'), 'bitcoin');
});

test('detectAddressType rejects things that are not wallet addresses', () => {
  for (const bad of ['', 'not-an-address', '0x1234', 'vitalik.eth', '0x' + 'a'.repeat(64)]) {
    assert.equal(detectAddressType(bad), 'unknown', bad);
  }
});

test('resolveChains uses the 3 default EVM chains for an EVM address', () => {
  const result = resolveChains(EVM);
  assert.equal(result.type, 'evm');
  assert.deepEqual(result.chains, EVM_DEFAULT_CHAINS);
  assert.deepEqual(result.chains, ['ethereum', 'base-wallet', 'arbitrum-wallet']);
  assert.equal(result.primaryHint, null);
});

test('resolveChains picks solana for a Solana address', () => {
  assert.deepEqual(resolveChains(SOL), { type: 'solana', chains: ['solana'], primaryHint: 'solana' });
});

test('resolveChains maps chain aliases', () => {
  assert.deepEqual(resolveChains(EVM, { chain: 'base' }).chains, ['base-wallet']);
  assert.deepEqual(resolveChains(EVM, { chain: 'eth' }).chains, ['ethereum']);
  assert.deepEqual(resolveChains(EVM, { chain: 'arbitrum' }).chains, ['arbitrum-wallet']);
  assert.deepEqual(resolveChains(SOL, { chain: 'SOL' }).chains, ['solana']);
});

test('resolveChains accepts a list of chains and removes duplicates', () => {
  const result = resolveChains(EVM, { chains: 'ethereum, base ,ethereum' });
  assert.deepEqual(result.chains, ['ethereum', 'base-wallet']);
  assert.equal(result.primaryHint, 'ethereum');
  assert.deepEqual(resolveChains(EVM, { chains: ['optimism', 'polygon'] }).chains, ['optimism-wallet', 'polygon-wallet']);
});

test('resolveChains treats "all" as every EVM chain, but as the native chain for Solana', () => {
  assert.deepEqual(resolveChains(EVM, { all: true }).chains, ['all']);
  assert.deepEqual(resolveChains(EVM, { chain: 'all' }).chains, ['all']);
  assert.deepEqual(resolveChains(SOL, { all: true }).chains, ['solana']);
  assert.deepEqual(resolveChains(SOL, { chain: 'all' }).chains, ['solana']);
});

test('resolveChains rejects a chain that does not fit the address type', () => {
  assert.throws(() => resolveChains(SOL, { chain: 'ethereum' }), WalletInputError);
  assert.throws(() => resolveChains(SOL, { chain: 'ethereum' }), /Solana address/);
  assert.throws(() => resolveChains(EVM, { chains: ['ethereum', 'solana'] }), WalletInputError);
  assert.throws(() => resolveChains(EVM, { chain: 'solana' }), /does not fit/);
});

test('resolveChains rejects an unknown address', () => {
  assert.throws(() => resolveChains('hello'), WalletInputError);
  assert.throws(() => resolveChains('hello'), /does not look like a wallet address/);
});

test('chain helpers label chains and normalise names', () => {
  assert.equal(chainLabel('ethereum'), 'Ethereum');
  assert.equal(chainLabel('base-wallet'), 'Base');
  assert.equal(chainLabel('arbitrum-wallet'), 'Arbitrum');
  assert.equal(chainLabel('solana'), 'Solana');
  assert.equal(chainLabel('all'), 'all chains');
  assert.equal(chainLabel('some-new-chain-wallet'), 'Some New Chain');
  assert.equal(normalizeChain('  Base '), 'base-wallet');
  assert.equal(normalizeChain('all'), 'all');
  assert.equal(normalizeChain(''), '');
});

test('chainFromToken prefers connectionId and falls back to the chain name', () => {
  assert.equal(chainFromToken({ connectionId: 'base-wallet', chain: 'base' }), 'base-wallet');
  assert.equal(chainFromToken({ chain: 'arbitrum-one' }), 'arbitrum-wallet');
  assert.equal(chainFromToken({ chain: 'solana' }), 'solana');
  assert.equal(chainFromToken({}), 'unknown');
});
