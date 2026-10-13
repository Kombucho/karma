"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const LOADER_LINES = [
  "PULLING THEIR PUMP.FUN CALLOUTS…",
  "PRICING EVERY CALL 24H OUT…",
  "CHECKING WHO SOLD INTO THEIR OWN FOLLOWERS…",
  "FREE-TIER CHARTS. ABOUT A MINUTE PER 30 CALLS.",
  "STILL READING. EVERY CALL GETS ITS OWN RECEIPT.",
  "ALMOST. WHAT YOU SEE HERE GETS KEPT FOR THE NEXT PERSON.",
];

/**
 * Kicks off the live callout score for a wallet with no report (`first`) or a stale one (`refresh`), then
 * re-renders the server page with the stored result. Scoring runs server-side and is kept, so the next
 * visitor gets it instantly.
 */
export default function LiveCallouts({ wallet, mode }: { wallet: string; mode: "first" | "refresh" }) {
  const router = useRouter();
  const [state, setState] = useState<"working" | "error" | "busy">("working");
  const [line, setLine] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetch(`/api/callouts/${wallet}`, { method: "POST" })
      .then(async (res) => {
        if (res.status === 429) return setState("busy");
        const body = (await res.json().catch(() => ({}))) as { status?: string };
        if (body.status === "scored" || body.status === "fresh") router.refresh();
        else setState("error");
      })
      .catch(() => setState("error"));
  }, [wallet, router]);

  useEffect(() => {
    if (state !== "working") return;
    const t = setInterval(() => setLine((l) => Math.min(l + 1, LOADER_LINES.length - 1)), 4000);
    return () => clearInterval(t);
  }, [state]);

  const msg =
    state === "busy"
      ? "Callout reads are busy right now. Reload in a minute."
      : state === "error"
        ? "pump.fun didn't answer. Reload to try again."
        : null;

  if (mode === "refresh") {
    return (
      <p className="px-6 pt-4 text-center text-xs tracking-wide text-zinc-500">
        {msg ?? "Checking for new callouts since this was scored…"}
      </p>
    );
  }

  return (
    <div className="px-6 pt-8 pb-2 text-center">
      <p className="text-2xl font-bold text-zinc-300">{msg ? "NOT YET" : "READING CALLOUTS"}</p>
      <p className="mt-2 text-sm text-zinc-500">{msg ?? LOADER_LINES[line]}</p>
    </div>
  );
}
