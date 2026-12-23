# Karma dataset

Ground truth for one question: if you had copied a crypto caller's buys, what would have happened, and did they sell into you?

Current caller grades in `validation/` use model `trust-v5` (priors `trust-v5.3-evm-book-2026-12-01` on the committed files). A few wallets graded on their own buys use `trust-trader`. Data is CC BY 4.0 (see `LICENSE-DATA`), code is MIT.

How an agent should run the engine, read a grade, or adapt the scoring rules: [FOR-AGENTS.md](FOR-AGENTS.md).

## At a glance

Counts below are from the committed `validation/` folder and `seed/kols.json` in this tree.

| | |
|---|---|
| Wallet reports (`validation/*.json`) | 1,045 |
| Identities in `seed/kols.json` | 856 |
| Reports with an `identity.x_username` | 547 |
| Callouts (token rows) | 38,366 (34,039 Solana mints, 4,327 EVM) |
| Scored against price outcomes | 21,725 (57%) |
| Not scorable | 7,970 no price data, 8,671 incomplete |
| Reports with a `trust` grade | 785 |
| Reports with a `pending` hold (price reads missing) | 21 |

A large share of the callouts have no usable outcome. That is the honest state of memecoin price data: pools die, indexers drop them. Filter on `status == "scored"` before computing anything. Dedupe by `mint`, keeping the earliest `entry_time`.

## The finding

The published snapshot in `seed/calibration.json` (`priors_version` `trust-v3-fairwindow-2026-09`, 733 wallets) split each caller's history in half chronologically and measured whether a trait in the first half predicts the second (`reliability`):

| trait | split-half r | Spearman-Brown |
|---|---|---|
| calls that hit 2× (picking) | 0.09 | 0.16 |
| dumps on followers | 0.44 | 0.61 |
| calls that rug | 0.52 | 0.69 |

Picking winners barely persists. Integrity does. A copy-trade strategy that ranks callers by past hit rate is ranking mostly noise.

`npm run calibrate` recomputes those rug / dump / 2× measurements on whatever is in `validation/` now and prints them. It does not rewrite `seed/calibration.json` unless you pass `--write`. Current v5 axes (sold-into, bad-for-follower, 2×, quiet, rug) are measured by `npx tsx scripts/calibrate-v5.ts`. Frozen v5 priors live in `TRUST_V5` in `src/lib/karma/scoring.config.ts`.

Separately, the quant lab (`scripts/quant-lab/`) found textbook chart patterns hit their measured-move targets less often than a same-volatility random walk (double top 12% vs 28%, double bottom 18% vs 25%, 24 coins, held-out coins and months). The raw price cache is not committed, `scripts/quant-lab/fetch-all.ts` refetches it.

## Files

`validation/<wallet>.json`, one per caller, the core table.
- `identity`: pump.fun username, `x_username`, followers, bio
- `trust`: the current grade. Read `grade`, `title`, `karma`, `karma_low`, `karma_high`, `n`, `confidence`, `verdict`, `model`, `priors_version`. Honesty is stored on the dump fields (`dump_rate`, `dump_vs_market`); the money axis is `bad_rate`, `bad_vs_market`.
- `pending`: present when too many settled calls lack a real 24h price read. A good letter is held back until those reads land.
- `score`: wins, losses, dumps, rugs, `follower_hit_rate`, `median_copy_return`, `karma_score`, `grade`, `title`. On current files these mirror `trust`. Pre-v3 values sit under `score.legacy_v2`.
- `tokens[]`: one row per callout. Key fields: `entry_time`, `entry_price`, `price_1h/6h/24h/7d`, `peak_price_after_entry`, `copy_return_24h`, `copy_peak_multiple`, `caller_exited`, `fraction_sold`, `exit_vwap`, `dumped`, `rugged`, `held_through_rug`, `label` (WIN, LOSS, DUMP, RUG, NEUTRAL), `status` (scored, incomplete, no_price_data). Timed exits, when present, are on `caller_exit`.

`seed/`
- `kols.json`: callers with wallet, X handle and where the link came from (`source_url`, `source_note`)
- `leaderboard.json`: ranked output, `highest` / `shame` / `unproven`. The committed header still records an older `model` string; the letter on each current validation file is `trust.grade`.
- `calibration.json`: published base rates, split-half reliability, predictive validity, precision at top K from `npm run calibrate -- --write`
- `sybil_clusters.json`: manufactured holder bases (deployer farms, top-holder bundles) per coin
- `cex_funders.json`: exchange hot wallets excluded from Sybil detection
- `pnl_leaderboard_harvest.json`, `pump_top_callers.json`, `active_callers.json`: how callers were found
- `pumpfun_callouts/`: raw callout text (thesis) for two callers, as a sample of the source
- `pumpfun_sweep.json`, `top_coin_scan.json`: coin-side scans

`data/`
- `backtests/postmortem-2026-09-25.json`: rubric postmortem over held-out coins
- `lab/scorecard.json`: calibration (ECE), Brier skill and AUC for each predictor on held-out data
- `lab/audit*/grades-*.json`: blind three-grader audit of detected chart patterns

`db/schema.sql`: the Postgres schema the app persists to.

## Reproduce

```bash
npm install
npm run score -- <wallet>              # score one wallet from its transactions (or @handle)
npm run score-callouts -- <wallet>     # callout-first score, the path the corpus uses
npm run rescore                        # dry-run: recompute trust-v5 from stored tokens
npm run calibrate                      # print rug/dump/2× calibration; add --write to publish
npx tsx scripts/calibrate-v5.ts        # print v5 base rates, tau, split-half
```

Copy `.env.example` to `.env.local`. A free Helius key (`HELIUS_API_KEY`) makes wallet scans about 10× faster, without it the engine falls back to the public Solana RPC.

`npm run score-callouts` with no wallet scores every stale wallet in `seed/kols.json`. Pass one wallet or handle unless you mean that sweep.

## Caveats

- Wallet to X handle links come from public sources (kolscan.io, pump.fun profiles that link their own X account, pump.fun leaderboards). A link can be wrong. Treat `identity` as a claim with a source, not a fact.
- Grades and titles ("Exit Liquidity", "Larper") are model output on on-chain behaviour, not a judgement of anyone's intent.
- Survivorship: callers were found through leaderboards and directories, so this is not a random sample of everyone who posts calls.
- It is a snapshot. Callers change, and the live app at karmawtf.app rescans.

If you are listed and believe a wallet link is wrong, open an issue and it will be reviewed.
