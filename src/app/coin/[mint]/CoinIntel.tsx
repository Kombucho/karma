"use client";

import Link from "next/link";
import Term from "@/components/Term";
import Explain from "./Explain";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLoading } from "./loading-dock";
import { couldntReadLine, deeperScanLine, devLaunchShareCopy, READ_GAVE_UP, verdictLead } from "@/lib/karma/read-copy";
import { settleVerdict, type Read } from "@/lib/karma/verdict-settle";
import { VERDICT_HARD_CAP_MS, VERDICT_INPUTS, VERDICT_LIMITS_MS } from "@/lib/karma/verdict-limits";

/**
 * The fast half of a coin page, shown while the holder scan (a minute of RPC) is still running:
 *   WHO BOUGHT IT: the latest people buying the coin (bots left out), newest first, with what Karma knows of each
 *   THE LAUNCH:    what happened in the creation block (Kombucho/check-skills, read-only)
 * Buyers we've never graded get graded in the background (a few per visit), so the panel fills in with use.
 * It replaced WHO CALLED IT: pump.fun's callout list sits behind a Cloudflare challenge since 22 Oct 2026, and no
 * public source has calls.
 */

interface Buyer {
  wallet: string;
  handle: string | null;
  last_buy: number;
  buys: number;
  bought_sol: number;
  sold_sol: number;
  grade: string | null;
  karma: number | null;
  kind: string | null;
  verdict: "bad" | "good" | "unknown";
  tags: string[];
  unchecked: boolean;
}
interface Buyers { buyers: Buyer[]; bots: number; seen: number; full_from: number; read_at: number }

interface Launch {
  available: boolean;
  reason?: string;
  creation?: { block_time: number; fee_payer: string } | null;
  launchpad?: string | null;
  creation_kind?: "launch" | "first_pool";
  slot_buyers?: { wallet: string; pct: number; is_dev: boolean; exited_in_s: number | null; traced: boolean; paid_jito_tip: boolean; seen_launches?: number }[];
  others_pct?: number;
  dev_pct?: number;
  score?: { points: number; evaluated_max: number; defined_max: number; band: string; rows: { label: string; points: number; fired: boolean; evaluated: boolean }[] };
  metadata?: { uri_host: string | null; twitter: string | null; website: string | null; telegram: string | null; fingerprint: string | null };
  not_evaluated?: string[];
  lines?: string[];
  detail_lines?: string[];
  timed_out?: boolean;
  status?: "reading" | "done" | "failed";
  /** Other launches where 2+ of these block-0 buyers also bought the creation block. `shared.length` is that launch's overlap. */
  crew?: Array<{ mint: string; shared: string[]; overlap?: number; at: number; sig: string | null }>;
}

interface DevSummary {
  wallet?: string;
  is_dev: boolean | null;
  launches?: number;
  capped?: boolean;
  remembered?: number;
  settled?: number;
  dumps?: number;
  bought?: number;
  drew?: number;
  bundles?: number;
  checked?: number;
  trust?: { grade: string; title: string; karma: number; graduation_rate: number; verdict: string } | null;
  standing?: { kind: string; label: string; text: string } | null;
  available?: boolean;
  reason?: string;
  timed_out?: boolean;
}

interface FailedRead {
  available: false;
  reason: string;
  timed_out?: boolean;
}

/** The top holders are graded first (ScoreHolders), then a few of the latest buyers. */
const BACKGROUND_SCORES = 3;
/** The grading route allows 8 calls a minute per visitor. */
const SCORE_GAP_MS = 8000;
const HOLDERS_SCORED_EVENT = "karma:holders-scored";
const GRADE_TONE: Record<string, string> = {
  S: "text-emerald-300", A: "text-emerald-300", B: "text-lime-300", C: "text-amber-300", D: "text-orange-400", F: "text-red-400",
};
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;

function Box({ title, aside, tone, children }: { title: string; aside?: string; tone?: "bad" | "warn"; children: React.ReactNode }) {
  const rule = tone === "bad" ? "border-l-4 border-l-red-500" : tone === "warn" ? "border-l-4 border-l-amber-500" : "";
  const head = tone === "bad" ? "text-red-400" : tone === "warn" ? "text-amber-400" : "text-zinc-500";
  return (
    <div className={`border-b border-white/15 px-6 py-3.5 ${rule}`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className={`silk text-[10px] tracking-[0.1em] ${head}`}>{title}</p>
        {aside ? <span className="silk text-right text-[9px] tracking-[0.08em] text-zinc-500">{aside}</span> : null}
      </div>
      <Explain title={title} />
      {children}
    </div>
  );
}

type Level = "danger" | "careful" | "ok";
const VERDICT_STYLE: Record<Level | "reading" | "unknown" | "partial", { word: string; tone: string; bar: string }> = {
  danger: { word: "DANGER", tone: "text-red-400", bar: "bg-red-500/15 border-l-red-500" },
  careful: { word: "CAREFUL", tone: "text-amber-400", bar: "bg-amber-500/10 border-l-amber-500" },
  ok: { word: "NO RED FLAGS", tone: "text-lime-400", bar: "bg-lime-500/10 border-l-lime-500" },
  reading: { word: "READING", tone: "text-zinc-400", bar: "bg-white/[0.03] border-l-zinc-600" },
  unknown: { word: "NO RECORD", tone: "text-zinc-400", bar: "bg-white/[0.03] border-l-zinc-600" },
  // Clean on what was read, but the launch block wasn't (EVM for now): not a NO RED FLAGS.
  partial: { word: "PARTLY READ", tone: "text-zinc-300", bar: "bg-white/[0.03] border-l-zinc-500" },
};

/**
 * One line, up in a second: the dev's record, the launch block and who called it, rolled into a word and the
 * reasons behind it. Each signal is something a scanner can't see from holders alone. One danger signal or two
 * careful ones make DANGER. "No red flags" is the best it says: Karma grades conduct, it doesn't pick winners.
 */
interface HolderRecordSummary {
  available: boolean;
  reason?: string;
  timed_out?: boolean;
  scanned_at?: number;
  bad_pct?: number;
  good_pct?: number;
  bad?: Array<{ wallet: string; pct: number; tags: string[]; handle: string | null }>;
}

const failed = (reason: string): FailedRead => ({ available: false, reason });
const isFailed = (x: unknown): x is FailedRead => !!x && typeof x === "object" && "available" in x && (x as { available?: boolean }).available === false;

function devRead(launch: Launch | null, dev: DevSummary | null, past: boolean): Read<DevSummary | "skip"> {
  // The dev read starts only once the launch names a wallet. Until then it is not its own miss.
  if (!launch?.available) return { state: "ok", value: "skip" };
  const wallet = launch.creation?.fee_payer ?? null;
  if (!wallet) return { state: "ok", value: "skip" };
  if (dev === null) return { state: past ? "deeper" : "pending" };
  if (isFailed(dev)) return { state: "failed", reason: dev.reason || "couldn't read the dev's record" };
  return { state: "ok", value: dev };
}

function launchRead(launch: Launch | null, past: boolean): Read<Launch> {
  if (launch === null) return { state: past ? "deeper" : "pending" };
  if (!launch.available) return { state: "failed", reason: launch.reason || "launch check unavailable" };
  return { state: "ok", value: launch };
}

function callerRead(buyers: Buyers | FailedRead | "error" | null, past: boolean): Read<Buyer[]> {
  if (buyers === null) return { state: past ? "deeper" : "pending" };
  if (buyers === "error") return { state: "failed", reason: "the coin's trades couldn't be read" };
  if (isFailed(buyers)) return { state: "failed", reason: buyers.reason };
  return { state: "ok", value: buyers.buyers };
}

function holderRead(holders: HolderRecordSummary | null, past: boolean): Read<HolderRecordSummary> {
  if (holders === null) return { state: past ? "deeper" : "pending" };
  if (!holders.available) return { state: "failed", reason: holders.reason || "holders not scanned yet" };
  return { state: "ok", value: holders };
}

export default function CoinIntel({ mint, evm = false }: { mint: string; evm?: boolean }) {
  // EVM coins: the latest-buyers read is Solana's (GeckoTerminal's Solana trades), so the box says so from the start.
  const [buyers, setBuyers] = useState<Buyers | FailedRead | null | "error">(evm ? "error" : null);
  // The launch-block read is Solana's (slot 0 buyers, Jito tips); an EVM coin's dev card sits in the scan below.
  const [launch, setLaunch] = useState<Launch | null>(evm ? { available: false, reason: "launch block read is Solana-only for now" } : null);
  const [showAll, setShowAll] = useState(false);
  const [dev, setDev] = useState<DevSummary | null>(null);
  const [holders, setHolders] = useState<HolderRecordSummary | null>(null);
  // Past the settle budget the fetch is still alive. The verdict word moves on; the read does not.
  const [past, setPast] = useState({ dev: false, launch: false, callers: false, holders: false });
  const scoring = useRef(false);
  const [inFlight, setInFlight] = useState<Set<string>>(new Set());
  useLoading("buyers", "who bought it (the latest buyers)", buyers === null && !evm);
  useLoading("launch", "the launch block", launch === null);
  useLoading("grading-buyers", "grading the latest buyers", inFlight.size > 0);

  // `again` skips the 30 s CDN copy, so a buyer graded in the background shows at once.
  const loadBuyers = useCallback(
    (again = 0) =>
      evm
        ? Promise.resolve()
        : fetch(`/api/coin/${mint}/buyers${again ? `?r=${again}` : ""}`)
            .then((r) => (r.ok ? r.json() : "error"))
            .then((j) => setBuyers(j))
            .catch(() => setBuyers("error")),
    [mint, evm],
  );

  useEffect(() => {
    let cancel = false;
    setPast({ dev: false, launch: false, callers: false, holders: false });
    const mark = (key: "launch" | "callers" | "holders") => {
      if (!cancel) setPast((p) => ({ ...p, [key]: true }));
    };

    let buyersLanded = false;
    const buyersSettle = setTimeout(() => {
      if (!buyersLanded) mark("callers");
    }, VERDICT_LIMITS_MS.callers);
    const buyersHard = setTimeout(() => {
      if (!cancel && !buyersLanded) setBuyers((prev) => (prev === null ? failed(READ_GAVE_UP) : prev));
    }, VERDICT_HARD_CAP_MS);
    if (!evm) {
      loadBuyers().finally(() => {
        buyersLanded = true;
        clearTimeout(buyersSettle);
        clearTimeout(buyersHard);
      });
    }

    const holdersStarted = Date.now();
    const holdersSettle = setTimeout(() => mark("holders"), VERDICT_LIMITS_MS.holders);
    let holdersTimer: ReturnType<typeof setTimeout> | undefined;
    const pullHolders = () => {
      if (cancel) return;
      if (Date.now() - holdersStarted >= VERDICT_HARD_CAP_MS) {
        setHolders((prev) => (prev?.available ? prev : failed(READ_GAVE_UP)));
        return;
      }
      fetch(`/api/coin/${mint}/holders`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: HolderRecordSummary | null) => {
          if (cancel) return;
          if (j?.available) {
            clearTimeout(holdersSettle);
            setHolders(j);
            return;
          }
          holdersTimer = setTimeout(pullHolders, 2500);
        })
        .catch(() => {
          if (!cancel) holdersTimer = setTimeout(pullHolders, 2500);
        });
    };
    pullHolders();

    let launchTimer: ReturnType<typeof setTimeout> | undefined;
    let launchSettle: ReturnType<typeof setTimeout> | undefined;
    if (!evm) {
      const launchStarted = Date.now();
      launchSettle = setTimeout(() => mark("launch"), VERDICT_LIMITS_MS.launch);
      const pullLaunch = () => {
        if (cancel) return;
        if (Date.now() - launchStarted >= VERDICT_HARD_CAP_MS) {
          setLaunch((prev) => (prev?.available ? prev : failed(READ_GAVE_UP)));
          return;
        }
        fetch(`/api/coin/${mint}/launch`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j: Launch | null) => {
            if (cancel || !j) {
              if (!cancel) launchTimer = setTimeout(pullLaunch, 2000);
              return;
            }
            if (j.status === "reading") {
              launchTimer = setTimeout(pullLaunch, 2000);
              return;
            }
            clearTimeout(launchSettle);
            if (!j.available || j.status === "failed") setLaunch(failed(j.reason || "launch check unavailable"));
            else setLaunch({ ...j, available: true });
          })
          .catch(() => {
            if (!cancel) launchTimer = setTimeout(pullLaunch, 2000);
          });
      };
      pullLaunch();
    }
    return () => {
      cancel = true;
      clearTimeout(buyersSettle);
      clearTimeout(buyersHard);
      clearTimeout(holdersSettle);
      if (holdersTimer) clearTimeout(holdersTimer);
      if (launchTimer) clearTimeout(launchTimer);
      if (launchSettle) clearTimeout(launchSettle);
    };
  }, [mint, loadBuyers, evm]);

  // The dev's own record, once the launch check has named them.
  const devWallet = launch?.creation?.fee_payer ?? null;
  useLoading("dev", "the dev's launches", !!devWallet && dev === null);
  useEffect(() => {
    if (!devWallet) return;
    let cancel = false;
    let landed = false;
    setPast((p) => ({ ...p, dev: false }));
    const settle = setTimeout(() => {
      if (!cancel && !landed) setPast((p) => ({ ...p, dev: true }));
    }, VERDICT_LIMITS_MS.dev);
    const hard = setTimeout(() => {
      if (cancel || landed) return;
      setDev((prev) => prev ?? { is_dev: null, wallet: devWallet, ...failed(READ_GAVE_UP) });
    }, VERDICT_HARD_CAP_MS);
    fetch(`/api/dev/${devWallet}`, { method: "POST" })
      .then((r) => r.json())
      .then((j: DevSummary) => {
        landed = true;
        if (cancel) return;
        if (j.available === false || (j.is_dev === null && j.reason)) setDev({ is_dev: null, wallet: devWallet, ...failed(j.reason || "couldn't read the dev's record") });
        else setDev({ ...j, wallet: devWallet });
      })
      .catch(() => {
        landed = true;
        if (!cancel) setDev({ is_dev: null, wallet: devWallet, ...failed("couldn't read the dev's record") });
      })
      .finally(() => {
        clearTimeout(settle);
        clearTimeout(hard);
      });
    return () => {
      cancel = true;
      clearTimeout(settle);
      clearTimeout(hard);
    };
  }, [devWallet]);

  // Grade the latest buyers Karma knows nothing about, biggest buys first, then refresh: the panel fills in with use.
  // A wallet with no callouts is graded on its own buys (on-chain), like any looked-up wallet.
  useEffect(() => {
    if (scoring.current || !buyers || buyers === "error" || isFailed(buyers)) return;
    const todo = buyers.buyers.slice(0, 10).filter((c) => c.unchecked && !c.grade).sort((a, b) => b.bought_sol - a.bought_sol).slice(0, BACKGROUND_SCORES);
    scoring.current = true;
    if (!todo.length) return;
    (async () => {
      // Top holders first: wait until they're graded (or two minutes, if the holder scan never arrives).
      await new Promise<void>((resolve) => {
        if ((window as unknown as { karmaHoldersScored?: boolean }).karmaHoldersScored) return resolve();
        const t = setTimeout(resolve, 120_000);
        window.addEventListener(HOLDERS_SCORED_EVENT, () => { clearTimeout(t); resolve(); }, { once: true });
      });
      // One at a time, refreshing the list after each, so grades appear as they land.
      for (const [i, c] of todo.entries()) {
        if (i) await new Promise((r) => setTimeout(r, SCORE_GAP_MS));
        setInFlight(new Set([c.wallet]));
        for (let round = 0; round < 2; round++) {
          const r = await fetch(`/api/callouts/${c.wallet}`, { method: "POST" }).then((x) => x.json(), () => null);
          if (!r || r.done || r.status === "fresh" || r.status === "error" || r.status === "gated") break;
        }
        await loadBuyers(Date.now());
      }
      setInFlight(new Set());
    })();
  }, [buyers, loadBuyers]);

  const buyerBook = buyers && buyers !== "error" && !isFailed(buyers) ? buyers : null;
  const list = buyerBook ? buyerBook.buyers : [];
  const known = list.filter((c) => c.verdict !== "unknown");
  const bad = list.filter((c) => c.verdict === "bad");
  const lastTen = list.slice(0, 10);
  const lateBad = lastTen.filter((c) => c.verdict === "bad");
  const shown = showAll ? list : list.slice(0, 10);

  const sc = launch?.available ? launch.score : undefined;
  const launchTone = sc ? (sc.points >= 50 ? "bad" : sc.points >= 25 ? "warn" : undefined) : undefined;

  const v = settleVerdict({
    dev: devRead(launch, dev, past.dev),
    launch: launchRead(launch, past.launch),
    callers: callerRead(buyers, past.callers),
    holders: holderRead(holders, past.holders),
  });
  const vs = VERDICT_STYLE[v.level];
  // Once the read is finished, log it (the server keeps it only if it changed) and show how the verdict moved.
  const [history, setHistory] = useState<VerdictEntry[]>([]);
  const loggedKey = useRef("");
  const flagsKey = JSON.stringify(v.flags);
  const missingKey = v.missing.join(",");
  const inputsKey = VERDICT_INPUTS.map((name) => `${name}:${v.inputs[name]}`).join(",");
  useEffect(() => {
    if (v.pending || v.level === "reading") return;
    const key = `${v.level}|${v.verdict_complete}|${missingKey}|${inputsKey}|${flagsKey}`;
    if (loggedKey.current === key) return;
    loggedKey.current = key;
    fetch(`/api/coin/${mint}/verdicts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ level: v.level, flags: v.flags.map(({ level, text }) => ({ level, text })), verdict_complete: v.verdict_complete, missing: v.missing, inputs: v.inputs }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { history?: VerdictEntry[] } | null) => j?.history && setHistory(j.history))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.pending, v.level, v.verdict_complete, missingKey, inputsKey, flagsKey, mint]);

  return (
    <div className="mb-5 overflow-hidden border-2 border-foreground bg-white/[0.02]">
      <div className={`border-b border-l-4 border-white/15 px-6 py-3.5 ${vs.bar}`} data-verdict-complete={v.verdict_complete ? "true" : "false"} data-missing={v.missing.join(",")} data-inputs={inputsKey}>
        <p className={`silk text-2xl font-bold tracking-[0.04em] ${vs.tone}`}><Term k={vs.word}>{vs.word}</Term></p>
        {lead(v.level, v.flags) ? <p className="mt-1 text-sm text-zinc-200">{lead(v.level, v.flags)}</p> : null}
        {v.flags.length ? (
          <ul className="mt-1 space-y-0.5 text-sm">
            {v.flags.map((f) => (
              <li key={f.text} className={f.level === "danger" ? "text-red-300" : f.level === "careful" ? "text-amber-300" : "text-zinc-400"}>
                {f.mark} {f.text}
              </li>
            ))}
          </ul>
        ) : v.pending ? (
          <p className="mt-1 text-sm text-zinc-500">reading the dev, the launch block and the latest buyers…</p>
        ) : v.level === "unknown" ? (
          <p className="mt-1 text-sm text-zinc-500">no dev record, launch check or graded callers for this coin.</p>
        ) : null}
        {v.pending && v.flags.length ? <p className="mt-1 text-[11px] text-zinc-500">still reading…</p> : null}
        {v.deeper.length ? (
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
            <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400 motion-safe:animate-pulse" aria-hidden="true" />
            {deeperScanLine(v.deeper)}
          </p>
        ) : null}
        {v.failures.length ? (
          <ul className="mt-1 space-y-0.5 text-[11px] text-zinc-500">
            {v.failures.map((f) => (
              <li key={f.input}>{couldntReadLine(f.input, f.reason)}</li>
            ))}
          </ul>
        ) : null}
        <VerdictTrail history={history} />
        <p className="mt-2 text-[11px] text-zinc-500">
          New to this? <Link href="/glossary" className="underline decoration-dotted hover:text-zinc-300">every word on this page, in plain language</Link>.
        </p>
      </div>
      <Box
        title="WHO BOUGHT IT"
        tone={lateBad.length >= 3 ? "bad" : bad.length ? "warn" : undefined}
        aside={buyerBook ? `LATEST ${list.length} · ${known.length} ON RECORD` : undefined}
      >
        {buyers === null ? (
          <p className="text-xs text-zinc-500">reading the latest trades…</p>
        ) : buyers === "error" || isFailed(buyers) ? (
          <p className="text-xs text-zinc-500">{evm ? "The latest buyers are read on Solana coins for now." : isFailed(buyers) ? buyers.reason : "The coin's trades didn't load. Refresh to retry."}</p>
        ) : !list.length ? (
          <p className="text-sm text-zinc-400">Nobody has bought this coin in the last day{buyers.bots ? ` except ${buyers.bots} bot${buyers.bots === 1 ? "" : "s"}` : ""}.</p>
        ) : (
          <>
            {lateBad.length ? (
              <p className={`mb-2 text-sm ${lateBad.length >= 3 ? "text-red-300" : "text-amber-300"}`}>
                {lateBad.length} of the latest {lastTen.length} buyers {lateBad.length === 1 ? "has" : "have"} a bad record: they tend to sell to whoever buys after them.
              </p>
            ) : known.length ? (
              <p className="mb-2 text-sm text-zinc-300">{known.length} of these buyers {known.length === 1 ? "is" : "are"} on record, none with a bad one.</p>
            ) : (
              <p className="mb-2 text-sm text-zinc-400">None of the latest buyers is on Karma&apos;s record yet.</p>
            )}
            <ul className={`divide-y divide-white/10 ${showAll && list.length > 12 ? "max-h-[32rem] overflow-y-auto pr-1" : ""}`}>
              {shown.map((c) => (
                <li key={c.wallet} className="py-1.5 text-xs">
                  <div className="flex items-baseline gap-3">
                    <span className={`silk w-7 shrink-0 text-center text-sm font-bold ${c.grade ? GRADE_TONE[c.grade] ?? "text-zinc-300" : "text-zinc-600"}`}>
                      {c.grade ? <Term k={c.grade}>{c.grade}</Term> : "·"}
                    </span>
                    <Link href={`/w/${c.wallet}`} className="min-w-0 flex-1 truncate text-zinc-200 hover:underline">
                      {c.handle ? `@${c.handle}` : short(c.wallet)}
                      <span className="ml-2 text-zinc-500">
                        {c.grade ? `${c.kind === "apes" ? "trader" : "caller"} · ${c.karma}/100` : inFlight.has(c.wallet) ? "grading…" : c.unchecked ? "not graded yet" : "no grade"}
                      </span>
                    </Link>
                    <span className="shrink-0 whitespace-nowrap tnum text-zinc-500">{ago(c.last_buy)}</span>
                    <span className="w-24 shrink-0 whitespace-nowrap text-right tnum text-zinc-300">
                      {c.bought_sol} SOL{c.sold_sol ? <span className="text-zinc-500"> · sold {c.sold_sol}</span> : null}
                    </span>
                  </div>
                  {c.tags.length ? (
                    <p className={`ml-10 mt-0.5 text-[11px] ${c.verdict === "bad" ? "text-red-400" : c.verdict === "good" ? "text-green-400" : "text-zinc-500"}`}>{c.tags.slice(0, 3).join(" · ")}</p>
                  ) : null}
                </li>
              ))}
            </ul>
            {list.length > shown.length ? (
              <button onClick={() => setShowAll(true)} className="mt-1 text-xs text-zinc-500 underline hover:text-zinc-300">
                show all {list.length}
              </button>
            ) : null}
            <p className="mt-2 text-[11px] text-zinc-600">
              Newest buy first, over the last day; SOL bought and sold in that time. Bots are left out
              {buyers.bots ? ` (${buyers.bots} wallet${buyers.bots === 1 ? "" : "s"} trading it ${15}+ times)` : ""}. Karma grades a few new buyers each
              visit, so the list fills in as people look.
            </p>
          </>
        )}
      </Box>

      <Box title="THE LAUNCH" tone={launchTone} aside={sc ? `${sc.points}/${sc.evaluated_max} · ${sc.band.toUpperCase()}` : undefined}>
        {launch === null ? (
          <p className="text-xs text-zinc-500">reading the creation block…</p>
        ) : !launch.available ? (
          <p className="text-xs text-zinc-500">{launch.reason ?? "launch check unavailable"}</p>
        ) : (
          <>
            {launch.launchpad || launch.creation_kind === "first_pool" ? (
              <p className="mb-1.5 text-[11px] text-zinc-500">
                {launch.creation_kind === "first_pool" ? "Read from the coin's first pool (the launch itself couldn't be traced)" : `Launched on ${launch.launchpad}`}
              </p>
            ) : null}
            <ul className="space-y-1 text-sm text-zinc-300">
              {(launch.lines ?? []).map((l) => (
                <li key={l}>· {l}</li>
              ))}
            </ul>
            {launch.slot_buyers && launch.slot_buyers.length > 1 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {launch.slot_buyers.slice(0, 8).map((b) => (
                  <Link
                    key={b.wallet}
                    href={`/w/${b.wallet}`}
                    className={`border px-1.5 py-0.5 font-mono text-[11px] ${b.exited_in_s !== null || b.seen_launches ? "border-red-500/50 text-red-300" : "border-white/15 text-zinc-400"}`}
                  >
                    {b.is_dev ? "dev " : ""}
                    {short(b.wallet)} {b.pct.toFixed(1)}%{b.exited_in_s !== null ? ` · out ${b.exited_in_s}s` : ""}
                    {b.paid_jito_tip ? " · jito" : ""}
                    {b.seen_launches ? ` · ↻ ${b.seen_launches} launch${b.seen_launches === 1 ? "" : "es"}` : ""}
                  </Link>
                ))}
              </div>
            ) : null}
            <details className="mt-2 text-xs text-zinc-500">
              <summary className="cursor-pointer select-none">how the score adds up</summary>
              <ul className="mt-1.5 space-y-0.5">
                {(sc?.rows ?? []).map((r) => (
                  <li key={r.label} className={r.fired ? "text-zinc-200" : ""}>
                    {r.evaluated ? (r.fired ? `+${r.points}` : "  0") : " n/e"} · {r.label}
                  </li>
                ))}
              </ul>
              {launch.detail_lines?.length ? <p className="mt-1.5">{launch.detail_lines.join(" ")}</p> : null}
              {launch.not_evaluated?.length ? <p className="mt-1.5">Not evaluated: {launch.not_evaluated.join("; ")}.</p> : null}
              <p className="mt-1.5">
                Signals from the creation block, not accusations. Method ported from{" "}
                <a href="https://github.com/Kombucho/check-skills" target="_blank" rel="noopener noreferrer" className="underline">
                  check-skills
                </a>
                .
              </p>
            </details>
            {launch.metadata && (launch.metadata.twitter || launch.metadata.website || launch.metadata.telegram) ? (
              <p className="mt-2 flex flex-wrap gap-3 text-xs text-zinc-500">
                {launch.metadata.twitter ? (
                  <a href={launch.metadata.twitter} target="_blank" rel="noopener noreferrer nofollow" className="underline">x</a>
                ) : null}
                {launch.metadata.telegram ? (
                  <a href={launch.metadata.telegram} target="_blank" rel="noopener noreferrer nofollow" className="underline">telegram</a>
                ) : null}
                {launch.metadata.website ? (
                  <a href={launch.metadata.website} target="_blank" rel="noopener noreferrer nofollow" className="underline">website</a>
                ) : null}
                {launch.metadata.uri_host ? <span>metadata on {launch.metadata.uri_host}</span> : null}
              </p>
            ) : null}
          </>
        )}
      </Box>

      {dev?.is_dev && dev.wallet ? (
        <Box
          title="THE DEV'S RECORD"
          tone={dev.trust && (dev.trust.grade === "D" || dev.trust.grade === "F") ? "bad" : undefined}
          aside={`${dev.launches}${dev.capped ? "+" : ""} LAUNCH${dev.launches === 1 ? "" : "ES"}`}
        >
          <div className="flex items-baseline gap-3 text-sm">
            <span className={`silk text-xl font-bold ${dev.trust ? GRADE_TONE[dev.trust.grade] ?? "" : "text-zinc-600"}`}>{dev.trust?.grade ?? "–"}</span>
            <span className="min-w-0 flex-1 text-zinc-300">
              {dev.trust ? dev.trust.verdict : (dev.standing?.text ?? "Launches too fresh to grade yet.")}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">
            {dev.trust ? `${dev.trust.karma}/100 · ` : ""}{dev.drew != null ? `${dev.drew} of ${dev.settled} drew buyers · ` : ""}sold into {dev.dumps} of {dev.bought} held{dev.bundles != null && dev.checked != null ? ` · ${devLaunchShareCopy(dev.bundles, dev.checked)}` : ""}
            {dev.trust ? ` · ${Math.round(dev.trust.graduation_rate * 100)}% graduated` : ""} ·{" "}
            <Link href={`/w/${dev.wallet}`} className="underline">
              full dev card
            </Link>
          </p>
        </Box>
      ) : null}
    </div>
  );
}

type VerdictEntry = { t: number; level: string; flags: Array<{ level: string; text: string }> };
const WORD: Record<string, string> = { danger: "DANGER", careful: "CAREFUL", ok: "NO RED FLAGS", partial: "PARTLY READ", unknown: "NO RECORD" };

/** One sentence a newcomer can act on, from the verdict's reasons. */
function lead(level: string, flags: Array<{ level: Level; text: string }>): string | null {
  return verdictLead(level, flags.filter((f) => f.level === "danger").length, flags.filter((f) => f.level === "careful").length);
}

const ago = (t: number) => {
  const s = Math.floor(Date.now() / 1000) - t;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};

/** How the verdict moved since earlier reads: each change, with the reasons that appeared or went away. */
function VerdictTrail({ history }: { history: VerdictEntry[] }) {
  if (history.length < 2) return null;
  const changes = history.slice(1).map((e, i) => {
    const prev = history[i];
    const before = new Set(prev.flags.map((f) => f.text));
    const now = new Set(e.flags.map((f) => f.text));
    return { e, prev, added: e.flags.filter((f) => !before.has(f.text) && f.level !== "ok"), gone: prev.flags.filter((f) => !now.has(f.text) && f.level !== "ok") };
  }).filter((c) => c.e.level !== c.prev.level || c.added.length || c.gone.length).reverse().slice(0, 4);
  if (!changes.length) return null;
  return (
    <div className="mt-3 border-t border-white/10 pt-2">
      <p className="silk text-[9px] tracking-[0.1em] text-zinc-500">HOW THIS READ CHANGED</p>
      <ul className="mt-1 space-y-1 text-xs text-zinc-400">
        {changes.map(({ e, prev, added, gone }) => (
          <li key={e.t}>
            <span className="text-zinc-500">{ago(e.t)}</span> · {WORD[prev.level] ?? prev.level} → <span className="text-zinc-200">{WORD[e.level] ?? e.level}</span>
            {added.map((f) => <span key={`a${f.text}`} className="block pl-3 text-amber-300/90">+ {f.text}</span>)}
            {gone.map((f) => <span key={`g${f.text}`} className="block pl-3 text-zinc-500">− no longer: {f.text}</span>)}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[11px] text-zinc-600">first read {ago(history[0].t)} said {WORD[history[0].level] ?? history[0].level}. A coin&apos;s read moves as new callers and holders arrive.</p>
    </div>
  );
}

