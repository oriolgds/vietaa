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

export function generateEquation(settings, recentPairs = [], random = Math.random) {
  const level = settings.level;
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
