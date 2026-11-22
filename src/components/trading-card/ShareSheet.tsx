"use client";

import { useState } from "react";
import type { ShareSheetModel } from "@/lib/karma/cards/trading/share";

function ShareMark({ src, mark }: { src: string | null; mark: string }) {
  const [ok, setOk] = useState(!!src);
  if (!src || !ok) return <span className="kt-share-mark" aria-hidden>{mark}</span>;
  return <img className="kt-share-logo" src={src} alt="" onError={() => setOk(false)} />; // logo is a remote coin image; next/image cannot take an arbitrary host
}

const FRAME: Record<ShareSheetModel["frame"], string> = {
  danger: "t-danger",
  careful: "t-careful",
  nrf: "t-nrf",
  partial: "t-partial",
  wallet: "t-wallet",
  dev: "t-dev",
};

/**
 * The share view. Trading-card foil and paper, no popovers, no nav, no handles.
 * `footer` overrides the UTC stamp once the browser knows its timezone.
 */
export default function ShareSheet({ model, footer }: { model: ShareSheetModel; footer?: string }) {
  const mark = (model.ticker.replace(/^\$/, "").slice(0, 1) || "K").toUpperCase();
  return (
    <div className="kt-root kt-share" data-theme={model.theme} data-share-root data-share-state={model.settled ? "settled" : "reading"}>
      <article className={`kt-card ${FRAME[model.frame]}`} aria-label={`${model.ticker} ${model.word}`}>
        <div className="kt-face">
          <header className="kt-share-head">
            <ShareMark src={model.logo} mark={mark} />
            <span className="kt-nm">
              <span className="kt-name">{model.ticker}</span>
              {model.name ? <span className="kt-sub">{model.name}</span> : null}
            </span>
            <span className="kt-share-ca">{model.ca}</span>
          </header>

          <section className="kt-share-box">
            <h2 className="kt-attack-name pixel">{model.word}</h2>
            {model.lead ? <p className="kt-flavor">{model.lead}</p> : null}
            {model.flags.length ? (
              <ul className="kt-share-flags">
                {model.flags.map((f) => (
                  <li key={f.text} className={`kt-share-flag ${f.level}`}>{f.mark} {f.text}</li>
                ))}
              </ul>
            ) : null}
            {model.verdictNotes.map((n) => (
              <p key={n} className="kt-share-note">{n}</p>
            ))}
          </section>

          <section>
            <h3 className="kt-share-section">THE LAUNCH</h3>
            {model.launchNote ? <p className="kt-share-line">{model.launchNote}</p> : null}
            {model.launchLines.length ? (
              <ul className="kt-share-flags">
                {model.launchLines.map((line) => (
                  <li key={line} className="kt-share-line">· {line}</li>
                ))}
              </ul>
            ) : null}
            {model.launchChips.length ? (
              <div className="kt-chips">
                {model.launchChips.map((chip) => (
                  <span key={chip} className="kt-chip">{chip}</span>
                ))}
              </div>
            ) : null}
          </section>

          <section>
            <h3 className="kt-share-section">INSIDERS STILL IN</h3>
            {model.insiderNote ? <p className="kt-share-line">{model.insiderNote}</p> : null}
            {model.insiderLines.length ? (
              <ul className="kt-share-flags">
                {model.insiderLines.map((line) => (
                  <li key={line} className="kt-share-line">{line}</li>
                ))}
              </ul>
            ) : null}
          </section>

          <p className="kt-foot">{footer ?? model.footer}</p>
        </div>
      </article>
    </div>
  );
}
