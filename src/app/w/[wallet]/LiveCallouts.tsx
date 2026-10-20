"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const LOADER_LINES = [
  "PULLING THEIR PUMP.FUN CALLOUTS…",
  "PRICING EVERY CALL 24H OUT…",
  "CHECKING WHO SOLD INTO THEIR OWN FOLLOWERS…",
  "FREE-TIER CHARTS. RECEIPTS LAND AS THEY'RE PRICED.",
  "STILL READING. EVERY CALL GETS ITS OWN RECEIPT.",
  "WHAT YOU SEE HERE GETS KEPT FOR THE NEXT PERSON.",
];

/** A busy caller takes a few rounds; past this many the next visitor finishes the job. */
const MAX_ROUNDS = 8;

interface Round {
  status?: string;
  done?: boolean;
  callouts?: number;
  priced?: number;
  error?: string;
}

/**
 * Scores a wallet's callouts live: with no report (`first`) or a stale one (`refresh`). Each round prices
 * what it can in ~50s and stores it; the server page re-renders after every round, so receipts fill in as
 * they're priced. The result is kept, so the next visitor gets it instantly.
 */
export default function LiveCallouts({ wallet, mode }: { wallet: string; mode: "first" | "refresh" }) {
  const router = useRouter();
  const [state, setState] = useState<"working" | "error" | "busy" | "gated" | "done">("working");
  const [progress, setProgress] = useState<{ priced: number; total: number } | null>(null);
  const [line, setLine] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        let res: Response;
        try {
          res = await fetch(`/api/callouts/${wallet}`, { method: "POST" });
        } catch {
          return setState("error");
        }
        if (res.status === 429) return setState("busy");
        if (res.status === 402) return setState("gated");
        const body = (await res.json().catch(() => ({}))) as Round;
        if (body.status !== "scored" && body.status !== "fresh") return setState("error");
        if (body.callouts) setProgress({ priced: body.priced ?? 0, total: body.callouts });
        router.refresh();
        if (body.done) return setState("done");
      }
      setState("done");
    })();
  }, [wallet, router]);

  useEffect(() => {
    if (state !== "working") return;
    const t = setInterval(() => setLine((l) => Math.min(l + 1, LOADER_LINES.length - 1)), 4000);
    return () => clearInterval(t);
  }, [state]);

  const msg =
    state === "busy"
      ? "Callout reads are busy right now. Reload in a minute."
      : state === "gated"
        ? "Out of free fresh scans for today. Get credits with $KARMA at /credits."
        : state === "error"
          ? "pump.fun didn't answer. Reload to try again."
          : null;
  const counter = progress && progress.priced < progress.total ? `${progress.priced} of ${progress.total} calls priced · ` : "";

  if (state === "done") return null;

  if (mode === "refresh") {
    return (
      <p data-share-skip className="px-6 pt-4 text-center text-xs tracking-wide text-zinc-500">
        {msg ?? `${counter}Checking for new callouts since this was scored…`}
      </p>
    );
  }

  return (
    <div className="px-6 pt-8 pb-2 text-center">
      <p className="text-2xl font-bold text-zinc-300">{msg ? "NOT YET" : "READING CALLOUTS"}</p>
      <p className="mt-2 text-sm text-zinc-500">{msg ?? `${counter}${LOADER_LINES[line]}`}</p>
    </div>
  );
}
