"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The fast half of a coin page, shown while the holder scan (a minute of RPC) is still running:
 *   WHO CALLED IT: every pump.fun caller of the coin, earliest first, with their Karma
 *   THE LAUNCH:    what happened in the creation block (Kombucho/check-skills, read-only)
 * Callers we've never scored get scored in the background (a few per visit), so the panel fills in with use.
 */

interface Caller {
  wallet: string;
  handle: string | null;
  at: number;
  mcap_usd: number | null;
  multiple: number | null;
  max_multiple: number | null;
  thesis: string | null;
  scored: boolean;
  karma: number | null;
  grade: string | null;
  title: string | null;
  calls: number;
}

interface Launch {
  available: boolean;
  reason?: string;
  creation?: { block_time: number; fee_payer: string } | null;
  slot_buyers?: { wallet: string; pct: number; is_dev: boolean; exited_in_s: number | null; traced: boolean; paid_jito_tip: boolean }[];
  others_pct?: number;
  dev_pct?: number;
  score?: { points: number; evaluated_max: number; defined_max: number; band: string; rows: { label: string; points: number; fired: boolean; evaluated: boolean }[] };
  metadata?: { uri_host: string | null; twitter: string | null; website: string | null; telegram: string | null; fingerprint: string | null };
  not_evaluated?: string[];
  lines?: string[];
}

interface DevSummary {
  wallet?: string;
  is_dev: boolean | null;
  launches?: number;
  capped?: boolean;
  settled?: number;
  dumps?: number;
  bought?: number;
  bundles?: number;
  checked?: number;
  trust?: { grade: string; title: string; karma: number; graduation_rate: number; verdict: string } | null;
}

const BACKGROUND_SCORES = 3;
const GRADE_TONE: Record<string, string> = {
  S: "text-emerald-300", A: "text-emerald-300", B: "text-lime-300", C: "text-amber-300", D: "text-orange-400", F: "text-red-400",
};
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const usdK = (n: number | null) => (n === null ? "" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}k`);
const mult = (x: number | null) => (x === null ? "–" : `${x.toFixed(x >= 10 ? 0 : 1)}×`);

function Box({ title, aside, tone, children }: { title: string; aside?: string; tone?: "bad" | "warn"; children: React.ReactNode }) {
  const rule = tone === "bad" ? "border-l-4 border-l-red-500" : tone === "warn" ? "border-l-4 border-l-amber-500" : "";
  const head = tone === "bad" ? "text-red-400" : tone === "warn" ? "text-amber-400" : "text-zinc-500";
  return (
    <div className={`border-b border-white/15 px-6 py-3.5 ${rule}`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className={`silk text-[10px] tracking-[0.1em] ${head}`}>{title}</p>
        {aside ? <span className="silk text-right text-[9px] tracking-[0.08em] text-zinc-500">{aside}</span> : null}
      </div>
      {children}
    </div>
  );
}

export default function CoinIntel({ mint }: { mint: string }) {
  const [callers, setCallers] = useState<{ total: number; callers: Caller[] } | null | "error">(null);
  const [launch, setLaunch] = useState<Launch | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [dev, setDev] = useState<DevSummary | null>(null);
  const scoring = useRef(false);
  const [inFlight, setInFlight] = useState<Set<string>>(new Set());

  const loadCallers = useCallback(
    () =>
      fetch(`/api/coin/${mint}/callers`)
        .then((r) => (r.ok ? r.json() : "error"))
        .then((j) => setCallers(j))
        .catch(() => setCallers("error")),
    [mint],
  );

  useEffect(() => {
    loadCallers();
    fetch(`/api/coin/${mint}/launch`)
      .then((r) => r.json())
      .then((j: Launch) => setLaunch(j))
      .catch(() => setLaunch({ available: false, reason: "launch check unavailable" }));
  }, [mint, loadCallers]);

  // The dev's own record, once the launch check has named them.
  const devWallet = launch?.creation?.fee_payer ?? null;
  useEffect(() => {
    if (!devWallet) return;
    fetch(`/api/dev/${devWallet}`, { method: "POST" })
      .then((r) => r.json())
      .then((j: DevSummary) => setDev({ ...j, wallet: devWallet }))
      .catch(() => null);
  }, [devWallet]);

  // Score the earliest unscored callers in the background, then refresh: the panel fills in as people use it.
  useEffect(() => {
    if (scoring.current || !callers || callers === "error") return;
    const todo = callers.callers.filter((c) => !c.scored).slice(0, BACKGROUND_SCORES);
    if (!todo.length) return;
    scoring.current = true;
    (async () => {
      await Promise.resolve(); // state updates belong in the async callback, not the effect body
      setInFlight(new Set(todo.map((c) => c.wallet)));
      for (const c of todo) {
        await fetch(`/api/callouts/${c.wallet}`, { method: "POST" }).catch(() => null);
      }
      await loadCallers();
      setInFlight(new Set());
    })();
  }, [callers, loadCallers]);

  const list = callers && callers !== "error" ? callers.callers : [];
  const graded = list.filter((c) => c.grade);
  const bad = graded.filter((c) => c.grade === "D" || c.grade === "F");
  const firstTen = list.slice(0, 10);
  const earlyBad = firstTen.filter((c) => c.grade === "D" || c.grade === "F");
  const shown = showAll ? list : list.slice(0, 8);

  const sc = launch?.available ? launch.score : undefined;
  const launchedAt = launch?.creation?.block_time ?? null;
  const launchTone = sc ? (sc.points >= 50 ? "bad" : sc.points >= 25 ? "warn" : undefined) : undefined;

  return (
    <div className="mb-5 overflow-hidden border-2 border-foreground bg-white/[0.02]">
      <Box
        title="WHO CALLED IT"
        tone={earlyBad.length ? "bad" : bad.length ? "warn" : undefined}
        aside={callers && callers !== "error" ? `${list.length} CALLER${list.length === 1 ? "" : "S"} · ${graded.length} GRADED` : undefined}
      >
        {callers === null ? (
          <p className="text-xs text-zinc-500">reading pump.fun callouts…</p>
        ) : callers === "error" ? (
          <p className="text-xs text-zinc-500">pump.fun callouts didn&apos;t load. Refresh to retry.</p>
        ) : !list.length ? (
          <p className="text-sm text-zinc-400">Nobody has called this coin on pump.fun.</p>
        ) : (
          <>
            {earlyBad.length ? (
              <p className="mb-2 text-sm text-red-300">
                {earlyBad.length} of the first {firstTen.length} callers grade D or F: they have a record of dumping on the people who follow them.
              </p>
            ) : graded.length ? (
              <p className="mb-2 text-sm text-zinc-300">
                {bad.length ? `${bad.length} graded caller${bad.length === 1 ? "" : "s"} below C, none among the first ten.` : "No D or F caller among the ones we've graded."}
              </p>
            ) : null}
            <ul className="divide-y divide-white/10">
              {shown.map((c, i) => (
                <li key={c.wallet} className="flex items-baseline gap-3 py-1.5 text-xs">
                  <span className="w-5 shrink-0 tnum text-zinc-600">{i + 1}</span>
                  <span className={`silk w-7 shrink-0 text-center text-sm font-bold ${c.grade ? GRADE_TONE[c.grade] ?? "text-zinc-300" : "text-zinc-600"}`}>
                    {c.grade ?? (c.scored ? "–" : "·")}
                  </span>
                  <Link href={`/w/${c.wallet}`} className="min-w-0 flex-1 truncate text-zinc-200 hover:underline">
                    {c.handle ? `@${c.handle}` : short(c.wallet)}
                    <span className="ml-2 text-zinc-500">
                      {c.grade ? `${c.karma}/100 · ${c.calls} calls` : c.scored ? "too thin to grade" : inFlight.has(c.wallet) ? "scoring…" : "not scored yet"}
                    </span>
                  </Link>
                  <span className="shrink-0 whitespace-nowrap tnum text-zinc-500">
                    {launchedAt ? `+${Math.max(0, Math.round((c.at - launchedAt) / 60))}m` : ""} {usdK(c.mcap_usd)}
                  </span>
                  <span className="w-28 shrink-0 whitespace-nowrap text-right tnum text-zinc-400">
                    {mult(c.multiple)} <span className="text-zinc-600">pk {mult(c.max_multiple)}</span>
                  </span>
                </li>
              ))}
            </ul>
            {list.length > shown.length ? (
              <button onClick={() => setShowAll(true)} className="mt-1 text-xs text-zinc-500 underline hover:text-zinc-300">
                show all {list.length}
              </button>
            ) : null}
            <p className="mt-2 text-[11px] text-zinc-600">
              Earliest first. Minutes after launch and market cap at the call; now and peak as a multiple of the call price.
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
                    className={`border px-1.5 py-0.5 font-mono text-[11px] ${b.exited_in_s !== null ? "border-red-500/50 text-red-300" : "border-white/15 text-zinc-400"}`}
                  >
                    {b.is_dev ? "dev " : ""}
                    {short(b.wallet)} {b.pct.toFixed(1)}%{b.exited_in_s !== null ? ` · out ${b.exited_in_s}s` : ""}
                    {b.paid_jito_tip ? " · jito" : ""}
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
          aside={`${dev.launches}${dev.capped ? "+" : ""} LAUNCHES`}
        >
          <div className="flex items-baseline gap-3 text-sm">
            <span className={`silk text-xl font-bold ${dev.trust ? GRADE_TONE[dev.trust.grade] ?? "" : "text-zinc-600"}`}>{dev.trust?.grade ?? "–"}</span>
            <span className="min-w-0 flex-1 text-zinc-300">
              {dev.trust ? dev.trust.verdict : "Launches too fresh to grade yet."}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">
            {dev.trust ? `${dev.trust.karma}/100 · ` : ""}dumped {dev.dumps} of {dev.bought} held · bundled {dev.bundles} of {dev.checked} checked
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
