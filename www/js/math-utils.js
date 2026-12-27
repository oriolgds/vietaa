/* ============================================================
   PURE MATH UTILITIES — EXTRACTED FROM APP.JS
   These functions have no dependencies on state, DOM, or
   external APIs, making them safe to unit test in isolation.
   ============================================================ */

/** Unicode minus sign (U+2212) used for negative-number formatting. */
export const MINUS = "\u2212";

/**
 * Clamp a numeric value to a [min, max] range, returning a
 * fallback when the value is not finite.
 */
export function clamp(val, min, max, fallback) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Normalize -0 to 0 so that signed-zero comparisons behave
 * consistently across equation generation and validation.
 */
export function normalizeZero(n) {
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

/**
 * Format a number for display: negatives use the Unicode minus,
 * and -0 is normalized to 0. Rational values ({n, d}) render as
 * "n/d" (or a plain integer when d === 1).
 */
export function fmtNum(n) {
  if (isRat(n)) return formatRat(n);
  const v = normalizeZero(n);
  return v < 0 ? `${MINUS}${Math.abs(v)}` : String(v);
}

/**
 * Parse a strict integer from user input. Accepts an optional
 * leading minus sign (including the Unicode minus U+2212),
 * rejects anything else, and caps magnitude at 99999 to avoid
 * unsafe-integer issues in downstream arithmetic.
 * Returns null for invalid input.
 */
export function parseStrictInt(raw) {
  const s = String(raw || "").trim().replace(/\u2212/g, "-");
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n) || Math.abs(n) > 99999) return null;
  return normalizeZero(n);
}

/**
 * Return factor pairs [d, absB / d] for d from 1 to sqrt(absB).
 * When there are more than 10 pairs, keep the smallest 3 and
 * largest 7 (those closest to sqrt) to bound hint output.
 */
export function factorPairs(absB) {
  const pairs = [];
  const lim = Math.floor(Math.sqrt(absB));
  for (let d = 1; d <= lim; d++) {
    if (absB % d === 0) pairs.push([d, absB / d]);
  }
  if (pairs.length > 10) {
    return [...pairs.slice(0, 3), ...pairs.slice(-7)];
  }
  return pairs;
}

/**
 * Format a monic quadratic x² + ax + b = 0 as plain text,
 * e.g. "x² − 5x + 6 = 0" or "x² + x = 0".
 */
export function formatEquationPlain(a, b) {
  const ar = toRat(a);
  const br = toRat(b);
  if (!ar || !br) return "x² = 0";
  let s = "x²";
  if (ar.n !== 0) {
    const op = ar.n > 0 ? " + " : ` ${MINUS} `;
    const absA = ratAbs(ar);
    const coeff = absA.n === absA.d ? "" : plainCoeff(absA);
    s += `${op}${coeff}x`;
  }
  if (br.n !== 0) {
    const op = br.n > 0 ? " + " : ` ${MINUS} `;
    const absB = ratAbs(br);
    s += `${op}${absB.d === 1 ? absB.n : `${absB.n}/${absB.d}`}`;
  }
  return `${s} = 0`;
}

function plainCoeff(r) {
  // r is a positive rational; parenthesize non-integer coefficients
  // so "(3/4)x" cannot be misread as 3/(4x).
  return r.d === 1 ? String(r.n) : `(${r.n}/${r.d})`;
}

function coeffHTML(r) {
  if (r.d === 1) return String(r.n);
  return `<span class="eq-frac"><span class="eq-frac-n">${r.n}</span><span class="eq-frac-d">${r.d}</span></span>`;
}

export function formatEquationHTML(a, b, hlA = false, hlB = false) {
  const ar = toRat(a);
  const br = toRat(b);
  if (!ar || !br) return "";
  const aClass = hlA ? "eq-coeff hl-a" : "eq-coeff";
  const bClass = hlB ? "eq-coeff hl-b" : "eq-coeff";
  let html = `<span class="eq-var">x</span><span class="eq-sup">2</span>`;

  if (ar.n !== 0) {
    const op = ar.n > 0 ? "+" : MINUS;
    const absA = ratAbs(ar);
    const coeff = absA.n === absA.d ? "" : coeffHTML(absA);
    html += `<span class="eq-op">${op}</span><span class="${aClass}">${coeff}<span class="eq-var">x</span></span>`;
  }

  if (br.n !== 0) {
    const op = br.n > 0 ? "+" : MINUS;
    html += `<span class="eq-op">${op}</span><span class="${bClass}">${coeffHTML(ratAbs(br))}</span>`;
  }

  return `${html}<span class="eq-op">=</span><span>0</span>`;
}

function rootHTML(r) {
  return r.d === 1 ? String(r.n) : coeffHTML(r);
}

export function formatFactorizedHTML(r1, r2) {
  const R1 = toRat(r1);
  const R2 = toRat(r2);
  if (!R1 || !R2) return "";
  const formatFactor = (r) => {
    if (r.n === 0) return `<i>x</i>`;
    if (r.n > 0) return `(<i>x</i> ${MINUS} ${rootHTML(r)})`;
    return `(<i>x</i> + ${rootHTML(ratAbs(r))})`;
  };
  if (R1.n === 0 && R2.n === 0) return `<i>x</i><sup>2</sup> = 0`;
  if (ratEq(R1, R2)) return `${formatFactor(R1)}<sup>2</sup> = 0`;
  const [lo, hi] = ratCmp(R1, R2) <= 0 ? [R1, R2] : [R2, R1];
  if (lo.n === 0) return `<i>x</i>${formatFactor(hi)} = 0`;
  if (hi.n === 0) return `<i>x</i>${formatFactor(lo)} = 0`;
  return `${formatFactor(lo)}${formatFactor(hi)} = 0`;
}

/* ============================================================
   RATIONAL NUMBERS ({ n, d }, always reduced, d > 0)
   Used by the "fraction" and "boss" levels, where roots and
   coefficients can be non-integer rationals such as 1/2 or -5/3.
   ============================================================ */

export function gcd(a, b) {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function isRat(x) {
  return x !== null && typeof x === "object" &&
    Number.isSafeInteger(x.n) && Number.isSafeInteger(x.d) && x.d > 0;
}

/** Build a reduced rational; returns null for invalid input. */
export function makeRat(n, d = 1) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) return null;
  if (d < 0) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  const r = { n: n / g, d: d / g };
  return r.n === 0 ? { n: 0, d: 1 } : r;
}

/** Accepts a rational object or a safe integer; anything else → null. */
export function toRat(x) {
  if (isRat(x)) return makeRat(x.n, x.d);
  if (Number.isSafeInteger(x)) return { n: x, d: 1 };
  return null;
}

export function ratAdd(p, q) {
  const a = toRat(p);
  const b = toRat(q);
  if (!a || !b) return null;
  return makeRat(a.n * b.d + b.n * a.d, a.d * b.d);
}

export function ratNeg(p) {
  const a = toRat(p);
  return a ? makeRat(-a.n, a.d) : null;
}

export function ratSub(p, q) {
  return ratAdd(p, ratNeg(q));
}

export function ratMul(p, q) {
  const a = toRat(p);
  const b = toRat(q);
  if (!a || !b) return null;
  return makeRat(a.n * b.n, a.d * b.d);
}

export function ratAbs(p) {
  const a = toRat(p);
  return a ? makeRat(Math.abs(a.n), a.d) : null;
}

export function ratSign(p) {
  const a = toRat(p);
  return a ? Math.sign(a.n) : 0;
}

export function ratIsZero(p) {
  const a = toRat(p);
  return !!a && a.n === 0;
}

export function ratEq(p, q) {
  const a = toRat(p);
  const b = toRat(q);
  return !!a && !!b && a.n === b.n && a.d === b.d;
}

/** -1, 0 or 1 comparing p to q. */
export function ratCmp(p, q) {
  const a = toRat(p);
  const b = toRat(q);
  if (!a || !b) return 0;
  return Math.sign(a.n * b.d - b.n * a.d);
}

/** Canonical string key, e.g. "-3" or "-3/2". */
export function ratKey(p) {
  const a = toRat(p);
  if (!a) return "";
  return a.d === 1 ? String(a.n) : `${a.n}/${a.d}`;
}

export function ratToNumber(p) {
  const a = toRat(p);
  return a ? a.n / a.d : NaN;
}

/** Exact square root of a rational, or null when it is not a perfect square. */
export function ratSqrt(p) {
  const a = toRat(p);
  if (!a || a.n < 0) return null;
  const sn = Math.round(Math.sqrt(a.n));
  const sd = Math.round(Math.sqrt(a.d));
  if (sn * sn === a.n && sd * sd === a.d) return makeRat(sn, sd);
  return null;
}

/** Format a rational as plain text: "3", "-5/2". */
export function formatRat(p) {
  const a = toRat(p);
  if (!a) return "";
  if (a.d === 1) return fmtNum(a.n);
  const num = a.n < 0 ? `${MINUS}${Math.abs(a.n)}` : String(a.n);
  return `${num}/${a.d}`;
}

/**
 * Parse a strict rational from user input: an optional leading
 * minus (hyphen or U+2212), digits, and an optional "/digits"
 * denominator. Returns a reduced { n, d } or null.
 */
export function parseStrictRat(raw) {
  const s = String(raw || "").trim().replace(/\u2212/g, "-");

  if (!/^-?\d+(\/\d+)?$/.test(s)) return null;
  const i = s.indexOf("/");
  const n = Number(i < 0 ? s : s.slice(0, i));
  const d = i < 0 ? 1 : Number(s.slice(i + 1));
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d === 0) return null;
  if (Math.abs(n) > 999999 || Math.abs(d) > 999999) return null;
  return makeRat(n, d);
}

export function formatDurationShort(ms) {
  if (!ms || ms <= 0) return "—";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${(ms / 1000).toFixed(0)}s`;
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(s).padStart(2, "0")}s`;
}
