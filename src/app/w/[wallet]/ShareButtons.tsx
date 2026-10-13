"use client";

import { toCanvas } from "html-to-image";
import { useEffect, useRef, useState } from "react";

/**
 * Sharing IS the distribution mechanic, so the button hands over the card itself: a picture of the card's
 * top half (who, grade, the three numbers), captured from the page so it looks exactly like the card.
 *
 *   phone   → native share sheet with the image attached (Web Share API with files)
 *   desktop → the image goes on the clipboard and X opens with the text; paste and post. X's intent URL
 *             can't carry an image, so this is the shortest honest path. No clipboard → it downloads.
 *
 * The capture region is #<target>; everything after [data-share-end] and any [data-share-skip] is left out.
 */
export default function ShareButtons({ text, wallet, target }: { text: string; wallet: string; target?: string }) {
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const shot = useRef<Promise<Blob | null> | null>(null);

  const url = () => (typeof window === "undefined" ? "" : `${window.location.origin}/w/${wallet}`);
  const xUrl = () => `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`;

  function capture(): Promise<Blob | null> {
    const root = target ? document.getElementById(target) : null;
    if (!root) return Promise.resolve(null);
    // Everything after the end marker, at every level up to the region root, stays out of the picture.
    const skip = new Set<Node>();
    const end = root.querySelector("[data-share-end]");
    for (let el: Element | null = end; el && el !== root; el = el.parentElement) {
      for (let sib = el.nextElementSibling; sib; sib = sib.nextElementSibling) skip.add(sib);
    }
    // html-to-image copies computed heights, so the card frame keeps its full height even with the rest
    // filtered out: render, then crop at the end marker and lay a paper margin under it.
    const PAD = 20;
    const RATIO = 2;
    const top = root.getBoundingClientRect().top;
    let cut = end ? end.getBoundingClientRect().bottom - top : root.offsetHeight;
    // Skipped blocks above the cut (the live "checking…" line) vanish from the picture: take their height out.
    const endTop = end?.getBoundingClientRect().top ?? Infinity;
    for (const el of root.querySelectorAll("[data-share-skip]")) {
      const r = el.getBoundingClientRect();
      // Only blocks stacked in normal flow shift what's below them; a skipped item inside a flex row doesn't.
      const parent = el.parentElement ? getComputedStyle(el.parentElement).display : "";
      if (r.bottom <= endTop && !/flex|grid/.test(parent)) cut -= r.height;
    }
    const bg = getComputedStyle(document.body).backgroundColor;
    return document.fonts.ready
      .then(() =>
        toCanvas(root, {
          pixelRatio: RATIO,
          backgroundColor: bg,
          width: root.offsetWidth + PAD * 2,
          style: { padding: `${PAD}px` },
          filter: (n) => !skip.has(n) && !(n instanceof Element && n.hasAttribute("data-share-skip")),
          imagePlaceholder: "/pepe.jpg",
        }),
      )
      .then(
        (full) =>
          new Promise<Blob | null>((resolve) => {
            const out = document.createElement("canvas");
            out.width = full.width;
            out.height = Math.ceil((PAD + cut + PAD) * RATIO);
            const ctx = out.getContext("2d")!;
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, out.width, out.height);
            ctx.drawImage(full, 0, 0, full.width, (PAD + cut) * RATIO, 0, 0, full.width, (PAD + cut) * RATIO);
            out.toBlob(resolve, "image/png");
          }),
      )
      .catch(() => null);
  }

  // Capture once the page settles, so the click itself is instant (clipboard + popup keep the user gesture).
  useEffect(() => {
    const t = setTimeout(() => {
      shot.current = capture();
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet, text]);

  function download(blob: Blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `karma-${wallet.slice(0, 6)}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  async function share() {
    setBusy(true);
    setNote(null);
    const pending = shot.current ?? (shot.current = capture());
    try {
      // Phone: the native sheet takes the image straight into X (or anywhere).
      const blob0 = await Promise.race([pending, new Promise<null>((r) => setTimeout(() => r(null), 50))]);
      if (blob0) {
        const file = new File([blob0], "karma-card.png", { type: "image/png" });
        if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
          await navigator.share({ files: [file], text: `${text} ${url()}` });
          return;
        }
      }
      // Desktop: card on the clipboard first (a promised blob keeps Safari's gesture), then open X.
      let onClipboard = false;
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": pending.then((b) => b ?? Promise.reject(new Error("no card"))) }),
        ]);
        onClipboard = true;
      } catch {
        const blob = await pending;
        if (blob) download(blob);
      }
      // No "noopener" feature here: it makes window.open return null, which reads as a blocked popup.
      const win = window.open(xUrl(), "_blank");
      if (win) win.opener = null;
      setNote(
        onClipboard
          ? "Card copied. Paste it into the post (⌘V / Ctrl+V)."
          : "Card saved to your downloads. Attach it to the post.",
      );
      if (!win) window.location.href = xUrl();
    } catch {
      window.open(xUrl(), "_blank", "noopener,noreferrer");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        <button
          onClick={share}
          disabled={busy}
          className="flex-1 rounded-lg bg-white px-4 py-2.5 text-center text-sm font-semibold text-black transition-colors hover:bg-zinc-200 disabled:opacity-60"
        >
          {busy ? "Making the card…" : "Share the card on X"}
        </button>
        <button
          onClick={async () => {
            const blob = await (shot.current ?? (shot.current = capture()));
            if (blob) download(blob);
          }}
          className="rounded-lg border border-white/15 px-3 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:border-white/30 hover:text-white"
        >
          Save card
        </button>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url());
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            } catch {}
          }}
          className="rounded-lg border border-white/15 px-3 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:border-white/30 hover:text-white"
        >
          {copied ? "Copied ✓" : "Copy link"}
        </button>
      </div>
      {note ? <p className="mt-2 text-center text-xs text-amber-300/90">{note}</p> : null}
    </div>
  );
}
