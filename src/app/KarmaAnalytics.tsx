"use client";

import { Analytics } from "@vercel/analytics/next";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Vercel Web Analytics plus Karma's own events (/api/ev → site_events): pageviews kept past Hobby's ~30 days, and the
 * coin scan funnel, which Vercel's Pro-only custom events can't record here.
 *
 * The owner is most of the traffic (64% of pageviews, 18 Oct), so a browser marked as the owner sends nothing to
 * either: open any page with ?me=1 once per browser (?me=0 undoes it).
 */
const ME = "karma-me";
const VID = "karma-vid";

function store(k: string, v?: string | null): string | null {
  try {
    if (v === undefined) return localStorage.getItem(k);
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {}
  return v ?? null;
}

function isMe(): boolean {
  const q = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("me");
  if (q === "1") store(ME, "1");
  if (q === "0") store(ME, null);
  return store(ME) === "1";
}

function vid(): string {
  const have = store(VID);
  if (have) return have;
  const id = Math.random().toString(36).slice(2, 12);
  store(VID, id);
  return id;
}

function send(kind: string, extra: { secs?: number; data?: Record<string, string | number | boolean> } = {}) {
  if (isMe()) return;
  let ref: string | null = null;
  try {
    ref = document.referrer ? new URL(document.referrer).hostname : null;
  } catch {}
  if (ref === window.location.hostname) ref = null;
  const utm = new URLSearchParams(window.location.search).get("utm_source");
  const body = JSON.stringify({ kind, path: window.location.pathname, ref: utm ? `utm:${utm}` : ref, vid: vid(), ...extra });
  try {
    if (!navigator.sendBeacon?.("/api/ev", new Blob([body], { type: "application/json" })))
      fetch("/api/ev", { method: "POST", body, keepalive: true }).catch(() => {});
  } catch {}
}

const SCAN = '[data-karma-loading^="the holder scan"]';
const verdictNow = () => document.querySelector("[data-karma-verdict]")?.getAttribute("data-karma-verdict") ?? "none";

/** The coin page's holder scan: waited for (and how long), finished, given up on, or already cached. */
function useScanFunnel(path: string) {
  useEffect(() => {
    if (!path.startsWith("/coin/") || isMe()) return;
    const t0 = Date.now();
    const secs = () => Math.round((Date.now() - t0) / 1000);
    if (!document.querySelector(SCAN)) {
      // Rendered with the page: a stored scan. Give the stream a beat to put the verdict in.
      const t = setTimeout(() => send("scan_cached", { data: { verdict: verdictNow() } }), 1500);
      return () => clearTimeout(t);
    }
    send("scan_wait");
    let open = true;
    const done = () => {
      if (!open || document.querySelector(SCAN)) return;
      open = false;
      send("scan_done", { secs: secs(), data: { verdict: verdictNow() } });
    };
    const obs = new MutationObserver(done);
    obs.observe(document.body, { childList: true, subtree: true });
    const leave = () => {
      if (!open) return;
      open = false;
      send("scan_abandon", { secs: secs() });
    };
    window.addEventListener("pagehide", leave);
    return () => {
      obs.disconnect();
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [path]);
}

export default function KarmaAnalytics() {
  const path = usePathname();
  useEffect(() => {
    send("view");
  }, [path]);
  useScanFunnel(path);
  return <Analytics beforeSend={(e) => (isMe() ? null : e)} />;
}
