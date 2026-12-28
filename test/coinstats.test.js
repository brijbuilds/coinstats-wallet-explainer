import test from 'node:test';
import assert from 'node:assert/strict';
import { CoinstatsClient, CoinstatsError, redact } from '../src/coinstats.js';
import { getConfig, maskKey, parseEnvFile } from '../src/config.js';

const KEY = 'test-key-1234567890abcdef';
const ADDRESS = '0x72ee72e8445ab299e87727a12a5d3d2faad34da1';

function jsonResponse(body, status = 200, headers = {}) {
  const lowerHeaders = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => lowerHeaders[String(name).toLowerCase()] ?? null },
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

/** Client with a mock fetch. Fake time advances only when the client sleeps. */
function makeClient(handler, options = {}) {
  const calls = [];
  const sleeps = [];
  let t = 100000;
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    return handler(calls.length, url, init);
  };
  const client = new CoinstatsClient({
    apiKey: KEY,
    fetchImpl,
    minIntervalMs: 0,
    maxRetries: 3,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    now: () => t,
    ...options,
  });
  return { client, calls, sleeps, advance: (ms) => (t += ms) };
}

test('balance() sends the X-API-KEY header and the right query', async () => {
  const { client, calls } = makeClient(() => jsonResponse([{ symbol: 'ETH', amount: 1, price: 2000 }]));
  const data = await client.balance(ADDRESS, 'ethereum,base-wallet');

  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.init.method, 'GET');
  assert.equal(call.init.headers['X-API-KEY'], KEY);
  assert.equal(call.init.headers.Accept, 'application/json');
  const url = new URL(call.url);
  assert.equal(url.origin + url.pathname, 'https://api.coinstats.app/v1/wallet/balance');
  assert.equal(url.searchParams.get('address'), ADDRESS);
  assert.equal(url.searchParams.get('connectionId'), 'ethereum,base-wallet');
  // The key belongs in the header only, never in the URL.
  assert.ok(!call.url.includes(KEY));
  assert.deepEqual(data, [{ symbol: 'ETH', amount: 1, price: 2000 }]);
});

test('chart(), pnl(), defi() and transactions() build the documented requests', async () => {
  const { client, calls } = makeClient(() => jsonResponse({ result: [], summary: {}, protocols: [] }));

  await client.chart(ADDRESS, 'base-wallet');
  await client.pnl(ADDRESS, 'base-wallet');
  await client.defi(ADDRESS, 'ethereum');
  await client.transactions(ADDRESS, 'base-wallet', { limit: 25 });
  await client.usage();

  const [chart, pnl, defi, txs, usage] = calls.map((call) => new URL(call.url));
  assert.equal(chart.pathname, '/v1/wallet/chart');
  assert.equal(chart.searchParams.get('type'), '1m');
  assert.equal(chart.searchParams.get('connectionId'), 'base-wallet');

  assert.equal(pnl.pathname, '/v1/wallet/pl');
  assert.equal(pnl.searchParams.get('limit'), '1000');

  assert.equal(defi.pathname, '/v1/wallet/defi');
  assert.equal(defi.searchParams.get('connectionId'), 'ethereum');

  assert.equal(txs.pathname, '/v1/wallet/transactions');
  assert.equal(txs.searchParams.get('limit'), '25');
  assert.equal(txs.searchParams.get('excludeDetectedSpam'), 'true');

  assert.equal(usage.pathname, '/v1/usage/credits');
});

test('requests are spaced out to stay under 2 requests per second', async () => {
  const { client, sleeps, calls } = makeClient(() => jsonResponse({ status: 'synced' }), { minIntervalMs: 600 });

  await client.syncStatus(ADDRESS, 'base-wallet'); // first call: no wait
  await client.syncStatus(ADDRESS, 'base-wallet'); // second call: waits 600 ms
  assert.equal(calls.length, 2);
  assert.deepEqual(sleeps, [600]);
});

test('a 429 response is retried and then succeeds', async () => {
  const { client, calls, sleeps } = makeClient((n) =>
    n === 1
      ? jsonResponse({ message: 'Rate limit exceeded' }, 429, { 'retry-after': '1' })
      : jsonResponse({ remainingCredits: 19900 }),
  );

  const data = await client.usage();
  assert.equal(calls.length, 2);
  assert.deepEqual(data, { remainingCredits: 19900 });
  assert.ok(sleeps.includes(1000), 'should honour retry-after in seconds');
});

test('a 429 that keeps failing becomes a rate_limited error after the retries', async () => {
  const { client, calls } = makeClient(() => jsonResponse({ message: 'Rate limit exceeded' }, 429), { maxRetries: 1 });
  await assert.rejects(
    () => client.usage(),
    (err) => err instanceof CoinstatsError && err.code === 'rate_limited' && err.status === 429,
  );
  assert.equal(calls.length, 2);
});

test('HTTP errors map to useful error codes', async () => {
  const cases = [
    [401, { message: 'Unauthorized' }, 'unauthorized'],
    [403, { message: 'This endpoint requires subscription' }, 'plan_required'],
    [403, { message: 'Forbidden' }, 'forbidden'],
    [404, { message: 'Not Found' }, 'not_found'],
    [500, { message: 'Server exploded' }, 'api_error'],
  ];
  for (const [status, body, code] of cases) {
    const { client } = makeClient(() => jsonResponse(body, status), { maxRetries: 0 });
    await assert.rejects(
      () => client.defi(ADDRESS, 'ethereum'),
      (err) => err instanceof CoinstatsError && err.status === status && err.code === code,
      `status ${status} should map to ${code}`,
    );
  }
});

test('the API key is hidden in error messages, even when the network error contains it', async () => {
  const { client } = makeClient(() => {
    throw new Error(`connect ECONNREFUSED with key ${KEY}`);
  }, { maxRetries: 1 });

  await assert.rejects(
    () => client.balance(ADDRESS, 'ethereum'),
    (err) => {
      assert.ok(err instanceof CoinstatsError);
      assert.equal(err.code, 'network');
      assert.ok(!err.message.includes(KEY), 'message must not contain the key');
      assert.ok(err.message.includes('***'));
      return true;
    },
  );
  assert.equal(redact(`a ${KEY} b ${KEY}`, KEY), 'a *** b ***');
});

test('the client refuses to start without an API key', () => {
  assert.throws(() => new CoinstatsClient({ apiKey: '' }), (err) => err.code === 'missing_key');
});

test('syncedTransactions() returns already-synced data in one request', async () => {
  const { client, calls } = makeClient(() => jsonResponse({ result: [{ type: 'Received' }], meta: { page: 1, limit: 100 } }));

  const data = await client.syncedTransactions(ADDRESS, 'base-wallet', { limit: 100 });
  assert.equal(calls.length, 1);
  assert.equal(data.synced, true);
  assert.equal(data.syncStarted, false);
  assert.equal(data.result.length, 1);
});

test('syncedTransactions() starts a sync on 409 and keeps polling until data arrives', async () => {
  const { client, calls } = makeClient((n) => {
    if (n === 1) return jsonResponse({ message: 'Transactions not synced. Please call PATCH /transactions' }, 409);
    if (n === 2) return jsonResponse({ status: 'syncing' });
    if (n === 3) return jsonResponse({ result: [], unsyncedWallets: [{ status: 'syncing' }] }, 409);
    if (n === 4) return jsonResponse({ message: 'Transactions are still syncing' }, 400);
    return jsonResponse({ result: [{ type: 'Received', hash: { id: '0x1' } }], meta: { page: 1, limit: 50 } });
  });

  const data = await client.syncedTransactions(ADDRESS, 'base-wallet', { limit: 50 });
  assert.equal(calls.length, 5);
  assert.deepEqual(calls.map((c) => c.init.method), ['GET', 'PATCH', 'GET', 'GET', 'GET']);

  const patchUrl = new URL(calls[1].url);
  assert.equal(patchUrl.pathname, '/v1/wallet/transactions');
  assert.equal(patchUrl.searchParams.get('address'), ADDRESS);
  assert.equal(patchUrl.searchParams.get('connectionId'), 'base-wallet');
  assert.equal(calls[1].init.headers['Content-Type'], 'application/json');
  assert.equal(calls[1].init.body, '{}');

  assert.equal(data.synced, true);
  assert.equal(data.syncStarted, true);
  assert.equal(data.result[0].type, 'Received');
});

test('syncedTransactions() gives up after waitMs and reports that syncing is still running', async () => {
  const { client, calls } = makeClient((n) => {
    if (n === 1) return jsonResponse({ message: 'Transactions not synced' }, 409);
    if (n === 2) return jsonResponse({ status: 'syncing' });
    return jsonResponse({ message: 'Transactions not synced' }, 409);
  });

  const data = await client.syncedTransactions(ADDRESS, 'base-wallet', { waitMs: 5000, pollMs: 2500 });
  assert.equal(data.synced, false);
  assert.equal(data.syncStarted, true);
  assert.deepEqual(data.result, []);
  assert.deepEqual(calls.map((c) => c.init.method), ['GET', 'PATCH', 'GET', 'GET']);
});

test('syncedTransactions() does not retry hard failures such as a rejected key', async () => {
  const { client, calls } = makeClient(() => jsonResponse({ message: 'Unauthorized' }, 401));
  await assert.rejects(
    () => client.syncedTransactions(ADDRESS, 'base-wallet'),
    (err) => err.code === 'unauthorized',
  );
  assert.equal(calls.length, 1);
});

test('config helpers read .env text, defaults and mask keys', () => {
  const parsed = parseEnvFile('# comment\nCOINSTATS_API_KEY="abc123"\nCOINSTATS_MIN_INTERVAL_MS=250\nexport_bad_line\n');
  assert.deepEqual(parsed, { COINSTATS_API_KEY: 'abc123', COINSTATS_MIN_INTERVAL_MS: '250' });

  const config = getConfig({ COINSTATS_API_KEY: 'k' });
  assert.equal(config.baseUrl, 'https://api.coinstats.app/v1');
  assert.equal(config.minIntervalMs, 600);
  assert.equal(getConfig({}).apiKey, '');

  const masked = maskKey(KEY);
  assert.ok(!masked.includes(KEY));
  assert.ok(masked.startsWith('tes'));
  assert.equal(maskKey(''), '');
});
