import type { ReactNode } from "react";
import type { CardView } from "@/lib/karma/cards/model";
import { ACCENT, CARD, TONE_FILL, labelInk } from "@/lib/karma/cards/palette";
import { clamp01, ellipsize, monoFontSize, monoLines, phraseLines, wrapText } from "@/lib/karma/cards/layout";
import { imageUrl } from "@/lib/karma/image-url";

/**
 * OG bitmap for a v2 card. Satori needs display:flex on every box and an explicit width
 * to wrap text. Hero size uses the monospace advance (0.62em), same math as the SVG.
 */

function Line({ children, size, color, weight }: { children: ReactNode; size: number; color: string; weight?: number }) {
  return (
    <div style={{ display: "flex", fontSize: size, color, fontWeight: weight, lineHeight: 1.25 }}>{children}</div>
  );
}

function BarRow({ bar, accent }: { bar: CardView["bars"][number]; accent: string }) {
  const fill = clamp01(bar.fill);
  const tick = bar.tick == null ? null : clamp01(bar.tick);
  return (
    <div style={{ display: "flex", flexDirection: "column", marginTop: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 16, color: CARD.ink }}>
        <div style={{ display: "flex" }}>{bar.label}</div>
        <div style={{ display: "flex" }}>{bar.countLabel}</div>
      </div>
      <div style={{ display: "flex", marginTop: 6, height: 10, background: CARD.track, position: "relative" }}>
        <div style={{ display: "flex", width: `${fill * 100}%`, height: 10, background: accent }} />
        {tick != null ? (
          <div
            style={{
              display: "flex",
              position: "absolute",
              left: `${tick * 100}%`,
              top: -3,
              width: 1,
              height: 16,
              background: CARD.tick,
            }}
          />
        ) : null}
      </div>
      {tick != null && bar.tickLabel ? (
        tick < 0.5 ? (
          <div style={{ display: "flex", marginTop: 4, width: "100%" }}>
            <div style={{ display: "flex", width: `${tick * 100}%` }} />
            <div style={{ display: "flex", paddingLeft: 4, fontSize: 13, color: CARD.dim }}>{bar.tickLabel}</div>
          </div>
        ) : (
          <div style={{ display: "flex", marginTop: 4, width: `${tick * 100}%`, justifyContent: "flex-end", paddingRight: 4, fontSize: 13, color: CARD.dim }}>
            {bar.tickLabel}
          </div>
        )
      ) : null}
      {bar.note ? (
        <div style={{ display: "flex", marginTop: 3, fontSize: 13, color: CARD.muted }}>{bar.note}</div>
      ) : null}
    </div>
  );
}

export function cardImage(card: CardView, opts?: { avatar?: string }) {
  const accent = ACCENT[card.accent];
  const wide = card.cells.some((c) => c.label);
  const lines = monoLines(card.hero, 220, 18, 72);
  const phrase = card.phrase.trim() ? phraseLines(card.phrase) : [];
  const scoreLines = card.score ? wrapText(card.score, 28) : [];
  const heroSize = monoFontSize(Math.max(...lines.map((l) => l.length)), 220, 18, 72);
  const phraseSize = monoFontSize(Math.max(...phrase.map((l) => l.length), 1), 220, 13, 18);
  const cells = card.cells.slice(0, wide ? 8 : 40);

  return (
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        background: CARD.ground,
        color: CARD.ink,
        fontFamily: "monospace",
        padding: 24,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: 280,
          height: "100%",
          border: `4px solid ${accent}`,
          background: CARD.well,
          padding: 18,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", color: accent, fontSize: 14, letterSpacing: 1 }}>
          <div style={{ display: "flex" }}>{card.tier}</div>
        </div>
        <div style={{ display: "flex", color: CARD.dim, fontSize: 12, marginTop: 6 }}>{card.kicker}</div>
        {opts?.avatar ? (
          <img src={imageUrl(opts.avatar) ?? opts.avatar} width={64} height={64} alt="" style={{ marginTop: 16, objectFit: "cover", border: `2px solid ${accent}` }} />
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", marginTop: opts?.avatar ? 12 : 36 }}>
          {lines.map((line, i) => (
            <div key={`${i}-${line}`} style={{ display: "flex", color: accent, fontSize: heroSize, fontWeight: 700, lineHeight: 1.15 }}>
              {line}
            </div>
          ))}
        </div>
        {phrase.length ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 12 }}>
            {phrase.map((line) => (
              <div key={line} style={{ display: "flex", color: accent, fontSize: phraseSize, lineHeight: 1.2 }}>
                {line}
              </div>
            ))}
          </div>
        ) : null}
        {scoreLines.length ? (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 10 }}>
            {scoreLines.map((line, i) => (
              <div key={`${i}-${line}`} style={{ display: "flex", fontSize: 15, lineHeight: 1.35, color: CARD.ink }}>
                {line}
              </div>
            ))}
          </div>
        ) : null}
        <div style={{ display: "flex", marginTop: "auto", color: CARD.dim, fontSize: 12, letterSpacing: 1 }}>RECEIPTS, NOT VIBES</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", width: 852, marginLeft: 20 }}>
        <Line size={34} color={CARD.ink} weight={700}>
          {ellipsize(card.name, 32)}
        </Line>
        {card.sub ? (
          <div style={{ display: "flex", marginTop: 8, fontSize: 15, color: CARD.muted, lineHeight: 1.35 }}>{ellipsize(card.sub, 140)}</div>
        ) : null}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 }}>
          <div style={{ display: "flex", fontSize: 12, color: CARD.dim }}>{card.cardLabel}</div>
          <div style={{ display: "flex", fontSize: 12, color: CARD.dim }}>{card.frame}</div>
        </div>

        {card.tapeTitle ? (
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16, fontSize: 13, color: CARD.muted }}>
            <div style={{ display: "flex" }}>{card.tapeTitle}</div>
            {card.tapeNote ? <div style={{ display: "flex", color: CARD.dim }}>{ellipsize(card.tapeNote, 42)}</div> : null}
          </div>
        ) : null}

        {card.emptyTape ? (
          <div style={{ display: "flex", marginTop: 10, fontSize: 16, color: CARD.muted }}>{ellipsize(card.emptyTape, 180)}</div>
        ) : wide ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
            {cells.map((c, i) => {
              const fill = TONE_FILL[c.tone] ?? TONE_FILL.flat;
              return (
                <div key={i} style={{ display: "flex", flexDirection: "column", width: 72 }}>
                  <div
                    style={{
                      display: "flex",
                      width: 72,
                      height: 36,
                      background: fill === "none" ? CARD.ground : fill,
                      border: fill === "none" ? `1px solid ${CARD.dim}` : "none",
                      color: labelInk(fill),
                      fontSize: 13,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {ellipsize(c.label ?? "", 6)}
                  </div>
                  {c.caption ? (
                    <div style={{ display: "flex", marginTop: 4, fontSize: 11, color: CARD.dim, justifyContent: "center" }}>
                      {ellipsize(c.caption, 9)}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 10 }}>
            {cells.map((c, i) => {
              const fill = TONE_FILL[c.tone] ?? TONE_FILL.flat;
              return <div key={i} style={{ display: "flex", width: 14, height: 14, background: fill === "none" ? CARD.ground : fill }} />;
            })}
          </div>
        )}

        {!card.emptyTape && card.legend.length ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 8 }}>
            {card.legend.map((item) => {
              const fill = TONE_FILL[item.tone] ?? TONE_FILL.flat;
              return (
                <div key={item.tone} style={{ display: "flex", alignItems: "center", fontSize: 12, color: CARD.muted }}>
                  <div
                    style={{
                      display: "flex",
                      width: 12,
                      height: 12,
                      marginRight: 6,
                      background: fill === "none" ? CARD.ground : fill,
                      border: fill === "none" ? `1px solid ${CARD.dim}` : "none",
                    }}
                  />
                  {item.label}
                </div>
              );
            })}
          </div>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column" }}>
          {card.bars.slice(0, 3).map((bar) => (
            <BarRow key={bar.label} bar={bar} accent={accent} />
          ))}
        </div>

        {card.lines.slice(0, 2).map((line) => (
          <div key={line} style={{ display: "flex", marginTop: 6, fontSize: 14, color: CARD.muted }}>
            {ellipsize(line, 110)}
          </div>
        ))}

        {card.quote && card.quote !== card.emptyTape ? (
          <div style={{ display: "flex", marginTop: 10, fontSize: 16, color: CARD.body }}>{ellipsize(card.quote, 180)}</div>
        ) : null}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: "auto", paddingTop: 12, fontSize: 12, color: CARD.dim }}>
          <div style={{ display: "flex" }}>KARMA · KARMAWTF.VERCEL.APP</div>
          <div style={{ display: "flex" }}>NOT FINANCIAL ADVICE</div>
          <div style={{ display: "flex" }}>RECEIPTS, NOT VIBES</div>
        </div>
      </div>
    </div>
  );
}
