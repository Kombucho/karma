"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TERMS } from "@/lib/karma/terms";

/**
 * A judgement word you can ask about: hover it (mouse) or tap it (phone) and a short definition pops up, with a link to
 * the glossary for the long version. Wraps whatever renders the word, so its styling stays the caller's.
 */
export default function Term({ k, children, className = "", block = false }: { k: string; children: React.ReactNode; className?: string; block?: boolean }) {
  const def = TERMS[k.trim().toUpperCase()] ?? TERMS[k.trim()];
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const ref = useRef<HTMLElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const router = useRouter();
  // Keep the bubble on screen: a word near the right edge (or on a phone) pushes it back left.
  useLayoutEffect(() => {
    if (!open || !tip.current) return;
    const r = tip.current.getBoundingClientRect();
    const over = r.right - (window.innerWidth - 8);
    setShift(over > 0 ? -Math.min(over, r.left - 8 - 0) : 0);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  if (!def) return <>{children}</>;
  // A block child (the caller card's big letter) needs a block wrapper; inline words keep a span.
  const Wrap = block ? "div" : "span";
  return (
    <Wrap
      ref={ref as React.Ref<HTMLDivElement & HTMLSpanElement>}
      className={`relative ${block ? "flex" : "inline-flex"} cursor-help ${className}`}
      // Hover opens it for a real mouse only: a tap also fires enter events, then the click would toggle it shut.
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (e.nativeEvent instanceof PointerEvent && e.nativeEvent.pointerType === "mouse") setOpen(true); else setOpen((o) => !o); }}
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setOpen((o) => !o)}
      data-share-skip-tip
    >
      {children}
      {open ? (
        <span
          ref={tip}
          role="tooltip"
          style={{ transform: shift ? `translateX(${shift}px)` : undefined }}
          className="z-50 block border-2 max-sm:fixed max-sm:inset-x-2 max-sm:bottom-3 max-sm:!transform-none sm:absolute sm:left-0 sm:top-full sm:mt-1.5 sm:w-80 border-foreground bg-background px-3 py-2 text-left font-mono text-[12px] normal-case leading-snug tracking-normal text-zinc-200 shadow-lg"
        >
          {def.says}
          {def.anchor ? (
            // Not a link element: the word often sits inside a link already (a board row), and links can't nest.
            <span
              role="link"
              tabIndex={0}
              className="mt-1 block cursor-pointer text-[11px] text-zinc-500 underline decoration-dotted"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(`/glossary#${def.anchor}`); }}
              onKeyDown={(e) => e.key === "Enter" && router.push(`/glossary#${def.anchor}`)}
            >
              more in the glossary
            </span>
          ) : null}
        </span>
      ) : null}
    </Wrap>
  );
}
