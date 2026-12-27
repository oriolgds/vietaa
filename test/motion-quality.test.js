import { describe, expect, it } from "vitest";
import {
  ambientAnimationAllowed,
  analyzeFrameWindows,
  createAdaptationState,
  deriveInitialProfile,
  processPerformanceWindow,
  percentile,
  PROFILE_LEVELS,
} from "../www/js/motion-quality.js";

describe("adaptive motion capability scoring", () => {
  it("defaults to balanced when hardware information is missing", () => {
    expect(deriveInitialProfile({})).toBe("balanced");
  });

  it("handles missing memory or cores independently", () => {
    expect(deriveInitialProfile({ hardwareConcurrency: 12 })).toBe("balanced");
    expect(deriveInitialProfile({ deviceMemory: 8 })).toBe("balanced");
  });

  it("ignores invalid and non-positive hardware hints", () => {
    expect(deriveInitialProfile({
      deviceMemory: 0,
      hardwareConcurrency: Number.NaN,
    })).toBe("balanced");
  });

  it("selects performance for very limited hardware", () => {
    expect(deriveInitialProfile({ deviceMemory: 2, hardwareConcurrency: 4 })).toBe("performance");
    expect(deriveInitialProfile({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe("performance");
  });

  it("selects enhanced for high-capability hardware", () => {
    expect(deriveInitialProfile({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe("enhanced");
  });

  it("selects performance for conflicting weak signals", () => {
    expect(deriveInitialProfile({ deviceMemory: 4, hardwareConcurrency: 4 })).toBe("performance");
    expect(deriveInitialProfile({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe("balanced");
  });

  it("gives reduced motion highest priority", () => {
    expect(deriveInitialProfile({
      deviceMemory: 16,
      hardwareConcurrency: 12,
      reducedMotion: true,
    })).toBe("performance");
  });
});

describe("ambient animation gating", () => {
  it("keeps ambient effects running through transient profile downgrades", () => {
    expect(ambientAnimationAllowed("enhanced")).toBe(true);
    expect(ambientAnimationAllowed("balanced")).toBe(true);
  });

  it("disables ambient effects only at the performance ceiling", () => {
    expect(ambientAnimationAllowed("performance")).toBe(false);
    expect(ambientAnimationAllowed()).toBe(true);
    expect(ambientAnimationAllowed(undefined)).toBe(true);
  });
});

describe("frame-window analysis", () => {
  it("calculates p50 and p95 percentiles", () => {
    expect(percentile([100, 20, 40, 10], 0.5)).toBe(20);
    expect(percentile([100, 20, 40, 10], 0.95)).toBe(100);
    expect(percentile([], 0.95)).toBe(0);
  });

  it("rejects windows that are too short or contain unusable intervals", () => {
    expect(analyzeFrameWindows([16, 17, 18]).usable).toBe(false);
    expect(analyzeFrameWindows([NaN, Infinity, -1, 4]).usable).toBe(false);
  });

  it("estimates cadence and dropped-frame ratio", () => {
    const intervals = [
      ...Array(12).fill(16),
      ...Array(8).fill(40),
    ];
    const metrics = analyzeFrameWindows(intervals);
    expect(metrics.usable).toBe(true);
    expect(metrics.cadence).toBe(16);
    expect(metrics.droppedRatio).toBeGreaterThan(0.35);
    expect(metrics.p95).toBe(40);
  });

  it("uses a supplied cadence hint for display-rate-aware analysis", () => {
    const metrics = analyzeFrameWindows(Array(20).fill(16.67), 16.67);
    expect(metrics.cadence).toBe(16.67);
    expect(metrics.droppedRatio).toBe(0);
  });
});

describe("adaptive motion runtime adaptation", () => {
  it("degrades after sustained poor representative windows", () => {
    let state = createAdaptationState("enhanced");
    state.ceiling = "enhanced";
    const poor = analyzeFrameWindows(
      Array.from({ length: 20 }, (_, index) => index < 4 ? 80 : 16)
    );
    state = processPerformanceWindow(state, poor, 1000);
    expect(state.profile).toBe("enhanced");
    state = processPerformanceWindow(state, poor, 2000);
    expect(state.profile).toBe("balanced");
  });

  it("downgrades immediately when a window exceeds the severe drop threshold", () => {
    let state = createAdaptationState("enhanced");
    state.ceiling = "enhanced";
    const severe = analyzeFrameWindows([
      ...Array(8).fill(80),
      ...Array(12).fill(16),
    ]);
    state = processPerformanceWindow(state, severe, 1000);
    expect(state.profile).toBe("balanced");
  });

  it("does not downgrade until a poor window is sustained", () => {
    let state = createAdaptationState("enhanced");
    state.ceiling = "enhanced";
    const poor = analyzeFrameWindows([
      ...Array(4).fill(80),
      ...Array(16).fill(16),
    ]);
    state = processPerformanceWindow(state, poor, 1000);
    expect(state.profile).toBe("enhanced");
    expect(state.poorWindows).toBe(1);
  });

  it("resets poor-window hysteresis after healthy rendering", () => {
    let state = createAdaptationState("enhanced");
    state.ceiling = "enhanced";
    const poor = analyzeFrameWindows([
      ...Array(4).fill(80),
      ...Array(16).fill(16),
    ]);
    const healthy = analyzeFrameWindows(Array(20).fill(16));
    state = processPerformanceWindow(state, poor, 1000);
    state = processPerformanceWindow(state, healthy, 2000);
    expect(state.poorWindows).toBe(0);
    expect(state.healthyWindows).toBe(1);
  });

  it("keeps performance mode sticky at the lowest profile", () => {
    const state = createAdaptationState("performance");
    state.ceiling = "performance";
    const severe = analyzeFrameWindows(Array(20).fill(80));
    expect(processPerformanceWindow(state, severe, 1000).profile).toBe("performance");
  });

  it("recovers only after five healthy windows and cooldown", () => {
    let state = createAdaptationState("balanced");
    state.ceiling = "enhanced";
    state.lastUpwardChange = -30000;
    const healthy = analyzeFrameWindows(Array(20).fill(16));
    for (let i = 1; i <= 4; i++) {
      state = processPerformanceWindow(state, healthy, i * 1000);
    }
    expect(state.profile).toBe("balanced");
    state = processPerformanceWindow(state, healthy, 40000);
    expect(state.profile).toBe("enhanced");
  });

  it("respects cooldown on upgrades", () => {
    let state = createAdaptationState("balanced");
    state.ceiling = "enhanced";
    state.lastUpwardChange = 30000;
    const healthy = analyzeFrameWindows(Array(20).fill(16));
    for (let i = 1; i <= 5; i++) {
      state = processPerformanceWindow(state, healthy, 31000 + i * 1000);
    }
    expect(state.profile).toBe("balanced");
  });

  it("never recovers above the hardware-derived ceiling", () => {
    let state = createAdaptationState("balanced");
    state.ceiling = "balanced";
    const healthy = analyzeFrameWindows(Array(20).fill(16));
    for (let i = 1; i <= 6; i++) {
      state = processPerformanceWindow(state, healthy, i * 1000);
    }
    expect(state.profile).toBe("balanced");
  });
});
