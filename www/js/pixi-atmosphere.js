/** PixiJS atmospheric layer prototype. The interactive UI remains semantic DOM. */
const canvas = document.querySelector("#pixi-atmosphere");
if (canvas && document.documentElement.dataset.pixiUi !== "true" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  try {
    const { Application, Container, Graphics } = await import(
      "https://cdn.jsdelivr.net/npm/pixi.js@8.24.0/dist/pixi.mjs"
    );
    const app = new Application();
    await app.init({
      canvas,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: "webgl",
    });

    const layer = new Container();
    app.stage.addChild(layer);
    canvas.parentElement.classList.add("pixi-ready");
    const orbs = [
      { color: 0x5476f5, alpha: 0.18, x: 0.2, y: 0.12, radius: 0.48, speed: 0.00019, phase: 0 },
      { color: 0x2dd49a, alpha: 0.09, x: 0.86, y: 0.82, radius: 0.4, speed: 0.00015, phase: 2.2 },
      { color: 0x825cf0, alpha: 0.11, x: 0.68, y: 0.47, radius: 0.34, speed: 0.00017, phase: 4.1 },
    ].map((spec) => {
      const graphic = new Graphics();
      layer.addChild(graphic);
      return { ...spec, graphic };
    });

    let width = 0;
    let height = 0;
    const resize = () => {
      const bounds = canvas.parentElement.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      app.renderer.resize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas.parentElement);
    resize();

    app.ticker.add((ticker) => {
      const time = performance.now();
      const dark = document.documentElement.dataset.theme !== "light";
      for (const orb of orbs) {
        const radius = Math.max(width, height) * orb.radius;
        const drift = Math.sin(time * orb.speed + orb.phase);
        const x = width * orb.x + drift * width * 0.035;
        const y = height * orb.y + Math.cos(time * orb.speed + orb.phase) * height * 0.035;
        const alpha = dark ? orb.alpha : orb.alpha * 0.88;
        orb.graphic.clear();
        orb.graphic.circle(x, y, radius).fill({ color: orb.color, alpha: alpha * 0.16 });
        orb.graphic.circle(x, y, radius * 0.66).fill({ color: orb.color, alpha: alpha * 0.27 });
        orb.graphic.circle(x, y, radius * 0.34).fill({ color: orb.color, alpha: alpha * 0.38 });
      }
    });

    // Theme changes affect the glow without rebuilding the canvas or scene.
    new MutationObserver(() => app.render()).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  } catch (error) {
    // Keep the rest of the trainer usable if WebGL or the module CDN is unavailable.
    console.warn("PixiJS atmosphere could not start; retaining the CSS background.", error);
    document.querySelectorAll(".bg-stage .ambient-orb").forEach((orb) => { orb.style.display = ""; });
  }
}
