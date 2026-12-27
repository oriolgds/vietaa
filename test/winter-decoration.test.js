import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SNOW_LEVEL_THRESHOLDS,
  isSnowSeasonActive,
  snowLevelForSolved,
  snowParticleTarget,
} from "../www/js/winter-decoration.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => readFileSync(path.join(root, relative), "utf8");

describe("winter page snowfall", () => {
  it("maps solved equations to bounded snow accumulation levels", () => {
    expect(SNOW_LEVEL_THRESHOLDS).toEqual([0, 4, 10, 20, 35]);
    expect(snowLevelForSolved(-8)).toBe(0);
    expect(snowLevelForSolved(0)).toBe(0);
    expect(snowLevelForSolved(3)).toBe(0);
    expect(snowLevelForSolved(4)).toBe(1);
    expect(snowLevelForSolved(9)).toBe(1);
    expect(snowLevelForSolved(10)).toBe(2);
    expect(snowLevelForSolved(19)).toBe(2);
    expect(snowLevelForSolved(20)).toBe(3);
    expect(snowLevelForSolved(34)).toBe(3);
    expect(snowLevelForSolved(35)).toBe(4);
    expect(snowLevelForSolved(500)).toBe(4);
    expect(snowLevelForSolved(Number.NaN)).toBe(0);
  });

  it("only enables snowfall from December 21 through January 8", () => {
    expect(isSnowSeasonActive(new Date(2025, 10, 30))).toBe(false);
    expect(isSnowSeasonActive(new Date(2025, 11, 20))).toBe(false);
    expect(isSnowSeasonActive(new Date(2025, 11, 21))).toBe(true);
    expect(isSnowSeasonActive(new Date(2025, 11, 31))).toBe(true);
    expect(isSnowSeasonActive(new Date(2026, 0, 1))).toBe(true);
    expect(isSnowSeasonActive(new Date(2026, 0, 8))).toBe(true);
    expect(isSnowSeasonActive(new Date(2026, 0, 9))).toBe(false);
    expect(isSnowSeasonActive(new Date(2026, 1, 14))).toBe(false);
  });

  it("scales the snowfall budget by motion profile and accumulation level", () => {
    expect(snowParticleTarget("enhanced", 0)).toBeGreaterThan(snowParticleTarget("balanced", 0));
    expect(snowParticleTarget("balanced", 4)).toBeGreaterThan(snowParticleTarget("balanced", 0));
    expect(snowParticleTarget("performance", 4)).toBeLessThan(snowParticleTarget("balanced", 4));
    expect(snowParticleTarget("unknown", 4)).toBe(snowParticleTarget("balanced", 4));
  });

  it("keeps the decoration in the canonical web app and wires progress state", () => {
    const html = read("www/index.html");
    const app = read("www/js/app.js");
    const css = read("www/css/style.css");
    const winter = read("www/js/winter-decoration.js");

    expect(html).toContain('class="bg-stage"');
    expect(html).toContain('id="xmas-snow-canvas"');
    expect(html.indexOf('class="bg-stage"')).toBeLessThan(html.indexOf('id="xmas-snow-canvas"'));
    expect(html).toContain('id="stage-card"');
    expect(html).not.toContain("stage-card-shell");
    expect(html).not.toContain("xmas-icicles");
    expect(html).not.toContain("xmas-snow-cap");
    expect(app).toContain('from "./winter-decoration.js"');
    expect(app).toContain("initWinterDecoration()");
    expect(app).toContain("setWinterSnowProgress(state.stats.solved)");
    expect(css).toContain(".xmas-snow-canvas");
    expect(css).toContain("inset: 0");
    expect(css).not.toContain(".xmas-icicles");
    expect(css).not.toContain(".xmas-snow-cap");
    expect(css).not.toContain(".stage-card-shell");
    expect(winter).toContain("GRAVITY");
    expect(winter).toContain("window.innerWidth");
    expect(winter).toContain("isSnowSeasonActive");
    expect(winter).toContain("canvas.style.display");
    expect(winter).not.toContain("surfaceYAt");
    expect(winter).not.toContain("stage-card");
  });
});
