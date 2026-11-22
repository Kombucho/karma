/**
 * Sentences printed on a trading card. Karma's own voice does not accuse, and a card
 * never carries an @handle (handles stay on the full page). Third-party tags keep their
 * attribution and are not rewritten.
 */

const OWN_VOICE: Array<[RegExp, string]> = [
  [/\bgraded larpers\b/gi, "callers we don't trust"],
  [/\bgraded larper\b/gi, "caller we don't trust"],
  [/\bsybil bundles\b/gi, "groups that bought together"],
  [/\bsybil bundle\b/gi, "group that bought together"],
  [/\blaunchpad insiders\b/gi, "wallets that only show up on new coins"],
  [/\bmanufactured\b/gi, "no-history"],
  [/\bbundled\b/gi, "bought together"],
  [/\bbundlers\b/gi, "grouped wallets"],
  [/\bbundler\b/gi, "grouped wallet"],
  [/\bcrews\b/gi, "related wallets"],
  [/\bcrew\b/gi, "related wallets"],
  [/\bcabals\b/gi, "shared-wallet groups"],
  [/\bcabal\b/gi, "shared-wallet"],
  [/\bsybils\b/gi, "shared-funder wallets"],
  [/\bsybil\b/gi, "shared-funder"],
  [/\brecycled\b/gi, "seen again"],
  [/\bruggers\b/gi, "repeat sellers"],
  [/\brugger\b/gi, "repeat seller"],
  [/\bscams\b/gi, "flagged launches"],
  [/\bscam\b/gi, "flagged launch"],
  [/\bclean\b/gi, "no red flags"],
  [/\bsafe\b/gi, "all-clear"],
];

/** Drop @handles, then swap internal names. Leaves an attributed GMGN / KOLScan quote alone. */
export function cardVoice(text: string): string {
  const kept: string[] = [];
  const parked = text.replace(/\b(?:GMGN|KOLScan) labels(?: as|:) [^.;]*/gi, (m) => {
    kept.push(m);
    return `\u0000${kept.length - 1}\u0000`;
  });
  let out = parked.replace(/@\w+/g, "");
  for (const [re, to] of OWN_VOICE) out = out.replace(re, to);
  out = out.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)] ?? "");
  return out.replace(/\s{2,}/g, " ").replace(/\s+([.,;])/g, "$1").trim();
}

export function asSentence(text: string): string {
  const s = cardVoice(text).replace(/\.+$/, "");
  if (!s) return "";
  return `${s[0].toUpperCase()}${s.slice(1)}.`;
}

/** Stable three-digit mark from an address. Not a ranked set number. */
export function serialOf(id: string): string {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `KR ${String((h >>> 0) % 1000).padStart(3, "0")}`;
}

export function readStamp(unixSec: number | null): string {
  if (unixSec == null || !Number.isFinite(unixSec) || unixSec <= 0) return "read time not checked · karmawtf.app";
  const d = new Date(unixSec * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `read at ${hh}:${mm} UTC · karmawtf.app`;
}

/** Hour and minute in the reader's timezone. Share images stay on readStamp, which is UTC. */
export function localReadStamp(unixSec: number | null): string {
  if (unixSec == null || !Number.isFinite(unixSec) || unixSec <= 0) return "read time not checked · karmawtf.app";
  const time = new Date(unixSec * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `read at ${time} · karmawtf.app`;
}

export function localReadWhen(unixSec: number | null): string {
  if (unixSec == null || !Number.isFinite(unixSec) || unixSec <= 0) return "No read time yet.";
  const time = new Date(unixSec * 1000).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `Read at ${time}.`;
}

export function agoLabel(unixSec: number | null, nowMs = Date.now()): string {
  if (unixSec == null || !Number.isFinite(unixSec) || unixSec <= 0) return "time not checked";
  const s = Math.max(0, Math.round(nowMs / 1000 - unixSec));
  if (s < 90) return `${Math.max(1, s)}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

export function usdShort(n: number | null): string | null {
  if (n == null || !Number.isFinite(n)) return null;
  const sign = n < 0 ? "-" : "";
  const v = Math.abs(n);
  if (v >= 1e9) return `${sign}$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${sign}$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}M`;
  if (v >= 1e3) return `${sign}$${(v / 1e3).toFixed(v >= 1e4 ? 1 : 2)}K`;
  return `${sign}$${Math.round(v)}`;
}

export function pct1(n: number): string {
  const shown = Math.round(n * 10) / 10;
  return `${Number.isInteger(shown) ? String(shown) : shown.toFixed(1)}%`;
}

export function shortAddr(id: string): string {
  if (id.length <= 10) return id;
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

/** Largest-remainder split of 100 squares. Shares are percents and may overlap; they are scaled to fit. */
export function splitSquares(shares: { related: number; insider: number; top: number }): Array<"related" | "insider" | "top" | "rest"> {
  const clip = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);
  let related = clip(shares.related);
  let insider = clip(shares.insider);
  let top = clip(shares.top);
  const sum = related + insider + top;
  if (sum > 100 && sum > 0) {
    const k = 100 / sum;
    related *= k;
    insider *= k;
    top *= k;
  }
  const rest = Math.max(0, 100 - (related + insider + top));
  const parts: Array<{ k: "related" | "insider" | "top" | "rest"; v: number }> = [
    { k: "related", v: related },
    { k: "insider", v: insider },
    { k: "top", v: top },
    { k: "rest", v: rest },
  ];
  const floors = parts.map((p) => ({ k: p.k, n: Math.floor(p.v), frac: p.v - Math.floor(p.v) }));
  let left = 100 - floors.reduce((s, p) => s + p.n, 0);
  const byFrac = [...floors].sort((a, b) => b.frac - a.frac || (a.k < b.k ? -1 : 1));
  for (const p of byFrac) {
    if (left <= 0) break;
    p.n += 1;
    left -= 1;
  }
  const count = Object.fromEntries(floors.map((p) => [p.k, p.n])) as Record<string, number>;
  const out: Array<"related" | "insider" | "top" | "rest"> = [];
  for (const k of ["related", "insider", "top", "rest"] as const) {
    for (let i = 0; i < (count[k] ?? 0); i++) out.push(k);
  }
  return out;
}
