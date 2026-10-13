import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getLatestWalletReport, identityFor, shortWalletOG } from "@/lib/karma/data";
import { callerBasis, callerCard } from "@/lib/karma/cards/model";

/**
 * PNG unfurl for the caller page. Same card model as the on-page card and /api/card/caller,
 * drawn with Satori so social apps get a bitmap. The SVG route is the embeddable twin.
 */

async function loadAvatar(wallet: string, handle: string | null): Promise<string> {
  try {
    const local = await readFile(path.join(process.cwd(), "public", "avatars", `${wallet}.png`));
    return `data:image/png;base64,${local.toString("base64")}`;
  } catch {}
  if (handle) {
    try {
      const res = await fetch(`https://unavatar.io/x/${encodeURIComponent(handle)}`, { signal: AbortSignal.timeout(2500) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const type = res.headers.get("content-type") ?? "image/png";
        return `data:${type};base64,${buf.toString("base64")}`;
      }
    } catch {}
  }
  const pepe = await readFile(path.join(process.cwd(), "public", "pepe.jpg"));
  return `data:image/jpeg;base64,${pepe.toString("base64")}`;
}

export const alt = "Karma card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TONE: Record<string, string> = { dump: "#d94a32", rug: "#e07a20", win: "#7dae2f", flat: "#3a3832" };

export default async function Image({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  const report = await getLatestWalletReport(wallet);
  const identity = identityFor(wallet);
  const handle = report?.identity?.x_username ?? report?.handle ?? identity?.handle ?? null;
  const who = handle ? `@${handle}` : shortWalletOG(wallet);
  const avatar = await loadAvatar(wallet, handle);

  if (!report?.trust) {
    return new ImageResponse(
      (
        <div style={{ display: "flex", width: "100%", height: "100%", background: "#14120e", color: "#efece1", alignItems: "center", justifyContent: "center", flexDirection: "column", fontFamily: "monospace" }}>
          <img src={avatar} width={120} height={120} alt="" />
          <div style={{ display: "flex", fontSize: 48, marginTop: 16 }}>{who}</div>
          <div style={{ display: "flex", fontSize: 24, color: "#8a8474", marginTop: 12 }}>No graded public calls.</div>
          <div style={{ display: "flex", fontSize: 16, color: "#5c574c", marginTop: 28, letterSpacing: 2 }}>RECEIPTS, NOT VIBES</div>
        </div>
      ),
      size,
    );
  }

  const card = callerCard({ handle, wallet, trust: report.trust, tokens: report.tokens, basis: callerBasis(report) });
  const accent = card.accent === "good" ? "#c6d84a" : "#e36a1e";

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#14120e", color: "#efece1", fontFamily: "monospace", padding: 28 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 280, border: `4px solid ${accent}`, background: "#1c1a16", padding: 20 }}>
          <div style={{ display: "flex", color: accent, fontSize: 16, letterSpacing: 2 }}>{card.tier}</div>
          <div style={{ display: "flex", color: "#5c574c", fontSize: 12, marginTop: 6 }}>{card.kicker}</div>
          <img src={avatar} width={72} height={72} alt="" style={{ marginTop: 16, objectFit: "cover", border: `2px solid ${accent}` }} />
          <div style={{ display: "flex", color: accent, fontSize: 96, fontWeight: 700, marginTop: 8 }}>{card.hero}</div>
          <div style={{ display: "flex", color: accent, fontSize: 16, marginTop: 8 }}>{card.phrase}</div>
          <div style={{ display: "flex", fontSize: 28, marginTop: 10 }}>{card.score}</div>
          <div style={{ display: "flex", marginTop: "auto", color: "#5c574c", fontSize: 12, letterSpacing: 2 }}>RECEIPTS, NOT VIBES</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, paddingLeft: 28 }}>
          <div style={{ display: "flex", fontSize: 36, fontWeight: 700 }}>{card.name}</div>
          <div style={{ display: "flex", fontSize: 16, color: "#8a8474", marginTop: 6 }}>{card.sub}</div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
            <div style={{ display: "flex", fontSize: 12, color: "#5c574c" }}>{card.cardLabel}</div>
            <div style={{ display: "flex", fontSize: 12, color: "#5c574c" }}>{card.frame}</div>
          </div>
          <div style={{ display: "flex", fontSize: 13, color: "#8a8474", marginTop: 18 }}>{card.tapeTitle}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
            {card.cells.slice(0, 48).map((c, i) => (
              <div key={i} style={{ display: "flex", width: 14, height: 14, background: TONE[c.tone] ?? "#3a3832" }} />
            ))}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 18 }}>
            {card.bars.map((bar) => (
              <div key={bar.label} style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                  <div style={{ display: "flex" }}>{bar.label}</div>
                  <div style={{ display: "flex" }}>{bar.countLabel}</div>
                </div>
                <div style={{ display: "flex", marginTop: 4, height: 10, background: "#2a2823", position: "relative" }}>
                  <div style={{ display: "flex", width: `${Math.round(bar.fill * 100)}%`, height: 10, background: accent }} />
                </div>
                {bar.tickLabel || bar.note ? (
                  <div style={{ display: "flex", fontSize: 12, color: "#5c574c", marginTop: 3 }}>{bar.note || bar.tickLabel}</div>
                ) : null}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", fontSize: 16, color: "#b9b4a4", marginTop: "auto" }}>{card.quote}</div>
        </div>
      </div>
    ),
    size,
  );
}
