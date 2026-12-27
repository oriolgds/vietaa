import {
  gcd,
  makeRat,
  ratAdd,
  ratCmp,
  ratEq,
  ratKey,
  ratMul,
  ratNeg,
} from "./math-utils.js";

export const LEVEL_LIMITS = {
  easy: 9,
  medium: 15,
  hard: 24,
  extreme: 36,
};

export const LEVEL_PRODUCT_LIMITS = {
  easy: 81,
  medium: 100,
};

/* Levels whose roots (and therefore coefficients) are rationals { n, d }. */
export const FRACTION_LEVELS = {
  fraction: true,
  boss: true,
};

export function isFractionLevel(level) {
  return FRACTION_LEVELS[level] === true;
}

const FRACTION_LEVEL_CONFIG = {
  fraction: { denoms: [2, 3, 4, 6, 8], maxNum: 8, maxInt: 9, fracChance: 0.72 },
  boss: { denoms: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12], maxNum: 36, maxInt: 48, fracChance: 0.55 },
};

const ZERO_RAT = { n: 0, d: 1 };

export function normalizeZero(n) {
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

function randInt(random, min, max) {
  return Math.floor(random() * (max - min + 1)) + min;
}

function pickCompositeBiased(random, maxAbs) {
  for (let i = 0; i < 6; i++) {
    const v = randInt(random, 2, maxAbs);
    if (v % 2 === 0 || v % 3 === 0 || v % 5 === 0 || random() < 0.35) {
      return random() < 0.5 ? -v : v;
    }
  }
  const v = randInt(random, 1, maxAbs);
  return random() < 0.5 ? -v : v;
}

function randFractionRoot(random, cfg) {
  const den = cfg.denoms[randInt(random, 0, cfg.denoms.length - 1)];
  for (let i = 0; i < 8; i++) {
    const num = randInt(random, 1, cfg.maxNum);
    if (gcd(num, den) === 1) {
      const sign = random() < 0.5 ? -1 : 1;
      return makeRat(sign * num, den);
    }
  }
  return makeRat(cfg.denoms[0], 1);
}

function randRationalRoot(random, cfg) {
  if (random() < cfg.fracChance) return randFractionRoot(random, cfg);
  const v = randInt(random, 1, cfg.maxInt);
  return makeRat(random() < 0.5 ? -v : v, 1);
}

function fractionPairKey(r1, r2) {
  const [lo, hi] = ratCmp(r1, r2) <= 0 ? [r1, r2] : [r2, r1];
  return `${ratKey(lo)},${ratKey(hi)}`;
}

function generateFractionEquation(level, settings, recentPairs, random) {
  const cfg = FRACTION_LEVEL_CONFIG[level];
  const allowZero = settings.includeZero;
  const allowDouble = settings.includeDouble;
  const allowDiff = settings.includeDiffSquares;

  for (let attempt = 0; attempt < 90; attempt++) {
    let r1;
    let r2;
    const roll = random();

    if (allowZero && roll < 0.1) {
      r1 = ZERO_RAT;
      r2 = randRationalRoot(random, cfg);
    } else if (allowDouble && roll < 0.18) {
      r1 = randRationalRoot(random, cfg);
      r2 = r1;
    } else if (allowDiff && roll < 0.26) {
      const k = randRationalRoot(random, cfg);
      r1 = ratNeg(k);
      r2 = k;
    } else {
      r1 = randRationalRoot(random, cfg);
      r2 = randRationalRoot(random, cfg);
    }

    if (!r1 || !r2) continue;
    if (!allowZero && (r1.n === 0 || r2.n === 0)) continue;
    if (!allowDouble && ratEq(r1, r2)) continue;
    if (!allowDiff && ratEq(r1, ratNeg(r2)) && r1.n !== 0) continue;

    const [lo, hi] = ratCmp(r1, r2) <= 0 ? [r1, r2] : [r2, r1];
    const pairKey = fractionPairKey(lo, hi);
    if (recentPairs.includes(pairKey)) continue;

    return {
      r1: lo,
      r2: hi,
      a: ratNeg(ratAdd(lo, hi)),
      b: ratMul(lo, hi),
      level,
      attempts: 0,
      hintStep: 0,
    };
  }

  const r1 = makeRat(1, 3);
  const r2 = makeRat(1, 2);
  return {
    r1,
    r2,
    a: ratNeg(ratAdd(r1, r2)),
    b: ratMul(r1, r2),
    level,
    attempts: 0,
    hintStep: 0,
  };
}

export function generateEquation(settings, recentPairs = [], random = Math.random) {
  const level = settings.level;
  if (isFractionLevel(level)) {
    return generateFractionEquation(level, settings, recentPairs, random);
  }

  const maxAbs = LEVEL_LIMITS[level] || 15;
  const maxProduct = LEVEL_PRODUCT_LIMITS[level];
  const allowZero = settings.includeZero;
  const allowDouble = settings.includeDouble;
  const allowDiff = settings.includeDiffSquares;

  for (let attempt = 0; attempt < 90; attempt++) {
    let r1;
    let r2;
    const roll = random();

    if (allowZero && roll < 0.1) {
      r1 = 0;
      r2 = randInt(random, 1, maxAbs) * (random() < 0.5 ? -1 : 1);
    } else if (allowDouble && roll < 0.18) {
      const r = randInt(random, 1, Math.min(maxAbs, 20)) * (random() < 0.5 ? -1 : 1);
      r1 = r;
      r2 = r;
    } else if (allowDiff && roll < 0.26) {
      const k = randInt(random, 2, Math.min(maxAbs, 20));
      r1 = -k;
      r2 = k;
    } else if (level === "hard" || level === "extreme") {
      r1 = pickCompositeBiased(random, maxAbs);
      r2 = pickCompositeBiased(random, maxAbs);
    } else {
      r1 = randInt(random, 1, maxAbs) * (random() < 0.5 ? -1 : 1);
      r2 = randInt(random, 1, maxAbs) * (random() < 0.5 ? -1 : 1);
    }

    if (!allowZero && (r1 === 0 || r2 === 0)) continue;
    if (!allowDouble && r1 === r2) continue;
    if (!allowDiff && r1 === -r2 && r1 !== 0) continue;
    if (maxProduct !== undefined && Math.abs(r1 * r2) > maxProduct) continue;

    if (r1 > r2) [r1, r2] = [r2, r1];
    const pairKey = `${r1},${r2}`;
    if (recentPairs.includes(pairKey)) continue;

    return {
      r1: normalizeZero(r1),
      r2: normalizeZero(r2),
      a: normalizeZero(-(r1 + r2)),
      b: normalizeZero(r1 * r2),
      level,
      attempts: 0,
      hintStep: 0,
    };
  }

  let r1 = randInt(random, 1, Math.min(maxAbs, 9));
  let r2 = randInt(random, 1, Math.min(maxAbs, 9));
  if (!allowDouble && r1 === r2) r2 = r1 === 1 ? 2 : r1 - 1;
  if (!allowZero && (r1 === 0 || r2 === 0)) r2 = 1;
  const [lo, hi] = r1 <= r2 ? [r1, r2] : [r2, r1];
  return {
    r1: lo,
    r2: hi,
    a: normalizeZero(-(lo + hi)),
    b: normalizeZero(lo * hi),
    level,
    attempts: 0,
    hintStep: 0,
  };
}
