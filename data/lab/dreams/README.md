# Dream journal

One file per night: every fragment the dreamers saw, the hypotheses, what the censor stopped, the tests, the leak
monitor's audit and the superego's ruling. An image that comes back on new coins, without anyone asking, counts as
signal in its own right; the censor marks it (`recurs`).

## The structure (psychoanalytic, 8 Sonnet agents)

- Material (code): Karma's coins + Dexter's export, labels stripped, split by coin into a dream half and a waking half
  (alternating 6-hour blocks of first sight).
- Unconscious: three dreamers, one dream mechanism each. Condensation (fuse everything that shares a trace),
  displacement (only the trivial fields), the repressed (only what Karma's rules set aside). Images, no explanations.
- Preconscious: a translator turns images into hypotheses with thresholds fixed in advance; a censor stops what Karma
  already knows or what the scanner produces by itself.
- Ego: a tester runs each hypothesis as code on the waking half against a shuffled null; a leak monitor assumes every
  test is wrong (time leaks, coin leaks, weak nulls, post-call fields).
- Superego: can it be said plainly, could it mislabel a real person, what would Karma do with it.

## Running a night

1. Ask the Dexter session for a fresh export (scans, pre-call tapes, hunter reads, coin index) into a folder.
2. `npx tsx scripts/dreamer/extract-karma.ts <dir>/karma.json <since YYYY-MM-DD>`
3. `python3 -I scripts/dreamer/build.py <dir>/karma.json <dexter export dir> <dir>/material [outcomes.json]`
4. From Claude Code: `Workflow({scriptPath: "scripts/dreamer/night.js", args: {dir: "<dir>/material", memdir: "<memory dir>", journal: "data/lab/dreams"}})`
5. Save the result here as `YYYY-MM-DD-nightN.json`.

## Nights

- 2026-10-21, night 1: 1,662 coins. 40 fragments, 10 hypotheses, 3 past the censor, 1 real: twin wallets (same
  second, steady size ratio, same sell second; ~7 operators). No outcome edge once bot-heavy tapes are compared like for
  like. Shipped as a one-buyer count on the coin page (seed/twins.json). Side catches: the dev graduated count was taken
  over a 100-coin sample (fixed), Dexter's `more-` sweep files duplicate others, 69 Dexter scans stamped midnight.
- 2026-11-18, night 2: 736 coins first seen 21 Oct to 17 Nov (no caller calls: Dexter's pre-call study stopped 20 Oct).
  40 fragments, 10 hypotheses, 4 past the censor, 0 with an outcome. One structure survived the leak monitor: wallets
  seen as a KOL or handled holder later launch coins about 30x more often than other holders (3 to 5 wallets a half,
  one in both), kept in the journal only. Outcomes were honest this time: a $100 trade from first sight, and an ATH
  counts only once lifetime volume reaches half of it (116 of 635 highs were printed). Side catches: 370 of 635 Karma
  scans were overwritten after first sight, so their holders were withheld and most tests ran on a fifth of the coins;
  the deployer fan-out sample dropped from 200 to 40 transactions between bursts; Dexter's dossier reads had been
  dropped by the builder (fixed in the export).
- 2026-11-19, night 2b: night 2 rerun after the first-scan snapshot shipped (3b47b7c: a coin's first run keeps its
  whole scan). The past can't be recovered: 269 of 639 coins still had their first scan, so the testers were pointed
  at first-run sightings, the holder book for every coin. 40 fragments, 8 hypotheses, 2 past the censor, 0 survived.
  Night 2's one structure (KOL holders become creators) came back and failed a better test: half the overlaps are a
  creator tagged KOL on its own coin, one wallet (CookerFlips) carries the rest, and the cross-coin version is chance
  (p 0.17). Shared fan-out ledgers between creators are one router address seen twice. Every other image recurred
  from nights 1 and 2: the dream has run out of new material, not of imagination.
