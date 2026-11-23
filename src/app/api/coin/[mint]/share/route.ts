import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { sharePngHeight, shareSheetImage } from "@/components/trading-card/ShareImage";
import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { SHARE_WIDTH, type ShareTheme } from "@/lib/karma/cards/trading/share";
import { assembleShareSheet } from "@/lib/karma/share-assemble";

/**
 * PNG of the share sheet. Stored scans, a stored launch, and a cached buyer
 * list only. A fresh holder sweep stays on the share page.
 */

export const dynamic = "force-dynamic";

async function logoData(url: string | null): Promise<string | null> {
  if (!url || url.includes("@")) return null;
  try {
    if (url.startsWith("/")) {
      const file = await readFile(path.join(process.cwd(), "public", url.replace(/^\//, "")));
      return `data:image/png;base64,${file.toString("base64")}`;
    }
    if (!url.startsWith("https://")) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "image/png";
    if (!type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) {
    return new Response("not a mint", { status: 400 });
  }
  const theme: ShareTheme = new URL(req.url).searchParams.get("theme") === "light" ? "light" : "dark";
  const model = await assembleShareSheet(mint, theme);
  if (!model.settled) {
    return new Response("the verdict has not settled", { status: 425, headers: { "cache-control": "private, no-store" } });
  }
  const logo = await logoData(model.logo);
  const height = sharePngHeight(model);
  const font = await readFile("/usr/share/fonts/truetype/noto/NotoSansMono-Regular.ttf").catch(() => null);
  return new ImageResponse(shareSheetImage(model, logo), {
    width: SHARE_WIDTH,
    height,
    headers: { "cache-control": "private, max-age=60" },
    fonts: font ? [{ name: "KarmaMono", data: font, weight: 500, style: "normal" }] : undefined,
  });
}
