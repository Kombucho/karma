import type { CardCell, CardView } from "@/lib/karma/cards/model";

/**
 * On-page v2 card. Dark ground, pixel face, burnt-orange or trench-green rule.
 * Jev's Read is not rendered here: it belongs on the coin page, next to the chart.
 */

const ACCENT = { good: "#c6d84a", warn: "#e36a1e" } as const;

const TONE: Record<string, { bg: string; border?: string }> = {
  dump: { bg: "#d94a32" },
  rug: { bg: "#e07a20" },
  win: { bg: "#7dae2f" },
  flat: { bg: "#3a3832" },
  connected: { bg: "#d94a32" },
  insider: { bg: "#e0b03a" },
  caller: { bg: "#7dae2f" },
  bundle: { bg: "#e07a20" },
  none: { bg: "#3a3832" },
  unknown: { bg: "transparent", border: "#5c574c" },
};

function Cell({ cell, wide }: { cell: CardCell; wide: boolean }) {
  const tone = TONE[cell.tone] ?? TONE.flat;
  if (!wide) {
    return <span title={cell.title} className="inline-block h-3.5 w-3.5" style={{ background: tone.bg, boxShadow: tone.border ? `inset 0 0 0 1px ${tone.border}` : undefined }} />;
  }
  return (
    <div title={cell.title} className="w-[4.5rem] text-center">
      <div className="flex h-9 items-center justify-center text-[11px] text-[#efece1]" style={{ background: tone.bg, boxShadow: tone.border ? `inset 0 0 0 1px ${tone.border}` : undefined }}>
        {cell.label}
      </div>
      {cell.caption ? <div className="mt-1 truncate text-[9px] text-[#8a8474]">{cell.caption}</div> : null}
    </div>
  );
}

function Bar({ bar, accent }: { bar: CardView["bars"][number]; accent: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="kscore text-[11px] tracking-wide text-[#efece1]">{bar.label}</span>
        <span className="tnum text-[12px] text-[#efece1]">{bar.countLabel}</span>
      </div>
      <div className="relative mt-1.5 h-2.5 bg-[#2a2823]">
        <div className="h-full" style={{ width: `${Math.round(Math.max(0, Math.min(1, bar.fill)) * 100)}%`, background: accent }} />
        {bar.tick != null ? (
          <div className="absolute top-[-3px] h-[16px] w-[2px] bg-white" style={{ left: `${Math.round(Math.max(0, Math.min(1, bar.tick)) * 100)}%` }} />
        ) : null}
      </div>
      {bar.tickLabel ? <p className="mt-1 text-[10px] text-[#6b675d]">{bar.tickLabel}</p> : null}
      {bar.note ? <p className="mt-0.5 text-[10px] text-[#8a8474]">{bar.note}</p> : null}
    </div>
  );
}

export default function V2Card({ card }: { card: CardView }) {
  const accent = ACCENT[card.accent];
  const wide = card.cells.some((c) => c.label);
  const heroClass = card.hero.length > 16 ? "text-[22px] leading-tight" : card.hero.length > 6 ? "text-[28px] leading-tight" : "text-7xl";
  return (
    <section className="v2card overflow-hidden" style={{ background: "#14120e", color: "#efece1", border: "3px solid #2a2823" }}>
      <div className="flex flex-col lg:flex-row">
        <aside className="m-3 flex min-h-[280px] flex-col lg:w-[230px]" style={{ border: `3px solid ${accent}`, background: "#1c1a16" }}>
          <div className="flex items-start justify-between gap-2 px-3 pt-3">
            <span className="kscore text-[10px] leading-tight" style={{ color: accent }}>
              ◆ {card.tier}
            </span>
            <span className="silk text-right text-[8px] tracking-[0.12em] text-[#6b675d]">{card.kicker}</span>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center px-3 py-6 text-center">
            <p className={`kscore ${heroClass}`} style={{ color: accent }}>
              {card.hero}
            </p>
            <p className="kscore mt-4 text-[12px] leading-snug" style={{ color: accent }}>
              {card.phrase}
            </p>
            {card.score ? <p className="mt-3 text-sm text-[#efece1]">{card.score}</p> : null}
          </div>
          <p className="silk px-3 pb-3 text-center text-[8px] tracking-[0.14em] text-[#6b675d]">RECEIPTS, NOT VIBES</p>
        </aside>

        <div className="min-w-0 flex-1 px-4 py-4 lg:pl-2 lg:pr-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="kscore truncate text-xl text-[#efece1]">{card.name}</h2>
              <p className="mt-1 text-[11px] leading-snug text-[#8a8474]">{card.sub}</p>
            </div>
            <div className="text-right">
              <p className="silk text-[8px] tracking-[0.14em] text-[#6b675d]">{card.cardLabel}</p>
              <p className="silk mt-1 text-[8px] tracking-[0.08em] text-[#8a8474]">{card.frame}</p>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="silk text-[9px] tracking-[0.12em] text-[#8a8474]">{card.tapeTitle}</p>
              {card.tapeNote ? <p className="text-[10px] text-[#6b675d]">{card.tapeNote}</p> : null}
            </div>
            {card.emptyTape ? (
              <p className="mt-2 text-[12px] leading-relaxed text-[#8a8474]">{card.emptyTape}</p>
            ) : (
              <div className={`mt-2 flex flex-wrap ${wide ? "gap-2" : "gap-1"}`}>
                {card.cells.map((c, i) => (
                  <Cell key={i} cell={c} wide={wide} />
                ))}
              </div>
            )}
            {card.legend.length && !card.emptyTape ? (
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                {card.legend.map((item) => (
                  <li key={item.tone} className="flex items-center gap-1.5 text-[10px] text-[#8a8474]">
                    <Cell cell={{ tone: item.tone }} wide={false} />
                    {item.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="mt-4 flex flex-col gap-3">
            {card.bars.map((bar) => (
              <Bar key={bar.label} bar={bar} accent={accent} />
            ))}
          </div>

          {card.lines.length ? (
            <ul className="mt-3 flex flex-col gap-1">
              {card.lines.map((line, i) => (
                <li key={i} className="text-[11px] leading-snug text-[#8a8474]">
                  {line}
                </li>
              ))}
            </ul>
          ) : null}

          {card.quote ? <p className="mt-3 text-[13px] leading-snug text-[#b9b4a4]">“{card.quote}”</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2a2823] px-4 py-2 text-[10px] tracking-[0.08em] text-[#6b675d]">
        <span>KARMA · KARMAWTF.VERCEL.APP</span>
        <span>SIGNALS FROM ON-CHAIN RECEIPTS · NOT FINANCIAL ADVICE</span>
        <span>RECEIPTS, NOT VIBES</span>
      </div>
    </section>
  );
}
