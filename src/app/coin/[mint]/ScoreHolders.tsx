"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLoading } from "./loading-dock";

/**
 * Grade the top holders Karma has never looked at: who can hurt you is who holds the supply, so they go before
 * the callers (a famous coin has hundreds of those). Per holder: trading style (scalper, sniper, dumper, paper or
 * diamond hands), caller or trader grade, and Dev Karma. Ten at a time in rank order; after each ten the panel
 * redraws, and if fewer than ten top holders have a record yet, the next ten go. Callers wait for this
 * (CoinIntel listens for HOLDERS_SCORED_EVENT).
 */
const BATCH = 10;
const ENOUGH = 10;
const MAX = 20;
/** The grading routes allow ~8 calls a minute per visitor: space the holders out. */
const GAP_MS = 9000;
export const HOLDERS_SCORED_EVENT = "karma:holders-scored";

const done = () => {
  (window as unknown as { karmaHoldersScored?: boolean }).karmaHoldersScored = true;
  window.dispatchEvent(new Event(HOLDERS_SCORED_EVENT));
};

export default function ScoreHolders({ wallets, withRecord }: { wallets: string[]; withRecord: number }) {
  const router = useRouter();
  const graded = useRef(new Set<string>());
  const busy = useRef(false);
  const [state, setState] = useState<{ done: number; total: number } | null>(null);
  useLoading("grading-holders", state ? `grading top holders ${state.done}/${state.total}` : "grading top holders", !!state && state.done < state.total);

  useEffect(() => {
    if (busy.current) return;
    const todo = wallets.filter((w) => !graded.current.has(w)).slice(0, BATCH);
    // Enough holders have a record, nothing left, or the cap: hand over to the callers.
    if (!todo.length || withRecord >= ENOUGH || graded.current.size >= MAX) {
      done();
      return;
    }
    busy.current = true;
    (async () => {
      await Promise.resolve(); // state updates belong in the async callback, not the effect body
      setState({ done: 0, total: todo.length });
      for (const [i, w] of todo.entries()) {
        if (i) await new Promise((r) => setTimeout(r, GAP_MS));
        graded.current.add(w);
        await fetch(`/api/behavior/${w}`).catch(() => null);
        for (let round = 0; round < 2; round++) {
          const r = await fetch(`/api/callouts/${w}`, { method: "POST" }).then((x) => x.json(), () => null);
          if (!r || r.done || r.status === "fresh" || r.status === "error" || r.status === "gated") break;
        }
        await fetch(`/api/dev/${w}`, { method: "POST" }).catch(() => null);
        setState({ done: i + 1, total: todo.length });
      }
      busy.current = false;
      router.refresh(); // the panel redraws with the new records; this effect runs again for the next ten
    })();
  }, [wallets, withRecord, router]);

  if (!state) return null;
  return (
    <p className="mt-2 text-[11px] text-zinc-500">
      {state.done < state.total
        ? `grading ${state.total} top holders Karma hadn't seen: how they trade, their calls, their launches… ${state.done}/${state.total}`
        : `graded ${state.total} more top holders; their records are in.`}
    </p>
  );
}
