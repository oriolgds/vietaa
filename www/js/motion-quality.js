export const PROFILE_LEVELS = Object.freeze({
  performance: 0,
  balanced: 1,
  enhanced: 2,
});

export function deriveInitialProfile({ deviceMemory, hardwareConcurrency, reducedMotion = false } = {}) {
  if (reducedMotion) return "performance";

  const memory = Number.isFinite(deviceMemory) && deviceMemory > 0 ? deviceMemory : null;
  const cores = Number.isFinite(hardwareConcurrency) && hardwareConcurrency > 0 ? hardwareConcurrency : null;

  if ((memory !== null && memory <= 2) || (cores !== null && cores <= 2)) return "performance";

  let weakSignals = 0;
  if (memory !== null && memory <= 4) weakSignals++;
  if (cores !== null && cores <= 4) weakSignals++;
  if (weakSignals >= 2) return "performance";

  if (memory !== null && memory >= 8 && cores !== null && cores >= 8) return "enhanced";
  return "balanced";
}

export function percentile(sortedValues, fraction) {
  if (!Array.isArray(sortedValues) || sortedValues.length === 0) return 0;
  const values = sortedValues.slice().sort((a, b) => a - b);
  const index = Math.min(values.length - 1, Math.max(0, Math.ceil(values.length * fraction) - 1));
  return values[index];
}

export function analyzeFrameWindows(intervals, cadenceHint = null) {
  const valid = Array.isArray(intervals)
    ? intervals.filter((value) => Number.isFinite(value) && value >= 8 && value <= 250)
    : [];
  if (valid.length < 8) {
    return { usable: false, cadence: cadenceHint || 16.67, droppedRatio: 0, p95: 0, p50: 0 };
  }

  const p50 = percentile(valid, 0.5);
  const p95 = percentile(valid, 0.95);
  const cadence = Number.isFinite(cadenceHint) && cadenceHint > 8
    ? cadenceHint
    : p50;
  const dropped = valid.filter((value) => value > cadence * 1.5).length;

  return {
    usable: true,
    cadence,
    droppedRatio: dropped / valid.length,
    p95,
    p50,
  };
}

export function createAdaptationState(profile, now = 0) {
  return {
    profile,
    ceiling: profile,
    poorWindows: 0,
    healthyWindows: 0,
    lastUpwardChange: -30000,
    now,
  };
}

export function processPerformanceWindow(state, metrics, now = 0, options = {}) {
  const next = { ...state, now };
  if (!metrics.usable || state.profile === "performance" && state.ceiling === "performance") {
    return next;
  }

  const severeThreshold = options.severeThreshold ?? 0.35;
  const healthyDroppedThreshold = options.healthyDroppedThreshold ?? 0.15;
  const recoveryCount = options.recoveryCount ?? 5;
  const cooldownMs = options.cooldownMs ?? 30000;
  const severe = metrics.droppedRatio > severeThreshold;
  const healthy = metrics.droppedRatio <= healthyDroppedThreshold &&
    (!metrics.p95 || metrics.p95 <= metrics.cadence * 1.5);

  if (severe) {
    next.poorWindows = next.poorWindows + 1;
    next.healthyWindows = 0;
    if (PROFILE_LEVELS[next.profile] > PROFILE_LEVELS.performance) {
      next.profile = next.profile === "enhanced" ? "balanced" : "performance";
    }
  } else if (!healthy) {
    next.poorWindows = next.poorWindows + 1;
    next.healthyWindows = 0;
    if (next.poorWindows >= 2 && PROFILE_LEVELS[next.profile] > PROFILE_LEVELS.performance) {
      next.profile = next.profile === "enhanced" ? "balanced" : "performance";
      next.poorWindows = 0;
    }
  } else {
    next.poorWindows = 0;
    next.healthyWindows = next.healthyWindows + 1;
    if (
      next.healthyWindows >= recoveryCount &&
      now - next.lastUpwardChange >= cooldownMs &&
      PROFILE_LEVELS[next.profile] < PROFILE_LEVELS[next.ceiling]
    ) {
      next.profile = next.profile === "performance" ? "balanced" : "enhanced";
      next.healthyWindows = 0;
      next.lastUpwardChange = now;
    }
  }

  return next;
}

export function ambientAnimationAllowed(ceiling = "balanced") {
  // Transient adaptive downgrades must not freeze ambient effects; only the
  // hardware-derived ceiling (weak device or reduced motion at startup) does.
  return ceiling !== "performance";
}

const PARTICLE_BUDGETS = Object.freeze({
  enhanced: Object.freeze({ success: 14, flameEmber: 12, flameRing: 2 }),
  balanced: Object.freeze({ success: 8, flameEmber: 5, flameRing: 1 }),
  performance: Object.freeze({ success: 3, flameEmber: 2, flameRing: 0 }),
});

function createController() {
  const root = typeof document !== "undefined" ? document.documentElement : null;
  const nav = typeof navigator !== "undefined" ? navigator : {};
  const reducedQuery = typeof window !== "undefined" && window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  const reducedMotion = Boolean(reducedQuery && reducedQuery.matches);
  const capabilities = {
    deviceMemory: Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null,
    hardwareConcurrency: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null,
    touch: Boolean(nav.maxTouchPoints > 0),
    reducedMotion,
  };
  const initial = deriveInitialProfile(capabilities);
  const ceiling = initial;
  let adaptation = createAdaptationState(initial);
  adaptation.ceiling = ceiling;

  const applyProfile = () => {
    if (root) {
      root.setAttribute("data-motion-quality", adaptation.profile);
      root.setAttribute("data-reduced-motion", reducedQuery && reducedQuery.matches ? "true" : "false");
    }
  };

  applyProfile();

  const activeSamples = new Map();
  let longTaskCount = 0;
  let longTaskObserver = null;

  const finishSample = (label) => {
    const sample = activeSamples.get(label);
    if (!sample) return;
    activeSamples.delete(label);
    if (sample.frameId !== null && typeof window !== "undefined" && window.cancelAnimationFrame) {
      window.cancelAnimationFrame(sample.frameId);
    }
    if (sample.timeoutId !== null) clearTimeout(sample.timeoutId);
    if (typeof document !== "undefined" && document.hidden) return;

    const metrics = analyzeFrameWindows(sample.intervals, sample.cadenceHint);
    if (longTaskCount > 0) {
      metrics.droppedRatio = Math.max(metrics.droppedRatio, 0.36);
      longTaskCount = 0;
    }
    if (metrics.usable) {
      const now = typeof performance !== "undefined" && performance.now
        ? performance.now()
        : 0;
      adaptation = processPerformanceWindow(adaptation, metrics, now);
      applyProfile();
    }
  };

  const beginSample = (label = "animation") => {
    if (typeof document !== "undefined" && document.hidden) return;
    if (reducedQuery && reducedQuery.matches) return;
    if (activeSamples.has(label)) return;

    const sample = {
      intervals: [],
      previousTimestamp: null,
      frameId: null,
      timeoutId: null,
      cadenceHint: null,
    };
    activeSamples.set(label, sample);

    const frame = (timestamp) => {
      if (typeof document !== "undefined" && document.hidden) {
        finishSample(label);
        return;
      }
      if (sample.previousTimestamp !== null) {
        const interval = timestamp - sample.previousTimestamp;
        if (interval > 0) sample.intervals.push(interval);
      }
      sample.previousTimestamp = timestamp;
      sample.frameId = window.requestAnimationFrame(frame);
    };

    try {
      sample.frameId = window.requestAnimationFrame(frame);
      sample.timeoutId = setTimeout(() => finishSample(label), 650);
    } catch (_error) {
      activeSamples.delete(label);
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        [...activeSamples.keys()].forEach(finishSample);
      }
    });
    window.addEventListener("pagehide", () => {
      [...activeSamples.keys()].forEach(finishSample);
    });
  }

  if (reducedQuery) {
    const onReducedMotionChange = (event) => {
      if (event.matches) {
        adaptation.profile = "performance";
        adaptation.ceiling = "performance";
      } else {
        adaptation.ceiling = ceiling;
        adaptation.profile = ceiling;
      }
      applyProfile();
    };
    if (typeof reducedQuery.addEventListener === "function") {
      reducedQuery.addEventListener("change", onReducedMotionChange);
    } else if (typeof reducedQuery.addListener === "function") {
      reducedQuery.addListener(onReducedMotionChange);
    }
  }

  if (typeof PerformanceObserver !== "undefined") {
    try {
      longTaskObserver = new PerformanceObserver((list) => {
        if (!document.hidden && list.getEntries().length) longTaskCount++;
      });
      longTaskObserver.observe({ entryTypes: ["longtask"] });
    } catch (_error) {
      longTaskObserver = null;
    }
  }

  const controller = {
    getProfile: () => adaptation.profile,
    getCapabilities: () => ({ ...capabilities, ceiling, profile: adaptation.profile }),
    getParticleBudget: (effect) => {
      if (effect === "success") return PARTICLE_BUDGETS[adaptation.profile].success;
      if (effect === "flameEmber") return PARTICLE_BUDGETS[adaptation.profile].flameEmber;
      if (effect === "flameRing") return PARTICLE_BUDGETS[adaptation.profile].flameRing;
      return 0;
    },
    shouldAnimate: (effect) => {
      if (reducedQuery && reducedQuery.matches) return false;
      if (effect === "ambient") return ambientAnimationAllowed(adaptation.ceiling);
      if (effect === "shockwave") return adaptation.profile !== "performance";
      if (effect === "continuousFlame") return adaptation.profile !== "performance";
      return true;
    },
    beginPerformanceSample: beginSample,
    endPerformanceSample: finishSample,
  };

  if (typeof window !== "undefined") window.VietaaMotion = controller;
  return controller;
}

export const VietaaMotion = createController();
