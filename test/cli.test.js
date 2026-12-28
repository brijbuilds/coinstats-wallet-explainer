import test from 'node:test';
import assert from 'node:assert/strict';
import { parseArgs } from '../src/cli.js';
import { loadEnv, parseEnvFile } from '../src/config.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('parseArgs reads the address and the common flags', () => {
  const opts = parseArgs(['0xabc', '--chain', 'base', '--json', '--no-defi', '--credits']);
  assert.equal(opts.address, '0xabc');
  assert.equal(opts.chain, 'base');
  assert.equal(opts.json, true);
  assert.equal(opts.defi, false);
  assert.equal(opts.activity, true);
  assert.equal(opts.showCredits, true);
  assert.equal(opts.all, false);
});

test('parseArgs supports --flag=value and --chains', () => {
  const opts = parseArgs(['9WzD', '--chain=solana', '--no-activity', '--all', '--chains=eth,polygon']);
  assert.equal(opts.address, '9WzD');
  assert.equal(opts.chain, 'solana');
  assert.equal(opts.activity, false);
  assert.equal(opts.all, true);
  assert.equal(opts.chains, 'eth,polygon');
});

test('parseArgs rejects unknown options and missing values', () => {
  assert.throws(() => parseArgs(['0xabc', '--bogus']), /Unknown option: --bogus/);
  assert.throws(() => parseArgs(['0xabc', '--chain']), /--chain needs a value/);
  assert.throws(() => parseArgs(['0xabc', '--chain', '--json']), /--chain needs a value/);
});

test('parseArgs handles help and no arguments', () => {
  assert.equal(parseArgs(['--help']).help, true);
  assert.equal(parseArgs(['-h']).help, true);
  assert.equal(parseArgs([]).address, undefined);
});

test('loadEnv reads a .env file without overriding existing variables', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-explain-'));
  fs.writeFileSync(path.join(dir, '.env'), 'COINSTATS_API_KEY=from-file\nOTHER=1\n');
  const env = { OTHER: 'already-set' };
  loadEnv({ cwd: dir, env });
  assert.equal(env.COINSTATS_API_KEY, 'from-file');
  assert.equal(env.OTHER, 'already-set');

  const first = parseEnvFile('A=1\nB="two"\n# C=3\n');
  assert.deepEqual(first, { A: '1', B: 'two' });
  // A missing .env file is not an error.
  assert.deepEqual(loadEnv({ cwd: path.join(dir, 'nope'), env: {} }), {});
  fs.rmSync(dir, { recursive: true, force: true });
});
