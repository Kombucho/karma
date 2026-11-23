import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { getScan } from "@/lib/karma/coin-page-scan";
import { allow } from "@/lib/karma/throttle";
import { serverCache } from "@/lib/karma/registry";
import { pumpFunCoinRecord } from "@/lib/karma/sources/pumpfun";
import { headers } from "next/headers";
import type { ShareTheme } from "@/lib/karma/cards/trading/share";
import ShareClient from "./ShareClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ mint: string }> }): Promise<Metadata> {
  const { mint } = await params;
  return { title: `Share ${mint.slice(0, 4)}…`, robots: { index: false, follow: false } };
}

export default async function SharePage({
  params,
  searchParams,
}: {
  params: Promise<{ mint: string }>;
  searchParams: Promise<{ theme?: string }>;
}) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) notFound();
  const theme: ShareTheme = (await searchParams).theme === "light" ? "light" : "dark";
  const pump = allow("coin-head", { headers: await headers() }, 30, 120) ? await pumpFunCoinRecord(mint, serverCache).catch(() => null) : null;
  // Same fresh-scan door as the coin page, without holding the document open.
  const scan = getScan(mint).catch(() => null);
  after(() => scan);
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center px-4 py-8">
      <ShareClient mint={mint} evm={EVM_ADDRESS.test(mint)} symbol={pump?.symbol ?? null} name={pump?.name ?? null} logo={pump?.image ?? null} theme={theme} />
    </main>
  );
}
