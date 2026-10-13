import { ImageResponse } from "next/og";
import { getStoredScan } from "@/lib/karma/db";
import { shortWallet } from "@/lib/karma/grade-ui";
import { coinCard } from "@/lib/karma/cards/coin-model";
import { cardImage } from "@/components/CardImage";
import { CARD } from "@/lib/karma/cards/palette";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { serverCache } from "@/lib/karma/registry";

/** PNG unfurl for a coin. Stored scan only — never a fresh RPC sweep. */
export const alt = "Karma coin card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const hot = await serverCache.get<CoinScan>(`coinscan:${mint}`);
  const scan = hot && !hot.partial ? hot : (await getStoredScan<CoinScan>(mint))?.scan;
  const view = scan && !scan.partial ? coinCard(scan) : null;
  if (!view) {
    return new ImageResponse(
      (
        <div style={{ display: "flex", width: "100%", height: "100%", background: CARD.ground, color: CARD.ink, alignItems: "center", justifyContent: "center", flexDirection: "column", fontFamily: "monospace" }}>
          <div style={{ display: "flex", fontSize: 42 }}>{shortWallet(mint)}</div>
          <div style={{ display: "flex", fontSize: 22, color: CARD.muted, marginTop: 12 }}>Not scanned yet.</div>
          <div style={{ display: "flex", fontSize: 14, color: CARD.dim, marginTop: 24, letterSpacing: 2 }}>RECEIPTS, NOT VIBES</div>
        </div>
      ),
      size,
    );
  }
  return new ImageResponse(cardImage(view), size);
}
