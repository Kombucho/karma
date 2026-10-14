"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

/**
 * Grade the top holders Karma has never looked at, in the background: their calls or trades (caller / trader
 * grade, Fomo included) and their launches (Dev Karma). A few per visit, one at a time, then the panel redraws
 * with their records. Every visit to a coin grows the memory its holders are judged against.
 */
const PER_VISIT = 5;

export default function ScoreHolders({ wallets }: { wallets: string[] }) {
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<{ done: number; total: number } | null>(null);
  const todo = wallets.slice(0, PER_VISIT);

  useEffect(() => {
    if (started.current || !todo.length) return;
    started.current = true;
    (async () => {
      // Callers first (they share the grading route's per-visitor limit): wait for them, or 90s at most.
      await new Promise<void>((resolve) => {
        // The holder scan streams in after the callers, which may already be done.
        if ((window as unknown as { karmaCallersScored?: boolean }).karmaCallersScored) return resolve();
        const t = setTimeout(resolve, 90_000);
        window.addEventListener("karma:callers-scored", () => { clearTimeout(t); resolve(); }, { once: true });
      });
      setState({ done: 0, total: todo.length });
      for (const [i, w] of todo.entries()) {
        // The grading route allows 8 calls a minute per visitor: space the holders out.
        if (i) await new Promise((r) => setTimeout(r, 9000));
        // A trading record can take two rounds to price; the dev check is one call.
        for (let round = 0; round < 2; round++) {
          const r = await fetch(`/api/callouts/${w}`, { method: "POST" }).then((x) => x.json(), () => null);
          if (!r || r.done || r.status === "fresh" || r.status === "error" || r.status === "gated") break;
        }
        await fetch(`/api/dev/${w}`, { method: "POST" }).catch(() => null);
        setState({ done: i + 1, total: todo.length });
      }
      router.refresh();
    })();
  }, [todo, router]);

  if (!todo.length) return null;
  if (!state) return <p className="mt-2 text-[11px] text-zinc-600">{todo.length} holders Karma hasn&apos;t graded yet: queued after the callers.</p>;
  return (
    <p className="mt-2 text-[11px] text-zinc-500">
      {state.done < state.total
        ? `checking ${state.total} holders Karma hadn't graded yet… ${state.done}/${state.total}`
        : `checked ${state.total} more holders; their records are in.`}
    </p>
  );
}
