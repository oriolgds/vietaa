import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  parseCssColor,
  parseSvgPath,
  partialSubpaths,
  scaleFromTransform,
  transitionDuration,
} from "../www/js/equations-card-pixi.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");

describe("equations card PixiJS runtime", () => {
  it("ships the browser runtime and renderer in the canonical OTA web tree", () => {
    expect(existsSync(path.join(root, "www/vendor/pixi.min.js"))).toBe(true);
    expect(existsSync(path.join(root, "www/vendor/PIXI-LICENSE.txt"))).toBe(true);

    const html = read("www/index.html");
    const renderer = read("www/js/equations-card-pixi.js");
    const app = read("www/js/app.js");
    expect(html).toContain('src="js/equations-card-pixi.js"');
    expect(html).not.toContain("cdn.jsdelivr.net/npm/pixi");
    expect(renderer).toContain('../vendor/pixi.min.js');
    expect(renderer).toContain('pointerEvents: "none"');
    expect(app).toContain("VietaaEquationsCardPixi");
  });

  it("keeps the semantic DOM interactive beneath the visual canvas", () => {
    const css = read("www/css/style.css");
    expect(css).toContain("html.pixi-card .stage-inner");
    expect(css).toContain("#pixi-equations-canvas");
    expect(css).toContain("pointer-events: none !important");
  });
});

describe("equations card PixiJS helpers", () => {
  it("parses theme colors, transforms, and transition durations", () => {
    expect(parseCssColor("rgba(104, 139, 255, 0.5)")).toEqual({
      color: 0x688bff,
      alpha: 0.5,
    });
    expect(parseCssColor("#fff")).toEqual({ color: 0xffffff, alpha: 1 });
    expect(parseCssColor("transparent")).toEqual({ color: 0, alpha: 0 });
    expect(scaleFromTransform("matrix(0.25, 0, 0, 1, 0, 0)")).toBe(0.25);
    expect(scaleFromTransform("scaleX(0.5)")).toBe(0.5);
    expect(transitionDuration("transform 1200ms linear")).toBe(1200);
    expect(transitionDuration("opacity 0.2s ease")).toBe(200);
    expect(transitionDuration("none")).toBe(0);
  });

  it("parses absolute, relative, and quadratic SVG paths with finite points", () => {
    const [quadratic] = parseSvgPath("M 56 32 Q 210 154 364 32");
    expect(quadratic[0]).toEqual({ x: 56, y: 32 });
    expect(quadratic.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);

    const [relative] = parseSvgPath("M5 12.5l4.5 4.5L19 7.5");
    expect(relative.at(-1)).toEqual({ x: 19, y: 7.5 });
  });

  it("clips path drawing at the requested progress", () => {
    const path = [[{ x: 0, y: 0 }, { x: 10, y: 0 }]];
    expect(partialSubpaths(path, 0)).toEqual([]);
    expect(partialSubpaths(path, 0.5)[0].at(-1)).toEqual({ x: 5, y: 0 });
    expect(partialSubpaths(path, 1)).toBe(path);
  });
});
