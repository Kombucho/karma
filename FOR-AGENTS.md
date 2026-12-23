# Using Karma from a coding agent

This is the guide for another agent (or a person driving one). It covers what the scoring engine does, how to run it locally, which commands and data files exist, how to read a grade, and how to adapt the scoring rules.

Human overview: [README.md](README.md). Dataset notes: [DATA.md](DATA.md). Every threshold lives in `src/lib/karma/scoring.config.ts`.

Do not point experiments at the live site. Work from a local checkout.

## What the engine does

Karma grades a Solana wallet from public on-chain behaviour. The live caller grade is **trust-v5** (`TRUST_V5.version` is currently `trust-v5.3-evm-book-2026-12-01`).

For each settled call it asks two separate questions:

1. **Honesty.** Did the caller sell into the people who copied the call? The timed read is in `src/lib/karma/engine/exit.ts`: half the bag out within 30 minutes of the call, at a profit (`sold_into`). If that timed read is missing, the older `dumped` flag or `DUMP` label is used (`isDumped` in `src/lib/karma/engine/rules.ts`).
2. **Money.** What did following the call do? A call is bad for the follower when the coin rugged, the 24h copy return was negative, or the call went quiet (`isBadForFollower`). A 2× shot that did not also rug is the upside (`hadTwoXShot`).

Those rates are shrunk toward frozen population priors, then combined into a karma score from 0 to 100. A caller at every prior scores `TRUST_V5.normKarma` (50). Letter grades are absolute cuts on that score, then gates and floors. Floors only cap a letter; they never promote one.

Grade titles (`GRADE_TITLES`):

| Grade | Title | Cut on v5 karma (`TRUST_V5.grades`) |
|---|---|---|
| S | Chad | ≥ 80 |
| A | Solid | ≥ 66 |
| B | Fair | ≥ 50 |
| C | Coinflip | ≥ 38 |
| D | Exit Liquidity | ≥ 26 |
| F | Larper | ≥ 0 |

A wallet needs at least `SCORING.minCallsToScore` (3) settled calls before it gets a `trust` block. S also needs `TRUST_V5.minCalls.S` (15) settled calls; A needs `TRUST_V5.minCalls.A` (10). The methodology page at `/methodology` reads the same constants.

Two other graders share this shape:

- **Traders** (`trust.model == "trust-trader"`): wallets graded on their own buys, using `TRUST_TRADER`. Copying them means buying when they buy and selling when they sell (`trade_copy`).
- **Devs**: how a pump.fun creator treated buyers of their launches, using `DEV_PRIORS`. Dev reports are not stored in `validation/`. Locally, `POST /api/dev/<wallet>` computes one.

Coin scans (`GET /api/coin/<mint>`) flag manufactured holder books. They are a separate read from the caller grade.

Older models still appear in comments, tests, and `npm run calibrate`. Read the current letter from `trust`, not from those older cut points (`SCORING.trustGrades` is the v3/v4 scale).

## Run it locally

Needs Node 22 (the GitHub workflows use `node-version: 22`) and npm.

```bash
npm install
cp .env.example .env.local   # optional: HELIUS_API_KEY, or SOLANA_RPC_URL
npm run dev                  # http://localhost:3000
```

The app boots with no keys and reads the committed `validation/` and `seed/` files. A free Helius key makes live wallet scans faster; without it the engine falls back to the public Solana RPC. Copy `.env.example` only. Do not commit `.env.local` or `.env`.

Useful checks that do not need the chain:

```bash
npm test
npm run typecheck
npm run calibrate                 # print the older rug/dump/2× harness; writes nothing
npx tsx scripts/calibrate-v5.ts   # print current v5 base rates, tau, split-half
npm run rescore                   # dry-run: recompute trust-v5 from stored tokens
```

`npm run build` runs `tsx scripts/pack-corpus.ts` and then `next build`. `npm start` serves that build.

## Commands

`package.json` is the source of truth. Commands below were checked against that file and the script headers.

### Read or rebuild grades from files already on disk

| Command | What it does |
|---|---|
| `npm run calibrate` | Loads `validation/*.json`, prints base rates, split-half reliability, shrinkage tau, predictive validity, and grade counts under the older trust harness. |
| `npm run calibrate -- --write` | Same, and writes `seed/calibration.json`. |
| `npx tsx scripts/calibrate-v5.ts` | Measures v5 axes (`sold`, `bad`, `win`, `quiet`, `rug`) on wallets with ≥3 settled calls. Prints only. |
| `npm run rescore` | Dry-run. Recomputes trust-v5 from stored tokens and prints grade movement. |
| `npm run rescore -- --write` | Writes the new `trust` block into each `validation/<wallet>.json`. |
| `npm run leaderboard` | Rebuilds `seed/leaderboard.json` from `validation/*.json`. This writes the file. |
| `npm test` | Golden tests for labels, shrinkage, grades, cards, and wording. |
| `npm run typecheck` | `tsc --noEmit`. |

`npm run recompute` is the older v2 opportunity-model rewrite. Leave it unless you are studying that history.

### Score a wallet (needs the network)

```bash
npm run score -- <wallet | @handle>
npm run score -- <wallet | @handle> [--now <unix>] [--max-tx <n>] [--no-cache] [--quiet]
```

`scripts/score-wallet.ts` walks the wallet's own transactions, prices each token, and writes `validation/<wallet>.json`. Handles resolve through `seed/kols.json`. With no arguments it prints the usage line and exits 1.

The corpus the site grades is **callout-first**:

```bash
npm run score-callouts -- <wallet | @handle>
npm run score-callouts -- --new     # only wallets never scored
npm run score-callouts -- --full    # re-fetch every wallet in seed/kols.json
```

With no wallet and no `--new` / `--full`, `npm run score-callouts` scores every stale or missing wallet in `seed/kols.json`. That is a long network sweep. Pass one wallet or handle unless you mean to run the sweep.

Other live jobs (`npm run daily`, harvest scripts, `npm run dev-calibrate`, `npm run dev-rescore`) also hit pump.fun or other public APIs and write seed or stored reports. Read the script header before running one.

## Data files

| Path | What it is |
|---|---|
| `validation/<wallet>.json` | One report per wallet. This is the core table. |
| `seed/kols.json` | Handle ↔ wallet ↔ `source_url` identities. A link can be wrong. |
| `seed/leaderboard.json` | Ranked boards: `highest`, `shame`, `unproven`. |
| `seed/calibration.json` | Published stats from `npm run calibrate -- --write`. The committed file is an older snapshot (`priors_version` `trust-v3-fairwindow-2026-09`). |
| `src/lib/karma/scoring.config.ts` | `SCORING`, `TRUST_PRIORS`, `TRUST_V5`, `TRUST_TRADER`, `DEV_PRIORS`, `GRADE_TITLES`. |
| `src/lib/karma/engine/rules.ts` | Label predicates, shrinkage, `scoredTrust`, `gradeV5`. |
| `src/lib/karma/callouts.ts` | Callout-first scorer and `applyTrust`. |
| `data/lab/scorecard.json` | Quant-lab calibration on held-out coins. Separate from caller grades. |

`DATA.md` describes the same files and the licence (data CC BY 4.0, code MIT).

Filter call rows on `status == "scored"` before computing a rate. Other statuses are `incomplete` and `no_price_data`. Dedupe by `mint`, keeping the earliest `entry_time`: pump.fun paging can duplicate a call.

## How to read a grade

Prefer the `trust` object on `validation/<wallet>.json`. That is the published letter.

```bash
python3 - <<'PY'
import json
d = json.load(open("validation/Hzvs4kQ3pSeVpPqFgiQLfgKS4tpTDyk3GmKT1k8BQPBm.json"))
t = d.get("trust")
if d.get("pending") and not t:
    print("no letter yet:", d["pending"])
elif not t:
    print("not gradeable")
else:
    print(t["grade"], t["title"], t["karma"], f"({t['karma_low']}–{t['karma_high']})")
    print(t["verdict"])
    print(t["model"], t["priors_version"], "n=", t["n"], "confidence=", t["confidence"])
PY
```

Fields to read:

- `trust.grade` / `trust.title` — the letter and its name.
- `trust.karma` — 0–100 after any floor cap. `trust.karma_unfloored` is the formula's number before the cap.
- `trust.karma_low` / `trust.karma_high` — the band. Render the band, not only the point.
- `trust.n` — settled calls used.
- `trust.confidence` — `high`, `medium`, or `low`, from `evidence_weight`.
- `trust.grade_floored` and `trust.floor` — whether a floor capped the letter, and which one (`integrity`, `wipeout`, `record`, `exits`, `followers`, `rugs`, …).
- `trust.dump_rate` / `trust.dump_vs_market` — v5 stores the honesty (sold-into) rate on the dump fields. `1.0` means the same as the current prior.
- `trust.bad_rate` / `trust.bad_vs_market` — money axis.
- `trust.verdict` — one sentence: honesty first, then what following them did.
- `trust.model` / `trust.priors_version` — which grader wrote the letter (`trust-v5` or `trust-trader`).
- `score.grade` — usually mirrored from `trust`. It can still be set when `trust` is missing. `score.legacy_v2` keeps the pre-v3 values.

If `trust` is missing on the file:

- `pending: { unpriced, settled }` means too many settled calls lack a real 24h price read, so a good letter is held back (`PENDING_UNPRICED_SHARE` in `callouts.ts`). A D or F can still stand. `score.grade` on that same file can still be set.
- Fewer than 3 settled calls means there is nothing honest to grade.
- No callouts means the wallet does not look like a caller.

Local HTTP, after `npm run dev`:

```bash
curl -sS "http://localhost:3000/api/score/<wallet-or-@handle>"
curl -sS "http://localhost:3000/api/leaderboard"
```

`GET /api/score/<wallet>` does not rescan the chain. It loads the stored report and recomputes the letter from the stored tokens (`freshenTrust` in `src/lib/karma/data.ts`). A wallet that is not in the corpus returns 404 with `"scored": false`. A scored wallet with nothing to grade returns 200 with `"gradeable": false`. The response includes `karma`, `karma_band`, `grade`, `title`, `verdict`, `calls`, `confidence`, integrity rates, and `model`.

That recompute can disagree with the file. A report whose JSON has `pending` and no `trust` can still come back from `/api/score` with `"gradeable": true`. The endpoint also writes `"model": "trust-v5"` on the recomputed object. If you need the stored hold or the stored `trust.model` (`trust-v5` or `trust-trader`), read `validation/<wallet>.json`.

The `market` object on that endpoint is still `TRUST_PRIORS` (dump 0.199, rug 0.251, two_x 0.256, loss 0.183). Current v5 priors are `TRUST_V5.sold.p`, `TRUST_V5.bad.p`, `TRUST_V5.win.p`, and `TRUST_V5.rug.p`. Compare a caller to the prior that matches `trust.model`.

`seed/leaderboard.json` rows carry the letter the board used when the file was built. The committed file header still says `"model": "trust-v3"`. For a current letter, read `validation/<wallet>.json` or recompute with `npm run rescore`.

A grade summarises on-chain behaviour. It is not financial advice and not a statement about anyone's intent.

## Fine-tuning and adapting

Change numbers in `src/lib/karma/scoring.config.ts`. The engine comments say every number that shapes a label or a grade lives there so it can be tuned without rewriting engine code.

### What you can adjust

**Call labels and scan window (`SCORING`)**

- Lookback: `lookbackDays`, `lookbackMaxTokens`, `settleSeconds`, `maxTxScan`.
- DUMP detector: `dump.minWalletRoi`, `dump.minFractionSold`, `dump.maxDrawdownAfterExit`, `dump.windowSeconds`.
- Labels: `rug.dropFromPeak`, `win.minCopyReturn24h`, `win.minPeakMultiple`, `loss.maxCopyReturn24h`.
- Floors used by older trust models: `minCallsToScore`, `trustGrades`, `integrityFloor`, `outcomeFloor`.

**Current caller grade (`TRUST_V5`)**

- Priors: `sold`, `bad`, `win`, `quiet`, `rug` — each has `p` (base rate), `tau` (between-caller spread), `reliability`.
- Formula: `weights` (`soldExp`, `badExp`, `winExp`, `moneyMin`, `moneyMax`) and `normKarma`.
- Letters: `grades`, `gates`, `soldFloor`, `wipeoutCalls`, `minCalls`, `followerFloor`, `rugFloor`, `exitUnknownMax`, `exitsCappedGrade`.
- `version` — bump this when a prior or rule change should force stored reports to be re-read.

**Traders and devs**

- `TRUST_TRADER` — same shape as `TRUST_V5`, plus `winMultiple` and `typicalCopy`.
- `DEV_PRIORS` — dump / bundle / ship priors, `drewBuyersAth`, `drewBuyersDevProfit`, `minJudged`, `dumpAnchors`. `npm run dev-calibrate` is the measurement script; it samples live pump.fun launches and writes `seed/dev_sample.json`.

**Older published priors (`TRUST_PRIORS`)**

Still used by `npm run calibrate`, by some displayed rates, and by the `/api/score` `market` object. They are frozen on purpose. The calibrate script prints drift against the current corpus and warns above 15%.

Priors are measured, then frozen. A score whose base rates move every time the corpus grows is not a score. Re-measure, read the drift, then bump the version deliberately.

### How to check a change

Work on a copy of the repo. Do not pass `--write` until the dry-run looks right.

1. Edit `scoring.config.ts` (or a predicate in `rules.ts` if the definition itself changed).
2. `npm test` — `scripts/test-rules.ts` locks label predicates, shrinkage, grade boundaries, and floors. A failure means the model changed.
3. `npm run typecheck`.
4. `npm run rescore` — dry-run over `validation/*.json`. Read the before/after grade counts and the movement list. This uses stored tokens; it does not refetch prices.
5. `npx tsx scripts/calibrate-v5.ts` — current base rate, tau, and split-half for the v5 axes. Compare with the frozen `TRUST_V5` priors.
6. `npm run calibrate` — older rug / dump / 2× harness, including split-half and precision-at-the-top. Compare with `seed/calibration.json` if you need the published snapshot.
7. If the change is meant to ship, `npm run rescore -- --write`, then `npm test` again. `npm run leaderboard` rebuilds the board file.

`npm run score -- <wallet> --now <unix>` re-scores one wallet from cache after a threshold change. Pass the `computed_at` of an earlier run.

Split-half reliability is the gate the project uses for whether a trait is allowed into the score: the calibrate harness treats r ≳ 0.4 as persistent and r ≲ 0.2 as noise. Check that on the axis you changed before you freeze a new prior.

## What not to do

- Do not treat `score.karma_score` on an old file as the current grade without checking `trust.model`.
- Do not run `npm run score-callouts` with no arguments unless you intend a full sweep.
- Do not commit `.env`, `.env.local`, or API keys.
- Do not publish a new `seed/calibration.json` or rewritten `validation/` files unless that is the change you mean to make.
