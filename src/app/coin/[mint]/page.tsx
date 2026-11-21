import type { Metadata } from "next";
import Term from "@/components/Term";
import Explain from "./Explain";
import { withPaidGecko } from "@/lib/karma/sources/geckoterminal";
import { scanCoinLive } from "@/lib/karma/engine/coin-live";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies, headers } from "next/headers";
import { Children, Suspense } from "react";
import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { type CoinScan, type CoinHolder, type DevProfile, type EvmMarket, type HolderSample } from "@/lib/karma/engine/coin";
import type { TokenSafety } from "@/lib/karma/sources/token-safety";
import type { HolderCluster } from "@/lib/karma/sources/holder-clusters";
import { siblingCabal } from "@/lib/karma/sources/sibling-overlap";
import type { EntryRead } from "@/lib/karma/sources/holder-entry";
import { fetchMarketRegime, type MarketRegime } from "@/lib/karma/sources/market";
import { GRADE_STYLE, shortWallet } from "@/lib/karma/grade-ui";
import { sleuthChipsFor } from "@/lib/karma/sleuth-attributions";
import { groupsForWallet, groupRate } from "@/lib/karma/second-leg";
import CoinSleuth from "./CoinSleuth";
import { SCORING } from "@/lib/karma/scoring.config";
import { evmChips, evmVerdict, solanaChips, solanaVerdict, type Verdict } from "@/lib/karma/engine/verdict";
import { coinCard } from "@/lib/karma/cards/coin-model";
import { migratedCount } from "@/lib/karma/cards/model";
import V2Card from "@/components/V2Card";
import DevCard from "../../w/[wallet]/DevCard";
import { coinLife, LIFE_GOOD, LIFE_WORD, type CoinLife } from "@/lib/karma/coin-life";
import { excludedFunders, serverCache, serverRpc, walletRegistry } from "@/lib/karma/registry";
import { getStoredScan, putStoredScan } from "@/lib/karma/db";
import { recordScanRun } from "@/lib/karma/history";
import { holdersNow, recordSnapshot, type HoldersNow } from "@/lib/karma/holders-now";
import ScoreHolders from "./ScoreHolders";
import CoinNow from "./CoinNow";
import { LoadingDock } from "./loading-dock";
import ScanTimer from "./ScanTimer";
import Avatar from "../../Avatar";
import WalletTxs from "./WalletTxs";
import ChartPanel from "./ChartPanel";
import Paywall from "./Paywall";
import CoinIntel from "./CoinIntel";
import { SecondLegOnCoin } from "@/components/SecondLegStudy";
import { confirmedAth, pumpFunCoinRecord } from "@/lib/karma/sources/pumpfun";
import { after } from "next/server";
import { rememberCheck } from "@/lib/karma/checks";
import { SESSION_COOKIE, clientIp, isPaying, resolveAccess, takeRead, type Access } from "@/lib/karma/access";
import { finishNow, prewarmNow } from "@/lib/karma/coin-now";
import { CREDIT_USD, HOLDER_USD, botSubject } from "@/lib/karma/credits";
import { allow } from "@/lib/karma/throttle";
import { freshWalletsCopy, gmgnLabelsLine, TOKEN_SAFETY_NOTE, tokenSafetyCopy } from "@/lib/karma/read-copy";

/** Chart health only makes sense once a coin has ~2 days of candles; below that it's sniper noise. */
const CHART_MIN_AGE_S = 2 * 86400;

/**
 * Coin Scan: who is actually holding this thing, before you buy it.
 *
 * The pitch in one line: Bubblemaps tells you the supply is concentrated; this tells you the
 * top of the book is three F-grade ruggers and a bundle of wallets created in the same hour.
 * Identity + track record, not just distribution.
 *
 * Rendered server-side off the same engine as /api/coin/[mint], shared 5-minute cache. The
 * scan is honest about its own limits: infra (pools, lockers, curve PDAs) is excluded and the
 * excluded share is shown, unknown wallets are called unknown, and an ineligible coin gets its
 * refusal reasons instead of a hollow result.
 */

export const dynamic = "force-dynamic";

const SCAN_TTL = 300;

/** Compact relative age from a unix timestamp against the scan time: 45s, 12m, 3h, 2d. */
function ago(t: number, now: number): string {
  const s = Math.max(0, now - t);
  if (s < 60) return `${Math.round(s)}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

// Serve a persisted scan up to this old before paying for a fresh RPC sweep. The daily cron and
// every visitor keep the store fresh, so a coin anyone's looked at recently loads instantly.
const DB_FRESH_SECONDS = 1800;

/** The scan, or, when the visitor can't pay for this read (stored or fresh), who they are. */
async function getScan(mint: string): Promise<CoinScan | { blocked: Access } | { busy: true }> {
  const [c, h] = await Promise.all([cookies(), headers()]);
  // Crawlers and agents get a small allowance of their own, counted by family (20 Oct: ~960 crawler scans a day).
  const access = await resolveAccess(c.get(SESSION_COOKIE)?.value, clientIp(h), null, botSubject(h.get("user-agent") ?? "", clientIp(h)));

  // A stored read (this instance's memory, or a scan under 30 minutes old in the DB): free for $KARMA holders,
  // the free allowance then a credit for everyone else.
  const key = `coinscan:${mint}`;
  let cached = await serverCache.get<CoinScan>(key);
  if (!cached) {
    const stored = await getStoredScan<CoinScan>(mint);
    if (stored && stored.ageSeconds < DB_FRESH_SECONDS && !stored.scan.partial) {
      cached = stored.scan;
      await serverCache.set(key, cached, SCAN_TTL);
    }
  }
  if (cached) {
    if (!(await takeRead(access, mint, false))) return { blocked: access };
    after(() => rememberCheck(access.wallet, cached)); // the profile's history, after the response
    return cached;
  }

  // A fresh sweep spends RPC: the free allowance, then a credit, holder or not.
  // The same cap as the API: this is the other door to a fresh scan.
  if (!allow("coin", { headers: h }, 10, 12)) return { busy: true };
  const ticket = await takeRead(access, mint, true);
  if (!ticket) return { blocked: access };
  // The page's "now" read starts with the scan (same GeckoTerminal scope) and is stored once the scan is in.
  let warm: Promise<unknown> = Promise.resolve();
  const scan = await (isPaying(access) ? withPaidGecko : (f: () => Promise<CoinScan>) => f())(() => {
    warm = prewarmNow(mint, serverCache);
    return scanCoinLive(serverRpc, mint, SCORING, Math.floor(Date.now() / 1000), serverCache, walletRegistry(), excludedFunders());
  }).catch(async (e) => {
    await ticket.refund();
    throw e;
  });
  after(() => rememberCheck(access.wallet, scan)); // the profile's history, after the response
  await serverCache.set(key, scan, SCAN_TTL);
  await putStoredScan(mint, scan, scan.eligible); // accumulate; awaited so serverless doesn't cut the write
  await recordScanRun(scan, "page"); // append-only wallet history
  after(() => finishNow(mint, scan, serverCache, warm));
  // Dated top-holder snapshot: the next look can say who arrived, who left, who's adding and who's selling.
  if (scan.eligible)
    await recordSnapshot(mint, scan.holders, scan.checked_at, {
      n: scan.summary?.holder_count ?? null,
      launch_t: scan.age_seconds != null ? scan.checked_at - scan.age_seconds : null,
    }).catch(() => undefined);
  return scan;
}

export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  return { title: `Coin scan ${shortWallet(mint)} — Karma`, description: "Who holds this coin, and what's their record?" };
}

export default async function CoinPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) notFound();
  // The fast reads (callers, the launch block) render at once; the holder scan streams in under them.
  // The header spends pump.fun and GMGN calls before any gate, so a loop over addresses stops here.
  const pump = allow("coin-head", { headers: await headers() }, 30, 120) ? await pumpFunCoinRecord(mint, serverCache).catch(() => null) : null;
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      {pump ? <CoinHeader mint={mint} name={pump.name} symbol={pump.symbol} logo={pump.image} /> : null}
      <CoinSleuth mint={mint} />
      <CoinIntel mint={mint} evm={EVM_ADDRESS.test(mint)} />
      {/* Holder distribution, static: who bought the post-dump range. Not the sleuth box above, and not the live scan. */}
      <SecondLegOnCoin mint={mint} />
      <Suspense fallback={<ScanLoading />}>
        <ScanSection mint={mint} bare={!!pump} />
      </Suspense>
      <LoadingDock />
    </main>
  );
}

/** The holder scan: holders, funders and fan-outs read live off the chain. Cold, it takes about a minute. */
function ScanLoading() {
  return (
    <div data-karma-loading="the holder scan: who holds it, who funded them" className="border-2 border-foreground bg-white/[0.02] px-6 py-12 text-center">
      <p className="silk animate-pulse text-sm tracking-[0.14em] text-zinc-300">READING THE HOLDERS…</p>
      <p className="mt-4 text-sm leading-relaxed text-zinc-500">
        pulling every holder, who funded them, and how far the money fans out. a cold scan takes about a minute;
        the callers and the launch above are already in.
      </p>
      <ScanTimer />
      <p className="mt-2 text-xs leading-relaxed text-zinc-600">
        free-tier chain reads. once anyone has scanned a coin, the next look is instant.
      </p>
    </div>
  );
}

/** Coin name, logo and explorer link: from pump.fun's record, so it's up before any scan. */
function CoinHeader({ mint, name, symbol, logo }: { mint: string; name: string | null; symbol: string | null; logo: string | null }) {
  const isEvm = mint.startsWith("0x");
  return (
    <div className="mb-3 flex items-center justify-between text-sm">
      <div className="flex items-center gap-3">
        <Avatar src={[pumpThumb(mint), logo]} alt={symbol ? `$${symbol}` : "coin"} size={44} />
        <span className="text-lg font-semibold">{symbol ? `$${symbol}` : "Coin scan"}</span>
        {name ? <span className="text-xs text-zinc-500">{name}</span> : null}
      </div>
      <a
        href={isEvm ? `https://bscscan.com/token/${mint}` : `https://solscan.io/token/${mint}`}
        target="_blank"
        rel="noopener noreferrer"
        className="font-mono text-xs text-zinc-500 hover:text-zinc-300"
      >
        {shortWallet(mint)}
      </a>
    </div>
  );
}

async function ScanSection({ mint, bare }: { mint: string; bare: boolean }) {
  const storedPromise = getStoredScan<CoinScan>(mint);
  let got: Awaited<ReturnType<typeof getScan>>;
  try {
    got = await getScan(mint);
  } catch (e) {
    return (
      <Shell bare={bare} mint={mint} name={null} symbol={null} logo={null}>
        <div className="px-6 py-10 text-center">
          <p className="silk text-sm tracking-[0.14em] text-zinc-300">THE CHAIN WAS SLOW</p>
          <p className="mt-3 text-sm leading-relaxed text-zinc-500">
            the scan timed out before it finished. just refresh and try again — a cold scan takes about
            a minute.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-zinc-600">
            the dev is on a budget and caffeinating to make this faster.
          </p>
          <p className="mt-4 font-mono text-[11px] text-zinc-700">{(e as Error).message}</p>
        </div>
      </Shell>
    );
  }

  if ("busy" in got) {
    return (
      <Shell bare={bare} mint={mint} name={null} symbol={null} logo={null}>
        <div className="px-6 py-8">
          <p className="text-xl font-bold text-zinc-300">TOO MANY SCANS RIGHT NOW</p>
          <p className="mt-3 text-sm text-zinc-400">Wait a minute and reload. You haven&apos;t been charged.</p>
        </div>
      </Shell>
    );
  }

  if ("blocked" in got) {
    const a = got.blocked;
    return (
      <Shell bare={bare} mint={mint} name={null} symbol={null} logo={null}>
        <Paywall used={a.used} daily={a.daily} wallet={a.wallet} price={CREDIT_USD} holderUsd={HOLDER_USD} />
      </Shell>
    );
  }
  const storedCard = await storedPromise;
  let scan = got;
  if (storedCard && !storedCard.scan.partial && storedCard.scan.checked_at >= scan.checked_at) scan = storedCard.scan;

  // Ineligible: say why, never render a hollow scan.
  if (!scan.eligible || !scan.summary) {
    // A dead coin is where a fake graduation ends up: pump.fun still shows its printed high, so say what it was.
    const peak = scan.chain === "solana" ? await confirmedAth(mint, null, serverCache).catch(() => null) : null;
    const fake = peak && !peak.confirmed && peak.raw != null && peak.volume != null ? { raw: peak.raw, volume: peak.volume, graduated: peak.graduated } : null;
    return (
      <Shell bare={bare} mint={mint} name={scan.name} symbol={scan.symbol} logo={scan.logo_url}>
        <div className="px-6 py-8">
          {fake ? <FakePeak fake={fake} /> : null}
          <p className="mt-3 text-xl font-bold text-zinc-300">NOTHING TO READ YET</p>
          <ul className="mt-3 space-y-1.5 text-sm text-zinc-400">
            {scan.refusal_reasons.map((r) => (
              <li key={r}>· {r}</li>
            ))}
          </ul>
        </div>
      </Shell>
    );
  }

  // EVM coins get their own body: no free holder index off Solana, so it's the dev-and-market read.
  if (scan.chain === "evm" && scan.market) {
    return (
      <Shell bare={bare} mint={mint} name={scan.name} symbol={scan.symbol} logo={scan.logo_url}>
        <EvmScan scan={scan} market={scan.market} />
      </Shell>
    );
  }

  const s = scan.summary;
  // The one-glance verdict (shared with the quant features): one word, then at most three facts, worst first.
  const glance = solanaVerdict(scan, s);
  const {
    verdict, kols, bundles, farm, dev, serialLauncher, devBag, clusters, ts, hs, connectedPct,
    crowdFake, en, insiders, hb, ecoRed, rewardRed, ms, ff, sib,
  } = glance;
  const chips = solanaChips(scan, s, glance);

  const devValue = !dev ? "—" : dev.launches === null ? `${dev.holds_pct.toFixed(1)}%` : migratedCount(dev.graduated ?? 0, dev.launches, dev.launches_capped, dev.launches_read);
  const devLabel = !dev ? "dev" : dev.launches === null ? "dev holds" : "migrated";
  // Past the first day the launch is history: lead with what the price and the trading are doing now.
  const life = scan.age_seconds != null && scan.age_seconds > 86400 ? await coinLife(mint, serverCache).catch(() => null) : null;
  const coinView = coinCard(scan, life);

  return (
    <Shell bare={bare} mint={mint} name={scan.name} symbol={scan.symbol} logo={scan.logo_url}>
      {coinView ? (
        <div className="border-b-2 border-foreground">
          <V2Card card={coinView} />
          <p className="bg-[#100f0c] px-4 pb-3 text-center text-[11px] text-[#a39e90]">
            <a href={`/api/card/coin/${mint}`} className="underline hover:text-[#efece1]">coin card image</a>
          </p>
        </div>
      ) : null}
      <VerdictStrip verdict={verdict} chips={[...chips.filter((c) => c.bad), ...chips.filter((c) => !c.bad)].slice(0, 3)} provisional={scan.provisional} life={life} symbol={scan.symbol} mint={scan.mint} />

      {/* numbers before prose: the figures that answer "is this a trap". A figure we don't have is dropped, not dashed. */}
      <BigRow>
        {[
          <Big key="top" value={`${s.top10_pct.toFixed(0)}%`} label="top 10 hold" bad={s.top10_pct > 60} />,
          en ? <Big key="ins" value={`${en.cohort_pct.toFixed(1)}%`} label="insider-shaped" bad={insiders} /> : null,
          connectedPct > 0 || !en ? <Big key="con" value={`${connectedPct.toFixed(1)}%`} label="connected wallets" bad={connectedPct > 0} /> : null,
          dev ? <Big key="dev" value={devValue} label={devLabel} bad={serialLauncher || devBag} /> : null,
          hs && hs.sampled > 0 ? (
            <Big key="crowd" value={`${Math.round(hs.manufactured_pct * 100)}%`} sub={`±${Math.round(hs.band * 100)}`} label="no-history share" bad={crowdFake} />
          ) : (
            <Big key="holders" value={s.holder_count.toLocaleString()} label="holders" />
          ),
        ]
          .filter(Boolean)
          .slice(0, 4)}
      </BigRow>

      {BASE58_ADDRESS.test(mint) ? <CoinNow mint={mint} /> : null}
      <HoldersNowPanel mint={mint} hn={await holdersNow(mint, scan.holders, scan.checked_at).catch(() => null)} now={scan.checked_at} />
      {scan.gmgn ? <MoneyPanel g={scan.gmgn} /> : null}
      <TokenSafetyLine ts={ts} verdict={verdict} />
      {clusters.length ? <ConnectedPanel clusters={clusters} /> : null}
      <LaunchFold old={scan.age_seconds != null && scan.age_seconds > 86400}>
      {en && en.cohort_count > 0 && en.cohort_pct >= 3 ? <EntryPanel en={en} bad={insiders} /> : null}
      <LensPanel
        rows={[
          ff && ff.severity !== "none" && ff.signal ? { k: "LAST HOUR", t: ff.signal, bad: ff.severity === "alert" } : null,
          hb?.signal && (hb.ecosystem_only.length || hb.reward_only.length) ? { k: "BEHAVIOUR", t: hb.signal, bad: ecoRed || rewardRed } : null,
          sib && sib.verdict !== "none" && sib.signals[0] ? { k: "SIBLING COINS", t: sib.signals[0], bad: siblingCabal(sib) } : null,
          ...(ms?.signals ?? []).map((x) => ({ k: "MARKET", t: x.text, bad: x.severity === "danger" })),
        ]}
      />

      {bundles.size ? (
        <Panel tone="bad" title="⚑ SHARED FUNDERS" aside={`${bundles.size} · ${s.pct_bundled.toFixed(1)}% OF SUPPLY`}>
          <div className="flex flex-col gap-1.5">
            {[...bundles.entries()].map(([id, members]) => {
              const b = scan.bundles.find((x) => x.id === id);
              const reach = b?.fanout && b.fanout.distinct_recipients > 1 ? `${b.fanout.distinct_recipients}${b.fanout.total_txs > b.fanout.sampled_txs ? "+" : ""}` : null;
              return (
                <details key={id} className="group">
                  <summary className="cursor-pointer list-none text-sm text-zinc-100">
                    <span className="tnum font-bold">{members.length}</span> fresh wallets ·{" "}
                    <span className="tnum font-bold">{members.reduce((x, h) => x + h.pct_supply, 0).toFixed(1)}%</span>
                    {b?.uniform_funding ? " · scripted" : b?.funder_is_burner ? " · burner purse" : ""}
                    {reach ? <span className="text-zinc-500"> · purse seeded {reach}</span> : null}
                    <span className="ml-1 text-zinc-600 group-open:hidden">▸</span>
                  </summary>
                  {b?.tree ? (
                    <div className="mt-1.5 overflow-x-auto font-mono text-[11px] leading-relaxed">
                      <p className="text-zinc-500">
                        origin{"  "}
                        {b.tree.root ? <SolLink addr={b.tree.root} /> : <span className="text-zinc-600">too deep to trace</span>}
                      </p>
                      <p className="text-zinc-300">
                        └─ purse{"  "}
                        <SolLink addr={b.tree.funder} className="text-red-400" />
                        {b.tree.funder_first_seen ? <span className="text-zinc-500">{`  · born ${ago(b.tree.funder_first_seen, scan.checked_at)} ago`}</span> : null}
                      </p>
                      <div className="pl-3">
                        {b.tree.members.map((m, i, arr) => (
                          <WalletTxs
                            key={m.wallet}
                            wallet={m.wallet}
                            label={shortWallet(m.wallet)}
                            branch={i === arr.length - 1 ? "└─" : "├─"}
                            meta={
                              `  · ${m.pct_supply.toFixed(1)}%` +
                              (m.funded_sol != null && m.funded_sol > 0 ? ` · seeded ${Math.round(m.funded_sol * 100) / 100} SOL` : "") +
                              (m.first_seen ? ` · born ${ago(m.first_seen, scan.checked_at)} ago` : "")
                            }
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-500">
                      {members.map((h) => (
                        <SolLink key={h.wallet} addr={h.wallet} suffix={` · ${h.pct_supply.toFixed(1)}%`} />
                      ))}
                    </div>
                  )}
                </details>
              );
            })}
          </div>
        </Panel>
      ) : null}

      {farm && scan.creator_fanout ? (
        <Panel tone="bad" title="⚑ DEPLOYER SEEDED WALLETS" aside={scan.creator ? shortWallet(scan.creator) : undefined}>
          <p className="text-sm text-zinc-100">
            seeded{" "}
            <span className="tnum font-bold text-red-400">
              {scan.creator_fanout.distinct_recipients}
              {scan.creator_fanout.total_txs > scan.creator_fanout.sampled_txs ? "+" : ""}
            </span>{" "}
            wallets
            <span className="text-zinc-500">
              {scan.creator_fanout.dispensed_sol > 0 ? ` · ${scan.creator_fanout.dispensed_sol} SOL out` : ""}
              {scan.creator_fanout.balance_sol !== null ? ` · ${scan.creator_fanout.balance_sol} SOL left` : ""}
            </span>
          </p>
        </Panel>
      ) : null}

      </LaunchFold>

      {dev ? <DevCard wallet={dev.wallet} seed={devSeed(dev)} /> : null}
      {hs ? <CrowdPanel s={hs} /> : null}

      {kols.length ? (
        <Panel title="HOLDERS WITH RECEIPTS" aside={`${kols.length} IN TOP ${s.top_n}`}>
          <div className="flex flex-col gap-2">
            {kols.map((h) => (
              <HolderRow key={h.wallet} h={h} />
            ))}
          </div>
        </Panel>
      ) : null}

      <WhyDetails readout={s.readout} signals={s.signals ?? s.verdict.replace(/\.$/, "").split(" · ")}>
        <div className="grid grid-cols-3 gap-px border border-white/15 bg-white/15 sm:grid-cols-5">
          <Cell label="Known callers" value={`${s.pct_kol.toFixed(1)}%`} />
          <Cell label="Graded larpers" value={`${s.pct_bad_kol.toFixed(1)}%`} danger={s.pct_bad_kol > 0} />
          <Cell label="Fresh wallets" value={`${s.pct_fresh.toFixed(1)}%`} />
          <Cell label="One funder" value={`${s.pct_bundled.toFixed(1)}%`} danger={s.pct_bundled > 0} />
          <Cell label="No receipts" value={`${s.pct_unknown.toFixed(1)}%`} />
        </div>
        <p className="text-xs text-zinc-500">
          top holder {s.top1_pct.toFixed(1)}% · top 5 {s.top5_pct.toFixed(1)}% · top 10 {s.top10_pct.toFixed(1)}% · {s.holder_count.toLocaleString()} holders ·
          LP, lockers and vesting ({s.pct_infra_excluded.toFixed(1)}%) excluded
          {kols.length ? "" : ` · nobody in the top ${s.top_n} is a scored caller`}
        </p>
      </WhyDetails>

      {/* The price chart, no forecast on it (Jev's chart read and odds came out 20 Oct 2026). */}
      <ChartPanel mint={mint} chartNetwork={scan.chart_ref && scan.age_seconds !== null && scan.age_seconds >= CHART_MIN_AGE_S ? scan.chart_ref.network : null} />

      <Footer at={scan.checked_at} />
    </Shell>
  );
}

type Chip = { text: string; bad: boolean };

/**
 * The answer in two seconds: one stamped word, then up to three facts. Colour IS the verdict and
 * nothing else — red stamp for danger/coordinated, yellow stamp for caution, bare ink when clean —
 * and text always sits on a ground it contrasts with (paper on red, ink on yellow). No tinted washes.
 */
/** "Post this read on X": the coin page link unfurls into its own card (opengraph-image); utm marks share-driven visits. */
function ShareRead({ verdict, chips, symbol, mint }: { verdict: Verdict; chips: Chip[]; symbol: string | null; mint: string }) {
  const word = verdict === "clean" ? "no red flags" : verdict;
  const text = `${symbol ? `$${symbol}` : "this coin"}: ${word}${chips[0] ? ` · ${chips[0].text}` : ""}`;
  const url = `https://karmawtf.app/coin/${mint}?utm_source=x_share`;
  return (
    <a
      href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="silk mt-3 inline-block border border-foreground px-2 py-1 text-[10px] tracking-[0.1em] text-zinc-300 no-underline hover:bg-foreground hover:text-background"
    >
      POST THIS READ ON X ↗
    </a>
  );
}

/** pump.fun's high was one print: a bot bought the whole curve (a "graduation") and nobody could trade that price. */
function FakePeak({ fake }: { fake: NonNullable<CoinLife["fake_peak"]> }) {
  const word = fake.graduated ? "FAKE GRADUATION" : "FAKE HIGH";
  return (
    <div className="mt-3 border-2 border-red-500/60 bg-red-500/10 px-3 py-2">
      <p className="silk text-[10px] tracking-[0.1em] text-red-500"><Term k={word}>⚑ {word}</Term></p>
      <p className="mt-1 text-[13px] text-zinc-200">
        pump.fun shows a {usd(fake.raw)} high, but the coin only ever traded {usd(fake.volume)} in its whole life.
        {fake.graduated ? " One buyer took the whole bonding curve at once, which is what graduated it." : ""} The high was a
        single trade nobody else could buy at, so Karma doesn&apos;t count it.
      </p>
    </div>
  );
}

function VerdictStrip({ verdict, chips, provisional, life, symbol, mint }: { verdict: Verdict; chips: Chip[]; provisional: boolean; life?: CoinLife | null; symbol: string | null; mint: string }) {
  const stamp =
    verdict === "danger" || verdict === "coordinated"
      ? "bg-red-500 text-black"
      : verdict === "caution"
        ? "bg-amber-500 text-foreground"
        : "bg-background text-foreground";
  const word = verdict === "clean" ? "NO RED FLAGS" : verdict.toUpperCase();
  // An old coin: its life stage is the headline, the risk read sits beside it as a smaller label.
  if (life) {
    const tone = LIFE_GOOD[life.stage] ? "bg-[#b9d48c] text-black" : life.stage === "dead" ? "bg-zinc-700 text-zinc-200" : "bg-[#d08a3c] text-black";
    return (
      <div className="px-6 py-5" data-karma-verdict={verdict}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`silk border-2 border-foreground px-3 py-1.5 text-[15px] tracking-[0.08em] ${tone}`} style={{ color: life.stage === "dead" ? "#e4e4e7" : "#0f0e0b" }}><Term k={LIFE_WORD[life.stage]}>{LIFE_WORD[life.stage]}</Term></span>
          <span className={`silk border border-foreground px-1.5 py-0.5 text-[10px] tracking-[0.1em] ${stamp}`}><Term k={verdict === "danger" ? "RISK · DANGER" : word}>RISK · {word}</Term></span>
        </div>
        <p className="mt-2 text-[13px] text-zinc-300">{life.line}</p>
        {life.fake_peak ? <FakePeak fake={life.fake_peak} /> : null}
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {chips.map((c, i) => (
            <li key={i} className={`border px-2 py-1 text-[13px] leading-tight ${c.bad ? "border-red-500 text-red-400" : "border-white/25 text-zinc-300"}`}>
              {c.text}
            </li>
          ))}
        </ul>
        <ShareRead verdict={verdict} chips={chips} symbol={symbol} mint={mint} />
      </div>
    );
  }
  return (
    <div className="px-6 py-5" data-karma-verdict={verdict}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`silk border-2 border-foreground px-3 py-1.5 text-[15px] tracking-[0.08em] ${stamp}`}><Term k={verdict === "danger" ? "RISK · DANGER" : word}>{word}</Term></span>
        {provisional ? <span className="silk border border-zinc-600 px-1.5 py-0.5 text-[9px] tracking-[0.1em] text-zinc-500">UNDER 1H · PROVISIONAL</span> : null}
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {chips.map((c, i) => (
          <li key={i} className={`border px-2 py-1 text-[13px] leading-tight ${c.bad ? "border-red-500 text-red-400" : "border-white/25 text-zinc-300"}`}>
            {c.text}
          </li>
        ))}
      </ul>
      <ShareRead verdict={verdict} chips={chips} symbol={symbol} mint={mint} />
    </div>
  );
}

/** A headline figure: big numeral, tiny label. Red only when the number itself is the warning. */
function Big({ value, label, bad, sub }: { value: string; label: string; bad?: boolean; sub?: string }) {
  return (
    <div className="bg-background px-3 py-3.5 text-center">
      <div className={`tnum text-2xl font-bold leading-none ${bad ? "text-red-400" : "text-zinc-100"}`}>
        {value}
        {sub ? <span className="ml-0.5 text-xs font-normal text-zinc-500">{sub}</span> : null}
      </div>
      <div className="mt-1.5 text-[10px] uppercase leading-tight tracking-wide text-zinc-500">{label}</div>
    </div>
  );
}

/** The headline-figure row: columns follow however many figures we actually have (3 or 4). */
function BigRow({ children }: { children: React.ReactNode }) {
  const n = Children.toArray(children).length;
  return <div className={`grid ${n === 3 ? "" : "grid-cols-2"} gap-px border-y-2 border-foreground bg-white/15 ${n === 3 ? "grid-cols-3" : "sm:grid-cols-4"}`}>{children}</div>;
}

/** Section shell. Neutral by default; a warning adds one coloured rule on the left, never a wash under text. */
/** pump.fun's own thumbnail CDN (what pump.fun shows): small, fast, and not a rate-limited IPFS gateway. Solana only. */
const pumpThumb = (mint: string) => (BASE58_ADDRESS.test(mint) ? `https://images.pump.fun/coin-image/${mint}?variant=86x86` : null);

/**
 * Launch history: open on a fresh coin, where the launch is the story; folded on a coin older than a day, where
 * what matters is who holds it now (CoinNow). Insider groups that still hold are in CoinNow either way.
 */
function LaunchFold({ old, children }: { old: boolean; children: React.ReactNode }) {
  if (!old) return <>{children}</>;
  return (
    <details className="group border-b border-white/15">
      <summary className="silk cursor-pointer list-none px-6 py-3 text-[10px] tracking-[0.1em] text-zinc-500 hover:text-zinc-100">
        <span className="group-open:hidden">▸</span>
        <span className="hidden group-open:inline">▾</span> WHAT HAPPENED AT LAUNCH · BUNDLES, EARLY BUYERS, THE DEPLOYER&apos;S WALLETS
      </summary>
      {children}
    </details>
  );
}

function Panel({ title, aside, tone, children }: { title: string; aside?: string; tone?: "bad" | "warn"; children: React.ReactNode }) {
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

/** The long read — THE READ lines, every signal, the composition — kept, but one tap away. */
function WhyDetails({ readout, signals, children }: { readout?: string[]; signals: string[]; children?: React.ReactNode }) {
  return (
    <details className="group border-t-2 border-foreground px-6 py-3.5">
      <summary className="silk cursor-pointer list-none text-[10px] tracking-[0.1em] text-zinc-500 hover:text-zinc-100">
        <span className="group-open:hidden">▸</span>
        <span className="hidden group-open:inline">▾</span> WHY · FULL BREAKDOWN
      </summary>
      <div className="mt-3 flex flex-col gap-3 text-sm">
        {readout?.length ? (
          <div className="flex flex-col gap-1">
            {readout.map((line, i) => (
              <p key={i} className={`leading-snug ${i === 0 ? "font-semibold text-zinc-100" : "text-zinc-400"}`}>{line}</p>
            ))}
          </div>
        ) : null}
        <ul className="flex flex-col gap-1 text-[13px] text-zinc-300">
          {signals.map((sig, i) => (
            <li key={i} className="flex gap-2">
              <span className="shrink-0 text-zinc-600">·</span>
              <span>{sig}.</span>
            </li>
          ))}
        </ul>
        {children}
      </div>
    </details>
  );
}

function Footer({ at, note }: { at: number; note?: string }) {
  return (
    <p className="border-t border-white/10 px-6 py-3 text-[11px] text-zinc-600">
      {note ? `${note} · ` : ""}not financial advice · {new Date(at * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC
    </p>
  );
}

function SolLink({ addr, className, suffix }: { addr: string; className?: string; suffix?: string }) {
  return (
    <a href={`https://solscan.io/account/${addr}`} target="_blank" rel="noopener noreferrer" className={`font-mono ${className ?? ""}`}>
      {shortWallet(addr)}
      {suffix ?? ""}
    </a>
  );
}

function HolderRow({ h }: { h: CoinHolder }) {
  const gs = h.grade ? GRADE_STYLE[h.grade] : null;
  const sleuth = sleuthChipsFor(h.wallet);
  return (
    <Link
      href={`/w/${h.wallet}`}
      className="group flex items-center gap-3 border-2 border-foreground bg-white/[0.02] px-3.5 py-2.5 transition-colors hover:bg-foreground hover:text-background"
    >
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center text-sm font-bold ring-1 ${
          gs ? `${gs.text} ${gs.bg} ${gs.ring}` : "text-zinc-500 bg-white/5 ring-white/10"
        }`}
      >
        {h.grade ?? "?"}
      </span>
      <div className="min-w-0 flex-1">
        <span className="truncate text-sm font-medium">{h.handle ? `@${h.handle}` : shortWallet(h.wallet)}</span>
        {h.title ? <span className="ml-2 text-xs text-zinc-500">{h.title}</span> : null}
        {sleuth.map((s) => (
          <p key={s.source_url} className="truncate text-[10px] text-amber-400">
            {s.source} alleges {s.label} · {s.confidence} confidence · not confirmed, not in the grade
          </p>
        ))}
        {groupsForWallet(h.wallet).map((g) => (
          <p key={g.id} className="truncate text-[10px] text-zinc-500">
            Karma&apos;s range study · {groupRate(g)} of the group&apos;s coins got a second leg · related wallets {g.related} · second-leg signal {g.second_leg} · not a grade
          </p>
        ))}
      </div>
      <span className="shrink-0 text-sm tnum text-zinc-300">{h.pct_supply.toFixed(1)}%</span>
    </Link>
  );
}

/** RugCheck-style token-safety warning: program hazard / authority / Token-2022 extension. */
/**
 * WHO HOLDS IT NOW: the top holders as they stand, each against everything Karma remembers about the wallet.
 * The launch lenses describe minute one; by day two the risk is who's sitting on supply today.
 */
function HoldersNowPanel({ mint, hn, now }: { mint: string; hn: HoldersNow | null; now: number }) {
  if (!hn || !hn.rows.length) return null;
  const tone = hn.bad_pct >= 20 ? "bad" : hn.bad_pct >= 8 ? "warn" : undefined;
  const sh = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
  const since = hn.since;
  const moves = since ? since.entered.length + since.left.length + since.up.length + since.down.length : 0;
  return (
    <Panel title="HOLDER RECORDS" tone={tone} aside={`TOP ${hn.rows.length} · RECORDS FROM KARMA'S MEMORY`}>
      <p className="text-sm text-zinc-300">
        <b className={hn.bad_pct >= 8 ? "text-red-400" : "text-zinc-100"}>{hn.bad_pct.toFixed(1)}%</b> of supply sits with wallets that have a
        bad record · <b className="text-lime-400">{hn.good_pct.toFixed(1)}%</b> with a good one ·{" "}
        <span className="text-zinc-400">{hn.unknown_pct.toFixed(1)}% no clear record</span>
      </p>
      {since && moves ? (
        <p className="mt-2 text-xs text-zinc-400">
          since {ago(since.at, now)} ago:{" "}
          {[
            ...since.entered.map((x) => `+ ${sh(x.wallet)} new at ${x.pct.toFixed(1)}%`),
            ...since.left.map((x) => `− ${sh(x.wallet)} left (had ${x.was.toFixed(1)}%)`),
            ...since.up.map((x) => `↑ ${sh(x.wallet)} ${x.from.toFixed(1)}→${x.to.toFixed(1)}%`),
            ...since.down.map((x) => `↓ ${sh(x.wallet)} ${x.from.toFixed(1)}→${x.to.toFixed(1)}%`),
          ]
            .slice(0, 8)
            .join(" · ")}
        </p>
      ) : since ? (
        <p className="mt-2 text-xs text-zinc-500">no change in the top holders since {ago(since.at, now)} ago.</p>
      ) : (
        <p className="mt-2 text-xs text-zinc-600">first snapshot of this coin&apos;s holders: the next look shows who moved.</p>
      )}
      {BASE58_ADDRESS.test(mint) ? <ScoreHolders wallets={hn.rows.filter((r) => r.unchecked).map((r) => r.wallet)} withRecord={hn.rows.filter((r) => r.tags.length).length} /> : null}
    </Panel>
  );
}

function TokenSafetyLine({ ts, verdict }: { ts: TokenSafety | null; verdict: Verdict }) {
  const copy = tokenSafetyCopy(ts);
  if (copy.state === "risk" && ts) {
    const danger = ts.severity === "danger";
    return (
      <Panel
        tone={danger ? "bad" : "warn"}
        title={danger ? "⚑ TOKEN RISK" : "TOKEN CAUTION"}
        aside={ts.program === "token2022" ? "TOKEN-2022" : ts.program === "spl" ? "SPL TOKEN" : "UNKNOWN PROGRAM"}
      >
        <ul className="flex flex-col gap-0.5">
          {ts.risks.map((r, i) => (
            <li key={i} className="text-sm leading-snug text-zinc-100">
              {r}
            </li>
          ))}
        </ul>
      </Panel>
    );
  }
  return (
    <p className="border-b border-foreground/15 px-4 py-2 text-xs text-zinc-400" title={copy.reason ?? "Mint authority, freeze authority, and token extensions that can block a sell."}>
      {copy.line}
      {copy.state === "pass" && verdict !== "clean" ? ` ${TOKEN_SAFETY_NOTE}` : ""}
    </p>
  );
}

/** CONNECTED WALLETS: holders sharing one funding purse — one actor wearing many faces. The bubble map. */
function ConnectedPanel({ clusters }: { clusters: HolderCluster[] }) {
  const totalPct = clusters.reduce((s, c) => s + c.pct_total, 0);
  return (
    <Panel tone="bad" title="⚑ CONNECTED WALLETS" aside={`${clusters.length} CLUSTER${clusters.length > 1 ? "S" : ""} · ${totalPct.toFixed(1)}%`}>
      <div className="flex flex-col gap-1.5">
        {clusters.slice(0, 4).map((c) => (
          <details key={c.funder} className="group">
            <summary className="cursor-pointer list-none text-sm text-zinc-100">
              <span className="tnum font-bold">{c.member_count}</span> wallets · <span className="tnum font-bold">{c.pct_total.toFixed(1)}%</span>
              <span className="text-zinc-500">
                {" "}
                · purse <span className="font-mono">{shortWallet(c.funder)}</span>
                {c.funder_balance_sol != null ? ` · ${Math.round(c.funder_balance_sol).toLocaleString()} SOL` : ""}
              </span>
              <span className="ml-1 text-zinc-600 group-open:hidden">▸</span>
            </summary>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 pl-2 text-[11px] text-zinc-500">
              <SolLink addr={c.funder} className="text-red-400" suffix=" (purse)" />
              {c.members.slice(0, 8).map((w) => (
                <SolLink key={w} addr={w} />
              ))}
            </div>
          </details>
        ))}
      </div>
      <p className="mt-2 text-[11px] text-zinc-500">look independent, funded by one purse. aged wallets included.</p>
    </Panel>
  );
}

/** The behaviour/market lenses: one line each, only when they have something to say. */
const usdShort = (n: number) => (Math.abs(n) >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : Math.abs(n) >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);

/**
 * Who is accumulating and who is leaving, from GMGN's tagged holders (live scans). Every tag is named as GMGN's.
 * A fresh-wallet share is a count: it does not turn the panel red and it is not a quality call.
 */
function MoneyPanel({ g }: { g: NonNullable<CoinScan["gmgn"]> }) {
  const { smart, fresh, counts, rates, dev } = g;
  const lean = (x: { net_usd: number; holding: number; wallets: number }) =>
    x.net_usd > 0 && x.holding * 2 >= x.wallets ? "accumulating" : x.holding * 2 < x.wallets ? "mostly gone" : "mixed";
  const tagLine = gmgnLabelsLine(counts, rates.bot_degen);
  const funders = (f: { name: string; n: number }[]) => (f.length ? `, funded via ${f.map((x) => `${x.name} ×${x.n}`).join(", ")}` : "");
  if (!smart && !fresh && !tagLine && !dev?.fund_from) return null;
  return (
    <Panel title="SMART MONEY & FRESH WALLETS" aside="GMGN LABELS">
      <ul className="space-y-1 text-sm text-zinc-300">
        {smart ? (
          <li>
            <span className="text-zinc-500">GMGN labels as smart money</span> · {smart.wallets} wallet{smart.wallets === 1 ? "" : "s"} traded it, {smart.holding} still hold{" "}
            {smart.pct_supply.toFixed(2)}%: bought {usdShort(smart.bought_usd)}, sold {usdShort(smart.sold_usd)} · <span className="font-semibold">{lean(smart)}</span>
            {funders(smart.funders)}
          </li>
        ) : counts.smart ? (
          <li><span className="text-zinc-500">GMGN labels as smart money</span> · {counts.smart} wallets have touched it</li>
        ) : null}
        {fresh ? (
          <li>
            <span className="text-zinc-500">GMGN fresh wallets</span> · {freshWalletsCopy(fresh.wallets, fresh.pct_supply, fresh.only_buying)}
            {fresh.born_to_buy ? `, ${fresh.born_to_buy} bought within a day of being born` : ""}
            {funders(fresh.funders)}
          </li>
        ) : null}
        {tagLine ? <li>{tagLine}</li> : null}
        {dev?.fund_from || (dev?.x_tokens_launched ?? 0) > 1 ? (
          <li>
            <span className="text-zinc-500">GMGN dev</span> ·{dev?.fund_from ? ` first funded by ${dev.fund_from}` : ""}
            {(dev?.x_tokens_launched ?? 0) > 1 ? `${dev?.fund_from ? ";" : ""} the coin's X account has launched ${dev!.x_tokens_launched} tokens` : ""}
          </li>
        ) : null}
      </ul>
    </Panel>
  );
}

function LensPanel({ rows }: { rows: ({ k: string; t: string; bad: boolean } | null)[] }) {
  const live = rows.filter((r): r is { k: string; t: string; bad: boolean } => !!r);
  if (!live.length) return null;
  const bad = live.some((r) => r.bad);
  return (
    <Panel tone={bad ? "bad" : "warn"} title={bad ? "⚑ HOW THEY TRADE IT" : "HOW THEY TRADE IT"}>
      <div className="flex flex-col gap-1.5 text-sm text-zinc-100">
        {live.map((r, i) => (
          <p key={i}>
            <span className={`silk mr-2 text-[9px] tracking-[0.1em] ${r.bad ? "text-red-400" : "text-amber-400"}`}>{r.k}</span>
            {r.t}
          </p>
        ))}
      </div>
    </Panel>
  );
}

/** How the insider-shaped wallets got in: one line each, worst first. */
function EntryPanel({ en, bad }: { en: EntryRead; bad: boolean }) {
  const sniperS = SCORING.coin.entrySniperSeconds;
  const routedFrom = new Map(en.routers.flatMap((r) => r.members.map((m) => [m, r.from] as const)));
  const rows = en.entries
    .filter((e) => (e.after_launch_s !== null && e.after_launch_s <= sniperS) || e.fresh_at_entry || routedFrom.has(e.wallet))
    .sort((a, b) => b.pct_supply - a.pct_supply)
    .slice(0, 8);
  const when = (sec: number | null) => (sec === null ? null : sec < 3600 ? `${Math.max(1, Math.round(sec / 60))}m` : sec < 86400 ? `${Math.round(sec / 3600)}h` : `${Math.round(sec / 86400)}d`);
  return (
    <Panel tone={bad ? "bad" : "warn"} title={bad ? "⚑ INSIDER-SHAPED SUPPLY" : "INSIDER-SHAPED SUPPLY"} aside={`${en.cohort_count} OF TOP ${en.entries.length} · ${en.cohort_pct.toFixed(1)}%`}>
      <div className="flex flex-col gap-1 text-sm text-zinc-100">
        {rows.map((e) => {
          const tags: string[] = [];
          if (e.after_launch_s !== null && e.after_launch_s <= sniperS) tags.push(`sniped ${when(e.after_launch_s)} after launch`);
          else if (e.after_launch_s !== null) tags.push(`in ${when(e.after_launch_s)} after launch`);
          if (e.fresh_at_entry) tags.push("wallet born to buy");
          const from = routedFrom.get(e.wallet);
          return (
            <p key={e.wallet}>
              <span className="tnum font-bold">{e.pct_supply.toFixed(1)}%</span> <SolLink addr={e.wallet} className="text-zinc-400" />
              <span className="text-zinc-500">
                {" "}
                · {tags.join(" · ")}
                {from ? (
                  <>
                    {tags.length ? " · " : ""}moved in from <SolLink addr={from} className="text-red-400" />
                  </>
                ) : null}
              </span>
            </p>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-zinc-500">no shared funder needed: exchange-funded insiders still show when and how they got in.</p>
    </Panel>
  );
}

function devSeed(dev: DevProfile) {
  const evm = dev.native_symbol != null;
  const age = dev.age_days === null ? (evm ? null : "aged wallet") : dev.age_days < 1 ? "new today" : `${Math.round(dev.age_days)}d old`;
  const extra = [
    evm && dev.tx_count != null ? `${dev.tx_count.toLocaleString()} txns` : null,
    evm && dev.native_balance != null ? `${dev.native_balance.toFixed(2)} ${dev.native_symbol ?? ""}`.trim() : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    wallet: dev.wallet,
    launches: dev.launches,
    capped: dev.launches_capped,
    read: dev.launches_read,
    graduated: dev.graduated,
    alive: dev.alive,
    holdsPct: dev.holds_pct,
    ageLabel: [age, extra || null].filter(Boolean).join(" · ") || null,
  };
}

/** THE CROWD: the sampled organic-vs-manufactured read — a composition bar with its numbers, receipts one tap away. */
function CrowdPanel({ s }: { s: HolderSample }) {
  const red = s.manufactured_pct >= 0.55;
  const label = (v: HolderSample["members"][number]["verdict"]) =>
    v === "known" ? "known caller" : v === "real" ? "real trader" : v === "farmed" ? "farmed" : "fresh / thin";
  const color = (v: HolderSample["members"][number]["verdict"]) =>
    v === "known" ? "text-green-400" : v === "real" ? "text-zinc-300" : v === "farmed" ? "text-red-400" : "text-amber-400";

  return (
    <Panel tone={red ? "bad" : undefined} title="THE CROWD" aside={`${s.sampled} OF ${s.population} SAMPLED`}>
      {/* the numbers under the bar are its legend, so the colours never carry meaning alone */}
      <div className="flex h-2.5 w-full overflow-hidden border border-foreground bg-background">
        {s.farmed > 0 ? <div className="bg-red-500" style={{ width: `${(s.farmed / s.sampled) * 100}%` }} /> : null}
        {s.fresh > 0 ? <div className="bg-amber-500" style={{ width: `${(s.fresh / s.sampled) * 100}%` }} /> : null}
        {s.real > 0 ? <div className="bg-zinc-600" style={{ width: `${(s.real / s.sampled) * 100}%` }} /> : null}
        {s.known > 0 ? <div className="bg-green-500" style={{ width: `${(s.known / s.sampled) * 100}%` }} /> : null}
      </div>
      <p className="mt-1.5 text-xs text-zinc-500">
        <span className={`tnum font-bold ${red ? "text-red-400" : "text-zinc-100"}`}>{s.fresh + s.farmed}</span> fresh / farmed ·{" "}
        <span className="tnum font-bold text-zinc-100">{s.real + s.known}</span> real / known
        {s.shared_funders ? ` · ${s.shared_funders} shared purse${s.shared_funders > 1 ? "s" : ""}` : ""}
      </p>
      <details className="group mt-1.5">
        <summary className="cursor-pointer list-none text-[11px] text-zinc-500 hover:text-zinc-100">
          <span className="group-open:hidden">▸</span>
          <span className="hidden group-open:inline">▾</span> sampled wallets
        </summary>
        <div className="mt-1.5 flex flex-col gap-1 overflow-x-auto font-mono text-[11px] leading-relaxed">
          {s.members.map((m) => (
            <a key={m.wallet} href={`/w/${m.wallet}`} className="flex items-center gap-2 text-zinc-400">
              <span className="w-10 shrink-0 text-zinc-600">{m.stratum}</span>
              <span className="w-24 shrink-0 truncate">{m.handle ? `@${m.handle}` : shortWallet(m.wallet)}</span>
              <span className="w-28 shrink-0 tabular-nums text-zinc-500">
                {m.tx_count}
                {m.tx_capped ? "+" : ""} tx · {m.age_days === null ? "aged" : m.age_days < 1 ? "today" : `${Math.round(m.age_days)}d`}
              </span>
              <span className={`shrink-0 ${color(m.verdict)}`}>{label(m.verdict)}</span>
            </a>
          ))}
        </div>
      </details>
    </Panel>
  );
}

/** Compact USD with a $ sign; "—" for null. */
function usd(n: number | null): string {
  if (n == null) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
  return `$${Math.round(n)}`;
}

/** The EVM body: dev-and-market read, honest that the holder book isn't indexed off Solana. */
async function EvmScan({ scan, market }: { scan: CoinScan; market: EvmMarket }) {
  const s = scan.summary!;
  const fromPump = (market.source ?? "pump.fun") === "pump.fun";
  const source = market.source ?? "pump.fun";
  const v = evmVerdict(scan, s, market);
  const { verdict, dev, flagged, dd, thin, roundTrip, en, insiders } = v;
  const chips: Chip[] = evmChips(scan, s, market, v);

  return (
    <>
      <VerdictStrip verdict={verdict} chips={chips.slice(0, 3)} provisional={scan.provisional} symbol={scan.symbol} mint={scan.mint} />

      {/* market row */}
      <div className="grid grid-cols-2 gap-px border-y-2 border-foreground bg-white/15 sm:grid-cols-4">
        <Big label="Market cap" value={usd(market.mcap_usd)} />
        <Big label="ATH mcap" value={usd(market.ath_mcap_usd)} />
        <Big label="Down from ATH" value={dd != null ? `${Math.round(dd * 100)}%` : "—"} bad={roundTrip} />
        <Big label="Liquidity" value={usd(market.liquidity_usd)} bad={thin} />
      </div>

      {/* pump's own security verdict + the outbound links */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-white/10 bg-white/[0.015] px-6 py-3 text-xs">
        {fromPump ? (
          <>
            <span className="silk text-[10px] tracking-[0.1em] text-zinc-500">PUMP SECURITY</span>
            <span className={flagged ? "font-semibold text-red-400" : "font-semibold text-zinc-200"}>
              {market.security_verdict ?? "unknown"}
              {market.security_reason ? ` · ${market.security_reason}` : ""}
            </span>
          </>
        ) : (
          <>
            <span className="silk text-[10px] tracking-[0.1em] text-zinc-500">READ FROM</span>
            <span className="font-semibold text-zinc-200">{source === "onchain" ? "the chain only · no DEX pool" : `${source} · not a pump.fun coin`}</span>
          </>
        )}
        <a href={market.chart_url ?? market.explorer_url} target="_blank" rel="noopener noreferrer" className="ml-auto text-zinc-500 hover:text-zinc-300">
          chart ↗
        </a>
        <a href={market.explorer_url} target="_blank" rel="noopener noreferrer" className="text-zinc-500 hover:text-zinc-300">
          explorer ↗
        </a>
      </div>

      {/* concentration, reconstructed from Transfer logs + Multicall3 — real now, not "not indexed yet" */}
      {s.holder_count > 0 ? (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-white/10 bg-white/[0.015] px-6 py-3 text-xs">
          <span className="silk text-[10px] tracking-[0.1em] text-zinc-500">CONCENTRATION</span>
          <span className="text-zinc-400">
            top holder <span className={`tnum font-semibold ${s.top1_pct > 15 ? "text-red-400" : "text-zinc-100"}`}>{s.top1_pct.toFixed(1)}%</span>
          </span>
          <span className="text-zinc-400">
            top 5 <span className={`tnum font-semibold ${s.top5_pct > 40 ? "text-red-400" : "text-zinc-100"}`}>{s.top5_pct.toFixed(1)}%</span>
          </span>
          <span className="text-zinc-400">
            top 10 <span className={`tnum font-semibold ${s.top10_pct > 60 ? "text-red-400" : "text-zinc-100"}`}>{s.top10_pct.toFixed(1)}%</span>
          </span>
          <span className="text-zinc-400">
            <span className="tnum font-semibold text-zinc-100">{s.holder_count.toLocaleString()}{scan.evm_holder_book?.partial ? "+" : ""}</span> holders
          </span>
        </div>
      ) : null}

      {/* The Solana holder tools on the EVM book: the coin now (holders, flows, moves, identical buys, how it aged),
          the holder record, and the insider-shaped entries. */}
      <TokenSafetyLine ts={scan.token_safety} verdict={v.verdict} />
      {s.holder_count > 0 ? <CoinNow mint={scan.mint} /> : null}
      {scan.holders.length ? <HoldersNowPanel mint={scan.mint} hn={await holdersNow(scan.mint, scan.holders, scan.checked_at).catch(() => null)} now={scan.checked_at} /> : null}
      {en && en.cohort_count > 0 && en.cohort_pct >= 3 ? <EntryPanel en={en} bad={insiders} /> : null}

      {dev ? <DevCard wallet={dev.wallet} seed={devSeed(dev)} /> : null}

      <WhyDetails readout={s.readout} signals={s.signals} />

      {/* The price chart, no forecast on it. */}
      {scan.chart_ref && scan.age_seconds !== null && scan.age_seconds >= CHART_MIN_AGE_S ? <ChartPanel mint={scan.mint} chartNetwork={scan.chart_ref.network} /> : null}

      <Footer at={scan.checked_at} note={`${market.chain_label} · ${source}`} />
    </>
  );
}

function Cell({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div className="bg-background px-3 py-3 text-center">
      <div className={`text-lg font-bold tnum ${danger ? "text-red-400" : "text-zinc-100"}`}>{value}</div>
      <div className="mt-0.5 text-[10px] uppercase tracking-wide leading-tight text-zinc-500">{label}</div>
    </div>
  );
}

/** THE TIDE: the market under any coin, in two words. The reasoning (score, speeds, since, hourly) stays in the regime. */
const TIDE_WORD: Record<MarketRegime["risk"], { text: string; color: string }> = {
  "risk-on": { text: "GOOD MARKET", color: "text-green-400" },
  mixed: { text: "MIXED MARKET", color: "text-zinc-300" },
  "risk-off": { text: "BAD MARKET", color: "text-red-400" },
};

function MarketTide({ regime }: { regime: MarketRegime }) {
  const w = TIDE_WORD[regime.risk];
  return (
    <div className="mb-3 border-b border-white/15 pb-2">
      <span className={`silk text-[10px] tracking-[0.1em] ${w.color}`}>{w.text}</span>
    </div>
  );
}

async function Shell({ mint, name, symbol, logo, bare, children }: { mint: string; name: string | null; symbol: string | null; logo?: string | null; bare?: boolean; children: React.ReactNode }) {
  const isEvm = mint.startsWith("0x");
  // The market tide, fetched once and cached 10 min — cheap context on every scan, both chains.
  const regime = await fetchMarketRegime(serverCache, Math.floor(Date.now() / 1000)).catch(() => null);
  return (
    <div>
      {bare ? null : (
      <div className="mb-3 flex items-center justify-between text-sm">
        <div className="flex items-center gap-3">
          <Avatar src={[pumpThumb(mint), logo]} alt={symbol ? `$${symbol}` : "coin"} size={44} />
          <span className="text-lg font-semibold">{symbol ? `$${symbol}` : "Coin scan"}</span>
          {name ? <span className="text-xs text-zinc-500">{name}</span> : null}
        </div>
        <a
          href={isEvm ? `https://bscscan.com/token/${mint}` : `https://solscan.io/token/${mint}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-xs text-zinc-500 hover:text-zinc-300"
        >
          {shortWallet(mint)}
        </a>
      </div>
      )}
      {regime ? <MarketTide regime={regime} /> : null}
      <div className="overflow-hidden border-2 border-foreground bg-white/[0.02]">{children}</div>
      <p className="mt-4 text-center text-xs text-zinc-600">
        who is holding, and what they did to the last room ·{" "}
        <Link href="/methodology" className="underline hover:text-zinc-400">
          methodology
        </Link>
      </p>
    </div>
  );
}
