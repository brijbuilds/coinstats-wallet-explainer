// One call: fetch CoinStats data for a wallet, build the profile, explain it.

import { fetchWalletData, buildProfile } from './analyze.js';
import { buildExplanation } from './format.js';

/**
 * Both spellings are accepted because the CLI says `activity`/`defi` and the
 * MCP tools say `includeActivity`/`includeDefi`.
 */
export async function explainWallet(client, options = {}) {
  const { activity, includeActivity, defi, includeDefi, now: nowOption, ...rest } = options;
  const now = nowOption ?? (() => Date.now());
  const raw = await fetchWalletData(client, {
    ...rest,
    includeActivity: includeActivity ?? activity ?? true,
    includeDefi: includeDefi ?? defi ?? true,
    now,
  });
  const profile = buildProfile(raw, { now: now() });
  const explanation = buildExplanation(profile);
  return { profile, explanation };
}
