import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getLatestWalletReport, identityFor, shortWalletOG } from "@/lib/karma/data";
import { callerBasis, callerCard } from "@/lib/karma/cards/model";
import { cardImage } from "@/components/CardImage";
import { CARD } from "@/lib/karma/cards/palette";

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
        <div style={{ display: "flex", width: "100%", height: "100%", background: CARD.ground, color: CARD.ink, alignItems: "center", justifyContent: "center", flexDirection: "column", fontFamily: "monospace" }}>
          <img src={avatar} width={120} height={120} alt="" />
          <div style={{ display: "flex", fontSize: 48, marginTop: 16 }}>{who}</div>
          <div style={{ display: "flex", fontSize: 24, color: CARD.muted, marginTop: 12 }}>No graded public calls.</div>
          <div style={{ display: "flex", fontSize: 16, color: CARD.dim, marginTop: 28, letterSpacing: 2 }}>RECEIPTS, NOT VIBES</div>
        </div>
      ),
      size,
    );
  }

  const card = callerCard({ handle, wallet, trust: report.trust, tokens: report.tokens, basis: callerBasis(report) });

  return new ImageResponse(cardImage(card, { avatar }), size);
}
