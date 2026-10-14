"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "../Avatar";
import { GRADE_STYLE, avatarUrlFor, shortWallet } from "@/lib/karma/grade-ui";
import type { Grade } from "@/lib/karma/types";
import type { Trencher } from "./types";

/**
 * The bubble field. A hand-rolled force sim on a 2D canvas: every trader is a circle that is
 * pulled toward a target (a cluster, a ring, or nowhere) and pushed off its neighbours. The
 * canvas sits on the site's inverted card ground so the grade colours can glow. Positions live
 * in refs and survive view/layout switches, so a toggle reads as bubbles moving, not a redraw.
 */

type View = "karma" | "pnl";
type Layout = "magnetic" | "orbit" | "float";

/** Grade colours for a dark ground: the same stamp families as GRADE_STYLE, lit up. */
const GLOW: Record<Grade | "none", string> = {
  S: "#3be38f",
  A: "#5fd98a",
  B: "#b8d94a",
  C: "#f2c230",
  D: "#f2883a",
  F: "#ef4b3c",
  none: "#8b8578",
};
const GRADE_ORDER: Array<Grade | "none"> = ["S", "A", "B", "C", "none", "D", "F"];

/** Filter chips: the behaviour fingerprint keys, in the site's own words (see BoardRow BUCKET). */
const STYLES: Array<{ key: string; label: string }> = [
  { key: "bot/scalper", label: "scalper" },
  { key: "sniper", label: "sniper" },
  { key: "dumper", label: "dumper" },
  { key: "paper-hands", label: "paper hands" },
  { key: "bag-whale", label: "diamond hands" },
  { key: "patient-trader", label: "position trader" },
];
const STYLE_LABEL: Record<string, string> = Object.fromEntries([
  ...STYLES.map((s) => [s.key, s.label]),
  ["mixed", "mixed trader"],
]);
const onFomo = (p: Trencher) => !!p.platform && /fomo/i.test(p.platform);

type Group = 0 | 1 | 2; // clean · coinflip/ungraded · dumps
const groupOf = (g: Grade | null): Group => (g === "S" || g === "A" || g === "B" ? 0 : g === "D" || g === "F" ? 2 : 1);
/** Orbit rings, centre out: S/A, B, C, D, F, then the ungraded on the rim. */
const ringOf = (g: Grade | null): number => (g === "S" || g === "A" ? 0 : g === "B" ? 1 : g === "C" ? 2 : g === "D" ? 3 : g === "F" ? 4 : 5);

const usd = (x: number) => {
  const a = Math.abs(x);
  const s = a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${Math.round(a / 1e3)}k` : `$${Math.round(a)}`;
  return `${x < 0 ? "-" : "+"}${s}`;
};
const compact = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : String(n));
const nameOf = (p: Trencher) => (p.handle ? `@${p.handle}` : shortWallet(p.wallet));

interface Node {
  p: Trencher;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number; // current radius (eases toward rt)
  rt: number;
  tx: number; // target (magnetic/orbit)
  ty: number;
  ring: number;
  theta: number; // orbit slot angle
  match: boolean; // passes the filter chips
  alpha: number; // eases toward match ? 1 : 0.14
  srcs: string[];
  srcIdx: number;
}

type ImgState = { img: HTMLImageElement; ok: boolean; err: boolean };

export default function TrenchesBubbles({ people }: { people: Trencher[] }) {
  const router = useRouter();
  const [view, setView] = useState<View>("karma");
  const [layout, setLayout] = useState<Layout>("magnetic");
  const [styles, setStyles] = useState<Set<string>>(new Set());
  const [fomo, setFomo] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [stageW, setStageW] = useState(0);
  const [hover, setHover] = useState<{ p: Trencher; x: number; y: number; touch: boolean } | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodesRef = useRef<Map<string, Node>>(new Map());
  const listRef = useRef<Node[]>([]);
  const imgs = useRef<Map<string, ImgState>>(new Map());
  const cfg = useRef({ layout: "magnetic" as Layout, view: "karma" as View, zoom: 1, zt: 1, rot: 0, reduced: false, hover: null as string | null, bands: [0.2, 0.5, 0.8] as number[], bandSize: [0.33, 0.33, 0.33] as number[], vertical: false, rings: [] as Array<{ R: number; ring: number }>, ex: 1 });
  const kick = useRef<() => void>(() => {});
  const lastPointer = useRef<string>("mouse");

  const mobile = stageW > 0 && stageW < 640;
  const cap = showAll ? Infinity : mobile ? 60 : 150;

  // Size is PnL in both views (the page is about the boards' top earners; most have no linked X to size by reach).
  // The Karma view shows the grade inside, the PnL view the dollars.
  const metric = useMemo(
    () => (p: Trencher) => Math.max(0, p.pnl_usd),
    [view],
  );
  const ranked = useMemo(
    () => [...people].sort((a, b) => metric(b) - metric(a) || b.pnl_usd - a.pnl_usd),
    [people, metric],
  );
  const shown = useMemo(() => ranked.slice(0, cap), [ranked, cap]);
  // Stage height grows with the crowd: a short board gets a short stage, not a dark void.
  const stageH = !stageW
    ? 0
    : stageW < 640
      ? Math.round(Math.min(600, Math.max(420, 340 + shown.length * 4)))
      : Math.round(Math.min(640, Math.max(layout === "orbit" ? 560 : 400, 360 + shown.length * 2.2)));
  const size = useMemo(() => ({ w: stageW, h: stageH }), [stageW, stageH]);
  const matches = (p: Trencher) => (styles.size === 0 || (!!p.style && styles.has(p.style))) && (!fomo || onFomo(p));
  const matchCount = shown.filter(matches).length;
  const fomoCount = people.filter(onFomo).length;
  const styleCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of people) if (p.style) m.set(p.style, (m.get(p.style) ?? 0) + 1);
    return m;
  }, [people]);

  // Measure the stage.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width);
      setStageW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Rebuild targets whenever what's shown, how it's sized or how it's laid out changes.
  useEffect(() => {
    const { w, h } = size;
    if (!w) return;
    const c = cfg.current;
    c.layout = layout;
    c.view = view;
    const map = nodesRef.current;
    const keep = new Set(shown.map((p) => p.wallet));
    for (const k of [...map.keys()]) if (!keep.has(k)) map.delete(k);

    // Radii: area ∝ metric with a floor, scaled so the bubbles cover ~half the stage.
    const mMax = Math.max(1, ...shown.map(metric));
    const raw = shown.map((p) => 0.28 + Math.sqrt(metric(p) / mMax));
    const fill = layout === "orbit" ? 0.42 : mobile ? 0.4 : 0.5;
    const k = Math.sqrt((fill * w * h) / (Math.PI * raw.reduce((a, x) => a + x * x, 0)));
    const rMax = Math.min(w, h) * (mobile ? 0.15 : 0.16);

    const list: Node[] = shown.map((p, i) => {
      let n = map.get(p.wallet);
      if (!n) {
        n = {
          p, x: w / 2 + (Math.random() - 0.5) * w * 0.9, y: h / 2 + (Math.random() - 0.5) * h * 0.9,
          vx: 0, vy: 0, r: 2, rt: 2, tx: w / 2, ty: h / 2, ring: 0, theta: 0, match: true, alpha: 0,
          srcs: [p.avatar_url, avatarUrlFor(p.handle), "/pepe.jpg"].filter((s): s is string => !!s), srcIdx: 0,
        };
        map.set(p.wallet, n);
      }
      n.p = p;
      n.rt = Math.max(mobile ? 9 : 11, Math.min(rMax, k * raw[i]));
      n.match = matches(p);
      n.ring = ringOf(p.grade);
      return n;
    });
    listRef.current = list;

    // Magnetic: three bands, each as wide as the area of its members, graded within the band.
    const area = [0, 0, 0];
    for (const n of list) area[groupOf(n.p.grade)] += n.rt * n.rt;
    const tot = area.reduce((a, x) => a + x, 0) || 1;
    const wsh = area.map((a) => Math.max(0.16, a / tot));
    const ws = wsh.reduce((a, x) => a + x, 0);
    let acc = 0;
    c.bands = wsh.map((x) => {
      const mid = acc + x / ws / 2;
      acc += x / ws;
      return mid;
    });
    // Portrait stages stack the bands top → bottom; landscape runs them left → right.
    c.vertical = h > w * 1.1;
    const span = c.vertical ? h : w;
    c.bandSize = wsh.map((x) => x / ws);
    const bandW = wsh.map((x) => (x / ws) * span);
    for (const n of list) {
      const g = groupOf(n.p.grade);
      const gi = GRADE_ORDER.indexOf(n.p.grade ?? "none");
      const local = g === 0 ? gi - 1 : g === 2 ? gi - 5.5 : gi - 3.5; // S/A/B → -1..1, C/none, D/F
      if (c.vertical) {
        n.ty = c.bands[g] * h + local * bandW[g] * 0.08;
        n.tx = w / 2 + local * w * 0.1;
      } else {
        n.tx = c.bands[g] * w + local * bandW[g] * 0.14;
        n.ty = h / 2;
      }
    }

    // Orbit: the rings split the stage evenly from the centre out (as ellipses stretched to the
    // stage's shape). In this layout a bubble is capped to its ring's lane, and a crowded ring
    // shrinks its members until the chain of them fits round the ring.
    const byRing = new Map<number, Node[]>();
    for (const n of list) byRing.set(n.ring, [...(byRing.get(n.ring) ?? []), n]);
    const present = [...byRing.keys()].sort((x, y) => x - y);
    const ay = h / 2 - 8;
    const ax = w / 2 - 8;
    c.ex = ax / ay;
    const centreSolo = byRing.get(present[0])?.length === 1;
    const lanes = present.length - (centreSolo ? 0.5 : 0);
    const step = ay / Math.max(1, lanes);
    const rings: Array<{ R: number; ring: number }> = [];
    present.forEach((ring, k) => {
      const ms = byRing.get(ring)!.sort((x, y) => GRADE_ORDER.indexOf(x.p.grade ?? "none") - GRADE_ORDER.indexOf(y.p.grade ?? "none") || y.rt - x.rt);
      const R = k === 0 && centreSolo ? 0 : step * (k + (centreSolo ? 0 : 0.5));
      const pad = 3;
      if (layout === "orbit") {
        const cap = step * (k === 0 && centreSolo ? 0.9 : 0.47);
        for (const n of ms) n.rt = Math.min(n.rt, Math.max(8, cap));
        const perim = Math.PI * (R * c.ex + R);
        const chain = ms.reduce((acc, n) => acc + 2 * n.rt + pad, 0);
        if (R > 0 && chain > perim * 0.95) for (const n of ms) n.rt = Math.max(6, n.rt * ((perim * 0.95) / chain));
      }
      const total = ms.reduce((acc, n) => acc + 2 * n.rt + pad, 0);
      let at = 0;
      for (const n of ms) {
        n.theta = ((at + n.rt) / total) * Math.PI * 2;
        at += 2 * n.rt + pad;
      }
      rings.push({ R, ring });
    });
    c.rings = rings;
    c.zt = 1;
    if (layout === "float") for (const n of list) { n.vx += (Math.random() - 0.5) * 2; n.vy += (Math.random() - 0.5) * 2; }

    kick.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, size, layout, view, styles, fomo, metric, mobile]);

  // The loop: physics + paint. Paused while the stage is off-screen.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size.w) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { w, h } = size;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const c = cfg.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    c.reduced = mq.matches;
    const fontPixel = getComputedStyle(document.documentElement).getPropertyValue("--font-silkscreen").trim() || "monospace";

    const img = (url: string): ImgState => {
      let s = imgs.current.get(url);
      if (!s) {
        const im = new Image();
        im.decoding = "async";
        im.referrerPolicy = "no-referrer";
        s = { img: im, ok: false, err: false };
        const st = s;
        im.onload = () => { st.ok = true; kick.current(); };
        im.onerror = () => { st.err = true; kick.current(); };
        im.src = url;
        imgs.current.set(url, s);
      }
      return s;
    };

    const step = () => {
      const list = listRef.current;
      const { layout } = c;
      const cx = w / 2;
      const cy = h / 2;
      if (!c.reduced && layout === "orbit") c.rot += 0.0012;
      for (const n of list) {
        n.r += (n.rt - n.r) * 0.12;
        n.alpha += ((n.match ? 1 : 0.14) - n.alpha) * 0.12;
        if (layout === "magnetic") {
          // the band axis pulls hard (clusters stay apart), the cross axis softly (clusters spread out)
          n.vx += (n.tx - n.x) * (c.vertical ? 0.006 : 0.008);
          n.vy += (n.ty - n.y) * (c.vertical ? 0.012 : 0.01);
        } else if (layout === "orbit") {
          const ring = c.rings.find((r) => r.ring === n.ring);
          const R = ring?.R ?? 0;
          const dir = n.ring % 2 ? -1 : 1;
          const a = n.theta + c.rot * dir;
          // targets are in world space; the zoom maps world → screen around the centre
          n.tx = cx + Math.cos(a) * R * c.ex;
          n.ty = cy + Math.sin(a) * R;
          n.vx += (n.tx - n.x) * 0.03;
          n.vy += (n.ty - n.y) * 0.03;
        } else {
          if (!c.reduced) {
            n.vx += (Math.random() - 0.5) * 0.06;
            n.vy += (Math.random() - 0.5) * 0.06;
          }
          n.vx += (cx - n.x) * 0.00008;
          n.vy += (cy - n.y) * 0.00008;
        }
        const damp = layout === "float" ? 0.985 : 0.82;
        n.vx *= damp;
        n.vy *= damp;
        if (layout === "float") {
          const sp = Math.hypot(n.vx, n.vy);
          const max = c.reduced ? 0 : 0.6;
          if (sp > max && sp > 0) { n.vx *= max / sp; n.vy *= max / sp; }
        }
        n.x += n.vx;
        n.y += n.vy;
      }
      // collisions (orbit is slotted, so only a light touch there)
      const pad = 2;
      const strength = layout === "orbit" ? 0.3 : 0.7;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          for (let j = i + 1; j < list.length; j++) {
            const b = list[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const min = a.r + b.r + pad;
            if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d >= min) continue;
            const push = ((min - d) / d) * strength * 0.5;
            const wa = (b.r * b.r) / (a.r * a.r + b.r * b.r);
            const wb = 1 - wa;
            a.x -= dx * push * wa; a.y -= dy * push * wa;
            b.x += dx * push * wb; b.y += dy * push * wb;
            if (layout === "float") {
              // swap a little momentum so drifting bubbles bounce instead of sticking
              const t = (a.vx * dx + a.vy * dy - b.vx * dx - b.vy * dy) / (d * d);
              if (t > 0) { a.vx -= t * dx; a.vy -= t * dy; b.vx += t * dx; b.vy += t * dy; }
            }
          }
        }
      }
      // walls (screen space; orbit lives inside the zoomed world, so skip it there)
      if (layout !== "orbit")
        for (const n of list) {
          const m = n.r * 1.08 + 5; // room for the glow and the hover swell
          if (n.x < m) { n.x = m; n.vx = Math.abs(n.vx); }
          if (n.x > w - m) { n.x = w - m; n.vx = -Math.abs(n.vx); }
          if (n.y < m) { n.y = m; n.vy = Math.abs(n.vy); }
          if (n.y > h - m) { n.y = h - m; n.vy = -Math.abs(n.vy); }
        }
      c.zoom += (c.zt - c.zoom) * 0.12;
    };

    const paint = () => {
      const list = listRef.current;
      const z = c.zoom;
      const cx = w / 2;
      const cy = h / 2;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // stage furniture: band captions or ring guides
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (c.layout === "magnetic") {
        const caps = mobile && !c.vertical ? ["CLEAN", "COINFLIP", "DUMPS"] : ["CLEAN · S A B", "COINFLIP · C + UNGRADED", "EXIT LIQUIDITY · D F"];
        const cols = [GLOW.A, GLOW.none, GLOW.F];
        ctx.font = `${mobile ? 9 : 11}px ${fontPixel}`;
        caps.forEach((t, i) => {
          ctx.fillStyle = cols[i];
          ctx.globalAlpha = 0.55;
          if (c.vertical) {
            ctx.textAlign = "left";
            ctx.fillText(t, 10, (c.bands[i] - c.bandSize[i] / 2) * h + 12);
          } else ctx.fillText(t, c.bands[i] * w, 14);
        });
        ctx.textAlign = "center";
        ctx.globalAlpha = 1;
      } else if (c.layout === "orbit") {
        ctx.setLineDash([2, 5]);
        ctx.lineWidth = 1;
        for (const r of c.rings) {
          if (r.R <= 0) continue;
          ctx.strokeStyle = "rgba(239,236,225,0.12)";
          ctx.beginPath();
          ctx.ellipse(cx, cy, r.R * c.ex * z, r.R * z, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        // ring names, on the top of each ring
        const RING_NAME = ["S · A", "B", "C", "D", "F", "UNGRADED"];
        const RING_COL = [GLOW.A, GLOW.B, GLOW.C, GLOW.D, GLOW.F, GLOW.none];
        ctx.font = `9px ${fontPixel}`;
        for (const r of c.rings) {
          if (r.R <= 0 && r.ring !== 0) continue;
          ctx.globalAlpha = 0.6;
          ctx.fillStyle = RING_COL[r.ring];
          ctx.fillText(RING_NAME[r.ring], cx, r.R > 0 ? cy - r.R * z : cy + 30);
        }
        ctx.globalAlpha = 1;
      }

      // bubbles, small first so the big ones sit on top
      const order = [...list].sort((a, b) => a.r - b.r || (a.p.wallet === c.hover ? 1 : 0));
      for (const n of order) {
        const hov = n.p.wallet === c.hover;
        const x = cx + (n.x - cx) * z;
        const y = cy + (n.y - cy) * z;
        const R = Math.max(2, n.r * z * (hov ? 1.08 : 1));
        const col = GLOW[n.p.grade ?? "none"];
        ctx.globalAlpha = n.alpha;

        // glow
        const g = ctx.createRadialGradient(x, y, R * 0.7, x, y, R * 1.45);
        g.addColorStop(0, col + (hov ? "66" : "40"));
        g.addColorStop(1, col + "00");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, R * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // body
        const b = ctx.createRadialGradient(x, y - R * 0.3, R * 0.1, x, y, R);
        b.addColorStop(0, col + "14");
        b.addColorStop(1, col + "4d");
        ctx.fillStyle = "#16150f";
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b;
        ctx.fill();
        ctx.lineWidth = hov ? 2.5 : 1.5;
        ctx.strokeStyle = hov ? "#efece1" : col;
        ctx.stroke();

        // face
        const big = R >= 26;
        const ar = big ? R * 0.34 : R * 0.78;
        const ay = big ? y - R * 0.32 : y;
        while (n.srcIdx < n.srcs.length - 1 && img(n.srcs[n.srcIdx]).err) n.srcIdx++;
        const s = img(n.srcs[n.srcIdx]);
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, ay, ar, 0, Math.PI * 2);
        ctx.clip();
        if (s.ok) {
          const iw = s.img.naturalWidth || 1;
          const ih = s.img.naturalHeight || 1;
          const sc = Math.max((2 * ar) / iw, (2 * ar) / ih);
          ctx.drawImage(s.img, x - (iw * sc) / 2, ay - (ih * sc) / 2, iw * sc, ih * sc);
        } else {
          ctx.fillStyle = "#2a2823";
          ctx.fillRect(x - ar, ay - ar, ar * 2, ar * 2);
        }
        ctx.restore();
        ctx.lineWidth = 1;
        ctx.strokeStyle = col + "aa";
        ctx.beginPath();
        ctx.arc(x, ay, ar, 0, Math.PI * 2);
        ctx.stroke();

        if (big) {
          const label = n.p.handle ?? shortWallet(n.p.wallet);
          const fs = Math.max(8, Math.min(14, R * 0.2));
          ctx.font = `bold ${fs}px "Courier New", monospace`;
          ctx.fillStyle = "#efece1";
          let t = label;
          const maxW = R * 1.7;
          while (t.length > 3 && ctx.measureText(t).width > maxW) t = t.slice(0, -1);
          ctx.fillText(t === label ? t : `${t.slice(0, -1)}…`, x, y + R * 0.14);
          const metricText =
            c.view === "pnl" ? usd(n.p.pnl_usd) : n.p.grade ? `${n.p.grade} ${n.p.karma ?? ""}`.trim() : "—";
          ctx.font = `${Math.max(9, Math.min(20, R * 0.24))}px ${fontPixel}`;
          ctx.fillStyle = col;
          ctx.fillText(metricText, x, y + R * 0.5);
        } else if (R >= 15 && n.p.grade) {
          // grade tag on the rim for mid-size bubbles
          const tr = Math.max(6, R * 0.32);
          const tx = x + R * 0.68;
          const ty = y + R * 0.68;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(tx, ty, tr, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#100f0c";
          ctx.font = `bold ${Math.round(tr * 1.3)}px ${fontPixel}`;
          ctx.fillText(n.p.grade, tx, ty + 0.5);
        }
      }
      ctx.globalAlpha = 1;
    };

    let raf = 0;
    let running = false;
    let visible = true;
    let calm = 0;
    const frame = () => {
      step();
      paint();
      const energy = listRef.current.reduce((a, n) => a + Math.abs(n.vx) + Math.abs(n.vy) + Math.abs(n.rt - n.r) + Math.abs(n.alpha - (n.match ? 1 : 0.14)), 0);
      const moving = !c.reduced && (c.layout === "orbit" || c.layout === "float");
      calm = energy / Math.max(1, listRef.current.length) < 0.02 && Math.abs(c.zt - c.zoom) < 0.001 ? calm + 1 : 0;
      if (visible && (moving || calm < 30)) raf = requestAnimationFrame(frame);
      else running = false;
    };
    // Reduced motion: no animation at all. Settle the sim off-screen and paint the end state once.
    const settle = () => {
      for (let i = 0; i < 360; i++) step();
      c.zoom = c.zt;
      for (const n of listRef.current) { n.r = n.rt; n.alpha = n.match ? 1 : 0.14; }
      paint();
    };
    const start = () => {
      if (c.reduced) return settle();
      calm = 0;
      if (!running && visible) {
        running = true;
        raf = requestAnimationFrame(frame);
      }
    };
    kick.current = start;

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
    });
    io.observe(canvas);
    const onMq = () => { c.reduced = mq.matches; start(); };
    mq.addEventListener("change", onMq);
    start();
    return () => {
      cancelAnimationFrame(raf);
      running = false;
      io.disconnect();
      mq.removeEventListener("change", onMq);
      kick.current = () => {};
    };
  }, [size, mobile]);

  // Pointer → bubble (screen space, topmost = largest under the pointer wins ties by draw order).
  const pick = (clientX: number, clientY: number): Node | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const z = cfg.current.zoom;
    const cx = size.w / 2;
    const cy = size.h / 2;
    let best: Node | null = null;
    for (const n of listRef.current) {
      const x = cx + (n.x - cx) * z;
      const y = cy + (n.y - cy) * z;
      if (Math.hypot(px - x, py - y) <= n.r * z && (!best || n.r > best.r)) best = n;
    }
    return best;
  };
  const setHovered = (n: Node | null, clientX = 0, clientY = 0) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    cfg.current.hover = n?.p.wallet ?? null;
    setHover(n && rect ? { p: n.p, x: clientX - rect.left, y: clientY - rect.top, touch: lastPointer.current !== "mouse" } : null);
    kick.current();
  };

  const toggleStyle = (k: string) =>
    setStyles((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  const tipW = 240;
  const tipLeft = hover ? Math.max(4, Math.min(size.w - tipW - 4, hover.x + 14)) : 0;
  const tipTop = hover ? (hover.y > size.h * 0.55 ? Math.max(4, hover.y - 210) : hover.y + 16) : 0;

  return (
    <section className="mt-6">
      {/* controls */}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Seg
          label="VIEW"
          value={view}
          onChange={setView}
          options={[
            { v: "karma", t: "KARMA" },
            { v: "pnl", t: "PNL" },
          ]}
        />
        <Seg
          label="LAYOUT"
          value={layout}
          onChange={setLayout}
          options={[
            { v: "magnetic", t: "MAGNETIC" },
            { v: "orbit", t: "ORBIT" },
            { v: "float", t: "FLOAT" },
          ]}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="silk mr-1 text-[9px] tracking-[0.1em] text-zinc-500">TRADES LIKE</span>
        {STYLES.map((s) => (
          <Chip key={s.key} on={styles.has(s.key)} onClick={() => toggleStyle(s.key)} n={styleCounts.get(s.key) ?? 0}>
            {s.label}
          </Chip>
        ))}
        <Chip on={fomo} onClick={() => setFomo((f) => !f)} n={fomoCount}>
          on fomo
        </Chip>
        {styles.size || fomo ? (
          <button
            type="button"
            onClick={() => { setStyles(new Set()); setFomo(false); }}
            className="silk ml-1 text-[9px] tracking-[0.1em] text-zinc-500 underline underline-offset-2"
          >
            CLEAR
          </button>
        ) : null}
      </div>

      {/* stage */}
      <div ref={wrapRef} className="relative mt-3">
        <div className="kcard relative overflow-hidden" style={{ height: size.h || 520 }}>
          <canvas
            ref={canvasRef}
            aria-label={`Bubble chart of ${shown.length} traders from pump.fun's PnL boards, coloured by Karma grade`}
            role="img"
            className="block cursor-pointer touch-manipulation"
            style={{ width: size.w || "100%", height: size.h || 520 }}
            onPointerDown={(e) => { lastPointer.current = e.pointerType; }}
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse") return;
              const n = pick(e.clientX, e.clientY);
              if ((n?.p.wallet ?? null) !== cfg.current.hover || n) setHovered(n, e.clientX, e.clientY);
            }}
            onPointerLeave={(e) => { if (e.pointerType === "mouse") setHovered(null); }}
            onClick={(e) => {
              const n = pick(e.clientX, e.clientY);
              if (!n) return setHovered(null);
              // touch: first tap shows the card, a second tap on the same bubble opens it
              if (lastPointer.current !== "mouse" && cfg.current.hover !== n.p.wallet) return setHovered(n, e.clientX, e.clientY);
              router.push(`/w/${n.p.wallet}`);
            }}
          />
        </div>

        {hover ? (
          <div
            className="ink-box pointer-events-none absolute z-10 px-3 py-2.5 text-xs shadow-[4px_4px_0_#100f0c]"
            style={{ left: tipLeft, top: tipTop, width: tipW }}
          >
            <div className="flex items-center gap-2">
              <Avatar src={hover.p.avatar_url ?? avatarUrlFor(hover.p.handle)} alt={nameOf(hover.p)} size={32} className="rounded-full" />
              <div className="min-w-0">
                <div className="truncate font-bold text-foreground">{nameOf(hover.p)}</div>
                <div className="text-zinc-500">
                  {hover.p.followers != null ? `${compact(hover.p.followers)} followers` : "no linked X"}
                </div>
              </div>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              {hover.p.grade ? (
                <>
                  <span className={`silk text-2xl font-bold leading-none ${GRADE_STYLE[hover.p.grade].text}`}>{hover.p.grade}</span>
                  <span className={GRADE_STYLE[hover.p.grade].text}>{GRADE_STYLE[hover.p.grade].title}</span>
                  <span className="ml-auto tnum text-zinc-500">karma {hover.p.karma ?? "–"}</span>
                </>
              ) : (
                <span className="text-zinc-500">not graded yet</span>
              )}
            </div>
            {hover.p.kind ? (
              <div className="text-[11px] text-zinc-500">graded as a {hover.p.kind === "caller" ? "caller, on their calls" : "trader, on their buys"}</div>
            ) : null}
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tnum">
              <dt className="text-zinc-500">pnl</dt>
              <dd className={hover.p.pnl_usd >= 0 ? "text-green-400" : "text-red-400"}>{usd(hover.p.pnl_usd)}</dd>
              {hover.p.style ? (
                <>
                  <dt className="text-zinc-500">trades</dt>
                  <dd>{STYLE_LABEL[hover.p.style] ?? hover.p.style}</dd>
                </>
              ) : null}
              {hover.p.platform ? (
                <>
                  <dt className="text-zinc-500">on</dt>
                  <dd className="truncate">{hover.p.platform}</dd>
                </>
              ) : null}
              {hover.p.boards.length ? (
                <>
                  <dt className="text-zinc-500">boards</dt>
                  <dd className="text-zinc-300">
                    {hover.p.boards.slice(0, 4).map((b) => (
                      <div key={b}>{b.replace("/", " ").replace("#", " #")}</div>
                    ))}
                    {hover.p.boards.length > 4 ? <div className="text-zinc-500">+{hover.p.boards.length - 4} more</div> : null}
                  </dd>
                </>
              ) : null}
            </dl>
            <div className="silk mt-2 text-[9px] tracking-[0.1em] text-red-400">
              {!hover.touch ? "CLICK FOR THE CARD →" : "TAP AGAIN FOR THE CARD →"}
            </div>
          </div>
        ) : null}
      </div>

      {/* legend + cap */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[11px] text-zinc-500">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {(["S", "A", "B", "C", "D", "F"] as Grade[]).map((g) => (
            <span key={g} className="inline-flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full border border-foreground" style={{ background: GLOW[g] }} />
              <b className={GRADE_STYLE[g].text}>{g}</b> {GRADE_STYLE[g].title.toLowerCase()}
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-full border border-foreground" style={{ background: GLOW.none }} />
            ungraded
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>
            size = PnL · {styles.size || fomo ? `${matchCount} of ` : ""}
            {shown.length} shown
          </span>
          {ranked.length > (mobile ? 60 : 150) ? (
            <button type="button" onClick={() => setShowAll((s) => !s)} className="stamp">
              {showAll ? `TOP ${mobile ? 60 : 150}` : `SHOW ALL ${ranked.length}`}
            </button>
          ) : null}
        </div>
      </div>

      {/* the same people as plain links, for keyboards and screen readers */}
      <ul className="sr-only">
        {shown.map((p) => (
          <li key={p.wallet}>
            <a href={`/w/${p.wallet}`}>
              {nameOf(p)}: {p.grade ? `grade ${p.grade}, karma ${p.karma ?? "unknown"}` : "not graded"}, PnL {usd(p.pnl_usd)}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Seg<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: Array<{ v: T; t: string }>;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="silk text-[9px] tracking-[0.1em] text-zinc-500">{label}</span>
      <div className="flex border-2 border-foreground" role="radiogroup" aria-label={label}>
        {options.map((o, i) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            onClick={() => onChange(o.v)}
            className={`silk px-3 py-1.5 text-[10px] tracking-[0.08em] ${i ? "border-l-2 border-foreground" : ""} ${
              value === o.v ? "bg-foreground text-background" : "bg-background text-foreground hover:bg-zinc-900"
            }`}
          >
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}

function Chip({ on, onClick, n, children }: { on: boolean; onClick: () => void; n: number; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      disabled={n === 0 && !on}
      className={`border px-2 py-0.5 text-[11px] disabled:opacity-35 ${
        on ? "border-foreground bg-foreground text-background" : "border-foreground/40 text-zinc-300 hover:border-foreground"
      }`}
    >
      {children} <span className={`tnum ${on ? "opacity-70" : "text-zinc-600"}`}>{n}</span>
    </button>
  );
}
