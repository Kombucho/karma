import { ImageResponse } from "next/og";
import { getLatestWalletReport, shortWalletOG } from "@/lib/karma/data";
import { tradingWalletFromReport } from "@/lib/karma/cards/trading/wallet";
import { tradingOg } from "@/lib/karma/cards/trading/og";
import { CARD } from "@/lib/karma/cards/palette";

/**
 * PNG unfurl for the caller page. Same card model as the on-page card and /api/card/caller,
 * drawn with Satori so social apps get a bitmap. The SVG route is the embeddable twin.
 */

export const alt = "Karma card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  const report = await getLatestWalletReport(wallet);
  const who = shortWalletOG(wallet);

  if (!report?.trust) {
    return new ImageResponse(
      (
        <div style={{ display: "flex", width: "100%", height: "100%", background: CARD.ground, color: CARD.ink, alignItems: "center", justifyContent: "center", flexDirection: "column", fontFamily: "monospace" }}>
          <div style={{ display: "flex", fontSize: 48, marginTop: 16 }}>{who}</div>
          <div style={{ display: "flex", fontSize: 24, color: CARD.muted, marginTop: 12 }}>No graded public calls.</div>
          <div style={{ display: "flex", fontSize: 16, color: CARD.dim, marginTop: 28, letterSpacing: 2 }}>RECEIPTS, NOT VIBES</div>
        </div>
      ),
      size,
    );
  }

  const view = tradingWalletFromReport(report, null);
  if (!view) {
    return new ImageResponse(
      (
        <div style={{ display: "flex", width: "100%", height: "100%", background: CARD.ground, color: CARD.ink, alignItems: "center", justifyContent: "center", fontFamily: "monospace" }}>{who}</div>
      ),
      size,
    );
  }
  return new ImageResponse(tradingOg(view), size);
}
