/* ============================================================
   KEYPAD SCENE — math keypad dock, mobile util bar, kbd legend
   ============================================================ */
import { Container, Graphics, Rectangle } from "pixi.js";
import {
  getTokens,
  rectOf,
  isShown,
  domPointerDown,
  tween,
  killTween,
  EASE_SPRING,
  parseColor,
} from "./core.js";
import { mirrorChildren, MirrorButton, PixiControl } from "./widgets.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

/* ---------- single math key ---------- */
class KpKey extends PixiControl {
  constructor(keyEl) {
    super(keyEl, { forward: "pointerdown" });
    this.keyEl = keyEl;
    this.bg = new Graphics();
    this.content = new Container();
    this.addChild(this.bg, this.content);
    this._key = "";
    // forward on pointerdown for instant response (matches DOM behavior);
    // suppress the tap→forward in PixiControl to avoid double input.
    this.on("pointerdown", () => {
      domPointerDown(this.keyEl);
      this.animatePress(0.93);
    });
  }

  handleTap() {}

  sync() {
    const el = this.keyEl;
    const shown = isShown(el);
    this.visible = shown;
    if (!shown) return;
    const r = rectOf(el);
    const cs = getComputedStyle(el);
    const t = getTokens();
    this.position.set(r.x, r.y);
    this.hitArea = new Rectangle(0, 0, r.w, r.h);

    const pressed = el.classList.contains("pressed") || el.classList.contains(":active");
    const submit = el.classList.contains("submit");
    const fn = el.classList.contains("fn");
    const key = [
      r.x | 0, r.y | 0, r.w | 0, r.h | 0,
      cs.backgroundColor, cs.borderTopColor, cs.color,
      pressed ? 1 : 0, submit ? 1 : 0, fn ? 1 : 0,
      el.innerHTML, document.documentElement.getAttribute("data-theme"),
    ].join("|");
    if (key !== this._key) {
      this._key = key;
      this.bg.clear();
      const rad = parseFloat(cs.borderTopLeftRadius) || 14;
      let bg = cs.backgroundColor;
      if (pressed && parseColor(bg)[3] < 0.5) bg = t["glass-bg-active"];
      this.bg.roundRect(0, 0, r.w, r.h, rad).fill(bg);
      const bw = parseFloat(cs.borderTopWidth) || 0;
      const bc = cs.borderTopColor;
      if (bw > 0 && bc && parseColor(bc)[3] > 0.01) {
        this.bg.roundRect(0.5, 0.5, r.w - 1, r.h - 1, rad).stroke({ color: bc, width: bw });
      }
      this.content.removeChildren().forEach((c) => c.destroy({ children: true }));
      mirrorChildren(this.content, el);
    }
  }
}

export class KeypadScene extends Container {
  constructor() {
    super();
    this.eventMode = "passive";
    this.dock = $("#keypad-dock");
    this.keys = [];
    if (this.dock) {
      for (const k of this.dock.querySelectorAll(".kp-key")) {
        const key = new KpKey(k);
        this.keys.push(key);
        this.addChild(key);
      }
    }
    // mobile util bar
    this.utilButtons = [];
    for (const id of ["m-btn-skip", "m-btn-reveal", "m-btn-clear"]) {
      const el = document.getElementById(id);
      if (el) {
        const b = new MirrorButton(el, { forward: "click" });
        this.utilButtons.push(b);
        this.addChild(b);
      }
    }
    // keyboard legend (fine pointers only)
    this.legend = $("#kbd-legend");
    this.legendItems = [];
    if (this.legend) {
      for (const item of this.legend.querySelectorAll(".kbd-item")) {
        const c = new Container();
        c.eventMode = "none";
        this.legendItems.push({ el: item, container: c });
        this.addChild(c);
      }
    }
    this._legendKey = "";
  }

  sync() {
    const t = getTokens();
    for (const k of this.keys) k.sync();
    for (const b of this.utilButtons) b.sync();
    this.syncLegend(t);
  }

  syncLegend(t) {
    const legend = this.legend;
    const shown = legend && t.finePointer && isShown(legend);
    for (const { container } of this.legendItems) container.visible = !!shown;
    if (!shown) return;
    const key =
      this.legendItems
        .map(({ el }) => `${el.textContent}|${rectOf(el).x | 0},${rectOf(el).y | 0}`)
        .join(";") + "|" + document.documentElement.getAttribute("data-theme");
    if (key === this._legendKey) return;
    this._legendKey = key;
    for (const { el, container } of this.legendItems) {
      container.removeChildren().forEach((c) => c.destroy({ children: true }));
      const r = rectOf(el);
      container.position.set(r.x, r.y);
      mirrorChildren(container, el);
    }
  }
}
