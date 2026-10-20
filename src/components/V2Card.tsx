import type { CardCell, CardView } from "@/lib/karma/cards/model";
import Term from "./Term";
import { ACCENT, CARD, TONE_FILL, labelInk } from "@/lib/karma/cards/palette";
import { clamp01, displayLines, phraseLines, squareFontCqw } from "@/lib/karma/cards/layout";

/**
 * On-page v2 card. Dark ground, pixel face, burnt-orange or trench-green rule.
 * Jev's Read is not rendered here: it belongs on the coin page, next to the chart.
 *
 * The left panel is a fixed column. Hero text is sized from the container so a long
 * verdict stays inside the rule instead of painting over the tape.
 */

const TONE_BORDER: Record<string, string | undefined> = {
  unknown: CARD.dim,
};

function Cell({ cell, wide }: { cell: CardCell; wide: boolean }) {
  const fill = TONE_FILL[cell.tone] ?? TONE_FILL.flat;
  const border = TONE_BORDER[cell.tone];
  const swatch = {
    background: fill === "none" ? "transparent" : fill,
    boxShadow: border ? `inset 0 0 0 1px ${border}` : undefined,
    color: labelInk(fill),
  };
  if (!wide) {
    return <span title={cell.title} className="inline-block h-3.5 w-3.5 shrink-0" style={swatch} />;
  }
  return (
    <div title={cell.title} className="w-[4.5rem] max-w-full shrink-0 text-center">
      <div className="flex h-9 items-center justify-center truncate px-0.5 text-[11px]" style={swatch}>
        {cell.label}
      </div>
      {cell.caption ? <div className="mt-1 truncate text-[9px]" style={{ color: CARD.dim }}>{cell.caption}</div> : null}
    </div>
  );
}

function Bar({ bar, accent }: { bar: CardView["bars"][number]; accent: string }) {
  const fill = clamp01(bar.fill);
  const tick = bar.tick == null ? null : clamp01(bar.tick);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 flex-1 text-[12px] leading-snug tracking-wide" style={{ color: CARD.ink }}>{bar.label}</span>
        <span className="tnum shrink-0 text-[12px]" style={{ color: CARD.ink }}>{bar.countLabel}</span>
      </div>
      <div className="relative mt-2 h-2.5" data-track={bar.label} style={{ background: CARD.track }}>
        <div className="absolute inset-y-0 left-0" data-fill style={{ width: `${fill * 100}%`, background: accent }} />
        {tick != null ? (
          <div
            aria-hidden
            data-tick
            className="absolute z-[1]"
            style={{
              left: `${tick * 100}%`,
              top: -3,
              width: 1,
              height: 16,
              background: CARD.tick,
              transform: "translateX(-0.5px)",
            }}
          />
        ) : null}
      </div>
      {tick != null && bar.tickLabel ? (
        <div className="mt-1.5 flex text-[10px] leading-snug" style={{ color: CARD.dim }}>
          {tick < 0.5 ? (
            <>
              <span aria-hidden className="shrink-0" style={{ width: `${tick * 100}%` }} />
              <span className="min-w-0 pl-1">{bar.tickLabel}</span>
            </>
          ) : (
            <span className="min-w-0 pr-1 text-right" style={{ width: `${tick * 100}%` }}>
              {bar.tickLabel}
            </span>
          )}
        </div>
      ) : null}
      {bar.note ? (
        <p className="mt-1 text-[11px] leading-snug" style={{ color: CARD.muted }}>
          {bar.note}
        </p>
      ) : null}
    </div>
  );
}

function Fitted({
  text,
  color,
  maxPx,
  minPx,
  className = "",
}: {
  text: string;
  color: string;
  maxPx: number;
  minPx: number;
  className?: string;
}) {
  const lines = displayLines(text, 210, maxPx, 18);
  const longest = Math.max(...lines.map((line) => line.length), 1);
  const fontSize = squareFontCqw(longest, maxPx, minPx);
  return (
    <div className={`flex max-w-full flex-col items-center ${className}`}>
      {lines.map((line, i) => (
        <p
          key={`${i}-${line}`}
          className="kscore max-w-full whitespace-nowrap text-center"
          style={{ color, fontSize, lineHeight: 1.35 }}
        >
          {line}
        </p>
      ))}
    </div>
  );
}

export default function V2Card({ card }: { card: CardView }) {
  const accent = ACCENT[card.accent];
  const wide = card.cells.some((c) => c.label);
  const phrase = card.phrase.trim() ? phraseLines(card.phrase) : [];
  const phraseSize = squareFontCqw(Math.max(...phrase.map((line) => line.length), 1), 16, 12);
  return (
    <section
      className="v2card"
      style={{ background: CARD.ground, color: CARD.ink, border: `3px solid ${CARD.rule}` }}
      aria-label={`${card.cardLabel}: ${card.name}`}
    >
      <div className="flex flex-col gap-4 p-3 sm:p-4 lg:flex-row lg:items-stretch lg:gap-5">
        <aside
          className="flex w-full shrink-0 flex-col overflow-hidden lg:w-[240px]"
          style={{ border: `3px solid ${accent}`, background: CARD.well }}
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 pt-3">
            <span className="kscore min-w-0 text-[9px] leading-snug" style={{ color: accent }}>
              ◆ {card.tier}
            </span>
            <span className="silk shrink-0 text-[8px] tracking-[0.12em]" style={{ color: CARD.dim }}>
              {card.kicker}
            </span>
          </div>
          <div
            className="flex w-full min-w-0 flex-1 flex-col items-center justify-center px-3 py-5 text-center"
            style={{ containerType: "inline-size" }}
          >
            {/^[SABCDF]$/.test(card.hero) ? (
              <Term k={card.hero} block className="w-full justify-center">
                <Fitted text={card.hero} color={accent} maxPx={56} minPx={12} />
              </Term>
            ) : (
              <Fitted text={card.hero} color={accent} maxPx={56} minPx={12} />
            )}
            {phrase.length ? (
              <div className="mt-3 flex max-w-full flex-col items-center">
                {phrase.map((line) => (
                  <p
                    key={line}
                    className="kscore max-w-full whitespace-nowrap text-center"
                    style={{ color: accent, fontSize: phraseSize, lineHeight: 1.35 }}
                  >
                    {line}
                  </p>
                ))}
              </div>
            ) : null}
            {card.score ? (
              <p className="mt-3 max-w-full text-center text-[12px] leading-snug" style={{ color: CARD.ink, overflowWrap: "anywhere" }}>
                {card.score}
              </p>
            ) : null}
          </div>
          <p className="silk px-3 pb-3 text-center text-[8px] tracking-[0.14em]" style={{ color: CARD.dim }}>
            RECEIPTS, NOT VIBES
          </p>
        </aside>

        <div className="min-w-0 flex-1 lg:py-1">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="min-w-0 sm:flex-1">
              <h2 className="kscore truncate text-[18px] leading-tight" style={{ color: CARD.ink }} title={card.name}>
                {card.name}
              </h2>
              <p className="mt-2 text-[12px] leading-snug" style={{ color: CARD.muted, overflowWrap: "anywhere" }} title={card.sub}>
                {card.sub}
              </p>
            </div>
            <div className="shrink-0 sm:max-w-[14rem] sm:text-right">
              <p className="silk text-[8px] tracking-[0.14em]" style={{ color: CARD.dim }}>
                {card.cardLabel}
              </p>
              <p className="silk mt-1 text-[8px] leading-snug tracking-[0.06em]" style={{ color: CARD.muted }}>
                {card.frame}
              </p>
            </div>
          </div>

          <div className="mt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="silk text-[9px] tracking-[0.12em]" style={{ color: CARD.muted }}>
                {card.tapeTitle}
              </p>
              {card.tapeNote ? (
                <p className="text-[10px] leading-snug" style={{ color: CARD.dim }}>
                  {card.tapeNote}
                </p>
              ) : null}
            </div>
            {card.emptyTape ? (
              <p className="mt-2 text-[12px] leading-relaxed" style={{ color: CARD.muted, overflowWrap: "anywhere" }}>
                {card.emptyTape}
              </p>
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
                  <li key={item.tone} className="flex items-center gap-1.5 text-[10px]" style={{ color: CARD.muted }}>
                    <Cell cell={{ tone: item.tone }} wide={false} />
                    {item.label}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="mt-4 flex flex-col gap-4">
            {card.bars.map((bar) => (
              <Bar key={bar.label} bar={bar} accent={accent} />
            ))}
          </div>

          {card.lines.length ? (
            <ul className="mt-4 flex flex-col gap-1.5">
              {card.lines.map((line, i) => (
                <li key={i} className="text-[12px] leading-snug" style={{ color: CARD.muted, overflowWrap: "anywhere" }}>
                  {line}
                </li>
              ))}
            </ul>
          ) : null}

          {card.quote && card.quote !== card.emptyTape ? (
            <p className="mt-4 text-[13px] leading-snug" style={{ color: CARD.body, overflowWrap: "anywhere" }}>
              “{card.quote}”
            </p>
          ) : null}
        </div>
      </div>
      <div
        className="flex flex-col items-center gap-1 border-t px-4 py-2.5 text-center text-[10px] leading-snug tracking-[0.06em] sm:flex-row sm:justify-between sm:text-left"
        style={{ borderColor: CARD.rule, color: CARD.dim }}
      >
        <span>KARMA · KARMAWTF.APP</span>
        <span className="max-w-full sm:max-w-[22rem]">SIGNALS FROM ON-CHAIN RECEIPTS · NOT FINANCIAL ADVICE</span>
        <span>RECEIPTS, NOT VIBES</span>
      </div>
    </section>
  );
}
