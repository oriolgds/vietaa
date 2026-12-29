/* ============================================================
   SVG → PIXI — renders a live SVG element (or subtree) into Pixi
   display objects. Supports the subset used by the app:
   g, line, circle, ellipse, rect, polyline, polygon, path
   (M L H V C S Q T Z, absolute + relative), text, use.
   Styles are read from getComputedStyle so CSS classes resolve.
   ============================================================ */
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { getTokens, parseColor } from "./core.js";

/* ---------- path parsing ---------- */
function parsePath(d) {
  const tokens = String(d).match(/[a-df-zA-DF-Z]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) || [];
  const cmds = [];
  let i = 0;
  let cmd = null;
  const num = () => parseFloat(tokens[i++]);
  while (i < tokens.length) {
    if (/[a-df-zA-DFZ]/i.test(tokens[i])) cmd = tokens[i++];
    if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const px = (x, y) => (rel ? { x: cur.x + x, y: cur.y + y } : { x, y });
    if (C === "M") {
      const p = px(num(), num());
      cmds.push({ c: "M", p });
      cur = p;
      // subsequent pairs are implicit L
      cmd = rel ? "l" : "L";
    } else if (C === "L") {
      const p = px(num(), num());
      cmds.push({ c: "L", p });
      cur = p;
    } else if (C === "H") {
      const x = num();
      const p = { x: rel ? cur.x + x : x, y: cur.y };
      cmds.push({ c: "L", p });
      cur = p;
    } else if (C === "V") {
      const y = num();
      const p = { x: cur.x, y: rel ? cur.y + y : y };
      cmds.push({ c: "L", p });
      cur = p;
    } else if (C === "C") {
      const p1 = px(num(), num());
      const p2 = px(num(), num());
      const p = px(num(), num());
      cmds.push({ c: "C", p1, p2, p });
      cur = p;
    } else if (C === "S") {
      // reflect previous control point
      const p1 = { x: 2 * cur.x - (lastC2 ? lastC2.x : cur.x), y: 2 * cur.y - (lastC2 ? lastC2.y : cur.y) };
      const p2 = px(num(), num());
      const p = px(num(), num());
      cmds.push({ c: "C", p1, p2, p });
      cur = p;
    } else if (C === "Q") {
      const p1 = px(num(), num());
      const p = px(num(), num());
      cmds.push({ c: "Q", p1, p });
      cur = p;
    } else if (C === "T") {
      const p1 = { x: 2 * cur.x - (lastQ ? lastQ.x : cur.x), y: 2 * cur.y - (lastQ ? lastQ.y : cur.y) };
      const p = px(num(), num());
      cmds.push({ c: "Q", p1, p });
      cur = p;
    } else if (C === "Z") {
      cmds.push({ c: "Z" });
      if (start) cur = start;
    } else {
      i++;
      continue;
    }
    if (cmds.length && cmds[cmds.length - 1].c === "M") start = cmds[cmds.length - 1].p;
    if (cmds.length) {
      const last = cmds[cmds.length - 1];
      lastC2 = last.c === "C" ? last.p2 : null;
      lastQ = last.c === "Q" ? last.p1 : null;
    }
    if (cmd === "Z" || cmd === "z") cmd = null;
  }
  return cmds;
}

let cur = { x: 0, y: 0 };
let start = null;
let lastC2 = null;
let lastQ = null;

/* Convert parsed commands to point subpaths (curves sampled). */
function pathToSubpaths(cmds) {
  const subs = [];
  let pts = [];
  let prev = null;
  for (const c of cmds) {
    if (c.c === "M") {
      if (pts.length) subs.push(pts);
      pts = [c.p];
      prev = c.p;
      continue;
    }
    if (c.c === "Z") {
      if (pts.length) subs.push(pts);
      pts = [];
      prev = start;
      continue;
    }
    if (c.c === "L") {
      pts.push(c.p);
      prev = c.p;
      continue;
    }
    if (c.c === "C") {
      const p0 = prev || c.p1;
      for (let s = 1; s <= 20; s++) {
        const t = s / 20;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * mt * p0.x + 3 * mt * mt * t * c.p1.x + 3 * mt * t * t * c.p2.x + t * t * t * c.p.x,
          y: mt * mt * mt * p0.y + 3 * mt * mt * t * c.p1.y + 3 * mt * t * t * c.p2.y + t * t * t * c.p.y,
        });
      }
      prev = c.p;
      continue;
    }
    if (c.c === "Q") {
      const p0 = prev || c.p1;
      for (let s = 1; s <= 16; s++) {
        const t = s / 16;
        const mt = 1 - t;
        pts.push({
          x: mt * mt * p0.x + 2 * mt * t * c.p1.x + t * t * c.p.x,
          y: mt * mt * p0.y + 2 * mt * t * c.p1.y + t * t * t * c.p.y,
        });
      }
      prev = c.p;
      continue;
    }
  }
  if (pts.length) subs.push(pts);
  return subs;
}

/* ---------- matrix ---------- */
const IDENTITY = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
function mul(m1, m2) {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    tx: m1.a * m2.tx + m1.c * m2.ty + m1.tx,
    ty: m1.b * m2.tx + m1.d * m2.ty + m1.ty,
  };
}
function applyM(m, x, y) {
  return { x: m.a * x + m.c * y + m.tx, y: m.b * x + m.d * y + m.ty };
}
function parseTransform(str) {
  if (!str) return IDENTITY;
  let m = IDENTITY;
  const re = /(matrix|translate|scale|rotate)\s*\(([^)]*)\)/g;
  let mm;
  while ((mm = re.exec(str))) {
    const args = mm[2].split(/[\s,]+/).filter(Boolean).map(parseFloat);
    let t = IDENTITY;
    if (mm[1] === "matrix") {
      t = { a: args[0], b: args[1], c: args[2], d: args[3], tx: args[4] || 0, ty: args[5] || 0 };
    } else if (mm[1] === "translate") {
      t = { a: 1, b: 0, c: 0, d: 1, tx: args[0] || 0, ty: args[1] || 0 };
    } else if (mm[1] === "scale") {
      const sx = args[0] ?? 1;
      const sy = args.length > 1 ? args[1] : sx;
      t = { a: sx, b: 0, c: 0, d: sy, tx: 0, ty: 0 };
    } else if (mm[1] === "rotate") {
      const r = ((args[0] || 0) * Math.PI) / 180;
      const cos = Math.cos(r), sin = Math.sin(r);
      const cx = args[1] || 0, cy = args[2] || 0;
      t = { a: cos, b: sin, c: -sin, d: cos, tx: cx - cos * cx + sin * cy, ty: cy - sin * cx - cos * cy };
    }
    m = mul(m, t);
  }
  return m;
}

/* ---------- style resolution ---------- */
function resolvePaint(value, cs, tokens) {
  if (!value || value === "none") return null;
  const v = value.trim();
  if (v === "currentColor" || v === "currentcolor") return cs.color || tokens.ink;
  if (v.startsWith("url(")) return null; // gradients unsupported → caller falls back
  return v;
}

function numAttr(el, name, dflt = 0) {
  const v = parseFloat(el.getAttribute(name));
  return Number.isFinite(v) ? v : dflt;
}

/* ---------- main converter ---------- */
/**
 * Render an SVG element into a PIXI.Container.
 * @param {SVGElement} svgEl  live svg (or subtree) element
 * @param {object} opts { width, height } target size in px (meet-fit)
 * @returns {{container: Container, paths: Array}} paths expose
 *   {setProgress(t), setVisible(v)} for draw-on animations.
 */
export function svgToPixi(svgEl, opts = {}) {
  const tokens = getTokens();
  const vb = (svgEl.getAttribute && svgEl.getAttribute("viewBox") || "")
    .split(/[\s,]+/).map(Number);
  const vbW = vb.length === 4 && vb[2] ? vb[2] : 24;
  const vbH = vb.length === 4 && vb[3] ? vb[3] : 24;
  const vbX = vb.length === 4 ? vb[0] : 0;
  const vbY = vb.length === 4 ? vb[1] : 0;
  const outW = opts.width || svgEl.getBoundingClientRect().width || vbW;
  const outH = opts.height || svgEl.getBoundingClientRect().height || vbH;
  const scale = Math.min(outW / vbW, outH / vbH);
  const offX = (outW - vbW * scale) / 2 - vbX * scale;
  const offY = (outH - vbH * scale) / 2 - vbY * scale;

  const root = new Container();
  root.eventMode = "none";
  const animated = [];

  const local = svgEl;
  const children = local.childNodes;

  const walk = (node, m) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName;
    if (tag === "defs" || tag === "title" || tag === "desc" || tag === "metadata") return;
    const cs = getComputedStyle(node);
    if (cs.display === "none") return;
    const opacity = cs.opacity !== "" ? parseFloat(cs.opacity) : 1;

    if (tag === "g") {
      const cm = mul(m, parseTransform(node.getAttribute("transform")));
      for (const c of node.childNodes) walk(c, cm);
      return;
    }
    if (tag === "use") {
      const href = node.getAttribute("href") || node.getAttribute("xlink:href") || "";
      const id = href.startsWith("#") ? href.slice(1) : href;
      const sym = id ? document.getElementById(id) : null;
      if (!sym) return;
      const svb = (sym.getAttribute("viewBox") || "0 0 24 24").split(/[\s,]+/).map(Number);
      const sW = svb[2] || 24, sH = svb[3] || 24;
      // map symbol viewport onto current user space: assume use fills
      // the nearest viewport → scale = 1 in local units when vb matches.
      const k = Math.min(1, sW / vbW) || 1;
      void k;
      const um = mul(m, { a: 1, b: 0, c: 0, d: 1, tx: numAttr(node, "x"), ty: numAttr(node, "y") });
      for (const c of sym.childNodes) walk(c, um);
      return;
    }

    const tf = mul(m, parseTransform(node.getAttribute("transform")));
    const tfPt = (x, y) => applyM(tf, x, y);

    const stroke = resolvePaint(cs.stroke, cs, tokens);
    const fill = resolvePaint(cs.fill, cs, tokens);
    const sw = cssPxLocal(cs.strokeWidth, 1);
    const dashAttr = cs.strokeDasharray && cs.strokeDasharray !== "none" ? cs.strokeDasharray : null;
    const dash = dashAttr ? dashAttr.trim().split(/[\s,]+/).map(parseFloat) : null;
    const fillOpacity = cs.fillOpacity !== "" ? parseFloat(cs.fillOpacity) : 1;
    const strokeOpacity = cs.strokeOpacity !== "" ? parseFloat(cs.strokeOpacity) : 1;

    const shapeG = () => {
      const g = new Graphics();
      root.addChild(g);
      return g;
    };
    const addStrokePolyline = (pts, style = {}) => {
      drawPolyline(shapeG(), pts, {
        color: style.color || stroke,
        width: style.width || sw,
        alpha: (opacity * (style.alpha ?? strokeOpacity)),
        dash: style.dash !== undefined ? style.dash : dash,
        cap: "round",
      });
    };

    if (tag === "line") {
      const x1 = numAttr(node, "x1"), y1 = numAttr(node, "y1");
      const x2 = numAttr(node, "x2"), y2 = numAttr(node, "y2");
      addStrokePolyline([tfPt(x1, y1), tfPt(x2, y2)]);
      return;
    }
    if (tag === "polyline" || tag === "polygon") {
      const pts = (node.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number);
      const p = [];
      for (let i = 0; i + 1 < pts.length; i += 2) p.push(tfPt(pts[i], pts[i + 1]));
      if (tag === "polygon" && fill) {
        fillPolyline(shapeG(), p, fill, opacity * fillOpacity);
      }
      if (stroke) addStrokePolyline(p);
      return;
    }
    if (tag === "circle" || tag === "ellipse") {
      const cx = numAttr(node, "cx"), cy = numAttr(node, "cy");
      const rx = tag === "circle" ? numAttr(node, "r") : numAttr(node, "rx");
      const ry = tag === "circle" ? numAttr(node, "r") : numAttr(node, "ry");
      const c = tfPt(cx, cy);
      // approximate ellipse as transformed circle via scale — draw path instead
      const pts = [];
      const N = 28;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        pts.push(tfPt(cx + rx * Math.cos(a), cy + ry * Math.sin(a)));
      }
      if (fill) fillPolyline(shapeG(), pts, fill, opacity * fillOpacity);
      if (stroke) addStrokePolyline(pts);
      void c;
      return;
    }
    if (tag === "rect") {
      const x = numAttr(node, "x"), y = numAttr(node, "y");
      const w = numAttr(node, "width"), h = numAttr(node, "height");
      const rx = numAttr(node, "rx", 0), ry = numAttr(node, "ry", rx);
      const pts = [];
      const corners = [
        [x + rx, y], [x + w - rx, y], [x + w, y + ry], [x + w, y + h - ry],
        [x + w - rx, y + h], [x + rx, y + h], [x, y + h - ry], [x, y + ry],
      ];
      // simple rounded-rect point sampling
      const seg = [];
      const cornerPts = (cx, cy, a0, a1) => {
        for (let i = 0; i <= 6; i++) {
          const a = a0 + (a1 - a0) * (i / 6);
          seg.push(tfPt(cx + rx * Math.cos(a), cy + ry * Math.sin(a)));
        }
      };
      cornerPts(x + w - rx, y + ry, -Math.PI / 2, 0);
      cornerPts(x + w - rx, y + h - ry, 0, Math.PI / 2);
      cornerPts(x + rx, y + h - ry, Math.PI / 2, Math.PI);
      cornerPts(x + rx, y + ry, Math.PI, Math.PI * 1.5);
      void corners;
      if (fill) fillPolyline(shapeG(), seg, fill, opacity * fillOpacity);
      if (stroke) addStrokePolyline(seg);
      return;
    }
    if (tag === "path") {
      const d = node.getAttribute("d") || "";
      cur = { x: 0, y: 0 };
      start = null;
      lastC2 = null;
      lastQ = null;
      const cmds = parsePath(d);
      const subs = pathToSubpaths(cmds);
      const cls = node.getAttribute("class") || "";
      const isCurve = cls.includes("parabola-curve-true");
      const isPreview = cls.includes("reminder-curve") || dash;
      void isPreview;
      subs.forEach((pts, idx) => {
        if (fill && !isCurve) {
          fillPolyline(shapeG(), pts, fill, opacity * fillOpacity);
        }
        if (stroke || isCurve) {
          const col = isCurve
            ? (cls.includes("solved") ? tokens.success : tokens.accent)
            : stroke;
          if (!col) return;
          const g = new Graphics();
          const pathStyle = {
            color: col,
            width: isCurve ? 2.2 : sw,
            alpha: opacity * strokeOpacity,
            dash: isCurve ? null : dash,
            cap: "round",
          };
          drawPolyline(g, pts, pathStyle);
          root.addChild(g);
          if (isCurve) {
            animated.push({
              kind: "path",
              graphics: g,
              pts,
              total: polyLength(pts),
              drawn: 1,
              _style: pathStyle,
              setProgress(t) {
                this.drawn = clamp01Local(t);
                redrawPartial(this);
              },
              setVisible(v) {
                this.graphics.visible = v;
              },
            });
          }
        }
        void idx;
      });
      return;
    }
    if (tag === "text") {
      const txt = node.textContent || "";
      if (!txt.trim()) return;
      const size = cssPxLocal(cs.fontSize, 12);
      const style = new TextStyle({
        fontFamily: cs.fontFamily || getTokens().fontMono,
        fontSize: size,
        fill: fill || cs.color || tokens["ink-secondary"],
        fontWeight: cs.fontWeight || "400",
        fontStyle: cs.fontStyle || "normal",
      });
      const tx = new Text({ text: txt, style });
      tx.eventMode = "none";
      const x = numAttr(node, "x") + numAttr(node, "dx");
      const y = numAttr(node, "y") + numAttr(node, "dy");
      const anchor = cs.textAnchor || node.getAttribute("text-anchor") || "start";
      const p = tfPt(x, y);
      tx.position.set(p.x, p.y);
      if (anchor === "middle") tx.anchor.set(0.5, 0.5);
      else if (anchor === "end") tx.anchor.set(1, 0.5);
      else tx.anchor.set(0, 0.72);
      root.addChild(tx);
      if (node.getAttribute("class") || cs.fill) {
        animated.push({ kind: "text", node: tx, delay: 0 });
      }
      return;
    }
    // recurse unknown containers
    for (const c of node.childNodes) walk(c, tf);
  };

  for (const c of children) walk(c, IDENTITY);

  // apply root viewBox transform
  const inner = new Container();
  inner.addChild(root);
  inner.scale.set(scale);
  inner.position.set(offX, offY);
  const out = new Container();
  out.addChild(inner);
  out.eventMode = "none";
  out._animated = animated;
  return { container: out, animated, width: outW, height: outH };
}

function cssPxLocal(v, fb) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fb;
}

function polyLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

/* Draw a polyline with optional dash pattern. */
export function drawPolyline(g, pts, { color, width = 1, alpha = 1, dash = null, cap = "butt", fill = null } = {}) {
  if (!pts || pts.length < 2) return;
  const style = { color, width, alpha, cap };
  if (fill) {
    fillPolyline(g, pts, fill, alpha);
  }
  if (!color) return;
  if (dash && dash.length >= 2) {
    // Emit dash segments along the polyline.
    const pattern = [];
    for (let i = 0; i < dash.length; i += 2) {
      pattern.push(dash[i] || 0, dash[i + 1] ?? dash[i] ?? 0);
    }
    let pi = 0;
    let remaining = pattern[0] || 0;
    let drawing = true;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen === 0) continue;
      let d = 0;
      while (d < segLen - 1e-6) {
        const step = Math.min(remaining, segLen - d);
        const t0 = d / segLen, t1 = (d + step) / segLen;
        if (drawing && step > 0.01) {
          g.moveTo(a.x + (b.x - a.x) * t0, a.y + (b.y - a.y) * t0)
            .lineTo(a.x + (b.x - a.x) * t1, a.y + (b.y - a.y) * t1)
            .stroke(style);
        }
        d += step;
        remaining -= step;
        if (remaining <= 1e-6) {
          drawing = !drawing;
          pi = (pi + 1) % pattern.length;
          remaining = pattern[pi] || 0;
        }
      }
    }
    return;
  }
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.stroke(style);
}

function fillPolyline(g, pts, color, alpha = 1) {
  if (!pts || pts.length < 3 || !color) return;
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.closePath().fill({ color, alpha });
}

/* Redraw only the first `frac` of a path's length. */
function redrawPartial(entry) {
  const g = entry.graphics;
  g.clear();
  const target = entry.total * clamp01Local(entry.drawn);
  const pts = entry.pts;
  // walk points accumulating length
  const out = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (acc + seg >= target) {
      const t = seg > 0 ? (target - acc) / seg : 0;
      out.push({ x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t });
      break;
    }
    acc += seg;
    out.push(pts[i]);
  }
  const style = entry._style;
  if (style) drawPolyline(g, out, style);
}

function clamp01Local(v) {
  return Math.min(1, Math.max(0, v));
}
