/* ============================================================
   SCENES — PixiJS renderers for the app viewport.
   Geometry comes from the hidden DOM (getBoundingClientRect),
   state from DOM content/classes; interaction forwards back.
   ============================================================ */
import { Container, Graphics, Rectangle, Text, TextStyle, FillGradient } from "pixi.js";
import {
  getTokens,
  rectOf,
  isShown,
  domClick,
  domPointerDown,
  domFocus,
  parseColor,
  tween,
  killTween,
  EASE_OUT,
  EASE_SPRING,
  clamp01,
} from "./core.js";
import { RichText } from "./domrender.js";
import { svgToPixi } from "./svg2pixi.js";
import {
  textFromCs,
  centerIn,
  MirrorButton,
  SegmentedMirror,
  wireSegmented,
} from "./widgets.js";

const $ = (s) => document.querySelector(s);

/* ============================================================
   REVEAL — cosmetic open animation for collapsed regions.
   The DOM already handles layout; we just fade/slide content in.
   ============================================================ */
class Reveal {
  constructor() {
    this.container = new Container();
    this.content = new Container();
    this.container.addChild(this.content);
    this.p = 0;
    this.target = 0;
    this._tween = null;
    this._built = false;
  }

  setOpen(open) {
    const target = open ? 1 : 0;
    if (target === this.target) return;
    this.target = target;
    killTween(this._tween);
    const from = this.p;
    this._tween = tween({
      duration: 320,
      ease: EASE_OUT,
      onUpdate: (e) => {
        this.p = from + (target - from) * e;
        this.apply();
      },
    });
  }

  apply() {
    const p = clamp01(this.p);
    this.container.visible = p > 0.01;
    this.content.alpha = p;
    this.content.y = (1 - p) * -10;
  }
}

/* ============================================================
   TOP BAR SCENE
   ============================================================ */
export class TopBarScene extends Container {
  constructor() {
    super();
    this.eventMode = "passive";
    this.brandMark = $(".brand-mark");
    this.brandName = $(".brand-name");
    this.brandSub = $(".brand-sub");
    this.brandTexts = new Container();
    this.addChild(this.brandTexts);
    this._markG = new Graphics();
    this._markT = null;
    this.addChild(this._markG);
    this.buttons = [];
    for (const id of ["streak-pill", "btn-history", "btn-settings", "btn-github", "btn-update"]) {
      const el = document.getElementById(id);
      if (el) {
        const b = new MirrorButton(el, { forward: "click" });
        this.buttons.push(b);
        this.addChild(b);
      }
    }
    this._markKey = "";
    this._textsKey = "";
  }

  sync() {
    const t = getTokens();
    // brand mark
    if (this.brandMark && isShown(this.brandMark)) {
      const r = rectOf(this.brandMark);
      const theme = document.documentElement.getAttribute("data-theme");
      const key = `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0},${theme}`;
      if (key !== this._markKey) {
        this._markKey = key;
        this._markG.clear();
        const rad = parseFloat(getComputedStyle(this.brandMark).borderTopLeftRadius) || 10;
        this._markG
          .roundRect(r.x, r.y, r.w, r.h, rad)
          .fill(t["glass-bg-strong"])
          .stroke({ color: t["glass-border-strong"], width: 1 });
        if (!this._markT) {
          this._markT = new Text({
            text: "x²",
            style: new TextStyle({
              fontFamily: t.fontSerif,
              fontStyle: "italic",
              fontWeight: "600",
              fill: t.ink,
            }),
          });
          this._markT.anchor.set(0.5);
          this.addChild(this._markT);
        }
        this._markT.visible = true;
        this._markT.style.fontSize = Math.min(18, r.h * 0.52);
        this._markT.position.set(r.x + r.w / 2, r.y + r.h / 2 + 1);
      }
    } else if (this._markG && this._markKey) {
      this._markKey = "";
      this._markG.clear();
      if (this._markT) this._markT.visible = false;
    }
    // brand name + sub
    const parts = [this.brandName, this.brandSub].filter((el) => el && isShown(el));
    const textsKey = parts
      .map((el) => {
        const r = rectOf(el);
        return `${el.textContent}|${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}`;
      })
      .join(";") + "|" + document.documentElement.getAttribute("data-theme");
    if (textsKey !== this._textsKey) {
      this._textsKey = textsKey;
      this.brandTexts.removeChildren().forEach((c) => c.destroy());
      for (const el of parts) {
        const r = rectOf(el);
        const tx = textFromCs(el.textContent, getComputedStyle(el));
        tx.position.set(r.x, r.y + (r.h - tx.height) / 2);
        this.brandTexts.addChild(tx);
      }
    }
    for (const b of this.buttons) b.sync();
  }
}

/* ============================================================
   STAGE CARD SCENE
   ============================================================ */
export class StageScene extends Container {
  constructor() {
    super();
    this.eventMode = "passive";

    this.stageCard = $("#stage-card");
    this.eqDisplay = $("#equation-display");
    this.eqIndex = $("#eq-index");
    this.timerPill = $("#timer-pill");
    this.timerMain = $("#timer-main");
    this.timerFrac = $("#timer-frac");
    this.timerUnit = $("#timer-unit");
    this.levelSeg = $("#level-segmented");
    this.factorCollapse = $("#factor-collapse");
    this.factorBadge = $("#factor-badge");
    this.factorText = $("#factor-text");
    this.factorCheck = $("#factor-check");
    this.parabolaCollapse = $("#parabola-collapse");
    this.parabolaBox = this.parabolaCollapse ? this.parabolaCollapse.querySelector(".parabola-box") : null;
    this.parabolaSvg = $("#parabola-svg");
    this.graphCaption = $("#graph-caption");
    this.feedbackCollapse = $("#feedback-collapse");
    this.feedbackStrip = $("#feedback-strip");
    this.autoFill = $("#auto-progress-fill");
    this.well1 = $("#well-r1");
    this.well2 = $("#well-r2");
    this.input1 = $("#input-r1");
    this.input2 = $("#input-r2");

    // layers (painters order)
    this.cardG = new Graphics();
    this.spotG = new Graphics();
    this.segLayer = new Container();
    this.metaLayer = new Container();
    this.eqLayer = new Container();
    this.factorReveal = new Reveal();
    this.graphReveal = new Reveal();
    this.wellLayer = new Container();
    this.feedbackReveal = new Reveal();
    this.actionLayer = new Container();
    this.rimG = new Graphics();
    this.fxG = new Graphics();
    this.progressG = new Graphics();

    this.addChild(
      this.cardG, this.spotG, this.segLayer, this.metaLayer, this.eqLayer,
      this.factorReveal.container, this.graphReveal.container, this.wellLayer,
      this.feedbackReveal.container, this.actionLayer, this.rimG, this.fxG, this.progressG
    );

    // card hit area for spotlight + hover (invisible, on top of card bg,
    // below interactive children which are added later → they win hits)
    this.cardHit = new Graphics();
    this.cardHit.eventMode = "static";
    this.addChild(this.cardHit);
    // move it just above cardG so content layers still receive events first?
    // Pixi hit-testing is reverse painter order: later children get priority.
    // cardHit added last → it would swallow all taps. Instead give it
    // eventMode 'passive' won't work for move. Solution: keep it LAST but
    // only use pointermove/enter/leave (no tap) — taps fall through? No:
    // a hit on cardHit stops propagation to siblings below? Federated
    // events propagate through the ancestor chain, not siblings — siblings
    // don't receive events the hit didn't land on. So cardHit on top DOES
    // block wells/buttons. → Put cardHit at index 1 (right after cardG).
    this.removeChild(this.cardHit);
    this.addChildAt(this.cardHit, 1);

    this.cardHit.on("pointermove", (e) => {
      const r = this._cardRect;
      if (!r) return;
      const local = this.toLocal(e.global);
      this._spot.targetX = clamp01((local.x - r.x) / r.w);
      this._spot.targetY = clamp01((local.y - r.y) / r.h);
      this._spot.active = true;
    });
    this.cardHit.on("pointerenter", () => {
      this.stageCard.dispatchEvent(new PointerEvent("pointerenter"));
      this.stageCard.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    });
    this.cardHit.on("pointerleave", () => {
      this._spot.active = false;
      this.stageCard.dispatchEvent(new PointerEvent("pointerleave"));
    });

    this.segmented = new SegmentedMirror(this.levelSeg);
    this.segLayer.addChild(this.segmented);
    wireSegmented(this.segmented, this.levelSeg);

    this.actionButtons = [];
    for (const id of ["btn-hint", "btn-skip", "btn-reveal", "btn-submit"]) {
      const el = document.getElementById(id);
      if (el) {
        const b = new MirrorButton(el, { forward: "click" });
        this.actionButtons.push(b);
        this.actionLayer.addChild(b);
      }
    }

    this.wells = [this.makeWell(this.well1, this.input1, 0), this.makeWell(this.well2, this.input2, 1)];
    for (const w of this.wells) this.wellLayer.addChild(w.container);

    this.eqRich = new RichText();
    this.eqLayer.addChild(this.eqRich);
    this.factorRich = null;
    this.feedbackRich = null;
    this.graphBox = null;

    this.chronoTexts = [null, null, null];
    this.eqIndexText = null;

    this._cardKey = "";
    this._lastEqKey = "";
    this._eqA = 1;
    this._eqDY = 0;
    this._lastFactorKey = "";
    this._factorG = null;
    this._lastFeedbackKey = "";
    this._feedbackG = null;
    this._graphKey = "";
    this._graphAnimated = [];
    this._parabolaAnim = null;
    this._cardClass = "";
    this._rimPlayed = false;
    this._rimTween = null;
    this._shakeStep = 0;
    this._shakeTimer = null;
    this._sparks = [];
    this._spot = { x: 0.5, y: 0.2, tx: 0.5, ty: 0.2, active: false };
    this._cardRect = null;
    this._wellRects = [null, null];
  }

  /* ================= wells ================= */
  makeWell(wellEl, inputEl, slot) {
    const container = new Container();
    container.eventMode = "static";
    container.cursor = "text";
    const g = new Graphics();
    const prefix = new Container();
    const value = new Container();
    const caret = new Graphics();
    const signBtn = new Container();
    container.addChild(g, prefix, value, caret, signBtn);
    container.on("pointertap", (e) => {
      const r = this._wellRects && this._wellRects[slot];
      if (!r) return;
      const local = container.toLocal(e.global);
      const signEl = wellEl.querySelector(".well-sign-btn");
      if (signEl && isShown(signEl)) {
        const sr = rectOf(signEl);
        if (
          local.x >= sr.x - r.x && local.x <= sr.x - r.x + sr.w &&
          local.y >= sr.y - r.y && local.y <= sr.y - r.y + sr.h
        ) {
          domClick(signEl);
          return;
        }
      }
      domPointerDown(wellEl);
      if (!document.body.classList.contains("keypad-active") && inputEl && !inputEl.disabled) {
        domFocus(inputEl);
      }
    });
    return { container, g, prefix, value, caret, signBtn, _key: "" };
  }

  /* ================= sync ================= */
  sync() {
    const t = getTokens();
    const shown = isShown(this.stageCard);
    this.visible = shown;
    if (!shown) return;

    const r = rectOf(this.stageCard);
    this._cardRect = r;
    this.cardHit.clear().rect(r.x, r.y, r.w, r.h).fill({ color: 0xffffff, alpha: 0.001 });

    const cs = getComputedStyle(this.stageCard);
    const radius = parseFloat(cs.borderTopLeftRadius) || 30;
    const cls = this.stageCard.className;
    const correct = cls.includes("state-correct");
    const wrong = cls.includes("state-wrong");

    const cardKey = [
      r.x | 0, r.y | 0, r.w | 0, r.h | 0, radius,
      correct ? 1 : 0, wrong ? 1 : 0,
      document.documentElement.getAttribute("data-theme"),
    ].join("|");
    if (cardKey !== this._cardKey) {
      this._cardKey = cardKey;
      this.cardG.clear();
      const border = correct ? t["success-border"] : wrong ? t["danger-border"] : t["glass-border"];
      this.cardG
        .roundRect(r.x, r.y, r.w, r.h, radius)
        .fill({ color: t["glass-bg"], alpha: 0.62 })
        .stroke({ color: border, width: 1 });
      if (correct) {
        this.cardG
          .roundRect(r.x, r.y, r.w, r.h, radius)
          .stroke({ color: t.success, width: 1, alpha: 0.16 });
      }
    }
    this.cardG.x = 0;

    // shake
    if (cls.includes("shake") && this._cardClass && !this._cardClass.includes("shake")) {
      this.playShake();
    }
    this._cardClass = cls;

    // rim sweep + success burst (edge-triggered)
    if (correct && !this._cardClassPrevCorrect) {
      this.playSuccessFx();
    }
    this._cardClassPrevCorrect = correct;
    if (cls.includes("sweep-play") && !this._rimPlayed) {
      this._rimPlayed = true;
      this.rimG.clear();
      this.rimG
        .roundRect(r.x - 1, r.y - 1, r.w + 2, r.h + 2, radius + 1)
        .stroke({ color: t.success, width: 1.5, alpha: 0.55 });
      killTween(this._rimTween);
      this._rimTween = tween({
        duration: 620,
        ease: EASE_OUT,
        onUpdate: (e) => {
          this.rimG.alpha = 1 - e;
        },
        onComplete: () => {
          this.rimG.clear();
          this._rimPlayed = false;
        },
      });
    }

    this.syncSpotlight(t);
    this.segmented.sync();
    this.syncMeta(t, correct);
    this.syncEquation();
    this.syncFactor(t);
    this.syncGraph(t);
    this.syncWells(t);
    this.syncFeedback(t);
    for (const b of this.actionButtons) b.sync();
    this.syncProgress();
  }

  playShake() {
    if (getTokens().reducedMotion) return;
    const amps = [0, -7, 6, -4, 2, -1, 0];
    let i = 0;
    const step = () => {
      this.cardG.x = amps[i] || 0;
      i++;
      if (i < amps.length) this._shakeTimer = setTimeout(step, 55);
      else {
        this.cardG.x = 0;
        this._shakeTimer = null;
      }
    };
    if (this._shakeTimer) clearTimeout(this._shakeTimer);
    step();
  }

  playSuccessFx() {
    const t = getTokens();
    if (t.reducedMotion) return;
    const r = this._cardRect;
    if (!r) return;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h * 0.38;
    const count = 14;
    for (let i = 0; i < count; i++) {
      const g = new Graphics();
      const alt = i % 3 === 0;
      g.circle(0, 0, alt ? 1.5 : 2).fill(alt ? t.ink : t.success);
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const dist = 54 + Math.random() * 68;
      g.position.set(cx, cy);
      this.fxG.addChild(g);
      this._sparks.push({
        g,
        x0: cx, y0: cy,
        dx: Math.cos(angle) * dist,
        dy: Math.sin(angle) * dist * 0.72,
        t: 0,
        dur: 580 + Math.random() * 200,
      });
    }
    const ring = new Graphics();
    ring.circle(0, 0, 28).stroke({ color: t.success, width: 1.5, alpha: 0.75 });
    ring.position.set(cx, cy);
    this.fxG.addChild(ring);
    tween({
      duration: 680,
      ease: EASE_OUT,
      onUpdate: (e) => {
        ring.scale.set(0.45 + e * 2.95);
        ring.alpha = 0.75 * (1 - e);
      },
      onComplete: () => ring.destroy(),
    });
  }

  syncSpotlight(t) {
    this.spotG.clear();
    if (!this._spot.active || !t.finePointer) return;
    const r = this._cardRect;
    if (!r) return;
    const cx = r.x + this._spot.x * r.w;
    const cy = r.y + this._spot.y * r.h;
    const rad = Math.min(460, Math.max(r.w, r.h) * 0.9);
    const grad = new FillGradient({
      type: "radial",
      center: { x: cx, y: cy },
      innerRadius: 0,
      outerCenter: { x: cx, y: cy },
      outerRadius: rad,
      colorStops: [
        { offset: 0, color: t.spotlight, alpha: 0.9 },
        { offset: 1, color: t.spotlight, alpha: 0 },
      ],
    });
    this.spotG.circle(cx, cy, rad).fill(grad);
  }

  /* ================= meta ================= */
  syncMeta(t, solved) {
    // eq index
    if (this.eqIndex && isShown(this.eqIndex)) {
      const r = rectOf(this.eqIndex);
      if (!this.eqIndexText) {
        this.eqIndexText = textFromCs(this.eqIndex.textContent, getComputedStyle(this.eqIndex));
        this.metaLayer.addChild(this.eqIndexText);
      }
      if (this.eqIndexText.text !== this.eqIndex.textContent) this.eqIndexText.text = this.eqIndex.textContent;
      this.eqIndexText.position.set(r.x, r.y + (r.h - this.eqIndexText.height) / 2);
    }
    // chrono
    const parts = [
      [this.timerMain, "main"],
      [this.timerFrac, "frac"],
      [this.timerUnit, "unit"],
    ];
    const pillShown = isShown(this.timerPill);
    parts.forEach(([el, kind], i) => {
      let tx = this.chronoTexts[i];
      const shown = pillShown && el && isShown(el) && el.textContent !== "";
      if (!shown) {
        if (tx) tx.visible = false;
        return;
      }
      if (!tx) {
        tx = textFromCs(el.textContent, getComputedStyle(el));
        this.chronoTexts[i] = tx;
        this.metaLayer.addChild(tx);
      }
      tx.visible = true;
      const wantFill =
        kind === "unit" ? t["ink-faint"] : solved ? t.success : kind === "main" ? t.ink : t["ink-secondary"];
      if (String(tx.style.fill) !== wantFill) tx.style.fill = wantFill;
      if (tx.text !== el.textContent) tx.text = el.textContent;
      const r = rectOf(el);
      tx.position.set(r.x, r.y + (r.h - tx.height) / 2);
    });
  }

  /* ================= equation ================= */
  syncEquation() {
    const vp = this.eqDisplay.closest(".equation-viewport");
    const box = vp || this.eqDisplay;
    const r = rectOf(box);
    const key = `${this.eqDisplay.innerHTML}|${this.eqDisplay.className}`;
    if (key !== this._lastEqKey) {
      this._lastEqKey = key;
      this.eqRich.set(this.eqDisplay);
      const cls = this.eqDisplay.className;
      if (cls.includes("exit")) {
        this._eqA = 0;
        this._eqDY = -14;
      } else if (cls.includes("enter-prep")) {
        this._eqA = 0;
        this._eqDY = 14;
      } else {
        // animate in
        const fromA = this._eqA, fromY = this._eqDY;
        killTween(this._eqTween);
        this._eqTween = tween({
          duration: 240,
          ease: EASE_OUT,
          onUpdate: (e) => {
            this._eqA = fromA + (1 - fromA) * e;
            this._eqDY = fromY * (1 - e);
          },
        });
      }
    }
    if (this.eqRich.width === 0) return;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    this.eqRich.alpha = this._eqA;
    this.eqRich.position.set(cx - this.eqRich.width / 2, cy - this.eqRich.height / 2 + this._eqDY);
  }

  /* ================= factor badge ================= */
  syncFactor(t) {
    const open = this.factorCollapse.classList.contains("open");
    this.factorReveal.setOpen(open);
    if (!open) return;
    const badge = this.factorBadge;
    const r = rectOf(badge);
    if (!r.w) return;
    const neutral = badge.classList.contains("neutral");
    const checkShown = this.factorCheck && this.factorCheck.style.display !== "none" && isShown(this.factorCheck);
    const key = [
      r.x | 0, r.y | 0, r.w | 0, r.h | 0, neutral ? 1 : 0, checkShown ? 1 : 0,
      this.factorText.innerHTML, document.documentElement.getAttribute("data-theme"),
    ].join("|");
    if (key !== this._lastFactorKey) {
      this._lastFactorKey = key;
      const content = this.factorReveal.content;
      content.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.factorRich = new RichText();
      content.addChild(this.factorRich);
      const g = new Graphics();
      const rad = parseFloat(getComputedStyle(badge).borderTopLeftRadius) || 999;
      const bg = neutral ? t["glass-bg-subtle"] : t["success-soft"];
      const border = neutral ? t["glass-border-strong"] : t["success-border"];
      g.roundRect(r.x, r.y, r.w, r.h, rad).fill(bg).stroke({ color: border, width: 1 });
      content.addChild(g);
      let contentX = r.x + 13;
      if (checkShown) {
        const cr = rectOf(this.factorCheck);
        const { container: checkC } = svgToPixi(this.factorCheck, { width: cr.w || 15, height: cr.h || 15 });
        checkC.position.set(cr.x, cr.y);
        content.addChild(checkC);
        contentX = cr.x + cr.w + 8;
      }
      this.factorRich.set(this.factorText);
      // vertically center rich text within badge
      const fr = rectOf(this.factorText);
      this.factorRich.position.set(
        fr.w ? fr.x : contentX,
        fr.y ? fr.y + (fr.h - this.factorRich.height) / 2 : r.y + (r.h - this.factorRich.height) / 2
      );
    }
    // ensure rich text freshness even if key same but html changed is covered by key
  }

  /* ================= parabola ================= */
  syncGraph(t) {
    const open = this.parabolaCollapse.classList.contains("open");
    const wasOpen = this._graphWasOpen;
    this._graphWasOpen = open;
    this.graphReveal.setOpen(open);
    if (!open || !this.parabolaBox || !isShown(this.parabolaBox)) return;
    // replay draw-on animation when the collapse reopens
    if (open && !wasOpen && this._graphAnimated.length && !this._parabolaAnim) {
      for (const a of this._graphAnimated) if (a.kind === "path") a.setProgress(0);
      this._parabolaAnim = tween({
        duration: 760,
        ease: EASE_OUT,
        onUpdate: (e) => {
          for (const a of this._graphAnimated) if (a.kind === "path") a.setProgress(e);
        },
        onComplete: () => { this._parabolaAnim = null; },
      });
    }
    const boxR = rectOf(this.parabolaBox);
    const svgR = rectOf(this.parabolaSvg);
    const capText = this.graphCaption ? this.graphCaption.textContent : "";
    const key = `${this.parabolaSvg.innerHTML}|${capText}|${boxR.w | 0}x${boxR.h | 0}|${document.documentElement.getAttribute("data-theme")}`;
    if (key !== this._graphKey) {
      this._graphKey = key;
      const content = this.graphReveal.content;
      content.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.graphBox = new Container();
      content.addChild(this.graphBox);
      // box bg
      const bgG = new Graphics();
      bgG.roundRect(boxR.x, boxR.y, boxR.w, boxR.h, 16)
        .fill(t["glass-bg-subtle"])
        .stroke({ color: t["glass-border"], width: 1 });
      this.graphBox.addChild(bgG);
      if (this.graphCaption && capText) {
        const cap = textFromCs(capText, getComputedStyle(this.graphCaption));
        const cr = rectOf(this.graphCaption);
        cap.position.set(cr.x, cr.y);
        this.graphBox.addChild(cap);
      }
      const { container, animated } = svgToPixi(this.parabolaSvg, {
        width: svgR.w,
        height: svgR.h,
      });
      container.position.set(svgR.x, svgR.y);
      this.graphBox.addChild(container);
      this._graphAnimated = animated;
      killTween(this._parabolaAnim);
      this._parabolaAnim = tween({
        duration: 760,
        ease: EASE_OUT,
        onUpdate: (e) => {
          for (const a of this._graphAnimated) {
            if (a.kind === "path") a.setProgress(e);
          }
        },
        onComplete: () => { this._parabolaAnim = null; },
      });
    }
    // dots pop-in (graph-dot-enter) — handled implicitly; curve draws via tween
  }

  /* ================= wells ================= */
  syncWells(t) {
    const rects = [];
    for (let i = 0; i < 2; i++) {
      const wellEl = i === 0 ? this.well1 : this.well2;
      const inputEl = i === 0 ? this.input1 : this.input2;
      const w = this.wells[i];
      const shown = wellEl && isShown(wellEl);
      w.container.visible = shown;
      if (!shown) { rects.push(null); continue; }
      const r = rectOf(wellEl);
      rects.push(r);
      w.container.position.set(r.x, r.y);
      w.container.hitArea = new Rectangle(0, 0, r.w, r.h);

      const focused = wellEl.classList.contains("focused");
      const correct = wellEl.classList.contains("correct");
      const wrong = wellEl.classList.contains("wrong");
      const stateKey = `${focused ? 1 : 0}${correct ? 1 : 0}${wrong ? 1 : 0}${document.documentElement.getAttribute("data-theme")}|${document.body.classList.contains("keypad-active") ? 1 : 0}|${inputEl ? inputEl.disabled ? 1 : 0 : 0}`;
      const chromeKey = `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}|${stateKey}`;

      if (chromeKey !== w._key) {
        w._key = chromeKey;
        w.g.clear();
        let fill = t["glass-bg-subtle"];
        let border = t["glass-border-strong"];
        let glow = null;
        if (correct) { fill = t["success-soft"]; border = t["success-border"]; glow = "rgba(45,212,154,0.16)"; }
        else if (wrong) { fill = t["danger-soft"]; border = t["danger-border"]; glow = "rgba(240,96,110,0.14)"; }
        else if (focused) { fill = t["accent-soft"]; border = t.accent; glow = t["accent-glow"]; }
        const radius = 16;
        w.g.roundRect(0, 0, r.w, r.h, radius).fill(fill);
        if (glow) w.g.roundRect(-3, -3, r.w + 6, r.h + 6, radius + 3).stroke({ color: glow, width: 3, alpha: 0.9 });
        w.g.roundRect(0.5, 0.5, r.w - 1, r.h - 1, radius).stroke({ color: border, width: 1 });

        // prefix
        w.prefix.removeChildren().forEach((c) => c.destroy());
        const prefixEl = wellEl.querySelector(".root-prefix");
        if (prefixEl) {
          const pr = rectOf(prefixEl);
          const pcs = getComputedStyle(prefixEl);
          // prefix contains x + <sub>1</sub> + "=" — render via RichText for subscript
          const rt = new RichText();
          rt.set(prefixEl);
          rt.position.set(pr.x - r.x, pr.y - r.y + (pr.h - rt.height) / 2);
          w.prefix.addChild(rt);
        }

        // sign button
        w.signBtn.removeChildren().forEach((c) => c.destroy());
        const signEl = wellEl.querySelector(".well-sign-btn");
        const keypadActive = document.body.classList.contains("keypad-active");
        if (signEl && isShown(signEl) && !keypadActive) {
          const sr = rectOf(signEl);
          const scs = getComputedStyle(signEl);
          const sg = new Graphics();
          sg.roundRect(0, 0, sr.w, sr.h, 8).fill(t["glass-bg-subtle"]);
          const stx = textFromCs(signEl.textContent, scs, { fontFamily: t.fontMono });
          sg.position.set(sr.x - r.x, sr.y - r.y);
          stx.position.set(sr.x - r.x + (sr.w - stx.width) / 2, sr.y - r.y + (sr.h - stx.height) / 2);
          w.signBtn.addChild(sg, stx);
        }
      }

      // value + caret — rebuilt each sync (cheap, few nodes)
      w.value.removeChildren().forEach((c) => c.destroy());
      w.caret.clear();
      const inputCs = getComputedStyle(inputEl);
      const val = inputEl.value;
      const inputArea = wellEl.querySelector(".root-input-area");
      const ar = inputArea ? rectOf(inputArea) : { x: r.x + 60, y: r.y, w: r.w - 110, h: r.h };
      const isFocused = focused || document.activeElement === inputEl;
      const editable = !inputEl.disabled && !inputEl.readOnly;

      let caretX = ar.x - r.x + ar.w / 2;
      if (val === "") {
        const ph = textFromCs(inputEl.placeholder || "·", inputCs, { fill: t["ink-faint"] });
        ph.position.set(ar.x - r.x + (ar.w - ph.width) / 2, ar.y - r.y + (ar.h - ph.height) / 2);
        w.value.addChild(ph);
      } else {
        const vtx = textFromCs(val, inputCs);
        const vx = ar.x - r.x + (ar.w - vtx.width) / 2;
        vtx.position.set(vx, ar.y - r.y + (ar.h - vtx.height) / 2);
        w.value.addChild(vtx);
        const sel = inputEl.selectionStart ?? val.length;
        const probe = textFromCs(val.slice(0, sel), inputCs);
        caretX = vx + probe.width;
        probe.destroy();
      }
      const showCaret = isFocused && editable;
      // caret drawn per-frame in tick() for blinking
      w.caretInfo = showCaret
        ? { x: caretX, y: ar.y - r.y + (ar.h - 23) / 2, h: 23, color: t.accent }
        : null;
      w.caret.clear();
    }
    this._wellRects = rects;
  }

  /* per-frame caret blink */
  tickCarets() {
    const blink = Math.floor(performance.now() / 530) % 2 === 0;
    for (const w of this.wells) {
      if (!w.container.visible) continue;
      w.caret.clear();
      if (blink && w.caretInfo) {
        const c = w.caretInfo;
        w.caret.rect(c.x, c.y, 2, c.h).fill(c.color);
      }
    }
  }

  /* ================= feedback ================= */
  syncFeedback(t) {
    const open = this.feedbackCollapse.classList.contains("open");
    this.feedbackReveal.setOpen(open);
    if (!open) return;
    const strip = this.feedbackStrip;
    if (!strip || !isShown(strip)) return;
    const r = rectOf(strip);
    const html = strip.innerHTML;
    const variant = ["correct", "wrong", "hint", "neutral"].find((c) => strip.classList.contains(c)) || "neutral";
    const key = `${html}|${variant}|${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}|${document.documentElement.getAttribute("data-theme")}`;
    if (key !== this._lastFeedbackKey) {
      this._lastFeedbackKey = key;
      const content = this.feedbackReveal.content;
      content.removeChildren().forEach((c) => c.destroy({ children: true }));
      this.feedbackRich = new RichText();
      content.addChild(this.feedbackRich);
      const g = new Graphics();
      const rad = 12;
      const bgMap = { correct: t["success-soft"], wrong: t["danger-soft"], hint: t["accent-soft"], neutral: t["glass-bg-subtle"] };
      const bdMap = { correct: t["success-border"], wrong: t["danger-border"], hint: "rgba(104,139,255,0.28)", neutral: t["glass-border-strong"] };
      g.roundRect(r.x, r.y, r.w, r.h, rad).fill(bgMap[variant]).stroke({ color: bdMap[variant], width: 1 });
      content.addChild(g);
      this.feedbackRich.set(strip);
      // strip padding 11px 14px
      const fr = rectOf(strip);
      this.feedbackRich.position.set(fr.x + 14, fr.y + 11);
      void r;
    }
  }

  /* ================= progress ================= */
  syncProgress() {
    this.progressG.clear();
    if (!this.autoFill || !isShown(this.autoFill)) return;
    const cardR = this._cardRect;
    if (!cardR) return;
    const cs = getComputedStyle(this.autoFill);
    let p = 0;
    const m = cs.transform && cs.transform.match(/matrix\(([^)]+)\)/);
    if (m) {
      const parts = m[1].split(",").map(parseFloat);
      p = Math.abs(parts[0] || 0);
    }
    if (p <= 0.001) return;
    const t = getTokens();
    const h = 2.5;
    const w = cardR.w * p;
    this.progressG.rect(cardR.x, cardR.y + cardR.h - h, w * 0.55, h).fill(t.success);
    this.progressG.rect(cardR.x + w * 0.55, cardR.y + cardR.h - h, w * 0.45, h).fill(t.accent);
  }

  /* ================= per-frame ================= */
  tick(dtMs) {
    this.tickCarets();
    // ease spotlight
    this._spot.x += (this._spot.tx - this._spot.x) * 0.14;
    this._spot.y += (this._spot.ty - this._spot.y) * 0.14;
    // sparks
    for (let i = this._sparks.length - 1; i >= 0; i--) {
      const s = this._sparks[i];
      s.t += dtMs;
      const p = clamp01(s.t / s.dur);
      s.g.x = s.x0 + s.dx * p;
      s.g.y = s.y0 + s.dy * p;
      s.g.alpha = 1 - p;
      s.g.scale.set(Math.max(0.2, 1 - p * 0.8));
      if (p >= 1) {
        this.fxG.removeChild(s.g);
        s.g.destroy();
        this._sparks.splice(i, 1);
      }
    }
  }
}
