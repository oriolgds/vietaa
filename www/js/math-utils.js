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
 * and -0 is normalized to 0.
 */
export function fmtNum(n) {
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
  let s = "x²";
  if (a !== 0) {
    const op = a > 0 ? " + " : ` ${MINUS} `;
    const absA = Math.abs(a);
    s += `${op}${absA === 1 ? "" : absA}x`;
  }
  if (b !== 0) {
    const op = b > 0 ? " + " : ` ${MINUS} `;
    s += `${op}${Math.abs(b)}`;
  }
  return `${s} = 0`;
}

export function formatEquationHTML(a, b, hlA = false, hlB = false) {
  const aClass = hlA ? "eq-coeff hl-a" : "eq-coeff";
  const bClass = hlB ? "eq-coeff hl-b" : "eq-coeff";
  let html = `<span class="eq-var">x</span><span class="eq-sup">2</span>`;

  if (a !== 0) {
    const op = a > 0 ? "+" : MINUS;
    const absA = Math.abs(a);
    const coeff = absA === 1 ? "" : String(absA);
    html += `<span class="eq-op">${op}</span><span class="${aClass}">${coeff}<span class="eq-var">x</span></span>`;
  }

  if (b !== 0) {
    const op = b > 0 ? "+" : MINUS;
    html += `<span class="eq-op">${op}</span><span class="${bClass}">${Math.abs(b)}</span>`;
  }

  return `${html}<span class="eq-op">=</span><span>0</span>`;
}

export function formatFactorizedHTML(r1, r2) {
  const formatFactor = (r) => {
    if (r === 0) return `<i>x</i>`;
    if (r > 0) return `(<i>x</i> ${MINUS} ${r})`;
    return `(<i>x</i> + ${Math.abs(r)})`;
  };
  if (r1 === 0 && r2 === 0) return `<i>x</i><sup>2</sup> = 0`;
  if (r1 === r2) return `${formatFactor(r1)}<sup>2</sup> = 0`;
  const [lo, hi] = r1 <= r2 ? [r1, r2] : [r2, r1];
  if (lo === 0) return `<i>x</i>${formatFactor(hi)} = 0`;
  if (hi === 0) return `<i>x</i>${formatFactor(lo)} = 0`;
  return `${formatFactor(lo)}${formatFactor(hi)} = 0`;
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
