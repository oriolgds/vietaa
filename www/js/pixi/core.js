/* ============================================================
   PIXI CORE — application bootstrap, theme tokens, draw helpers
   ============================================================ */
import {
  Application,
  Container,
  Graphics,
  Text,
  TextStyle,
  FillGradient,
} from "pixi.js";

export const FONT_SANS = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
export const FONT_SERIF = '"STIX Two Text", "Times New Roman", Georgia, serif';
export const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export const EASE_OUT = (t) => 1 - Math.pow(1 - t, 3);
export const EASE_SPRING = (t) => 1 - Math.pow(1 - t, 4) * Math.cos(t * 9);
export const clamp01 = (v) => Math.min(1, Math.max(0, v));

/* ------------------------------------------------------------
   Theme tokens — read live CSS custom properties so the canvas
   always matches the active light/dark theme.
   ------------------------------------------------------------ */
const TOKEN_NAMES = [
  "bg", "bg-elevated", "ink", "ink-secondary", "ink-tertiary", "ink-faint",
  "glass-bg", "glass-bg-strong", "glass-bg-subtle", "glass-bg-hover", "glass-bg-active",
  "glass-border", "glass-border-strong", "glass-specular", "glass-shadow", "glass-shadow-sm",
  "pill-active-bg", "pill-active-border", "pill-active-shadow",
  "accent", "accent-strong", "accent-ink", "accent-soft", "accent-glow",
  "success", "success-soft", "success-border",
  "danger", "danger-soft", "danger-border",
  "amber", "amber-soft",
  "spotlight", "backdrop",
  "graph-axis", "graph-grid", "graph-preview",
];

let tokensCache = null;
let tokensKey = "";

export function getTokens() {
  const cs = getComputedStyle(document.documentElement);
  const key = document.documentElement.getAttribute("data-theme") || "";
  if (tokensCache && tokensKey === key) return tokensCache;
  tokensKey = key;
  const t = {};
  for (const name of TOKEN_NAMES) {
    t[name] = cs.getPropertyValue(`--${name}`).trim() || "#888";
  }
  // numeric helpers
  t.fontSans = FONT_SANS;
  t.fontSerif = FONT_SERIF;
  t.fontMono = FONT_MONO;
  t.reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  t.coarsePointer =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(pointer: coarse)").matches;
  t.finePointer =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  tokensCache = t;
  return t;
}

export function invalidateTokens() {
  tokensCache = null;
}

/* ------------------------------------------------------------
   Tiny tween engine driven by the shared ticker.
   ------------------------------------------------------------ */
const tweens = new Set();
export function tween({ duration = 300, delay = 0, ease = EASE_OUT, onUpdate, onComplete }) {
  const tw = {
    t: -delay,
    duration,
    ease,
    onUpdate,
    onComplete,
    dead: false,
  };
  tweens.add(tw);
  return tw;
}
export function killTween(tw) {
  if (tw) tw.dead = true;
}
export function tickTweens(dtMs) {
  for (const tw of tweens) {
    if (tw.dead) {
      tweens.delete(tw);
      continue;
    }
    tw.t += dtMs;
    if (tw.t < 0) continue;
    const p = clamp01(tw.t / tw.duration);
    tw.onUpdate(tw.ease(p), p);
    if (p >= 1) {
      tweens.delete(tw);
      if (tw.onComplete) tw.onComplete();
    }
  }
}

/* ------------------------------------------------------------
   Drawing helpers
   ------------------------------------------------------------ */

/** Rounded-rect path on a Graphics context. */
export function rrPath(g, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.arcTo(x + w, y, x + w, y + rad, rad);
  g.lineTo(x + w, y + h - rad);
  g.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  g.lineTo(x + rad, y + h);
  g.arcTo(x, y + h, x, y + h - rad, rad);
  g.lineTo(x, y + rad);
  g.arcTo(x, y, x + rad, y, rad);
  g.closePath();
}

/** Filled rounded panel with optional border. */
export function drawGlassPanel(g, x, y, w, h, r, opts = {}) {
  const t = getTokens();
  const {
    fill = t["glass-bg"],
    fillAlpha = 1,
    border = t["glass-border"],
    borderAlpha = 1,
    borderWidth = 1,
  } = opts;
  g.clear();
  rrPath(g, x, y, w, h, r);
  g.fill({ color: fill, alpha: fillAlpha });
  if (borderWidth > 0) {
    g.stroke({ color: border, alpha: borderAlpha, width: borderWidth });
  }
}

/** Simple one-line PIXI.Text factory. */
export function makeText(str, style = {}) {
  const t = getTokens();
  const s = new TextStyle({
    fontFamily: style.fontFamily || t.fontSans,
    fontSize: style.fontSize ?? 14,
    fill: style.fill || t.ink,
    fontWeight: style.fontWeight ?? "400",
    fontStyle: style.fontStyle || "normal",
    letterSpacing: style.letterSpacing ?? 0,
    align: style.align || "left",
    lineHeight: style.lineHeight,
  });
  const txt = new Text({ text: String(str), style: s });
  txt.anchor.set(style.anchorX ?? 0, style.anchorY ?? 0);
  return txt;
}

/** Set text content preserving style. */
export function setText(txt, str) {
  if (txt.text !== String(str)) txt.text = String(str);
}

/* ------------------------------------------------------------
   DOM helpers — the hidden DOM is the source of truth.
   ------------------------------------------------------------ */
export function rectOf(el) {
  if (!el) return { x: 0, y: 0, w: 0, h: 0 };
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

export function isShown(el) {
  if (!el) return false;
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return false;
  const r = el.getBoundingClientRect();
  return r.width > 0.5 && r.height > 0.5;
}

export function domClick(el) {
  if (el && typeof el.click === "function") el.click();
}

export function domPointerDown(el) {
  if (!el) return;
  el.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      pointerType: "touch",
      isPrimary: true,
    })
  );
}

export function domFocus(el) {
  if (el && typeof el.focus === "function") {
    try {
      el.focus({ preventScroll: true });
    } catch (e) {
      el.focus();
    }
  }
}

/** Parse a CSS color string into [r,g,b,a] 0-255 / 0-1. */
export function parseColor(str) {
  if (!str) return [255, 255, 255, 1];
  const s = String(str).trim();
  if (s.startsWith("#")) {
    const h = s.slice(1);
    const v =
      h.length === 3
        ? h
            .split("")
            .map((c) => c + c)
            .join("")
        : h;
    return [
      parseInt(v.slice(0, 2), 16),
      parseInt(v.slice(2, 4), 16),
      parseInt(v.slice(4, 6), 16),
      1,
    ];
  }
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const parts = m[1].split(",").map((p) => parseFloat(p));
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts.length > 3 ? parts[3] : 1];
  }
  return [255, 255, 255, 1];
}

/** css color + alpha override → rgba() string for PIXI fills. */
export function withAlpha(color, alpha) {
  const [r, g, b, a0] = parseColor(color);
  const A = alpha === undefined ? a0 : alpha;
  return `rgba(${r},${g},${b},${A})`;
}

/* ------------------------------------------------------------
   Pixi application singleton
   ------------------------------------------------------------ */
let app = null;

export async function initPixi() {
  if (app) return app;
  app = new Application();
  await app.init({
    backgroundAlpha: 0,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
    resizeTo: window,
  });
  const canvas = app.canvas;
  canvas.style.position = "fixed";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.zIndex = "2";
  canvas.style.pointerEvents = "auto";
  document.body.appendChild(canvas);
  return app;
}

export function getApp() {
  return app;
}

export function stageRoot() {
  return app.stage;
}
