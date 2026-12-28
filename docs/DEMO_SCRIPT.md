# Demo video script (3 minutes or less)

Target length: **2:50**. The hackathon requires a demo video of 3 minutes or less.

## Before you record

1. Install Node.js 20+ and run `npm install` in the repo.
2. Put your key in the environment, not in the repo:
   ```bash
   export COINSTATS_API_KEY="your-key"
   ```
   Do **not** create a `.env` with the key on screen. Do not show the key, your dashboard, or the `.env` file at any point.
3. Check that the three demo calls still work (numbers change every day; that is fine):
   ```bash
   node src/cli.js 0x72ee72e8445ab299e87727a12a5d3d2faad34da1 --no-defi --credits
   node src/cli.js 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU --no-defi
   node src/cli.js 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 --chain ethereum --no-defi
   ```
4. Have an MCP client open and connected (Claude Desktop, Claude Code, Cursor or Codex) with the `wallet-explainer` server configured, from `README.md` → "Use as an MCP server".
5. Clean the terminal (`. ~/.bashrc` or use a fresh window) and make the font large. Use a 1080p or 720p screen recording (OBS, Loom, or your OS recorder).
6. The first time a wallet is explained, CoinStats may need a few seconds to sync its transactions. The demo wallets are already synced, so they answer in about 5 seconds.

## Script

| Time | On screen | What to say |
| --- | --- | --- |
| 0:00 – 0:12 | Title card: "Wallet Explainer — plain-language crypto wallets with the CoinStats API. Track: AI & MCP Agents." | "Crypto wallets are hard to read. You see 200 tokens, five chains and a pile of transactions. I built Wallet Explainer: an agent that reads any wallet with the CoinStats API and explains it in plain English." |
| 0:12 – 0:25 | Terminal: `node src/cli.js 0x72ee72e8445ab299e87727a12a5d3d2faad34da1 --no-defi --credits` | "One command, one address. It checks Ethereum, Base and Arbitrum in one run." |
| 0:25 – 0:55 | Scroll slowly through the output. Highlight the bold first line and the "In short" line. | "Here is the whole wallet in one sentence: it holds about thirteen dollars, mostly ETH, down eleven percent in thirty days on Base, last active four days ago. Then the details: how the value splits across tokens and chains, the thirty-day and seven-day change, the profit and loss from CoinStats' cost basis, and the activity." |
| 0:55 – 1:15 | Highlight the "Activity" section. | "This is what the wallet has been doing. CoinStats returned the latest 100 transactions. It shows the mix: receives, trades, sends, approvals. And the latest moves, with token amounts and protocol calls like a Stargate bridge. Every number comes from the CoinStats API." |
| 1:15 – 1:35 | Terminal: `node src/cli.js 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU --no-defi` | "It is not only EVM. Paste a Solana address and it detects the chain by itself. This wallet holds about $4,600, mostly SOL, and has been lightly active on Solana." |
| 1:35 – 1:55 | Terminal: `node src/cli.js 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 --chain ethereum --no-defi` | "Busy wallets work too. This Ethereum address holds hundreds of tokens, many of them spam. The agent says so: it flags large tokens that barely trade, warns that the cost basis is rough, and still gives a clear summary." |
| 1:55 – 2:30 | Switch to Claude (or Cursor/Codex). Type: "Explain wallet 0x72ee72e8445ab299e87727a12a5d3d2faad34da1 on Base in plain language." Then: "What was its biggest holding and how many transactions does it have?" | "And this is the part that makes it an agent. The same logic runs as an MCP server. In Claude I just ask in normal language. The agent calls `explain_wallet`, and CoinStats data comes back as an explanation. For follow-up questions it can call `get_wallet_profile` and reason over the exact numbers." |
| 2:30 – 2:45 | Show the README badge and the "CoinStats endpoints used" table. | "It uses the CoinStats wallet balance, transactions, sync, chart, profit and loss, and DeFi endpoints - all with one API key. It stays under the free plan rate limit, skips DeFi with a clear note when the plan does not include it, and never shows the key." |
| 2:45 – 2:55 | Terminal: `npm test` (72 tests pass), then the GitHub repo page. | "The tests run offline with mocks. The code is on GitHub under brijbuilds, MIT licensed. Thanks for watching." |

## Recording notes

- Keep it under 3:00. Cut pauses while commands run.
- Show the real terminal output. Do not edit it in post.
- Mask or avoid the API key everywhere: terminal env, `.env` files, dashboards. The tool masks the key in its own errors, but do not paste it on screen anyway.
- On the free plan `--no-defi` avoids a 403 note in the demo output. Without `--no-defi`, the output ends with "DeFi positions were skipped: this CoinStats plan does not include the DeFi endpoint." That is also fine to show, and it shows graceful handling. Pick one and keep it consistent.
- Mention the track name ("AI & MCP Agents") and the CoinStats API at least once.
- The numbers in the examples are from 28 Dec 2026 and will change. Do not read exact percentages off the old README; read them from the screen.
- Upload the finished video to YouTube (unlisted is fine) or Vimeo and put the link in the submission.
