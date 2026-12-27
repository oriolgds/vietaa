import { describe, it, expect } from "vitest";
import {
  clamp,
  normalizeZero,
  parseStrictInt,
  parseStrictRat,
  factorPairs,
  fmtNum,
  formatEquationPlain,
  formatEquationHTML,
  formatFactorizedHTML,
  formatDurationShort,
  formatRat,
  isRat,
  makeRat,
  ratAdd,
  ratEq,
  ratMul,
  ratNeg,
  ratSqrt,
  ratToNumber,
  MINUS,
} from "../www/js/math-utils.js";

describe("clamp", () => {
  it("clamps values within [min, max]", () => {
    expect(clamp(5, 0, 10, -1)).toBe(5);
    expect(clamp(-5, 0, 10, -1)).toBe(0);
    expect(clamp(15, 0, 10, -1)).toBe(10);
  });

  it("returns fallback for non-finite values", () => {
    expect(clamp(NaN, 0, 10, -1)).toBe(-1);
    expect(clamp(Infinity, 0, 10, -1)).toBe(-1);
    expect(clamp(-Infinity, 0, 10, -1)).toBe(-1);
    expect(clamp(undefined, 0, 10, -1)).toBe(-1);
    // Number(null) === 0, which is finite → returns 0, not fallback
    expect(clamp(null, 0, 10, -1)).toBe(0);
  });

  it("handles boundary values exactly", () => {
    expect(clamp(0, 0, 10, -1)).toBe(0);
    expect(clamp(10, 0, 10, -1)).toBe(10);
  });

  it("works with negative ranges", () => {
    expect(clamp(-5, -10, -1, 0)).toBe(-5);
    expect(clamp(-15, -10, -1, 0)).toBe(-10);
    expect(clamp(0, -10, -1, 0)).toBe(-1);
  });
});

describe("normalizeZero", () => {
  it("converts -0 to 0", () => {
    expect(Object.is(normalizeZero(-0), 0)).toBe(true);
    expect(Object.is(normalizeZero(0), 0)).toBe(true);
  });

  it("leaves positive and negative non-zero values unchanged", () => {
    expect(normalizeZero(5)).toBe(5);
    expect(normalizeZero(-5)).toBe(-5);
    expect(normalizeZero(1.5)).toBe(1.5);
    expect(normalizeZero(-1.5)).toBe(-1.5);
  });

  it("handles large and small values", () => {
    expect(normalizeZero(1e10)).toBe(1e10);
    expect(normalizeZero(-1e-10)).toBe(-1e-10);
  });
});

describe("parseStrictInt", () => {
  it("parses positive integers", () => {
    expect(parseStrictInt("42")).toBe(42);
    expect(parseStrictInt("0")).toBe(0);
    expect(parseStrictInt("7")).toBe(7);
  });

  it("parses negative integers with hyphen-minus", () => {
    expect(parseStrictInt("-42")).toBe(-42);
    expect(parseStrictInt("-1")).toBe(-1);
  });

  it("parses negative integers with Unicode minus (U+2212)", () => {
    expect(parseStrictInt("\u221242")).toBe(-42);
    expect(parseStrictInt("\u22121")).toBe(-1);
  });

  it("normalizes -0 to 0", () => {
    expect(parseStrictInt("-0")).toBe(0);
    expect(Object.is(parseStrictInt("-0"), 0)).toBe(true);
  });

  it("rejects empty or whitespace-only input", () => {
    expect(parseStrictInt("")).toBeNull();
    expect(parseStrictInt("   ")).toBeNull();
    expect(parseStrictInt(null)).toBeNull();
    expect(parseStrictInt(undefined)).toBeNull();
  });

  it("rejects non-integer input", () => {
    expect(parseStrictInt("3.14")).toBeNull();
    expect(parseStrictInt("1.5")).toBeNull();
    expect(parseStrictInt("abc")).toBeNull();
    expect(parseStrictInt("12abc")).toBeNull();
    expect(parseStrictInt("12 34")).toBeNull();
    expect(parseStrictInt("+42")).toBeNull();
  });

  it("rejects values outside safe integer range", () => {
    expect(parseStrictInt("9007199254740992")).toBeNull(); // Number.MAX_SAFE_INTEGER + 1
    expect(parseStrictInt("-9007199254740992")).toBeNull();
  });

  it("rejects excessively large magnitudes", () => {
    expect(parseStrictInt("100000")).toBeNull();
    expect(parseStrictInt("-100000")).toBeNull();
  });

  it("accepts values at the magnitude boundary", () => {
    expect(parseStrictInt("99999")).toBe(99999);
    expect(parseStrictInt("-99999")).toBe(-99999);
  });
});

describe("factorPairs", () => {
  it("returns factor pairs for small numbers", () => {
    expect(factorPairs(1)).toEqual([[1, 1]]);
    expect(factorPairs(2)).toEqual([[1, 2]]);
    expect(factorPairs(4)).toEqual([[1, 4], [2, 2]]);
    expect(factorPairs(6)).toEqual([[1, 6], [2, 3]]);
    expect(factorPairs(9)).toEqual([[1, 9], [3, 3]]);
  });

  it("returns factor pairs for perfect squares", () => {
    expect(factorPairs(16)).toEqual([[1, 16], [2, 8], [4, 4]]);
    expect(factorPairs(36)).toEqual([[1, 36], [2, 18], [3, 12], [4, 9], [6, 6]]);
  });

  it("returns pairs sorted by first element ascending", () => {
    const pairs = factorPairs(60);
    for (let i = 1; i < pairs.length; i++) {
      expect(pairs[i][0]).toBeGreaterThan(pairs[i - 1][0]);
    }
  });

  it("every pair multiplies to absB", () => {
    const pairs = factorPairs(84);
    for (const [d, q] of pairs) {
      expect(d * q).toBe(84);
      expect(d <= q).toBe(true);
    }
  });

  it("truncates long lists to smallest 3 and largest 7 pairs", () => {
    // 2^4 * 3^2 * 5 * 7 = 5040 has many factors
    const pairs = factorPairs(5040);
    expect(pairs.length).toBeLessThanOrEqual(10);
    // All pairs must still multiply to 5040
    for (const [d, q] of pairs) {
      expect(d * q).toBe(5040);
    }
  });

  it("handles prime numbers", () => {
    expect(factorPairs(7)).toEqual([[1, 7]]);
    expect(factorPairs(13)).toEqual([[1, 13]]);
    expect(factorPairs(97)).toEqual([[1, 97]]);
  });
});

describe("MINUS", () => {
  it("is the Unicode minus sign U+2212", () => {
    expect(MINUS).toBe("\u2212");
    expect(MINUS).not.toBe("-");
  });
});

describe("fmtNum", () => {
  it("formats positive numbers as plain strings", () => {
    expect(fmtNum(5)).toBe("5");
    expect(fmtNum(0)).toBe("0");
    expect(fmtNum(42)).toBe("42");
  });

  it("formats negative numbers with Unicode minus", () => {
    expect(fmtNum(-5)).toBe("\u22125");
    expect(fmtNum(-42)).toBe("\u221242");
  });

  it("normalizes -0 to 0", () => {
    expect(fmtNum(-0)).toBe("0");
    expect(fmtNum(0)).toBe("0");
  });
});

describe("formatEquationPlain", () => {
  it("renders x² = 0 when both coefficients are zero", () => {
    expect(formatEquationPlain(0, 0)).toBe("x² = 0");
  });

  it("renders only the linear term when b is zero", () => {
    expect(formatEquationPlain(3, 0)).toBe("x² + 3x = 0");
    expect(formatEquationPlain(1, 0)).toBe("x² + x = 0");
    expect(formatEquationPlain(-3, 0)).toBe(`x² \u2212 3x = 0`);
  });

  it("renders only the constant term when a is zero", () => {
    expect(formatEquationPlain(0, 5)).toBe("x² + 5 = 0");
    expect(formatEquationPlain(0, -5)).toBe(`x² \u2212 5 = 0`);
  });

  it("renders both terms with correct signs", () => {
    expect(formatEquationPlain(5, 6)).toBe("x² + 5x + 6 = 0");
    expect(formatEquationPlain(-5, 6)).toBe(`x² \u2212 5x + 6 = 0`);
    expect(formatEquationPlain(5, -6)).toBe("x² + 5x \u2212 6 = 0");
    expect(formatEquationPlain(-5, -6)).toBe(`x² \u2212 5x \u2212 6 = 0`);
  });

  it("omits coefficient 1 for the linear term", () => {
    expect(formatEquationPlain(1, 0)).toBe("x² + x = 0");
    expect(formatEquationPlain(-1, 0)).toBe(`x² \u2212 x = 0`);
  });
});

describe("HTML equation formatting", () => {
  it("formats coefficients and roots in the app markup", () => {
    expect(formatEquationHTML(-5, 6, true, false)).toContain("hl-a");
    expect(formatFactorizedHTML(2, 3)).toBe("(<i>x</i> − 2)(<i>x</i> − 3) = 0");
    expect(formatFactorizedHTML(-2, 3)).toBe("(<i>x</i> + 2)(<i>x</i> − 3) = 0");
  });

  it("handles repeated and zero roots", () => {
    expect(formatFactorizedHTML(0, 0)).toBe("<i>x</i><sup>2</sup> = 0");
    expect(formatFactorizedHTML(3, 3)).toBe("(<i>x</i> − 3)<sup>2</sup> = 0");
    expect(formatFactorizedHTML(0, 4)).toBe("<i>x</i>(<i>x</i> − 4) = 0");
  });
});

describe("rational numbers", () => {
  it("makeRat reduces fractions and normalizes signs", () => {
    expect(makeRat(2, 4)).toEqual({ n: 1, d: 2 });
    expect(makeRat(-2, -4)).toEqual({ n: 1, d: 2 });
    expect(makeRat(0, 7)).toEqual({ n: 0, d: 1 });
    expect(makeRat(3, 0)).toBeNull();
    expect(makeRat(1.5, 2)).toBeNull();
  });

  it("performs exact rational arithmetic", () => {
    expect(ratAdd({ n: 1, d: 2 }, { n: 1, d: 3 })).toEqual({ n: 5, d: 6 });
    expect(ratMul({ n: 1, d: 2 }, { n: 2, d: 3 })).toEqual({ n: 1, d: 3 });
    expect(ratNeg({ n: 3, d: 4 })).toEqual({ n: -3, d: 4 });
    expect(ratEq({ n: 2, d: 4 }, { n: 1, d: 2 })).toBe(true);
    expect(ratEq(2, { n: 4, d: 2 })).toBe(true);
    expect(ratToNumber({ n: 1, d: 4 })).toBe(0.25);
  });

  it("ratSqrt only resolves perfect-square rationals", () => {
    expect(ratSqrt({ n: 1, d: 4 })).toEqual({ n: 1, d: 2 });
    expect(ratSqrt({ n: 2, d: 9 })).toBeNull();
    expect(ratSqrt({ n: -1, d: 4 })).toBeNull();
  });

  it("parseStrictRat accepts integers and fractions", () => {
    expect(parseStrictRat("3")).toEqual({ n: 3, d: 1 });
    expect(parseStrictRat("-3/4")).toEqual({ n: -3, d: 4 });
    expect(parseStrictRat("−1/2")).toEqual({ n: -1, d: 2 });
    expect(parseStrictRat("2/4")).toEqual({ n: 1, d: 2 });
    expect(parseStrictRat("1/0")).toBeNull();
    expect(parseStrictRat("1/2/3")).toBeNull();
    expect(parseStrictRat("0.5")).toBeNull();
    expect(parseStrictRat("")).toBeNull();
    expect(parseStrictRat("abc")).toBeNull();
  });

  it("formats rationals for display", () => {
    expect(formatRat({ n: 3, d: 1 })).toBe("3");
    expect(formatRat({ n: -1, d: 2 })).toBe("−1/2");
    expect(fmtNum({ n: 2, d: 3 })).toBe("2/3");
    expect(fmtNum({ n: 4, d: 2 })).toBe("2");
    expect(isRat({ n: 1, d: 2 })).toBe(true);
    expect(isRat(3)).toBe(false);
  });

  it("renders fractional coefficients and roots", () => {
    expect(formatEquationPlain({ n: -3, d: 4 }, { n: 1, d: 8 }))
      .toBe("x² − (3/4)x + 1/8 = 0");
    expect(formatEquationHTML({ n: -3, d: 4 }, { n: 1, d: 8 })).toContain("eq-frac");
    expect(formatFactorizedHTML({ n: 1, d: 2 }, { n: 1, d: 3 })).toContain("eq-frac");
    expect(formatFactorizedHTML({ n: 2, d: 1 }, { n: 3, d: 1 }))
      .toBe("(<i>x</i> − 2)(<i>x</i> − 3) = 0");
  });
});

describe("duration formatting", () => {
  it("formats seconds, minutes and hours", () => {
    expect(formatDurationShort(0)).toBe("—");
    expect(formatDurationShort(4500)).toBe("5s");
    expect(formatDurationShort(65000)).toBe("1m 05s");
    expect(formatDurationShort(3661000)).toBe("1h 01m");
  });
});
