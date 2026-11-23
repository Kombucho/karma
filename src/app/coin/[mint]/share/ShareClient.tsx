"use client";

import ShareSheet from "@/components/trading-card/ShareSheet";
import { buildShareSheet, insiderLinesFromGroups, launchChip, shareFooterLocal, type ShareTheme } from "@/lib/karma/cards/trading/share";
import { READ_GAVE_UP } from "@/lib/karma/read-copy";
import { settleVerdict, type Read } from "@/lib/karma/verdict-settle";
import { VERDICT_HARD_CAP_MS, VERDICT_LIMITS_MS } from "@/lib/karma/verdict-limits";
import { useEffect, useState } from "react";

/**
 * Same settle budgets as the coin page. The sheet stays hidden until the word
 * has settled, and it never includes who bought it, who holds it, or the dock.
 */

interface Buyer { verdict: "bad" | "good" | "unknown" }
interface Buyers { buyers: Buyer[] }
interface FailedRead { available: false; reason: string }
interface Launch {
  available: boolean;
  reason?: string;
  creation?: { block_time: number; fee_payer: string } | null;
  launchpad?: string | null;
  creation_kind?: "launch" | "first_pool";
  slot_buyers?: Array<{ wallet: string; pct: number; is_dev: boolean; exited_in_s: number | null; paid_jito_tip: boolean; seen_launches?: number }>;
  others_pct?: number;
  score?: { points: number; rows: { label: string; fired: boolean }[] };
  crew?: Array<{ mint: string; shared: string[] }>;
  lines?: string[];
  status?: "reading" | "done" | "failed";
}
interface DevSummary {
  is_dev: boolean | null;
  launches?: number;
  trust?: { grade: string; verdict: string } | null;
  standing?: { kind: string; text: string } | null;
  available?: boolean;
  reason?: string;
}
interface HolderRecordSummary {
  available: boolean;
  reason?: string;
  bad_pct?: number;
  good_pct?: number;
  bad?: Array<{ wallet: string; pct: number; tags: string[]; handle: string | null }>;
}
interface InsiderGroup { label: string; wallets: number; pct: number; note: string }
interface NowBody { available: boolean; insiders?: InsiderGroup[]; insiders_section?: { state: string; line: string | null; groups: InsiderGroup[] } }

const failed = (reason: string): FailedRead => ({ available: false, reason });
const isFailed = (x: unknown): x is FailedRead => !!x && typeof x === "object" && (x as { available?: boolean }).available === false;

function devRead(launch: Launch | null, dev: DevSummary | null, past: boolean): Read<DevSummary | "skip"> {
  if (!launch?.available) return { state: "ok", value: "skip" };
  if (!launch.creation?.fee_payer) return { state: "ok", value: "skip" };
  if (dev === null) return { state: past ? "deeper" : "pending" };
  if (isFailed(dev) || dev.available === false) return { state: "failed", reason: dev.reason || "couldn't read the dev's record" };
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

export default function ShareClient({
  mint,
  evm,
  symbol,
  name,
  logo,
  theme,
}: {
  mint: string;
  evm: boolean;
  symbol: string | null;
  name: string | null;
  logo: string | null;
  theme: ShareTheme;
}) {
  const [buyers, setBuyers] = useState<Buyers | FailedRead | null | "error">(evm ? "error" : null);
  const [launch, setLaunch] = useState<Launch | null>(evm ? { available: false, reason: "launch block read is Solana-only for now" } : null);
  const [dev, setDev] = useState<DevSummary | null>(null);
  const [holders, setHolders] = useState<HolderRecordSummary | null>(null);
  const [insiders, setInsiders] = useState<NowBody | null>(evm ? { available: false } : null);
  const [past, setPast] = useState({ dev: false, launch: false, callers: false, holders: false });
  const [footer, setFooter] = useState<string | null>(null);

  useEffect(() => {
    if (evm) return;
    let cancel = false;
    let buyersLanded = false;
    const buyersSettle = setTimeout(() => { if (!buyersLanded) setPast((p) => ({ ...p, callers: true })); }, VERDICT_LIMITS_MS.callers);
    const buyersHard = setTimeout(() => { if (!cancel && !buyersLanded) setBuyers((prev) => (prev === null ? failed(READ_GAVE_UP) : prev)); }, VERDICT_HARD_CAP_MS);
    fetch(`/api/coin/${mint}/buyers`)
      .then((r) => (r.ok ? r.json() : "error"))
      .then((j) => { if (!cancel) setBuyers(j); })
      .catch(() => { if (!cancel) setBuyers("error"); })
      .finally(() => { buyersLanded = true; clearTimeout(buyersSettle); clearTimeout(buyersHard); });

    const holdersStarted = Date.now();
    const holdersSettle = setTimeout(() => { if (!cancel) setPast((p) => ({ ...p, holders: true })); }, VERDICT_LIMITS_MS.holders);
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
          if (j?.available) { clearTimeout(holdersSettle); setHolders(j); return; }
          holdersTimer = setTimeout(pullHolders, 2500);
        })
        .catch(() => { if (!cancel) holdersTimer = setTimeout(pullHolders, 2500); });
    };
    pullHolders();

    const launchStarted = Date.now();
    const launchSettle = setTimeout(() => { if (!cancel) setPast((p) => ({ ...p, launch: true })); }, VERDICT_LIMITS_MS.launch);
    let launchTimer: ReturnType<typeof setTimeout> | undefined;
    const pullLaunch = () => {
      if (cancel) return;
      if (Date.now() - launchStarted >= VERDICT_HARD_CAP_MS) {
        setLaunch((prev) => (prev?.available ? prev : failed(READ_GAVE_UP)));
        return;
      }
      fetch(`/api/coin/${mint}/launch`)
        .then((r) => (r.ok ? r.json() : null))
        .then((j: Launch | null) => {
          if (cancel || !j) { if (!cancel) launchTimer = setTimeout(pullLaunch, 2000); return; }
          if (j.status === "reading") { launchTimer = setTimeout(pullLaunch, 2000); return; }
          clearTimeout(launchSettle);
          if (!j.available || j.status === "failed") setLaunch(failed(j.reason || "launch check unavailable"));
          else setLaunch({ ...j, available: true });
        })
        .catch(() => { if (!cancel) launchTimer = setTimeout(pullLaunch, 2000); });
    };
    pullLaunch();

    let nowTimer: ReturnType<typeof setTimeout> | undefined;
    const pullNow = () => {
      fetch(`/api/coin/${mint}/now`)
        .then((r) => r.json())
        .then((j: NowBody) => {
          if (cancel) return;
          setInsiders(j);
          const scanning = j.insiders_section?.state === "scanning" || (!j.available && !j.insiders_section);
          if (scanning) nowTimer = setTimeout(pullNow, 5000);
        })
        .catch(() => { if (!cancel) setInsiders({ available: false, insiders_section: { state: "failed", line: null, groups: [] } }); });
    };
    pullNow();

    return () => {
      cancel = true;
      clearTimeout(buyersSettle);
      clearTimeout(buyersHard);
      clearTimeout(holdersSettle);
      clearTimeout(launchSettle);
      if (holdersTimer) clearTimeout(holdersTimer);
      if (launchTimer) clearTimeout(launchTimer);
      if (nowTimer) clearTimeout(nowTimer);
    };
  }, [mint, evm]);

  const devWallet = launch?.creation?.fee_payer ?? null;
  useEffect(() => {
    if (!devWallet) return;
    let cancel = false;
    let landed = false;
    const settle = setTimeout(() => { if (!cancel && !landed) setPast((p) => ({ ...p, dev: true })); }, VERDICT_LIMITS_MS.dev);
    const hard = setTimeout(() => {
      if (cancel || landed) return;
      setDev((prev) => prev ?? { is_dev: null, ...failed(READ_GAVE_UP) });
    }, VERDICT_HARD_CAP_MS);
    fetch(`/api/dev/${devWallet}`, { method: "POST" })
      .then((r) => r.json())
      .then((j: DevSummary) => {
        landed = true;
        if (cancel) return;
        if (j.available === false || (j.is_dev === null && j.reason)) setDev({ is_dev: null, ...failed(j.reason || "couldn't read the dev's record") });
        else setDev(j);
      })
      .catch(() => { landed = true; if (!cancel) setDev({ is_dev: null, ...failed("couldn't read the dev's record") }); })
      .finally(() => { clearTimeout(settle); clearTimeout(hard); });
    return () => { cancel = true; clearTimeout(settle); clearTimeout(hard); };
  }, [devWallet]);

  const verdict = settleVerdict({
    dev: devRead(launch, dev, past.dev),
    launch: launchRead(launch, past.launch),
    callers: callerRead(buyers, past.callers),
    holders: holderRead(holders, past.holders),
  }, { walletsOnly: true });

  const launchSection = !launch
    ? { status: "not-read" as const, why: past.launch ? "still reading" : undefined }
    : !launch.available
      ? { status: "couldnt" as const, why: launch.reason || "launch check unavailable" }
      : {
          status: "ready" as const,
          lines: [
            launch.creation_kind === "first_pool" ? "Read from the coin's first pool (the launch itself couldn't be traced)" : launch.launchpad ? `Launched on ${launch.launchpad}` : "",
            ...(launch.lines ?? []),
          ].filter(Boolean),
          chips: launch.slot_buyers && launch.slot_buyers.length > 1 ? launch.slot_buyers.slice(0, 8).map(launchChip) : [],
        };

  const section = insiders?.insiders_section;
  const groups = section?.groups ?? insiders?.insiders ?? [];
  const insiderSection = !insiders
    ? { status: "not-read" as const, why: "holders not scanned yet" }
    : section?.state === "failed" || (!insiders.available && section?.state !== "scanning")
      ? { status: "couldnt" as const, why: section?.line?.replace(/^couldn't scan holders:\s*/i, "") || "the holder read didn't finish" }
      : section?.state === "scanning" || (!insiders.available && !section)
        ? { status: "not-read" as const, why: "holders not scanned yet" }
        : { status: "ready" as const, lines: insiderLinesFromGroups(groups) };

  const model = buildShareSheet({
    mint,
    symbol,
    name,
    logo,
    verdict,
    launch: launchSection,
    insiders: insiderSection,
    readAt: Math.floor(Date.now() / 1000),
    theme,
  });

  useEffect(() => {
    if (model.settled) setFooter(shareFooterLocal(model.settled ? Math.floor(Date.now() / 1000) : 0));
  }, [model.settled]);

  if (!model.settled) {
    return (
      <div className="kt-root kt-share" data-theme={theme} data-share-root data-share-state="reading">
        <article className="kt-card t-partial" aria-label="Reading">
          <div className="kt-face">
            <h2 className="kt-attack-name pixel">READING</h2>
            <p className="kt-flavor">The share image appears once this verdict settles.</p>
          </div>
        </article>
      </div>
    );
  }

  const png = `/api/coin/${mint}/share?theme=${theme}`;
  return (
    <div className="flex flex-col items-center gap-4">
      <ShareSheet model={model} footer={footer ?? undefined} />
      <a href={png} className="silk text-[11px] tracking-[0.12em] text-[#a39e90] underline">PNG</a>
    </div>
  );
}
