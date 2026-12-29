/**
 * PixiJS visual renderer for the isolated migration preview.
 * The existing DOM remains the source of layout, copy, state, and accessible
 * controls. Pixi draws its visible counterpart and forwards pointer input.
 */
const PIXI_URL = "https://cdn.jsdelivr.net/npm/pixi.js@8.24.0/dist/pixi.mjs";
const interactiveSelector = "button, input, select, textarea, a[href], label, summary, [role='button'], [data-kp], [data-level], [data-sign-slot]";

if (document.documentElement.dataset.pixiUi === "true") {
  try {
    const PIXI = await import(PIXI_URL);
    const canvas = document.createElement("canvas");
    canvas.id = "pixi-ui-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.append(canvas);

    const app = new PIXI.Application();
    await app.init({
      canvas,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      preference: "webgl",
      resizeTo: window,
    });
    app.stage.eventMode = "none";

    const textureCache = new Map();
    const sourceRoots = [...document.body.children].filter((node) => node !== canvas);
    sourceRoots.forEach((node) => node.classList.add("pixi-source-hidden"));

    const hex = (value) => {
      const match = value?.match(/^#([\da-f]{3}|[\da-f]{6})$/i);
      if (!match) return null;
      let raw = match[1];
      if (raw.length === 3) raw = [...raw].map((c) => c + c).join("");
      return Number.parseInt(raw, 16);
    };
    const colorWithAlpha = (value) => {
      const rgb = value?.match(/rgba?\(([^)]+)\)/i);
      if (rgb) {
        const parts = rgb[1].split(",").map((part) => Number.parseFloat(part));
        return { color: (parts[0] << 16) | (parts[1] << 8) | parts[2], alpha: parts[3] ?? 1 };
      }
      const color = hex(value);
      return color === null ? null : { color, alpha: 1 };
    };
    const roundedRect = (g, x, y, width, height, radius, fill, stroke, strokeWidth) => {
      if (fill && fill.alpha > 0) g.roundRect(x, y, width, height, radius).fill(fill);
      if (stroke && stroke.alpha > 0 && strokeWidth > 0) {
        g.roundRect(x, y, width, height, radius).stroke({ ...stroke, width: strokeWidth });
      }
    };
    const loadTexture = (source) => {
      let entry = textureCache.get(source);
      if (entry) return entry.texture;
      entry = { texture: null };
      textureCache.set(source, entry);
      PIXI.Assets.load(source).then((texture) => {
        entry.texture = texture;
        schedulePaint();
      }).catch((error) => {
        textureCache.delete(source);
        console.warn("Pixi preview could not load an image asset.", error);
      });
      return null;
    };
    const textValue = (element) => {
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        return element.value || element.placeholder || "";
      }
      if (element instanceof HTMLSelectElement) return element.selectedOptions[0]?.textContent || "";
      return [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join("")
        .replace(/\s+/g, " ")
        .trim();
    };

    const paint = () => {
      app.stage.removeChildren().forEach((child) => child.destroy({ children: true }));
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const seconds = reducedMotion ? 0 : performance.now() / 1000;
      const atmosphere = new PIXI.Graphics();
      const orbs = [
        { color: 0x5476f5, alpha: 0.18, x: 0.2, y: 0.12, radius: 0.48, speed: 0.115, phase: 0 },
        { color: 0x2dd49a, alpha: 0.09, x: 0.86, y: 0.82, radius: 0.4, speed: 0.09, phase: 2.2 },
        { color: 0x825cf0, alpha: 0.11, x: 0.68, y: 0.47, radius: 0.34, speed: 0.1, phase: 4.1 },
      ];
      for (const orb of orbs) {
        const radius = Math.max(viewportWidth, viewportHeight) * orb.radius;
        const driftX = reducedMotion ? 0 : Math.sin(seconds * orb.speed + orb.phase) * viewportWidth * 0.035;
        const driftY = reducedMotion ? 0 : Math.cos(seconds * orb.speed + orb.phase) * viewportHeight * 0.035;
        const x = viewportWidth * orb.x + driftX;
        const y = viewportHeight * orb.y + driftY;
        atmosphere.circle(x, y, radius).fill({ color: orb.color, alpha: orb.alpha * 0.16 });
        atmosphere.circle(x, y, radius * 0.66).fill({ color: orb.color, alpha: orb.alpha * 0.27 });
        atmosphere.circle(x, y, radius * 0.34).fill({ color: orb.color, alpha: orb.alpha * 0.38 });
      }
      app.stage.addChild(atmosphere);
      const nodes = document.body.querySelectorAll("*");

      for (const element of nodes) {
        if (element === canvas || element.closest("#pixi-ui-canvas")) continue;
        const rect = element.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1 || rect.bottom < 0 || rect.top > viewportHeight || rect.right < 0 || rect.left > viewportWidth) continue;

        const style = getComputedStyle(element);
        const elementOpacity = Number.parseFloat(style.opacity || "1");
        if (style.display === "none" || style.visibility === "hidden" || elementOpacity <= 0.01) continue;
        const x = rect.left;
        const y = rect.top;
        const width = Math.min(rect.width, viewportWidth - x);
        const height = Math.min(rect.height, viewportHeight - y);
        if (width <= 0 || height <= 0) continue;

        const fill = colorWithAlpha(style.backgroundColor);
        const border = colorWithAlpha(style.borderTopColor);
        const borderWidth = Number.parseFloat(style.borderTopWidth) || 0;
        if (fill?.alpha || borderWidth) {
          const graphic = new PIXI.Graphics();
          const radius = Math.max(0, Math.min(64, Number.parseFloat(style.borderTopLeftRadius) || 0));
          roundedRect(
            graphic,
            x,
            y,
            width,
            height,
            radius,
            fill ? { ...fill, alpha: fill.alpha * elementOpacity } : fill,
            border ? { ...border, alpha: border.alpha * elementOpacity } : border,
            borderWidth,
          );
          app.stage.addChild(graphic);
        }

        let imageSource = "";
        if (element instanceof HTMLImageElement && element.currentSrc) {
          imageSource = element.currentSrc;
        } else if (element instanceof SVGElement && element.tagName.toLowerCase() === "svg") {
          imageSource = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(element.outerHTML.replace(/^<svg\\b/, `<svg color="${style.color}"`))}`;
        }
        if (imageSource) {
          const texture = loadTexture(imageSource);
          if (texture) {
            const image = new PIXI.Sprite(texture);
            image.x = x;
            image.y = y;
            image.width = width;
            image.height = height;
            app.stage.addChild(image);
          }
          continue;
        }

        const value = textValue(element);
        if (!value) continue;
        const color = colorWithAlpha(style.color);
        const colorHex = color?.color ?? 0xffffff;
        const fontSize = Math.max(8, Number.parseFloat(style.fontSize) || 14);
        const text = new PIXI.Text({
          text: value,
          style: {
            fontFamily: style.fontFamily.split(",")[0].replace(/["']/g, "").trim() || "Arial",
            fontSize,
            fontWeight: style.fontWeight,
            fontStyle: style.fontStyle,
            fill: colorHex,
            align: style.textAlign,
            lineHeight: Number.parseFloat(style.lineHeight) || fontSize * 1.25,
            wordWrap: true,
            wordWrapWidth: Math.max(12, width - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)),
          },
        });
        text.alpha = (color?.alpha ?? 1) * elementOpacity;
        const paddingLeft = Number.parseFloat(style.paddingLeft) || 0;
        const paddingRight = Number.parseFloat(style.paddingRight) || 0;
        const paddingTop = Number.parseFloat(style.paddingTop) || 0;
        text.x = style.textAlign === "center"
          ? x + Math.max(paddingLeft, (width - text.width) / 2)
          : style.textAlign === "right"
            ? x + Math.max(paddingLeft, width - text.width - paddingRight)
            : x + paddingLeft;
        text.y = style.display === "block" || style.display === "list-item"
          ? y + paddingTop
          : y + Math.max(0, (height - text.height) / 2);
        app.stage.addChild(text);
      }
    };

    let paintQueued = false;
    const schedulePaint = () => {
      if (paintQueued) return;
      paintQueued = true;
      requestAnimationFrame(() => {
        paintQueued = false;
        paint();
      });
    };

    const findSourceTarget = (x, y) => {
      canvas.style.pointerEvents = "none";
      const target = document.elementFromPoint(x, y);
      canvas.style.pointerEvents = "auto";
      return target?.closest(interactiveSelector) || target;
    };

    canvas.addEventListener("pointerup", (event) => {
      const target = findSourceTarget(event.clientX, event.clientY);
      if (!target || target === canvas) return;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        target.focus({ preventScroll: true });
        target.dispatchEvent(new Event("click", { bubbles: true }));
      } else if (target instanceof HTMLSelectElement) {
        target.focus({ preventScroll: true });
        target.click();
      } else if (target.matches(interactiveSelector)) {
        target.click();
      }
      schedulePaint();
    });
    canvas.addEventListener("wheel", (event) => {
      window.scrollBy(event.deltaX, event.deltaY);
    }, { passive: true });

    const observer = new MutationObserver(schedulePaint);
    observer.observe(document.body, { attributes: true, childList: true, characterData: true, subtree: true });
    window.addEventListener("resize", schedulePaint);
    window.addEventListener("scroll", schedulePaint, { passive: true });
    document.addEventListener("input", schedulePaint, true);
    document.addEventListener("change", schedulePaint, true);
    document.addEventListener("focusin", schedulePaint, true);
    document.addEventListener("focusout", schedulePaint, true);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      app.ticker.maxFPS = 24;
      app.ticker.add(schedulePaint);
    }
    schedulePaint();
  } catch (error) {
    console.error("PixiJS UI preview failed to start; restoring the DOM UI.", error);
    document.querySelectorAll(".pixi-source-hidden").forEach((node) => node.classList.remove("pixi-source-hidden"));
    document.getElementById("pixi-ui-canvas")?.remove();
  }
}
