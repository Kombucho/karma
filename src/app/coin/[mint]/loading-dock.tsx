"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/**
 * What the coin page is still reading, in one visible place. Each panel calls useLoading(id, label, active) while it
 * waits; <LoadingDock/> lists everything still in flight, bottom-right, with a spinner and seconds, and goes away when
 * the page is done. Honest about why it's slow: the dev is on a budget.
 */

type Item = { id: string; label: string; since: number };
const items = new Map<string, Item>();
const subs = new Set<() => void>();
let snap: Item[] = [];
const emit = () => {
  snap = [...items.values()].sort((a, b) => a.since - b.since);
  subs.forEach((f) => f());
};

export function useLoading(id: string, label: string, active: boolean) {
  useEffect(() => {
    if (!active) return;
    items.set(id, { id, label, since: Date.now() });
    emit();
    return () => {
      items.delete(id);
      emit();
    };
  }, [id, label, active]);
}

/**
 * Server-rendered waits (a Suspense fallback) can't run client code: React doesn't hydrate a fallback. Mark them in
 * the HTML instead, <div data-karma-loading="label">, and the dock watches the page for them.
 */
function useMarkedInPage(): Item[] {
  const [found, setFound] = useState<Item[]>([]);
  useEffect(() => {
    const seen = new Map<string, number>();
    const read = () => {
      const now = Date.now();
      const labels = [...document.querySelectorAll<HTMLElement>("[data-karma-loading]")].map((el) => el.dataset.karmaLoading!).filter(Boolean);
      for (const l of labels) if (!seen.has(l)) seen.set(l, now);
      for (const l of [...seen.keys()]) if (!labels.includes(l)) seen.delete(l);
      setFound([...seen].map(([label, since]) => ({ id: `dom:${label}`, label, since })));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return found;
}

const SPIN = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export function LoadingDock() {
  const registered = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => snap,
    () => snap,
  );
  const marked = useMarkedInPage();
  const list = [...marked, ...registered];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!list.length) return;
    const t = setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(t);
  }, [list.length]);
  if (!list.length) return null;
  const frame = SPIN[Math.floor(now / 120) % SPIN.length];
  const longest = Math.max(...list.map((x) => (now - x.since) / 1000));
  return (
    <div role="status" aria-live="polite" className="fixed bottom-4 right-4 z-40 w-[min(92vw,340px)] border-2 border-foreground bg-[#100f0c] px-4 py-3 text-[#efece1] shadow-[4px_4px_0_0_rgba(0,0,0,0.35)]">
      <p className="silk text-[10px] tracking-[0.12em] text-[#e0b03a]">{frame} KARMA IS READING</p>
      <ul className="mt-2 space-y-1 text-[12px]">
        {list.map((x) => (
          <li key={x.id} className="flex items-baseline justify-between gap-3">
            <span className="truncate">{x.label}</span>
            <span className="shrink-0 tnum text-[#a39e90]">{Math.max(0, Math.round((now - x.since) / 1000))}s</span>
          </li>
        ))}
      </ul>
      {longest > 8 ? (
        <p className="mt-2 text-[11px] leading-snug text-[#a39e90]">
          the dev is on a budget, so cold reads walk the chain the slow way. a minute is normal on a busy coin; the next look is instant.
        </p>
      ) : null}
    </div>
  );
}
