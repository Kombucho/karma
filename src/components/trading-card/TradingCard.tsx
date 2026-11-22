"use client";

import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import Tilt from "react-parallax-tilt";
import { explain } from "@/lib/karma/cards/trading/explain";
import type { TradingModel } from "@/lib/karma/cards/trading/types";
import { localReadStamp, localReadWhen } from "@/lib/karma/cards/trading/voice";

const SOLANA = (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path fill="currentColor" d="m23.876 18.031-3.962 4.14a.9.9 0 0 1-.673.284H.46a.46.46 0 0 1-.422-.27.44.44 0 0 1 .086-.484l3.965-4.14a.9.9 0 0 1 .671-.284h18.78a.46.46 0 0 1 .422.27.44.44 0 0 1-.086.484m-3.962-8.335a.9.9 0 0 0-.673-.285H.46a.46.46 0 0 0-.422.27.44.44 0 0 0 .086.484l3.965 4.14a.9.9 0 0 0 .671.284h18.78a.46.46 0 0 0 .422-.27.44.44 0 0 0-.086-.484zM.46 6.723h18.782a.9.9 0 0 0 .673-.285l3.962-4.14a.44.44 0 0 0 .085-.484.46.46 0 0 0-.422-.27H4.76a.9.9 0 0 0-.671.284L.125 5.97a.44.44 0 0 0-.086.484.46.46 0 0 0 .422.27z" />
  </svg>
);

const FRAME: Record<TradingModel["frame"], string> = {
  danger: "t-danger",
  careful: "t-careful",
  nrf: "t-nrf",
  partial: "t-partial",
  wallet: "t-wallet",
  dev: "t-dev",
};

function ids(kind: TradingModel["kind"]) {
  if (kind === "wallet") {
    return { stage: "wallet.stage", name: "wallet.name", corner: "wallet.pnl", chain: "wallet.chain", art: "wallet.art", emblem: "wallet.emblem", type: "wallet.typeline", pips: "wallet.pips", attack: "wallet.headline", count: "wallet.count", flavor: "wallet.reason", facts: "wallet.facts", sources: "wallet.sources", foot: "wallet.footer", serial: "wallet.serial" };
  }
  if (kind === "dev") {
    return { stage: "dev.stage", name: "dev.name", corner: "dev.grade", chain: "dev.chain", art: "dev.art", emblem: "dev.emblem", type: "dev.typeline", pips: "dev.pips", attack: "dev.headline", count: "dev.drew", flavor: "dev.reason", facts: "dev.facts", sources: "dev.sources", foot: "dev.footer", serial: "dev.serial" };
  }
  if (kind === "compact") {
    return { stage: "compact.name", name: "compact.name", corner: "compact.mcap", chain: "compact.chain", art: "compact.verdict", emblem: "compact.name", type: "compact.footer", pips: "compact.verdict", attack: "compact.verdict", count: "compact.onRecord", flavor: "compact.verdict", facts: "compact.footer", sources: "compact.footer", foot: "compact.footer", serial: "compact.serial" };
  }
  return { stage: "coin.stage", name: "coin.name", corner: "coin.mcap", chain: "coin.chain", art: "coin.art", emblem: "coin.emblem", type: "coin.typeline", pips: "coin.pips", attack: "coin.verdict", count: "coin.onRecord", flavor: "coin.reason", facts: "coin.security", sources: "coin.sources", foot: "coin.footer", serial: "coin.serial" };
}

function Pop({ id, readAt, top, left, onClose }: { id: string; readAt: number | null; top: number; left: number; onClose: () => void }) {
  const entry = explain(id);
  if (!entry || typeof document === "undefined") return null;
  return createPortal(
    <div className="kt-pop" data-share-skip role="dialog" aria-label={entry.title} style={{ top, left }}>
      <h3>{entry.title}</h3>
      <p>{entry.means}</p>
      <p><b>How Karma worked it out.</b> {entry.how}</p>
      <p><b>Where this comes from.</b> {entry.source} {localReadWhen(readAt)}</p>
      <p><b>Keep in mind.</b> {entry.caveats}</p>
      <button type="button" className="kt-hit kt-close" onClick={onClose}>Close</button>
    </div>,
    document.body,
  );
}

export default function TradingCard({ model, theme = "dark" }: { model: TradingModel; theme?: "light" | "dark" }) {
  const id = ids(model.kind);
  const compact = model.kind === "compact";
  const [tilt, setTilt] = useState(true);
  const [open, setOpen] = useState<{ key: string; top: number; left: number } | null>(null);
  const [localFooter, setLocalFooter] = useState<string | null>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setTilt(false);
    setLocalFooter(localReadStamp(model.readAt));
  }, [model.readAt]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const onDown = (e: globalThis.PointerEvent) => {
      const t = e.target;
      if (t instanceof Element && (t.closest(".kt-pop") || t.closest("[data-explain]"))) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  function toggle(key: string, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, window.innerWidth - 308));
    const top = Math.min(r.bottom + 8, window.innerHeight - 80);
    setOpen((cur) => (cur?.key === key ? null : { key, top, left }));
  }

  function shine(e: ReactPointerEvent<HTMLElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
    e.currentTarget.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
    e.currentTarget.style.setProperty("--holo", "1");
  }

  const card = (
    <article
      className={`kt-card ${FRAME[model.frame]} ${compact ? "kt-compact" : ""}`}
      aria-label={`${model.stage} ${model.name}`}
      data-trading-card={model.kind}
      onPointerMove={shine}
      onPointerLeave={(e) => e.currentTarget.style.setProperty("--holo", "0")}
    >
      <div className="kt-face">
        <div className="kt-namebar">
          <span className="kt-nm">
            <button type="button" className="kt-hit kt-stage" data-explain={id.stage} onClick={(e) => toggle(id.stage, e.currentTarget)}>{model.stage}</button>
            <button type="button" className="kt-hit kt-name" data-explain={id.name} onClick={(e) => toggle(id.name, e.currentTarget)}>{model.name}{model.sub ? <span className="kt-sub">{model.sub}</span> : null}</button>
          </span>
          <button type="button" className={`kt-hit kt-hp ${model.cornerTone === "pos" ? "pos" : ""}`} data-explain={id.corner} onClick={(e) => toggle(id.corner, e.currentTarget)}>
            <small>{model.cornerLabel}</small>
            {model.grade ? <span className="kt-grade">{model.grade}</span> : model.cornerValue}
          </button>
          <button type="button" className={`kt-hit kt-energy ${model.chain === "evm" ? "evm" : ""}`} data-explain={id.chain} aria-label={model.chain === "evm" ? "EVM" : "Solana"} onClick={(e) => toggle(id.chain, e.currentTarget)}>
            {model.chain === "evm" ? "E" : SOLANA}
          </button>
        </div>

        {compact ? null : <Art model={model} artId={id.art} emblemId={id.emblem} onToggle={toggle} />}

        {compact || !model.typeLine ? null : (
          <button type="button" className="kt-hit kt-type" data-explain={id.type} onClick={(e) => toggle(id.type, e.currentTarget)}>{model.typeLine}</button>
        )}

        <div className="kt-attack">
          <button type="button" className="kt-hit kt-pips" data-explain={id.pips} aria-label="Frame marks" onClick={(e) => toggle(id.pips, e.currentTarget)}>
            <span className="kt-pips"><i /><i className="b" /></span>
          </button>
          <button type="button" className={`kt-hit kt-attack-name ${model.attackPixel ? "pixel" : ""}`} data-explain={model.kind === "coin" && model.attack === "COORDINATED" ? "coin.coordinated" : id.attack} onClick={(e) => toggle(model.kind === "coin" && model.attack === "COORDINATED" ? "coin.coordinated" : id.attack, e.currentTarget)}>{model.attack}</button>
          <button type="button" className="kt-hit kt-dmg" data-explain={id.count} onClick={(e) => toggle(id.count, e.currentTarget)}>
            {model.count}<small>{model.countLabel}</small>
          </button>
        </div>

        {compact ? null : (
          <button type="button" className="kt-hit kt-flavor" data-explain={id.flavor} onClick={(e) => toggle(id.flavor, e.currentTarget)}>{model.flavor}</button>
        )}

        {compact || !model.stats.length ? null : (
          <div className="kt-stats">
            {model.stats.map((s) => (
              <button type="button" key={s.id} className="kt-hit" data-explain={s.id} onClick={(e) => toggle(s.id, e.currentTarget)}>
                <label>{s.label}</label>
                <b className={s.tone === "dim" ? "kt-dim" : s.tone === "neg" ? "kt-neg" : ""}>{s.value}</b>
              </button>
            ))}
          </div>
        )}

        {compact || !model.facts ? null : (
          <button type="button" className="kt-hit kt-facts" data-explain={id.facts} onClick={(e) => toggle(id.facts, e.currentTarget)}>
            <span className="k">{model.factsLabel}</span>
            <span className={model.factsDim ? "kt-dim" : ""}>{model.facts}</span>
          </button>
        )}

        {compact || !model.sources ? null : (
          <button type="button" className="kt-hit kt-src" data-explain={id.sources} onClick={(e) => toggle(id.sources, e.currentTarget)}>{model.sources}</button>
        )}

        {!model.chips.length ? null : (
          <div className="kt-chips">
            {model.chips.map((c) => (
              <button type="button" key={`${c.id}-${c.text}`} className={`kt-hit kt-chip ${c.kind === "related" ? "rel" : ""} ${c.quote ? "quote" : ""}`} data-explain={c.id} onClick={(e) => toggle(c.id, e.currentTarget)}>{c.text}</button>
            ))}
          </div>
        )}

        <div className="kt-foot">
          <button type="button" className="kt-hit" data-explain={id.foot} onClick={(e) => toggle(id.foot, e.currentTarget)}>{localFooter ?? "karmawtf.app"}</button>
          <button type="button" className="kt-hit kt-set" data-explain={id.serial} onClick={(e) => toggle(id.serial, e.currentTarget)}>{model.serial}</button>
        </div>
      </div>
    </article>
  );

  return (
    <div className={`kt-root ${compact ? "kt-compact" : ""}`} data-theme={theme}>
      {compact || !tilt ? card : (
        <Tilt className="kt-tilt" tiltMaxAngleX={4} tiltMaxAngleY={6} perspective={900} scale={1.01} transitionSpeed={400} glareEnable={false} gyroscope={false}>
          {card}
        </Tilt>
      )}
      {open ? <Pop id={open.key} readAt={model.readAt} top={open.top} left={open.left} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

function Art({ model, artId, emblemId, onToggle }: { model: TradingModel; artId: string; emblemId: string; onToggle: (id: string, el: HTMLElement) => void }) {
  const letter = (model.name.replace("$", "")[0] || "?").toUpperCase();
  return (
    <div className="kt-art">
      {model.art.kind === "grid" ? (
        <div className="kt-artgrid">
          <div className="kt-legend">
            {model.art.legend.map((row) => (
              <button type="button" key={row.id} className="kt-hit" data-explain={row.id} onClick={(e) => onToggle(row.id, e.currentTarget)}>
                <i className={`kt-sw c-${row.tone === "related" ? "rel" : row.tone === "insider" ? "ins" : row.tone === "top" ? "top" : "rest"}`} />
                {row.label}
              </button>
            ))}
          </div>
          <div className="kt-squares" aria-hidden={false}>
            {model.art.squares.map((tone, i) => {
              const row = model.art.kind === "grid" ? model.art.legend.find((l) => l.tone === tone) : undefined;
              const explainId = row?.id ?? artId;
              const first = model.art.kind === "grid" && model.art.squares.indexOf(tone) === i;
              return (
                <button
                  type="button"
                  key={`${tone}-${i}`}
                  className={`kt-hit kt-sq c-${tone === "related" ? "rel" : tone === "insider" ? "ins" : tone === "top" ? "top" : "rest"}`}
                  data-explain={explainId}
                  tabIndex={first ? 0 : -1}
                  aria-label={row?.label ?? tone}
                  onClick={(e) => onToggle(explainId, e.currentTarget)}
                />
              );
            })}
          </div>
          <button type="button" className="kt-hit kt-cap" data-explain={artId} onClick={(e) => onToggle(artId, e.currentTarget)}>1 square = 1% of supply</button>
        </div>
      ) : null}
      {model.art.kind === "state" ? (
        <button type="button" className="kt-hit kt-state" data-explain={artId} onClick={(e) => onToggle(artId, e.currentTarget)}>{model.art.text}</button>
      ) : null}
      {model.art.kind === "line" ? <LineArt empty={model.art.empty} artId={artId} onToggle={onToggle} /> : null}
      {model.art.kind === "bars" ? <Bars art={model.art} onToggle={onToggle} /> : null}
      <button type="button" className="kt-hit kt-emblem" data-explain={emblemId} aria-label="Card mark" onClick={(e) => onToggle(emblemId, e.currentTarget)}>
        {model.kind === "coin" ? letter : model.kind === "dev" ? "↑" : "▢"}
      </button>
      <div className="kt-torn" aria-hidden />
    </div>
  );
}

function LineArt({ empty, artId, onToggle }: { empty: string; artId: string; onToggle: (id: string, el: HTMLElement) => void }) {
  return (
    <button type="button" className="kt-hit kt-state" data-explain={artId} onClick={(e) => onToggle(artId, e.currentTarget)}>{empty}</button>
  );
}

function Bars({ art, onToggle }: { art: Extract<TradingModel["art"], { kind: "bars" }>; onToggle: (id: string, el: HTMLElement) => void }) {
  if (!art.bars.length) {
    return <button type="button" className="kt-hit kt-state" data-explain="dev.art" onClick={(e) => onToggle("dev.art", e.currentTarget)}>{art.empty}</button>;
  }
  return (
    <div className="kt-barbox">
      <button type="button" className="kt-hit kt-threshold" data-explain="dev.threshold" onClick={(e) => onToggle("dev.threshold", e.currentTarget)}>{art.thresholdLabel}</button>
      <div className="kt-barrow">
        {art.bars.map((b, i) => (
          <button
            type="button"
            key={`${b.label}-${i}`}
            className="kt-hit kt-bar"
            data-explain="dev.art"
            style={{ height: `${Math.round((b.h ?? 0.08) * 100)}%`, opacity: b.ran == null ? 0.28 : b.ran ? 0.9 : 0.3 }}
            aria-label={`${b.label}, ${b.ran == null ? "not settled" : b.ran ? "drew buyers" : "did not draw buyers"}`}
            onClick={(e) => onToggle("dev.art", e.currentTarget)}
          />
        ))}
      </div>
      <span className="kt-barends"><span>{art.left}</span><span>{art.right}</span></span>
    </div>
  );
}
