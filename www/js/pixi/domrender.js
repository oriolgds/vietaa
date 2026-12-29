/* ============================================================
   RICH TEXT — renders a live DOM subtree (the hidden semantic
   backbone) into Pixi display objects with CSS-faithful layout:
   inline runs, block lines, flex rows, chips, sub/sup, fractions.
   ============================================================ */
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import { getTokens, parseColor } from "./core.js";

/* Shared canvas 2D context for precise font metrics. */
const measureCanvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
const measureCtx = measureCanvas ? measureCanvas.getContext("2d") : null;

function fontString(cs) {
  const size = parseFloat(cs.fontSize) || 16;
  return `${cs.fontStyle || "normal"} ${cs.fontWeight || "400"} ${size}px ${cs.fontFamily || "sans-serif"}`;
}

function measureRun(text, cs) {
  const size = parseFloat(cs.fontSize) || 16;
  if (measureCtx) {
    measureCtx.font = fontString(cs);
    const m = measureCtx.measureText(text);
    const ascent = m.actualBoundingBoxAscent ?? size * 0.8;
    const descent = m.actualBoundingBoxDescent ?? size * 0.22;
    return { width: m.width, ascent, descent };
  }
  return { width: text.length * size * 0.55, ascent: size * 0.8, descent: size * 0.22 };
}

const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEMPLATE", "SVG", "CANVAS", "IMG", "NOSCRIPT"]);
const BLOCK_TAGS = new Set([
  "ADDRESS", "ARTICLE", "ASIDE", "BLOCKQUOTE", "DD", "DETAILS", "DIALOG", "DIV", "DL", "DT",
  "FIELDSET", "FIGCAPTION", "FIGURE", "FOOTER", "FORM", "H1", "H2", "H3", "H4", "H5", "H6",
  "HEADER", "HGROUP", "HR", "LI", "MAIN", "NAV", "OL", "P", "PRE", "SECTION", "TABLE", "THEAD",
  "TBODY", "TFOOT", "TR", "UL", "BUTTON", "ASIDE",
]);

const cssPx = (v, fb) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fb;
};

/* A laid-out inline item: node is a PIXI.Container/Text. */
class Item {
  constructor(node, w, ascent, descent, baselineFrac, rise = 0) {
    this.node = node;
    this.w = w;
    this.ascent = ascent;
    this.descent = descent;
    this.baselineFrac = baselineFrac;
    this.rise = rise;
  }
}

class Line {
  constructor() {
    this.items = [];
  }
}

/** Style overrides carried while descending inline elements. */
function childStyle(cs, tag, extra = {}) {
  const size = cssPx(cs.fontSize, 16);
  let scale = extra.scale ?? 1;
  let rise = extra.rise ?? 0;
  let fontStyle = extra.fontStyle ?? cs.fontStyle ?? "normal";
  let fontWeight = extra.fontWeight ?? cs.fontWeight ?? "400";
  if (tag === "SUP") {
    scale *= 0.62;
    rise += size * 0.42;
  } else if (tag === "SUB") {
    scale *= 0.72;
    rise -= size * 0.22;
  } else if (tag === "I" || tag === "EM") {
    fontStyle = "italic";
  } else if (tag === "B" || tag === "STRONG") {
    fontWeight = "700";
  }
  // CSS vertical-align (e.g. .eq-sup { vertical-align: 0.48em })
  const va = (cs.verticalAlign || "").trim();
  if (va && va !== "baseline") {
    if (va === "super") {
      rise += size * 0.42;
      scale *= 0.62;
    } else if (va === "sub") {
      rise -= size * 0.22;
      scale *= 0.72;
    } else {
      const n = parseFloat(va);
      if (Number.isFinite(n)) rise += va.endsWith("em") ? n * size : n;
    }
  }
  return { scale, rise, fontStyle, fontWeight };
}

export class RichText extends Container {
  constructor() {
    super();
    this._el = null;
    this._width = 0;
    this._height = 0;
    this.eventMode = "none";
  }

  get width() {
    return this._width;
  }
  get height() {
    return this._height;
  }

  set(el) {
    // Always rebuild — callers gate on their own change keys, and DOM
    // content can mutate without the element identity changing.
    this._el = el;
    this.rebuild();
  }

  rebuild() {
    const el = this._el;
    this.removeChildren().forEach((c) => c.destroy({ children: true }));
    this._width = 0;
    this._height = 0;
    if (!el) return;
    const t = getTokens();

    const lines = [];
    let line = new Line();
    const flush = () => {
      if (line.items.length) {
        lines.push(line);
        line = new Line();
      }
    };

    /* ---------- item builders ---------- */

    const textItem = (text, cs, st = {}) => {
      const size = cssPx(cs.fontSize, 16) * (st.scale || 1);
      const fakeCs = { ...cs, fontSize: `${size}px` };
      const met = measureRun(text, fakeCs);
      const style = new TextStyle({
        fontFamily: cs.fontFamily || t.fontSans,
        fontSize: size,
        fill: st.fill || cs.color || t.ink,
        fontWeight: st.fontWeight || cs.fontWeight || "400",
        fontStyle: st.fontStyle || cs.fontStyle || "normal",
        letterSpacing: cssPx(cs.letterSpacing, 0),
      });
      const txt = new Text({ text, style });
      txt.eventMode = "none";
      const total = met.ascent + met.descent;
      return new Item(txt, met.width, met.ascent, met.descent, total > 0 ? met.ascent / total : 0.8, st.rise || 0);
    };

    // Container of already-built items + chrome (bg/border)
    const chipItem = (items, cs, padX, padY, radius, bg, border, borderW) => {
      let maxAscent = 0, maxDescent = 0, w = 0;
      for (const s of items) {
        w += s.w;
        maxAscent = Math.max(maxAscent, s.ascent - s.rise);
        maxDescent = Math.max(maxDescent, s.descent + s.rise);
      }
      const contentH = maxAscent + maxDescent;
      const h = contentH + padY * 2;
      const c = new Container();
      const g = new Graphics();
      let drew = false;
      if (bg && parseColor(bg)[3] > 0.01) {
        g.roundRect(0, 0, w + padX * 2, h, radius).fill(bg);
        drew = true;
      }
      if (border && borderW > 0 && parseColor(border)[3] > 0.01) {
        g.roundRect(0.5, 0.5, w + padX * 2 - 1, h - 1, radius).stroke({ color: border, width: borderW });
        drew = true;
      }
      if (drew) c.addChild(g);
      let x = padX;
      const baseBaseline = padY + maxAscent;
      for (const s of items) {
        const holder = new Container();
        holder.addChild(s.node);
        holder.position.set(x, baseBaseline - s.rise - s.node.height * s.baselineFrac);
        c.addChild(holder);
        x += s.w;
      }
      const frac = h > 0 ? (maxAscent + padY) / h : 0.8;
      return new Item(c, w + padX * 2, maxAscent + padY, maxDescent + padY, frac);
    };

    const fracItem = (el, cs) => {
      const scale = 0.74;
      const numEl = el.querySelector(".eq-frac-n");
      const denEl = el.querySelector(".eq-frac-d");
      const nIt = textItem(numEl ? numEl.textContent : "", numEl ? getComputedStyle(numEl) : cs, { scale });
      const dIt = textItem(denEl ? denEl.textContent : "", denEl ? getComputedStyle(denEl) : cs, { scale });
      const w = Math.max(nIt.w, dIt.w) + 12;
      const barH = 1.5;
      const gap = 2;
      const h = nIt.node.height + gap + barH + gap + dIt.node.height;
      const c = new Container();
      const g = new Graphics();
      const color = cs.color || t.ink;
      g.rect(0, nIt.node.height + gap, w, barH).fill({ color, alpha: 0.9 });
      c.addChild(g);
      const nC = new Container();
      nC.addChild(nIt.node);
      nC.position.set((w - nIt.node.width) / 2, 0);
      c.addChild(nC);
      const dC = new Container();
      dC.addChild(dIt.node);
      dC.position.set((w - dIt.node.width) / 2, nIt.node.height + gap + barH + gap);
      c.addChild(dC);
      return new Item(c, w, h * 0.62, h * 0.38, 0.62);
    };

    /* ---------- inline collection ---------- */

    const spacerItem = (width) => {
      const it = new Item(new Container(), width, 0, 0, 0.8);
      return it;
    };

    // Gather inline descendants of `node` into items[] honoring
    // nested i/b/sub/sup/eq-frac/kbd/eq-coeff styling.
    const gatherInline = (node, cs, st, out) => {
      for (const c of node.childNodes) {
        if (c.nodeType === Node.TEXT_NODE) {
          const raw = c.textContent;
          if (!raw) continue;
          const collapsed = raw.replace(/\s+/g, " ");
          const parts = collapsed.split(/(\s+)/).filter(Boolean);
          for (const p of parts) {
            if (/^\s+$/.test(p)) {
              const sp = textItem(" ", cs, st);
              sp.w = cssPx(cs.fontSize, 16) * st.scale * 0.28;
              sp.node.text = " ";
              out.push(sp);
            } else {
              out.push(textItem(p, cs, st));
            }
          }
          continue;
        }
        if (c.nodeType !== Node.ELEMENT_NODE) continue;
        const tag = c.tagName;
        const ccs = getComputedStyle(c);
        if (ccs.display === "none" || ccs.visibility === "hidden") continue;
        if (SKIP_TAGS.has(tag)) continue;
        if (tag === "BR") { out.push(null); continue; } // line break marker
        const ml = cssPx(ccs.marginLeft, 0);
        const mr = cssPx(ccs.marginRight, 0);
        if (ml > 0) out.push(spacerItem(ml));
        if (c.classList && c.classList.contains("eq-frac")) {
          out.push(fracItem(c, ccs));
        } else if (tag === "KBD") {
          const inner = [];
          for (const kc of c.childNodes) {
            if (kc.nodeType === Node.TEXT_NODE && kc.textContent.trim()) {
              inner.push(textItem(kc.textContent.trim(), { ...ccs, fontFamily: t.fontMono }));
            }
          }
          if (inner.length) {
            out.push(chipItem(inner, ccs, 5, 3, 5, t["glass-bg-subtle"], t["glass-border-strong"], 1));
          }
        } else {
          const nst = childStyle(ccs, tag, st);
          const ncs = { ...cs, fontSize: ccs.fontSize, fontFamily: ccs.fontFamily, color: ccs.color, letterSpacing: ccs.letterSpacing };
          const isCoeff = c.classList && c.classList.contains("eq-coeff");
          const hasBg = ccs.backgroundColor && parseColor(ccs.backgroundColor)[3] > 0.01;
          if (isCoeff || hasBg) {
            const inner = [];
            gatherInline(c, ncs, nst, inner);
            const padX = Math.max(cssPx(ccs.paddingLeft, 0), cssPx(ccs.fontSize, 16) * 0.06);
            const padY = (cssPx(ccs.paddingTop, 0) + cssPx(ccs.paddingBottom, 0)) / 2;
            const radius = cssPx(ccs.borderTopLeftRadius, 7);
            let border = null, borderW = 0;
            const bw = cssPx(ccs.borderTopWidth, 0);
            const bc = ccs.borderTopColor;
            if (bw > 0 && bc && parseColor(bc)[3] > 0.01) { border = bc; borderW = bw; }
            else if (c.classList.contains("hl-a")) { border = "rgba(104,139,255,0.4)"; borderW = 1; }
            else if (c.classList.contains("hl-b")) { border = "rgba(243,177,68,0.45)"; borderW = 1; }
            out.push(chipItem(inner.filter(Boolean), ncs, padX, padY, radius, ccs.backgroundColor, border, borderW));
          } else {
            gatherInline(c, ncs, nst, out);
          }
        }
        if (mr > 0) out.push(spacerItem(mr));
      }
    };

    const addInlineNode = (node, parentCs) => {
      const items = [];
      if (node.nodeType === Node.TEXT_NODE) {
        gatherInlineFake(node, parentCs, items);
      } else {
        const tag = node.tagName;
        const cs = getComputedStyle(node);
        if (SKIP_TAGS.has(tag)) return;
        const st = childStyle(cs, tag, {
          scale: 1,
          rise: 0,
          fontStyle: cs.fontStyle,
          fontWeight: cs.fontWeight,
        });
        gatherInline(node, cs, st, items);
      }
      // items may contain null (BR) → split lines
      let seg = [];
      const pushSeg = () => {
        for (const it of seg) line.items.push(it);
        seg = [];
      };
      for (const it of items) {
        if (it === null) { pushSeg(); flush(); }
        else seg.push(it);
      }
      pushSeg();
    };

    // text-node-only gather (used at top level)
    const gatherInlineFake = (node, cs, out) => {
      const raw = node.textContent;
      if (!raw) return;
      const collapsed = raw.replace(/\s+/g, " ");
      const parts = collapsed.split(/(\s+)/).filter(Boolean);
      for (const p of parts) {
        if (/^\s+$/.test(p)) {
          const sp = textItem(" ", cs, {});
          sp.w = cssPx(cs.fontSize, 16) * 0.28;
          out.push(sp);
        } else {
          out.push(textItem(p, cs, {}));
        }
      }
    };

    /* ---------- block / flex layout ---------- */

    const isBlockDisplay = (d) =>
      d === "block" || d === "flex" || d === "grid" || d === "table" || d === "list-item" || d === "flow-root" || d === "inline-block";

    // Render a child node into a scratch RichText and return its box.
    const renderKid = (k, parentCs) => {
      if (k.nodeType === Node.TEXT_NODE) {
        const holder = new Container();
        const txt = k.textContent.replace(/\s+/g, " ").trim();
        if (!txt) return null;
        const it = textItem(txt, parentCs, {});
        holder.addChild(it.node);
        return { w: it.w, h: it.node.height, baseline: it.ascent, node: holder };
      }
      if (k.nodeType !== Node.ELEMENT_NODE) return null;
      const kcs = getComputedStyle(k);
      if (kcs.display === "none" || kcs.visibility === "hidden" || SKIP_TAGS.has(k.tagName)) return null;
      const rt = new RichText();
      rt.set(k);
      const b = rt.getLocalBounds();
      // baseline estimate: 80% of height for single-line text blocks
      return { w: b.width, h: b.height, baseline: b.height * 0.8, node: rt };
    };

    const flexKids = (node) =>
      [...node.childNodes].filter(
        (c) => !(c.nodeType === Node.TEXT_NODE && !c.textContent.trim())
      );

    const layoutFlexRow = (node, cs) => {
      const gap = cssPx(cs.columnGap !== "normal" ? cs.columnGap : cs.gap, 8) || 8;
      const justify = cs.justifyContent || "flex-start";
      const subs = [];
      for (const k of flexKids(node)) {
        const s = renderKid(k, cs);
        if (s) subs.push(s);
      }
      if (!subs.length) { flush(); return; }
      const domW = node.getBoundingClientRect ? node.getBoundingClientRect().width : 0;
      const lineW = domW > 0 ? domW : subs.reduce((a, s) => a + s.w, 0) + gap * (subs.length - 1);
      const contentW = subs.reduce((a, s) => a + s.w, 0) + gap * (subs.length - 1);
      let x = 0;
      const positions = subs.map((s) => {
        const px = x;
        x += s.w + gap;
        return px;
      });
      if (justify === "space-between" && subs.length > 1) {
        const free = lineW - subs.reduce((a, s) => a + s.w, 0);
        const step = free / (subs.length - 1);
        let acc = 0;
        for (let i = 0; i < subs.length; i++) {
          positions[i] = i === 0 ? 0 : acc;
          acc += subs[i].w + step;
        }
      } else if (justify === "center") {
        const start = Math.max(0, (lineW - contentW) / 2);
        let cx = start;
        for (let i = 0; i < subs.length; i++) {
          positions[i] = cx;
          cx += subs[i].w + gap;
        }
      } else if (justify === "flex-end" || justify === "end") {
        const start = Math.max(0, lineW - contentW);
        let cx = start;
        for (let i = 0; i < subs.length; i++) {
          positions[i] = cx;
          cx += subs[i].w + gap;
        }
      }
      const maxBaseline = Math.max(...subs.map((s) => s.baseline));
      const bottom = Math.max(...subs.map((s) => s.baseline + (s.h - s.baseline)));
      const h = bottom;
      const it = new Item(new Container(), lineW, maxBaseline, h - maxBaseline, maxBaseline / h);
      subs.forEach((s, i) => {
        s.node.position.set(positions[i], maxBaseline - s.baseline);
        it.node.addChild(s.node);
      });
      line.items.push(it);
    };

    const layoutFlexColumn = (node, cs) => {
      const gap = cssPx(cs.rowGap !== "normal" ? cs.rowGap : cs.gap, 4) || 4;
      const subs = [];
      for (const k of flexKids(node)) {
        const s = renderKid(k, cs);
        if (s) subs.push(s);
      }
      if (!subs.length) { flush(); return; }
      const domW = node.getBoundingClientRect ? node.getBoundingClientRect().width : 0;
      const w = domW > 0 ? domW : Math.max(...subs.map((s) => s.w));
      const c = new Container();
      let y = 0;
      for (const s of subs) {
        s.node.position.set(0, y);
        c.addChild(s.node);
        y += s.h + gap;
      }
      const h = y - gap;
      const it = new Item(c, w, h * 0.8, h * 0.2, 0.8);
      line.items.push(it);
    };

    const layoutFlex = (node, cs) => {
      const dir = cs.flexDirection || "row";
      if (dir === "column" || dir === "column-reverse") layoutFlexColumn(node, cs);
      else layoutFlexRow(node, cs);
    };

    const walkBlock = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        addInlineNode(node, getComputedStyle(el));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName;
      const cs = getComputedStyle(node);
      if (cs.display === "none" || cs.visibility === "hidden") return;
      if (SKIP_TAGS.has(tag)) return;
      if (tag === "BR") { flush(); return; }
      const display = cs.display;
      if (display === "flex" || display === "inline-flex") {
        flush();
        layoutFlex(node, cs);
        flush();
        return;
      }
      const blockish = isBlockDisplay(display) || BLOCK_TAGS.has(tag);
      if (blockish) {
        flush();
        for (const c of node.childNodes) walkBlock(c);
        flush();
        return;
      }
      addInlineNode(node, cs);
    };

    /* ---------- main walk ---------- */
    const elCs = getComputedStyle(el);
    const elDisplay = elCs.display;
    if (elDisplay === "flex" || elDisplay === "inline-flex") {
      layoutFlex(el, elCs);
      flush();
    } else {
      for (const c of el.childNodes) walkBlock(c);
      flush();
    }

    /* ---------- assemble ---------- */
    let y = 0;
    let maxW = 0;
    for (const ln of lines) {
      let ascent = 0, descent = 0;
      for (const it of ln.items) {
        ascent = Math.max(ascent, it.ascent - it.rise);
        descent = Math.max(descent, it.descent + it.rise);
      }
      const h = ascent + descent;
      const baseline = y + ascent;
      let x = 0;
      for (const it of ln.items) {
        const itemBaseline = baseline - it.rise;
        it.node.position.set(x, itemBaseline - it.node.height * it.baselineFrac);
        this.addChild(it.node);
        x += it.w;
      }
      maxW = Math.max(maxW, x);
      y += h;
    }
    this._width = maxW;
    this._height = y;
  }
}

export function buildRichText(el) {
  const rt = new RichText();
  rt.set(el);
  return rt;
}
