/* ============================================================
   WIDGETS — interactive Pixi controls that mirror hidden DOM
   elements: geometry from getBoundingClientRect, visuals from
   getComputedStyle, interaction forwarded back to the DOM.
   ============================================================ */
import { Container, Graphics, Rectangle, Text, TextStyle } from "pixi.js";
import {
  getTokens,
  rectOf,
  isShown,
  domClick,
  domPointerDown,
  domFocus,
  parseColor,
  withAlpha,
  EASE_SPRING,
  tween,
  killTween,
} from "./core.js";
import { svgToPixi } from "./svg2pixi.js";
import { RichText } from "./domrender.js";

export { RichText };

/* ---------- text helpers ---------- */
export function textFromCs(str, cs, overrides = {}) {
  const t = getTokens();
  const size = parseFloat(cs.fontSize) || 14;
  const style = new TextStyle({
    fontFamily: overrides.fontFamily || cs.fontFamily || t.fontSans,
    fontSize: overrides.fontSize ?? size,
    fill: overrides.fill || cs.color || t.ink,
    fontWeight: overrides.fontWeight || cs.fontWeight || "400",
    fontStyle: overrides.fontStyle || cs.fontStyle || "normal",
    letterSpacing: parseFloat(cs.letterSpacing) || 0,
    align: overrides.align || "left",
  });
  const txt = new Text({ text: String(str), style });
  txt.eventMode = "none";
  return txt;
}

/* Center a pixi display object vertically inside a box. */
export function centerIn(obj, x, y, w, h) {
  const b = obj.getLocalBounds();
  obj.position.set(x + (w - b.width) / 2 - b.x, y + (h - b.height) / 2 - b.y);
}

/* ---------- generic child mirroring ----------
   Renders an element's children (svg, kbd, spans, text) at their
   real DOM rects relative to the parent element. */
export function mirrorChildren(container, domEl) {
  container.removeChildren().forEach((c) => c.destroy({ children: true }));
  const base = rectOf(domEl);
  if (!base.w) return;
  const t = getTokens();

  const renderNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent.replace(/\s+/g, " ").trim();
      if (!txt) return;
      // text nodes have no rect — measure via range
      const rng = document.createRange();
      rng.selectNodeContents(node);
      const r = rng.getBoundingClientRect();
      if (!r.width) return;
      const cs = getComputedStyle(domEl);
      const tx = textFromCs(txt, cs);
      tx.position.set(r.left - base.x, r.top - base.y);
      container.addChild(tx);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName;
    if (tag === "SVG" || tag === "svg" || node instanceof SVGElement) {
      const r = rectOf(node);
      const { container: c } = svgToPixi(node, { width: r.w, height: r.h });
      c.position.set(r.x - base.x, r.y - base.y);
      container.addChild(c);
      return;
    }
    if (tag === "KBD") {
      const r = rectOf(node);
      const cs = getComputedStyle(node);
      const g = new Graphics();
      const rad = parseFloat(cs.borderTopLeftRadius) || 5;
      g.roundRect(0, 0, r.w, r.h, rad)
        .fill(getTokens()["glass-bg-subtle"])
        .stroke({ color: getTokens()["glass-border-strong"], width: 1 });
      const inner = new Container();
      inner.addChild(textFromCs(node.textContent.trim(), cs));
      centerIn(inner, 0, 0, r.w, r.h);
      g.position.set(r.x - base.x, r.y - base.y);
      inner.position.set(r.x - base.x, r.y - base.y);
      container.addChild(g, inner);
      return;
    }
    // generic element → text at its rect
    const r = rectOf(node);
    if (!r.w || !r.h) return;
    const cs = getComputedStyle(node);
    const rich = new RichText();
    rich.set(node);
    if (rich.width === 0) return;
    rich.position.set(r.x - base.x + (r.w - rich.width) / 2, r.y - base.y + (r.h - rich.height) / 2);
    rich.scale.set(Math.min(1, r.h / Math.max(1, rich.height)));
    container.addChild(rich);
    void t;
  };

  for (const child of domEl.childNodes) renderNode(child);
}

/* ---------- interactive base ---------- */
export class PixiControl extends Container {
  constructor(domEl, opts = {}) {
    super();
    this.domEl = domEl;
    this.opts = opts;
    this._pressed = false;
    this._hover = false;
    this._pressTween = null;
    this.eventMode = "static";
    this.cursor = "pointer";
    this.on("pointerover", () => {
      this._hover = true;
      this.onHoverChange();
    });
    this.on("pointerout", () => {
      this._hover = false;
      this._pressed = false;
      this.onHoverChange();
    });
    this.on("pointerdown", () => {
      this._pressed = true;
      this.animatePress(0.94);
    });
    this.on("pointerup", () => {
      this._pressed = false;
      this.animatePress(1);
    });
    this.on("pointerupoutside", () => {
      this._pressed = false;
      this.animatePress(1);
    });
    this.on("pointertap", () => this.handleTap());
  }

  handleTap() {
    const mode = this.opts.forward || "click";
    if (mode === "pointerdown") domPointerDown(this.domEl);
    else if (mode === "focus") domFocus(this.domEl);
    else domClick(this.domEl);
    if (this.opts.onTap) this.opts.onTap();
  }

  animatePress(scale) {
    killTween(this._pressTween);
    const from = this.scale.x;
    this._pressTween = tween({
      duration: 160,
      ease: EASE_SPRING,
      onUpdate: (e) => this.scale.set(from + (scale - from) * e),
    });
  }

  onHoverChange() {}
}

/* ---------- mirror button ----------
   Rounded glass/primary button mirroring a DOM <button>. */
export class MirrorButton extends PixiControl {
  constructor(domEl, opts = {}) {
    super(domEl, opts);
    this.bg = new Graphics();
    this.content = new Container();
    this.hoverVeil = new Graphics();
    this.addChild(this.bg, this.content, this.hoverVeil);
    this._lastKey = "";
  }

  sync() {
    const el = this.domEl;
    const shown = isShown(el);
    this.visible = shown;
    if (!shown) return;
    const r = rectOf(el);
    const cs = getComputedStyle(el);
    const t = getTokens();
    this.position.set(r.x, r.y);
    this.hitArea = new Rectangle(0, 0, r.w, r.h);
    this._rect = r;

    const radius = parseFloat(cs.borderTopLeftRadius) || 999;
    const bgColor = cs.backgroundColor;
    const bgAlpha = parseColor(bgColor)[3];
    const borderW = parseFloat(cs.borderTopWidth) || 0;
    const borderColor = cs.borderTopColor;
    const disabled = el.disabled || cs.opacity === "0";

    const key = [
      r.x | 0, r.y | 0, r.w | 0, r.h | 0, radius,
      bgColor, borderColor, borderW, cs.color, disabled ? 1 : 0,
      document.documentElement.getAttribute("data-theme"),
      el.innerHTML,
    ].join("|");
    if (key !== this._lastKey) {
      this._lastKey = key;
      mirrorChildren(this.content, el);
      this.bg.clear();
      if (bgAlpha > 0.01) {
        this.bg.roundRect(0, 0, r.w, r.h, radius).fill(bgColor);
      }
      if (borderW > 0 && borderColor && parseColor(borderColor)[3] > 0.01) {
        this.bg.roundRect(0.5, 0.5, r.w - 1, r.h - 1, radius).stroke({ color: borderColor, width: borderW });
      }
      this.hoverVeil.clear();
      const hv = parseFloat(cs.getPropertyValue("--hv") || "0");
      void hv;
      // hover veil: subtle white overlay for transparent buttons
      if (bgAlpha <= 0.01) {
        this.hoverVeil.roundRect(0, 0, r.w, r.h, radius);
      }
    }
    // opacity (disabled / hidden states)
    const op = parseFloat(cs.opacity);
    this.alpha = Number.isFinite(op) ? op : 1;
    this.content.alpha = this.alpha;
    this.bg.alpha = this.alpha;
    this.hoverVeil.alpha = this.alpha;
  }

  onHoverChange() {
    const t = getTokens();
    const shown = isShown(this.domEl);
    if (!shown) return;
    const r = this._rect;
    if (!r) return;
    const cs = getComputedStyle(this.domEl);
    const bgAlpha = parseColor(cs.backgroundColor)[3];
    const radius = parseFloat(cs.borderTopLeftRadius) || 999;
    this.hoverVeil.clear();
    if (this._hover && bgAlpha <= 0.01) {
      this.hoverVeil
        .roundRect(0, 0, r.w, r.h, radius)
        .fill({ color: t["glass-bg-hover"], alpha: 1 });
    } else if (this._hover) {
      this.hoverVeil
        .roundRect(0, 0, r.w, r.h, radius)
        .fill({ color: "#ffffff", alpha: 0.06 });
    }
  }
}

/* ---------- segmented control mirror ---------- */
export class SegmentedMirror extends Container {
  constructor(segEl) {
    super();
    this.segEl = segEl;
    this.eventMode = "passive";
    this.bg = new Graphics();
    this.indicator = new Graphics();
    this.labels = new Container();
    this.dividers = new Graphics();
    this.hit = new Graphics();
    this.addChild(this.bg, this.indicator, this.dividers, this.labels, this.hit);
    this.hit.eventMode = "static";
    this.hit.cursor = "pointer";
    this._btns = [];
    this._lastKey = "";
  }

  sync() {
    const el = this.segEl;
    const shown = isShown(el);
    this.visible = shown;
    if (!shown) return;
    const t = getTokens();
    const r = rectOf(el);
    const cs = getComputedStyle(el);
    this.position.set(r.x, r.y);
    this._rect = r;

    const radius = parseFloat(cs.borderTopLeftRadius) || 999;
    const bg = cs.backgroundColor;
    const border = cs.borderTopColor;
    const bw = parseFloat(cs.borderTopWidth) || 0;
    const theme = document.documentElement.getAttribute("data-theme");

    const key = [r.x | 0, r.y | 0, r.w | 0, r.h | 0, bg, border, bw, theme].join("|");
    if (key !== this._lastKey) {
      this._lastKey = key;
      this.bg.clear();
      this.bg.roundRect(0, 0, r.w, r.h, radius).fill(bg);
      if (bw > 0 && border && parseColor(border)[3] > 0.01) {
        this.bg.roundRect(0.5, 0.5, r.w - 1, r.h - 1, radius).stroke({ color: border, width: bw });
      }
      this.hit.clear();
      this.hit.roundRect(0, 0, r.w, r.h, radius).fill({ color: "#ffffff", alpha: 0.001 });
    }

    // rebuild buttons if count/labels changed
    const btns = [...el.querySelectorAll(".seg-btn")];
    const stateKey = btns
      .map((b) => `${b.className}|${b.textContent}|${b.disabled ? 1 : 0}`)
      .join(";");
    if (stateKey !== this._stateKey || this._btns.length !== btns.length) {
      this._stateKey = stateKey;
      this._btns = btns;
      this.labels.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.dividers.clear();
      btns.forEach((b) => {
        const br = rectOf(b);
        const bcs = getComputedStyle(b);
        const tx = textFromCs(b.textContent.trim(), bcs, {
          fill: bcs.color,
        });
        centerIn(tx, br.x - r.x, br.y - r.y, br.w, br.h);
        this.labels.addChild(tx);
        // divider after boss group separator
        const div = b.parentElement && b.parentElement.querySelector(".seg-divider");
        void div;
      });
      // dividers
      el.querySelectorAll(".seg-divider").forEach((d) => {
        const dr = rectOf(d);
        if (dr.w) {
          this.dividers
            .rect(dr.x - r.x, dr.y - r.y, dr.w, dr.h)
            .fill(getComputedStyle(d).backgroundColor || t["glass-border-strong"]);
        }
      });
    }
    // active state recolor (cheap: rebuild labels only when state key changes — done above)

    // indicator from DOM .seg-indicator computed position
    const ind = el.querySelector(".seg-indicator");
    this.indicator.clear();
    if (ind) {
      const ics = getComputedStyle(ind);
      const indW = parseFloat(ics.width) || ind.offsetWidth;
      const indTransform = ics.transform;
      // translate3d(x,y,z) → parse x
      const m = indTransform && indTransform.match(/matrix.*,.+,.+,.+,.+,.+/);
      void m;
      // Easier: indicator's own bounding rect relative to seg rect
      const ir = ind.getBoundingClientRect();
      const sr = el.getBoundingClientRect();
      if (ir.width > 0) {
        const irx = ir.left - sr.left;
        const iry = ir.top - sr.top;
        this.indicator
          .roundRect(irx, iry, ir.width, ir.height, radius)
          .fill(t["pill-active-bg"])
          .stroke({ color: t["pill-active-border"], width: 1 });
      }
      void indW;
    }
  }
}

/* Wire tap → click the matching .seg-btn */
export function wireSegmented(segMirror, segEl) {
  segMirror.hit.on("pointertap", (e) => {
    const rect = segMirror._rect;
    if (!rect) return;
    const local = segMirror.toLocal(e.global);
    const btns = [...segEl.querySelectorAll(".seg-btn")];
    for (const b of btns) {
      const br = rectOf(b);
      const rx = br.x - rect.x, ry = br.y - rect.y;
      if (local.x >= rx && local.x <= rx + br.w && local.y >= ry && local.y <= ry + br.h) {
        domClick(b);
        return;
      }
    }
  });
}
