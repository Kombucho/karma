/**
 * Fold the live-scored wallets (every wallet a visitor looked up, stored in Supabase by /api/callouts) into
 * validation/, so the next `npm run leaderboard` ranks them with the rest. A stored report only replaces a
 * file when it was computed later; the file's pump.fun identity block is kept.
 *
 *   npm run pull-live            # dry-run: count what would change
 *   npm run pull-live -- --write # write validation/*.json, then run `npm run leaderboard`
 *   --callers                    # also add callers with no file whose stored grade is from older grading, when their
 *                                #   record grades B or better today (re-graded on write; 1 Dec: 1,374 callers had no file)
 *   --new                        # also add every other wallet with no file yet (9 Nov: 2,568 of them, ~150 MB, mostly apes)
 *
 * A caller with no file whose stored grade is on today's grading is always added: the site's board lays only the
 * lookups scored since the committed board was built over it, so a looked-up caller left out here would drop off the
 * board at the next rebuild.
 *
 * A newer report doesn't always read more: a re-grade that couldn't read the caller's trades stores calls with no
 * exit. Per call, an exit read (caller_exit, linked_exit, dumped) the file had and the newer report lacks is kept:
 * DEV_pscl's newer report had no exit on any of 30 calls against 28 "sold into you" in the file.
 */

import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const VALIDATION_DIR = path.join(process.cwd(), "validation");

async function main() {
  const { listStoredCallerReportsNewer } = await import("../src/lib/karma/caller-store");
  const { scoredTrust } = await import("../src/lib/karma/engine/rules");
  const { TRUST_V5 } = await import("../src/lib/karma/scoring.config");
  const write = process.argv.includes("--write");
  const addNew = process.argv.includes("--new");
  const addCallers = process.argv.includes("--callers");
  let skipped = 0, kept = 0, regraded = 0;
  // Only reports newer than the file, fetched in two steps: pulling every blob in one scan hits the statement timeout.
  const have = new Map<string, number>();
  for (const f of (await readdir(VALIDATION_DIR)).filter((x) => x.endsWith(".json"))) {
    const at = JSON.parse(await readFile(path.join(VALIDATION_DIR, f), "utf8")).computed_at;
    if (typeof at === "number") have.set(f.slice(0, -5), at);
  }
  const stored = await listStoredCallerReportsNewer(have, { apes: true });
  let added = 0, updated = 0, older = 0;

  for (const r of stored) {
    const file = path.join(VALIDATION_DIR, `${r.wallet}.json`);
    const existing = await readFile(file, "utf8").then((s) => JSON.parse(s), () => null);
    if (existing && existing.computed_at >= r.computed_at) { older++; continue; }
    if (!existing && !addNew) {
      const caller = r.kind !== "apes" && !!r.trust;
      const current = caller && (r.trust as { priors_version?: string }).priors_version === TRUST_V5.version;
      if (!current) {
        // Older grading: the letter is read again from the calls, and the file carries today's.
        const t = caller && addCallers ? scoredTrust(r.tokens ?? []) : null;
        if (!t || !["S", "A", "B"].includes(t.grade)) { skipped++; continue; }
        r.trust = { ...t, model: "trust-v5", priors_version: TRUST_V5.version, as_of: r.computed_at } as typeof r.trust;
        if (r.score) r.score = { ...r.score, karma_score: t.karma, grade: t.grade, title: t.title, verdict: t.verdict, confidence: t.confidence } as typeof r.score;
        regraded++;
      }
    }
    if (existing) updated++; else added++;
    if (existing) kept += keepExitReads(existing, r);
    if (write) {
      const merged = existing?.identity && !r.identity ? { ...r, identity: existing.identity } : r;
      await writeFile(file, JSON.stringify(merged, null, 2));
    }
  }

  console.log(`  ${stored.length} live reports · ${added} new wallets${regraded ? ` (${regraded} re-graded from older grading)` : ""}${skipped ? ` (${skipped} skipped, pass --callers or --new)` : ""} · ${updated} newer than the file (${kept} earlier exit reads kept) · ${older} already current`);
  console.log(write ? "  ✓ written — now run: npm run leaderboard" : "  (dry-run — pass --write to apply)");
}

type Tok = { mint: string; entry_time?: number | null; caller_exit?: unknown; linked_exit?: unknown; dumped?: boolean; label?: string | null };
/** Carry each call's earlier exit read into the newer report where it has none. Returns how many calls kept one. */
function keepExitReads(old: { tokens?: Tok[] }, fresh: { tokens?: Tok[] }): number {
  const prev = new Map((old.tokens ?? []).map((t) => [`${t.mint}:${t.entry_time ?? ""}`, t]));
  let n = 0;
  for (const t of fresh.tokens ?? []) {
    const p = prev.get(`${t.mint}:${t.entry_time ?? ""}`);
    if (!p || t.caller_exit || t.linked_exit || !(p.caller_exit || p.linked_exit)) continue;
    t.caller_exit = p.caller_exit;
    if (p.linked_exit) t.linked_exit = p.linked_exit;
    if (p.dumped !== undefined) t.dumped = p.dumped;
    n++;
  }
  return n;
}

main().catch((e) => { console.error(e); process.exit(1); });
