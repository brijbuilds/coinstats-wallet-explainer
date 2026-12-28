# CoinStats Wallet Explainer

[![Built with CoinStats API](https://img.shields.io/badge/Built%20with-CoinStats%20API-0B7285?style=for-the-badge)](https://coinstats.app/api-docs/)

**An AI agent that explains any crypto wallet and its activity in plain language.**

Give it an EVM or Solana address. It pulls live data from the CoinStats API and returns a short, readable explanation: what the wallet holds, which chains it uses, how the value changed over the last 30 days and 24 hours, its profit and loss, and what the wallet has been doing on chain.

It ships in two forms:

- an **MCP server** (stdio) for Claude, Cursor, Codex, VS Code or any MCP client
- a **CLI** for the terminal

Built for the [CoinStats API Hackathon](https://coinstats.app/api/hackathon) (2027), track **AI & MCP Agents**.

---

## Example output

```text
# Wallet 0x72ee…4da1
_Chains checked: Ethereum, Base and Arbitrum · CoinStats data from 28 Dec 2026_

**This wallet holds about $12.64, mostly ETH; down 10.7% in the last 30 days on Base; last active on Base 4 days ago.**

**In short:** It is active: the last move on Base was 4 days ago. Its value on Base fell 10.7% in the last 30 days.

## Holdings
Total value: $12.64 across 3 chains in 15 tokens.
Most of the value is in ETH (63.5%). The next largest is USDC (32.3%).
By chain: Base 49.7%, Ethereum 43.0% and Arbitrum 7.3%.
Stablecoins make up about 32.3% of the value.

## Performance
Base: $7.05 to $6.29 in the last 30 days, down 10.7%.
Over the last 7 days it went down 3.5%.
In the last 24 hours, the holdings moved down about 0.8% (weighted by value).
CoinStats' profit and loss tracker for Base: cost basis $8.28, current value $6.29. That is an unrealized loss of about $2.00 (24.1%).

## Activity
On Base, CoinStats returned the latest 100 transactions (there may be more), from 24 Aug 2026 to 23 Dec 2026.
The most recent move was 4 days ago (23 Dec 2026).
Mix: 77 received, 12 trades, 7 sent and 4 approvals.
Tokens seen most often: ETH, USDC, Zama, wTAo and Cyrus.
Latest moves:
- 23 Dec 2026: Received 0.000005 ETH
- 23 Dec 2026: Received 0.000005 ETH
- 23 Dec 2026: Sent 0.000186 ETH (about $0.29) (swapAndStartBridgeTokensViaStargate)
- 23 Dec 2026: Sent 0.001 USDC

## Notes
- 30-day performance, profit and loss, activity and DeFi cover Base, the chain with the largest value. Use --chain <name> to inspect another chain.
```

More real outputs, captured from live CoinStats API calls on 28 Dec 2026:

- [`examples/evm-wallet.md`](examples/evm-wallet.md): EVM wallet across Ethereum, Base and Arbitrum
- [`examples/solana-wallet.md`](examples/solana-wallet.md): Solana wallet
- [`examples/ethereum-wallet.md`](examples/ethereum-wallet.md): a busy Ethereum wallet with spam tokens (shows the warnings)

---

## Quick start (CLI)

Requirements: Node.js 20 or newer, and a CoinStats API key from [openapi.coinstats.app](https://openapi.coinstats.app).

```bash
git clone https://github.com/brijbuilds/coinstats-wallet-explainer.git
cd coinstats-wallet-explainer
npm install

export COINSTATS_API_KEY="your-key"        # or: cp .env.example .env  and edit .env

# EVM wallet (checks ethereum, base and arbitrum)
node src/cli.js 0x72ee72e8445ab299e87727a12a5d3d2faad34da1

# Solana wallet
node src/cli.js 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU

# One chain, JSON output, remaining credits
node src/cli.js 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 --chain ethereum --json --credits
```

### CLI options

```text
wallet-explain <address> [options]

  --chain <name>      Check one chain: ethereum, base, arbitrum, optimism, polygon,
                      bsc, avalanche, solana, bitcoin, or all.
  --chains <a,b>      Check several EVM chains together, for example ethereum,base.
  --all               Check every chain the API supports (costs more credits).
  --no-activity       Skip transactions, so no sync is started.
  --no-defi           Skip DeFi positions.
  --json              Print the structured profile and explanation as JSON.
  --credits           Also print the remaining CoinStats credits.
  -h, --help          Show help.
```

Defaults:

| Address type | Chains checked | Balance credits |
| --- | --- | --- |
| EVM (`0x` + 40 hex) | `ethereum`, `base-wallet`, `arbitrum-wallet` | 3 × 40 = 120 |
| Solana (base58) | `solana` | 40 |
| Bitcoin | `bitcoin` | 40 |

With `npm link` you get the `wallet-explain` command. Without it, use `node src/cli.js` or `npm start -- <address>`.

---

## Use as an MCP server

The server speaks MCP over stdio and reads `COINSTATS_API_KEY` from the environment. Nothing is printed to stdout except the MCP protocol.

### Claude Desktop / Cursor / any MCP client

Add this to the client's MCP config (`claude_desktop_config.json`, `~/.cursor/mcp.json`, and so on):

```json
{
  "mcpServers": {
    "wallet-explainer": {
      "command": "node",
      "args": ["/absolute/path/to/coinstats-wallet-explainer/src/mcp.js"],
      "env": { "COINSTATS_API_KEY": "your-key-here" }
    }
  }
}
```

### Claude Code

```bash
claude mcp add wallet-explainer -e COINSTATS_API_KEY=your-key -- node /absolute/path/to/coinstats-wallet-explainer/src/mcp.js
```

### Codex

```bash
codex mcp add wallet-explainer -e COINSTATS_API_KEY=your-key -- node /absolute/path/to/coinstats-wallet-explainer/src/mcp.js
```

### Tools exposed

| Tool | What it returns |
| --- | --- |
| `explain_wallet` | The plain-language explanation as Markdown text. Inputs: `address`, optional `chain`, `chains`, `includeActivity`, `includeDefi`. |
| `get_wallet_profile` | The structured data behind the explanation as JSON: value, holdings, chain split, 30-day change, P&L, activity counts, recent moves, DeFi, notes. |
| `get_coinstats_credits` | Used, remaining and total CoinStats credits plus the plan name. Costs no credits. |

### Example prompts

- "Explain wallet 0x72ee72e8445ab299e87727a12a5d3d2faad34da1 in plain language."
- "What has this Solana wallet been doing? `7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU`"
- "Explain 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 on Ethereum only, and show me the exact numbers."
- "How many CoinStats credits do I have left?"

The agent can answer from the text of `explain_wallet`, or call `get_wallet_profile` when it needs exact numbers for a follow-up question.

---

## How it works

1. **Detect the address type** (EVM, Solana or Bitcoin) and pick the chains to check.
2. **Balance**: `GET /v1/wallet/balance` for the chosen chains. This returns every token with its amount, price, 24h change, 24h volume and chain. No extra price calls are needed.
3. **Pick the main chain**: the chain with the largest value. The next endpoints take one chain each, so they go there.
4. **Transactions**: `GET /v1/wallet/transactions`. If the wallet was never synced (HTTP 409), the client calls `PATCH /v1/wallet/transactions` once and polls until the first transactions arrive (up to 20 seconds).
5. **30-day history**: `GET /v1/wallet/chart?type=1m` gives the wallet value over the last 30 days, used for the 30-day and 7-day change.
6. **Profit and loss**: `GET /v1/wallet/pl` gives a cost basis; the profile shows value minus cost basis and hides the number when the cost basis is clearly broken.
7. **DeFi positions**: `GET /v1/wallet/defi` (skipped with a note when the plan does not include it).
8. **Explain**: pure functions turn the profile into plain-language text and structured JSON.

### CoinStats endpoints used

Base URL `https://api.coinstats.app/v1`, header `X-API-KEY`. See the [CoinStats API docs](https://coinstats.app/api-docs/).

| Endpoint | Purpose | Credits (per CoinStats docs) |
| --- | --- | --- |
| `GET /wallet/balance` | Token balances, prices, 24h change | 40 per chain; 400 for `all` |
| `GET /wallet/transactions` | Recent activity | 30 |
| `PATCH /wallet/transactions` | Start a sync for a never-synced wallet | 50 |
| `GET /wallet/chart?type=1m` | Value history for the 30-day change | 40 |
| `GET /wallet/pl` | Cost basis and P&L | see docs |
| `GET /wallet/defi` | DeFi positions (needs a plan with DeFi) | 40 per chain; 4000 for `all` |
| `GET /usage/credits` | Remaining credits (`--credits` and `get_coinstats_credits`) | none |

### Plans, credits and rate limits

- The client spaces requests out (600 ms by default), so it stays under the **free plan limit of 2 requests per second**, and retries on HTTP 429 with backoff.
- A full 3-chain EVM explanation makes 5–6 requests. Use `--credits` to watch your quota; on the Free plan (20,000 credits a month) that is enough for dozens of explanations.
- **DeFi on the free plan**: `/wallet/defi` answers HTTP 403 "This endpoint requires subscription". The app does not fail: it adds a note that DeFi was skipped and still explains the rest. With a plan that includes DeFi, the DeFi section appears automatically. Pass `--no-defi` to skip the request completely.
- Activity, 30-day history and P&L cover **the chain with the largest value** when several chains are checked. The balance covers all checked chains. Use `--chain <name>` to look at another chain.

### Reading the numbers safely

- **Broken cost basis**: CoinStats sometimes returns a cost basis far larger than the value (for example $56 quintillion for a Solana exchange wallet). When cost basis is more than 50× the value, the P&L line is replaced by a short note instead of a meaningless number.
- **Rough cost basis**: when the implied gain or loss is above 500%, the text adds a warning that transfers in, airdrops and spam tokens can distort it.
- **Thinly traded tokens**: when a token worth at least 5% of the wallet (and at least $100) trades less than 2% of its value in 24 hours, a "Heads up" note is added, because airdropped spam tokens can inflate the total.
- **Dust wallets**: wallets worth less than $0.01 are described as dust, without percentages.
- **Unknown symbols**: contract addresses used as symbols, or missing symbols, display as "unknown token".

---

## Security

- The API key is read from `COINSTATS_API_KEY` (environment) or a local `.env` file. `.env` is in `.gitignore`; only `.env.example` is committed.
- Error messages are scrubbed so the key never appears in output or logs. The key is sent only in the `X-API-KEY` header, never in a URL.
- No paid services, no LLM key and no extra accounts are needed. The explanation is built with deterministic templates, so it is fast, repeatable and free.

---

## Tests

```bash
npm test
```

72 tests run offline with `node --test` and a mocked `fetch`:

- `test/coinstats.test.js`: API client (headers, URLs, throttling, 429 retries, error mapping, key redaction, transaction sync flow)
- `test/analyze.test.js`: profile building (totals, shares, chain ranking, 30-day change, P&L guards, activity, DeFi, notes)
- `test/format.test.js`: number, date and address formatting and the plain-language text
- `test/chains.test.js`: address detection and chain selection
- `test/mcp.test.js`: MCP tools over an in-memory transport
- `test/cli.test.js`: CLI argument parsing and `.env` loading

---

## Demo video

The 3-minute recording script and notes are in [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md). A submission checklist is in [`docs/SUBMISSION_CHECKLIST.md`](docs/SUBMISSION_CHECKLIST.md).

---

## Limitations

- Activity is the latest page of transactions (100 by default), not the full history.
- EVM balance covers 3 chains by default (ethereum, base, arbitrum). Pass `--chains` or `--all` for more.
- ENS names and transaction hashes are rejected; pass the `0x` address.
- 30-day history, P&L, activity and DeFi are reported for one chain (the largest by value) per run.
- Spam tokens can still inflate a wallet total, because the total comes from CoinStats prices. The app warns when it detects thinly traded large holdings.
- Bitcoin addresses are accepted, but only balance and activity were tested in the code paths; EVM and Solana are the tested demo paths.

---

## Hackathon

- Event: [CoinStats API Hackathon](https://coinstats.app/api/hackathon) (Jan 19 – Feb 15, 2027, online)
- Track: **AI & MCP Agents**
- Author: Sourabh Raj Giri ([GitHub](https://github.com/brijbuilds) · [X](https://x.com/ChaubeyBri66271))

## License

MIT. See [LICENSE](LICENSE).
