import { describe, expect, it } from "vitest";
import {
  generateEquation,
  LEVEL_LIMITS,
  LEVEL_PRODUCT_LIMITS,
  normalizeZero,
} from "../www/js/equation-generator.js";
import {
  isRat,
  ratAdd,
  ratCmp,
  ratEq,
  ratMul,
  ratNeg,
  ratToNumber,
} from "../www/js/math-utils.js";

function createSettings(overrides = {}) {
  return {
    level: "medium",
    includeZero: true,
    includeDouble: true,
    includeDiffSquares: true,
    ...overrides,
  };
}

describe("equation generator", () => {
  it("returns ordered roots and coefficients that satisfy Vieta relations", () => {
    for (let i = 0; i < 200; i++) {
      const equation = generateEquation(createSettings(), []);
      expect(equation.r1).toBeLessThanOrEqual(equation.r2);
      expect(equation.a).toBe(normalizeZero(-(equation.r1 + equation.r2)));
      expect(equation.b).toBe(normalizeZero(equation.r1 * equation.r2));
      expect(equation.level).toBe("medium");
    }
  });

  it("respects level limits and product limits", () => {
    for (const level of ["easy", "medium", "hard", "extreme"]) {
      for (let i = 0; i < 100; i++) {
        const equation = generateEquation(createSettings({ level }), []);
        expect(Math.abs(equation.r1)).toBeLessThanOrEqual(LEVEL_LIMITS[level]);
        expect(Math.abs(equation.r2)).toBeLessThanOrEqual(LEVEL_LIMITS[level]);
        const productLimit = LEVEL_PRODUCT_LIMITS[level];
        if (productLimit !== undefined) {
          expect(Math.abs(equation.b)).toBeLessThanOrEqual(productLimit);
        }
      }
    }
  });

  it("can exclude zero roots", () => {
    for (let i = 0; i < 200; i++) {
      const equation = generateEquation(createSettings({ includeZero: false }), []);
      expect(equation.r1).not.toBe(0);
      expect(equation.r2).not.toBe(0);
    }
  });

  it("can exclude repeated roots", () => {
    for (let i = 0; i < 200; i++) {
      const equation = generateEquation(createSettings({ includeDouble: false }), []);
      expect(equation.r1).not.toBe(equation.r2);
    }
  });

  it("can exclude difference-of-squares roots", () => {
    for (let i = 0; i < 200; i++) {
      const equation = generateEquation(createSettings({ includeDiffSquares: false }), []);
      expect(equation.r1).not.toBe(-equation.r2);
    }
  });

  it("avoids recent pairs", () => {
    const recentPairs = ["-3,4"];
    for (let i = 0; i < 100; i++) {
      const equation = generateEquation(createSettings(), recentPairs);
      expect(`${equation.r1},${equation.r2}`).not.toBe("-3,4");
    }
  });

  it("generates ordered rational roots that satisfy Vieta relations", () => {
    for (const level of ["fraction", "boss"]) {
      for (let i = 0; i < 200; i++) {
        const equation = generateEquation(createSettings({ level }), []);
        expect(isRat(equation.r1)).toBe(true);
        expect(isRat(equation.r2)).toBe(true);
        expect(ratCmp(equation.r1, equation.r2)).toBeLessThanOrEqual(0);
        expect(ratEq(equation.a, ratNeg(ratAdd(equation.r1, equation.r2)))).toBe(true);
        expect(ratEq(equation.b, ratMul(equation.r1, equation.r2))).toBe(true);
        expect(equation.level).toBe(level);
      }
    }
  });

  it("produces fractions in the fraction level and larger values in boss", () => {
    let sawFraction = false;
    for (let i = 0; i < 200; i++) {
      const equation = generateEquation(createSettings({ level: "fraction" }), []);
      if (equation.r1.d !== 1 || equation.r2.d !== 1) sawFraction = true;
      expect(Math.abs(ratToNumber(equation.r1))).toBeLessThanOrEqual(10);
      expect(Math.abs(ratToNumber(equation.r2))).toBeLessThanOrEqual(10);
    }
    expect(sawFraction).toBe(true);

    let sawBig = false;
    for (let i = 0; i < 200; i++) {
      const equation = generateEquation(createSettings({ level: "boss" }), []);
      if (Math.abs(ratToNumber(equation.r1)) > 10 || Math.abs(ratToNumber(equation.r2)) > 10 ||
          Math.abs(ratToNumber(equation.a)) > 10 || Math.abs(ratToNumber(equation.b)) > 10) {
        sawBig = true;
      }
    }
    expect(sawBig).toBe(true);
  });

  it("supports a seeded random source for deterministic tests", () => {
    let seed = 123456789;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const first = generateEquation(createSettings(), [], random);
    const second = generateEquation(createSettings(), [], random);
    expect(first).toBeDefined();
    expect(second).toBeDefined();
  });
});
