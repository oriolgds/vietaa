import { describe, expect, it } from "vitest";
import { evaluateCurve, generateReminderCurvePath } from "../www/js/graph-utils.js";

describe("graph utilities", () => {
  it("evaluates named curves", () => {
    expect(evaluateCurve("sin", 0, 1, 0, 1, 0)).toBe(0);
    expect(evaluateCurve("square", 0, 1, 0, 1, 0)).toBe(-0.6);
  });

  it("generates a finite SVG path for ordinary curves", () => {
    const path = generateReminderCurvePath("sin", {
      frequency: 1,
      phase: 0,
      amplitude: 1,
      offset: 0,
    }, 240);
    expect(path).toMatch(/^M/);
    expect(path).not.toMatch(/NaN|Infinity/);
  });

  it("handles poles and non-finite curve values", () => {
    const path = generateReminderCurvePath("inverse", {
      frequency: 1,
      phase: 0,
      amplitude: 1,
      offset: 0,
    }, 240);
    expect(path).not.toMatch(/NaN|Infinity/);
  });
});
