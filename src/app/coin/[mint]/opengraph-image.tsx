import { ImageResponse } from "next/og";
import { getStoredScan } from "@/lib/karma/db";
import { shortWallet } from "@/lib/karma/grade-ui";
import { coinCard } from "@/lib/karma/cards/coin-model";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { serverCache } from "@/lib/karma/registry";

/** PNG unfurl for a coin. Stored scan only — never a fresh RPC sweep. */
export const alt = "Karma coin card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TONE: Record<string, string> = {
  connected: "#d94a32",
  insider: "#e0b03a",
  caller: "#7dae2f",
  none: "#3a3832",
};

export default async function Image({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const hot = await serverCache.get<CoinScan>(`coinscan:${mint}`);
  const scan = hot && !hot.partial ? hot : (await getStoredScan<CoinScan>(mint))?.scan;
  const view = scan && !scan.partial ? coinCard(scan) : null;
  if (!view) {
    return new ImageResponse(
      (
        <div style={{ display: "flex", width: "100%", height: "100%", background: "#14120e", color: "#efece1", alignItems: "center", justifyContent: "center", flexDirection: "column", fontFamily: "monospace" }}>
          <div style={{ display: "flex", fontSize: 42 }}>{shortWallet(mint)}</div>
          <div style={{ display: "flex", fontSize: 22, color: "#8a8474", marginTop: 12 }}>Not scanned yet.</div>
          <div style={{ display: "flex", fontSize: 14, color: "#5c574c", marginTop: 24, letterSpacing: 2 }}>RECEIPTS, NOT VIBES</div>
        </div>
      ),
      size,
    );
  }
  const accent = view.accent === "good" ? "#c6d84a" : "#e36a1e";
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#14120e", color: "#efece1", fontFamily: "monospace", padding: 28 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 300, border: `4px solid ${accent}`, background: "#1c1a16", padding: 20 }}>
          <div style={{ display: "flex", color: accent, fontSize: 16, letterSpacing: 2 }}>{view.tier}</div>
          <div style={{ display: "flex", color: accent, fontSize: 36, fontWeight: 700, marginTop: 28 }}>{view.hero}</div>
          <div style={{ display: "flex", color: accent, fontSize: 16, marginTop: 12 }}>{view.phrase}</div>
          <div style={{ display: "flex", fontSize: 18, marginTop: 16 }}>{view.score}</div>
          <div style={{ display: "flex", marginTop: "auto", color: "#5c574c", fontSize: 12, letterSpacing: 2 }}>RECEIPTS, NOT VIBES</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, paddingLeft: 28 }}>
          <div style={{ display: "flex", fontSize: 36, fontWeight: 700 }}>{view.name}</div>
          <div style={{ display: "flex", fontSize: 15, color: "#8a8474", marginTop: 8 }}>{view.sub}</div>
          <div style={{ display: "flex", fontSize: 12, color: "#5c574c", marginTop: 8 }}>{view.frame}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 16 }}>
            {view.cells.slice(0, 40).map((c, i) => (
              <div key={i} style={{ display: "flex", width: 14, height: 14, background: TONE[c.tone] ?? "#3a3832" }} />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
            {view.lines.slice(0, 4).map((line) => (
              <div key={line} style={{ display: "flex", fontSize: 16 }}>{line}</div>
            ))}
          </div>
          <div style={{ display: "flex", fontSize: 16, color: "#b9b4a4", marginTop: "auto" }}>{view.quote}</div>
        </div>
      </div>
    ),
    size,
  );
}
