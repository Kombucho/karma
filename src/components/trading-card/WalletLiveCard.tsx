"use client";

import { useEffect, useState } from "react";
import TradingCard from "./TradingCard";
import type { BehaviorRead } from "@/lib/karma/engine/fingerprint";
import { tradingWalletFromBehavior, tradingWalletLoading } from "@/lib/karma/cards/trading/wallet";

/** Unscored wallet: the same behaviour route the page already used, drawn as a trading card. */
export default function WalletLiveCard({ wallet, relatedCount }: { wallet: string; relatedCount: number | null }) {
  const [read, setRead] = useState<BehaviorRead | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`/api/behavior/${wallet}`)
      .then(async (r) => {
        if (r.status === 429) throw new Error("The trade walk is at capacity. Wait a minute and try again.");
        const j = (await r.json()) as BehaviorRead & { error?: string };
        if (!r.ok || j.error) throw new Error(j.error || "The trade feed did not answer.");
        return j;
      })
      .then((j) => { if (live) setRead(j); })
      .catch((e: Error) => { if (live) setFailed(e.message); });
    return () => { live = false; };
  }, [wallet]);

  if (failed) {
    const model = tradingWalletLoading(wallet);
    return <TradingCard theme="dark" model={{ ...model, attack: "NOT CHECKED", attackPixel: true, flavor: failed, art: { kind: "state", text: failed }, loading: false }} />;
  }
  if (!read) return <TradingCard theme="dark" model={tradingWalletLoading(wallet)} />;
  return <TradingCard theme="dark" model={tradingWalletFromBehavior(read, relatedCount, read.checked_at || Math.floor(Date.now() / 1000))} />;
}
