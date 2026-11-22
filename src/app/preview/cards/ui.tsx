"use client";

import { useState } from "react";
import TradingCard from "@/components/trading-card/TradingCard";
import type { TradingModel } from "@/lib/karma/cards/trading/types";

/** Renders models the server already built. No engine imports on the client. */
export default function PreviewCards({ models }: { models: TradingModel[] }) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm">Preview fixtures for the trading cards. Not a live read.</p>
        <button type="button" className="rounded-full border px-3 py-1 text-sm" onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}>
          {theme === "dark" ? "Light" : "Dark"}
        </button>
      </div>
      <div className="flex flex-wrap items-start gap-6" data-preview={theme}>
        {models.map((model) => (
          <TradingCard key={`${model.kind}-${model.name}-${model.attack}`} model={model} theme={theme} />
        ))}
      </div>
    </main>
  );
}
