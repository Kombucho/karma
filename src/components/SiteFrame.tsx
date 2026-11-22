"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import KarmaAnalytics from "@/app/KarmaAnalytics";
import MyKarma from "@/app/MyKarma";

/** Site chrome. A coin share view leaves the nav, the ticker and the buy bar out. */
export default function SiteFrame({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "";
  const share = /\/coin\/[^/]+\/share\/?$/.test(path);
  if (share) return <div className="flex min-h-full flex-1 flex-col bg-[#100f0c]">{children}</div>;
  return (
    <>
      <div className="mx-auto w-full max-w-5xl px-3 sm:px-5">
        <div className="silk flex items-center justify-between py-2 text-[10px] tracking-[0.08em]">
          <span>KARMA · A PROJECT BY KOMBUCHO</span>
          <div className="flex items-center gap-2.5">
            <a href="https://x.com/KombuchoBuild" target="_blank" rel="noopener noreferrer" className="border border-foreground px-1.5 py-0.5 no-underline hover:bg-foreground hover:text-background" title="Send feedback by DM on X">
              FEEDBACK
            </a>
            <a href="https://x.com/KombuchoBuild" target="_blank" rel="noopener noreferrer" className="no-underline hover:text-red-400">
              @KOMBUCHOBUILD
            </a>
          </div>
        </div>
        <div className="ink-box flex items-center justify-between gap-4 px-3 pb-2 pt-3 sm:px-5">
          <div className="min-w-0">
            <Link href="/" className="block no-underline hover:text-foreground">
              <h1 className="silk whitespace-nowrap text-[clamp(38px,9vw,130px)] font-bold leading-[0.85] tracking-tight">KARMA</h1>
            </Link>
            <nav className="silk mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[10px] tracking-[0.1em] uppercase">
              <Link href="/" className="underline underline-offset-[3px]">check a wallet</Link>
              <Link href="/methodology" className="underline underline-offset-[3px]">how it grades</Link>
              <Link href="/glossary" className="underline underline-offset-[3px]">glossary</Link>
              <Link href="/leaderboard" className="underline underline-offset-[3px]">the board</Link>
              <Link href="/devs" className="underline underline-offset-[3px]">the devs</Link>
              <Link href="/trenches" className="underline underline-offset-[3px]">the trenches</Link>
              <Link href="/receipts" className="underline underline-offset-[3px]">the receipts</Link>
              <Link href="/proof" className="underline underline-offset-[3px]">the proof</Link>
              <Link href="/audit" className="underline underline-offset-[3px]">the audit</Link>
              <Link href="/claim" className="underline underline-offset-[3px]">claim your card</Link>
              <Link href="/#token" className="underline underline-offset-[3px]">$karma</Link>
            </nav>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/karma-buddha.png" alt="Karma" className="hidden h-28 w-auto shrink-0 object-contain sm:block lg:h-36" />
        </div>
        <div className="overflow-hidden border-2 border-t-0 border-foreground bg-foreground py-2 text-background">
          <div className="tick-band flex w-max text-[13px] tracking-[0.06em]">
            <span className="pr-9">YOU WERE NEVER EARLY. YOU WERE THEIR EXIT LIQUIDITY. ✦ 45% OF CALLED COINS ROUND-TRIP TO ZERO. THAT IS THE BASELINE, NOT THE CRIME. ✦ RECEIPTS, NOT VIBES. ✦</span>
            <span className="pr-9">YOU WERE NEVER EARLY. YOU WERE THEIR EXIT LIQUIDITY. ✦ 45% OF CALLED COINS ROUND-TRIP TO ZERO. THAT IS THE BASELINE, NOT THE CRIME. ✦ RECEIPTS, NOT VIBES. ✦</span>
          </div>
        </div>
      </div>
      <div className="flex flex-1 flex-col">{children}</div>
      <div className="mx-auto w-full max-w-5xl px-3 pb-8 pt-6 sm:px-5">
        <Link href="/#token" className="silk block border-2 border-foreground bg-red-500 px-4 py-3 text-center text-[12px] tracking-[0.1em] text-background no-underline hover:bg-foreground hover:text-red-500">
          LIKE THE PROJECT? BUY $KARMA →
        </Link>
      </div>
      <MyKarma />
      <KarmaAnalytics />
    </>
  );
}
