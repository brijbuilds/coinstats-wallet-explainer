// Small CoinStats API client.
// Docs: https://coinstats.app/api-docs/  (base URL https://api.coinstats.app/v1, auth header X-API-KEY)

import { DEFAULT_BASE_URL } from './config.js';

export class CoinstatsError extends Error {
  constructor(message, { status = 0, code = 'api_error', endpoint = '' } = {}) {
    super(message);
    this.name = 'CoinstatsError';
    this.status = status;
    this.code = code;
    this.endpoint = endpoint;
  }
}

/** Replace every occurrence of the secret in a string. */
export function redact(text, secret) {
  const s = String(text ?? '');
  if (!secret) return s;
  return s.split(String(secret)).join('***');
}

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class CoinstatsClient {
  constructor({
    apiKey,
    baseUrl = DEFAULT_BASE_URL,
    fetchImpl = globalThis.fetch,
    minIntervalMs = 600,
    maxRetries = 3,
    timeoutMs = 60000,
    sleep = defaultSleep,
    now = () => Date.now(),
  } = {}) {
    if (!apiKey) {
      throw new CoinstatsError(
        'COINSTATS_API_KEY is not set. Get a free key at https://openapi.coinstats.app and put it in your environment or a local .env file (see .env.example).',
        { code: 'missing_key' },
      );
    }
    if (typeof fetchImpl !== 'function') {
      throw new CoinstatsError('No fetch implementation available. Use Node.js 20 or newer.', { code: 'no_fetch' });
    }
    this.apiKey = String(apiKey);
    this.baseUrl = String(baseUrl).replace(/\/+$/, '');
    this.fetchImpl = fetchImpl;
    this.minIntervalMs = minIntervalMs;
    this.maxRetries = maxRetries;
    this.timeoutMs = timeoutMs;
    this.sleep = sleep;
    this.now = now;
    this.lastRequestAt = 0;
  }

  async #waitTurn() {
    if (this.minIntervalMs > 0) {
      const wait = this.minIntervalMs - (this.now() - this.lastRequestAt);
      if (wait > 0) await this.sleep(wait);
    }
    this.lastRequestAt = this.now();
  }

  /**
   * Low-level request. Adds the API key header, spaces out requests, retries
   * on 429 / network errors, and maps HTTP errors to CoinstatsError codes.
   */
  async request(method, endpoint, { query, body } = {}) {
    const url = new URL(this.baseUrl + endpoint);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value === undefined || value === null || value === '') continue;
      url.searchParams.set(key, String(value));
    }

    let lastError;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      await this.#waitTurn();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      let response;
      try {
        response = await this.fetchImpl(url, {
          method,
          headers: {
            'X-API-KEY': this.apiKey,
            Accept: 'application/json',
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
      } catch (err) {
        clearTimeout(timer);
        const reason = err?.name === 'AbortError' ? 'the request timed out' : err?.message || String(err);
        lastError = new CoinstatsError(redact(`CoinStats request failed: ${reason}`, this.apiKey), {
          code: 'network',
          endpoint,
        });
        if (attempt < this.maxRetries) {
          await this.sleep(800 * (attempt + 1));
          continue;
        }
        throw lastError;
      }
      clearTimeout(timer);

      let data = null;
      const text = await response.text().catch(() => '');
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }

      if (response.ok) return data;

      const apiMessage =
        (data && typeof data === 'object' && (data.message || data.error)) || `HTTP ${response.status}`;

      if (response.status === 429) {
        lastError = new CoinstatsError(redact(`CoinStats rate limit reached: ${apiMessage}`, this.apiKey), {
          status: 429,
          code: 'rate_limited',
          endpoint,
        });
        if (attempt < this.maxRetries) {
          const retryAfter = Number(response.headers?.get?.('retry-after'));
          const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500 * (attempt + 1);
          await this.sleep(waitMs);
          continue;
        }
        throw lastError;
      }

      const lower = String(apiMessage).toLowerCase();
      const code =
        response.status === 401
          ? 'unauthorized'
          : response.status === 403
            ? lower.includes('subscription')
              ? 'plan_required'
              : 'forbidden'
            : response.status === 409
              ? 'not_synced'
              : response.status === 404
                ? 'not_found'
                : 'api_error';

      throw new CoinstatsError(
        redact(`CoinStats API error (${response.status}) at ${endpoint}: ${apiMessage}`, this.apiKey),
        { status: response.status, code, endpoint },
      );
    }

    throw lastError ?? new CoinstatsError('CoinStats request failed', { endpoint });
  }

  // ---- Wallet Data ----

  balance(address, connectionId) {
    return this.request('GET', '/wallet/balance', { query: { address, connectionId } });
  }

  chart(address, connectionId, type = '1m') {
    return this.request('GET', '/wallet/chart', { query: { type, address, connectionId } });
  }

  pnl(address, connectionId, { limit = 1000 } = {}) {
    return this.request('GET', '/wallet/pl', { query: { address, connectionId, limit } });
  }

  defi(address, connectionId) {
    return this.request('GET', '/wallet/defi', { query: { address, connectionId } });
  }

  transactions(address, connectionId, { limit = 100 } = {}) {
    return this.request('GET', '/wallet/transactions', {
      query: { address, connectionId, limit, excludeDetectedSpam: 'true' },
    });
  }

  syncTransactions(address, connectionId) {
    return this.request('PATCH', '/wallet/transactions', { query: { address, connectionId }, body: {} });
  }

  syncStatus(address, connectionId) {
    return this.request('GET', '/wallet/status', { query: { address, connectionId } });
  }

  /**
   * Get transactions, starting a CoinStats sync first when the wallet was
   * never synced (HTTP 409). Waits up to `waitMs` for the first results.
   */
  async syncedTransactions(address, connectionId, { limit = 100, waitMs = 20000, pollMs = 2500 } = {}) {
    try {
      const data = await this.transactions(address, connectionId, { limit });
      return { ...data, synced: true, syncStarted: false };
    } catch (err) {
      if (!(err instanceof CoinstatsError) || err.code !== 'not_synced') throw err;
    }

    // Start the sync. If another request is already syncing, that is fine.
    await this.syncTransactions(address, connectionId).catch(() => null);

    const deadline = this.now() + waitMs;
    for (;;) {
      if (this.now() >= deadline) {
        return { result: [], meta: null, unsyncedWallets: [], synced: false, syncStarted: true };
      }
      await this.sleep(pollMs);
      try {
        const data = await this.transactions(address, connectionId, { limit });
        return { ...data, synced: true, syncStarted: true };
      } catch (err) {
        // While a sync is running the API can answer 409 (not synced) or a
        // transient 4xx/5xx. Keep polling until the wait window ends, but stop
        // at once for errors that waiting cannot fix.
        if (
          err instanceof CoinstatsError &&
          err.code !== 'unauthorized' &&
          err.code !== 'forbidden' &&
          err.code !== 'plan_required'
        ) {
          continue;
        }
        throw err;
      }
    }
  }

  // ---- Account / reference ----

  usage() {
    return this.request('GET', '/usage/credits');
  }

  blockchains() {
    return this.request('GET', '/wallet/blockchains');
  }
}
