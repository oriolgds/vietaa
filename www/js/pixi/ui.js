/* ============================================================
   UI ORCHESTRATOR — boots PixiJS, mounts scenes, and keeps the
   canvas mirror in sync with the hidden DOM app.

   Strategy: the DOM remains the logic backbone (state, sync,
   reminders, app.js untouched). PixiJS renders the visible UI
   on a canvas; every frame we diff cheap DOM signals and every
   DOM mutation schedules a re-sync.
   ============================================================ */
import {
  initPixi,
  stageRoot,
  tickTweens,
  getTokens,
  invalidateTokens,
} from "./core.js";
import { TopBarScene, StageScene } from "./scenes.js";
import { KeypadScene } from "./keypad.js";

const $ = (s) => document.querySelector(s);

async function boot() {
  const app = await initPixi();
  const root = stageRoot();

  const topbar = new TopBarScene();
  const stage = new StageScene();
  const keypad = new KeypadScene();
  root.addChild(topbar, stage, keypad);

  /* ---------- hide the DOM viewport (keep layout + focusability) ---------- */
  // CSS rule: html.pixi-ui .app-viewport { opacity:0; pointer-events:none }
  document.documentElement.classList.add("pixi-ui");

  /* ---------- sync scheduling ---------- */
  let syncQueued = false;
  function syncAll() {
    invalidateTokens();
    topbar.sync();
    stage.sync();
    keypad.sync();
  }
  function scheduleSync() {
    if (syncQueued) return;
    syncQueued = true;
    requestAnimationFrame(() => {
      syncQueued = false;
      syncAll();
    });
  }

  // initial paint
  syncAll();

  // DOM mutations inside the viewport (text, classes, structure)
  const viewport = $(".app-viewport");
  if (viewport) {
    const mo = new MutationObserver(scheduleSync);
    mo.observe(viewport, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    // body/html class changes: theme, keypad-active, fraction-mode, drawers
    const moBody = new MutationObserver(scheduleSync);
    moBody.observe(document.body, { attributes: true });
    moBody.observe(document.documentElement, { attributes: true });
  }

  // resize / orientation
  window.addEventListener("resize", scheduleSync, { passive: true });
  window.addEventListener("orientationchange", scheduleSync);

  // scroll: canvas is fixed; scenes mirror viewport-relative rects so
  // content naturally moves offscreen. Disable pointer events when the
  // user scrolls to the below-fold reference content.
  const onScroll = () => {
    app.canvas.style.pointerEvents = window.scrollY > 4 ? "none" : "auto";
    scheduleSync();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- input polling (input.value isn't a mutation) ---------- */
  const input1 = $("#input-r1");
  const input2 = $("#input-r2");
  let lastPoll = "";
  function pollInputs() {
    if (!input1 || !input2) return;
    const sig = [
      input1.value,
      input1.selectionStart,
      input2.value,
      input2.selectionStart,
      document.activeElement === input1 ? 1 : 0,
      document.activeElement === input2 ? 1 : 0,
    ].join("|");
    if (sig !== lastPoll) {
      lastPoll = sig;
      stage.syncWells(getTokens());
    }
  }

  /* ---------- ticker ---------- */
  app.ticker.add((ticker) => {
    const dt = ticker.deltaMS;
    tickTweens(dt);
    stage.tick(dt);
    pollInputs();
  });

  // theme changes → invalidate tokens (also covered by attribute observer)
  const themeMq = window.matchMedia("(prefers-color-scheme: dark)");
  if (themeMq.addEventListener) {
    themeMq.addEventListener("change", scheduleSync);
  }
}

boot().catch((err) => {
  // If PixiJS fails to boot, leave the DOM UI untouched (progressive enhancement)
  window.__pixiBootError = String((err && err.stack) || err);
  console.error("[vietaa] PixiUI failed to start:", err);
  document.documentElement.classList.remove("pixi-ui");
});
