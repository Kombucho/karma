# Karma

On-chain karma for crypto callers. One question, answered from the blockchain: if you had copied this person's calls, what happened to you, and did they sell into you?

Live: [karmawtf.app](https://karmawtf.app)

## What's here

- **The engine**: reads a caller's pump.fun callouts and on-chain trades, prices every call, and checks whether the caller sold into the people who copied them. Output is a trust grade with a confidence interval, not a vibe. Current caller model: trust-v5 (`TRUST_V5` in `src/lib/karma/scoring.config.ts`).
- **Coin x-ray**: holder book scan that flags manufactured holder bases (deployer wallet farms, funder-clustered bundles).
- **Dev grades**: how a pump.fun creator treated buyers of their launches.
- **The dataset**: scored wallet reports in `validation/`, identities in `seed/kols.json`. See [DATA.md](DATA.md).

Coding agents: start at [FOR-AGENTS.md](FOR-AGENTS.md) for commands, data files, how to read a grade, and how to adapt the scoring rules.

## The finding

Split each caller's history in half and ask whether the first half predicts the second. The published snapshot is `seed/calibration.json` (method in `scripts/calibrate.ts`):

| trait | split-half r |
|---|---|
| picks that hit 2× | 0.09 |
| dumping on followers | 0.44 |
| calls that rug | 0.52 |

Picking skill barely persists. Integrity does. So Karma scores callers on what you can actually forecast: whether they will dump on you. Re-running `npm run calibrate` on the current `validation/` folder prints a fresh measurement; the committed JSON is the published snapshot.

## Run it

Needs Node 22 and npm.

```bash
npm install
cp .env.example .env.local   # optional: add a free Helius key
npm run dev                  # http://localhost:3000
npm run score -- <wallet>    # score a wallet from the terminal
```

The app boots with no keys, reading the committed dataset.

To read a grade that is already scored, open `validation/<wallet>.json` and use the `trust` object (`grade`, `karma`, `karma_low`, `karma_high`, `verdict`). Details in [FOR-AGENTS.md](FOR-AGENTS.md).

## License

Code: MIT ([LICENSE](LICENSE)). Data: CC BY 4.0 ([LICENSE-DATA](LICENSE-DATA)). Build on it, credit the source.
