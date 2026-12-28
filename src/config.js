// Configuration: reads COINSTATS_API_KEY and friends from the environment,
// with optional loading of a local .env file. The key is never logged.

import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_BASE_URL = 'https://api.coinstats.app/v1';

export function parseEnvFile(text) {
  const out = {};
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

/** Load a .env file from `cwd` (default: current directory). Existing env vars win. */
export function loadEnv({ cwd = process.cwd(), file = '.env', env = process.env } = {}) {
  const fullPath = path.resolve(cwd, file);
  let text;
  try {
    text = fs.readFileSync(fullPath, 'utf8');
  } catch {
    return {};
  }
  const parsed = parseEnvFile(text);
  for (const [key, value] of Object.entries(parsed)) {
    if (env[key] === undefined) env[key] = value;
  }
  return parsed;
}

function numberFrom(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function getConfig(env = process.env) {
  return {
    apiKey: env.COINSTATS_API_KEY ?? '',
    baseUrl: env.COINSTATS_BASE_URL || DEFAULT_BASE_URL,
    // The free plan allows 2 requests per second. 600 ms between requests stays under it.
    minIntervalMs: numberFrom(env.COINSTATS_MIN_INTERVAL_MS, 600),
    maxRetries: numberFrom(env.COINSTATS_MAX_RETRIES, 3),
    timeoutMs: numberFrom(env.COINSTATS_TIMEOUT_MS, 60000),
  };
}

/** Hide a secret so it is safe to print. */
export function maskKey(value) {
  const s = String(value ?? '');
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 3)}${'*'.repeat(Math.min(12, s.length - 3))}`;
}
