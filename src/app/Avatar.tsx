"use client";

import { useEffect, useRef, useState } from "react";
import { imageUrl } from "@/lib/karma/image-url";

/**
 * One avatar chain for every face on the site:
 *   coin         → pump.fun's image CDN (a small thumbnail, what pump.fun itself shows), then the coin's own
 *                  image link (IPFS via pump.fun's gateway, or Dexscreener's)
 *   known caller → their X profile picture via unavatar.io/x/<handle> (keyless)
 *   no social    → the frog. A wallet with receipts but no face gets pepe, by design.
 * Any load failure anywhere in the chain also lands on the frog, so the card never shows a
 * broken-image glyph.
 */
export default function Avatar({
  src,
  alt,
  size = 48,
  className = "",
}: {
  /** One URL, or a chain tried in order (e.g. pump.fun's image CDN, then the coin's own IPFS link). */
  src: string | null | Array<string | null | undefined>;
  alt: string;
  size?: number;
  className?: string;
}) {
  const chain = (Array.isArray(src) ? src : [src]).filter((x): x is string => !!x).map((x) => imageUrl(x)!);
  const [step, setStep] = useState(0);
  const url = step < chain.length ? chain[step] : "/pepe.jpg";
  const next = () => setStep((n) => (n < chain.length ? n + 1 : n));
  const ref = useRef<HTMLImageElement>(null);
  // An image that failed before hydration fired its error event before onError existed: catch it here.
  useEffect(() => {
    const img = ref.current;
    if (img && img.complete && img.naturalWidth === 0 && step < chain.length) next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, chain.length]);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={url}
      alt={alt}
      width={size}
      height={size}
      onError={next}
      className={`shrink-0 border-2 border-foreground object-cover ${className}`}
      style={{ width: size, height: size, imageRendering: "auto" }}
    />
  );
}
