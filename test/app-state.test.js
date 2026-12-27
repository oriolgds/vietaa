import { describe, expect, it } from "vitest";
import { createDefaultState, sanitizeState } from "../www/js/app-state.js";

describe("application state", () => {
  it("creates an independent default state", () => {
    const first = createDefaultState();
    const second = createDefaultState();
    first.stats.solved = 10;
    expect(second.stats.solved).toBe(0);
  });

  it("sanitizes malformed settings and stats", () => {
    const state = sanitizeState({
      settings: { level: "invalid", autoAdvanceMs: -100, lang: "fr" },
      stats: { solved: -2, attempts: "bad", perLevel: null },
      history: [{ a: 1, b: 2, r1: -1, r2: -2 }, null],
      eqCounter: -5,
    });
    expect(state.settings.level).toBe("medium");
    expect(state.settings.autoAdvanceMs).toBe(800);
    expect(state.settings.lang).toBe("es");
    expect(state.stats.solved).toBe(0);
    expect(state.stats.attempts).toBe(0);
    expect(state.history).toHaveLength(1);
    expect(state.eqCounter).toBe(0);
  });

  it("preserves valid active exercise drafts", () => {
    const state = sanitizeState({
      active: {
        a: -5,
        b: 6,
        r1: 2,
        r2: 3,
        level: "easy",
        attempts: 2,
        hintStep: 1,
        elapsedMs: 1500,
        draftR1: "2",
        draftR2: "3",
      },
    });
    expect(state.active).toMatchObject({
      r1: 2,
      r2: 3,
      level: "easy",
      attempts: 2,
      draftR1: "2",
      draftR2: "3",
    });
  });

  it("preserves rational active equations and history entries", () => {
    const state = sanitizeState({
      settings: { level: "fraction" },
      active: {
        a: { n: -5, d: 12 },
        b: { n: 1, d: 24 },
        r1: { n: 1, d: 3 },
        r2: { n: 1, d: 8 },
        level: "fraction",
        attempts: 1,
        hintStep: 0,
        elapsedMs: 900,
        draftR1: "1/3",
        draftR2: "1/8",
      },
      history: [{ a: { n: -5, d: 12 }, b: { n: 1, d: 24 }, r1: { n: 1, d: 3 }, r2: { n: 1, d: 8 } }],
    });
    expect(state.settings.level).toBe("fraction");
    expect(state.active.r1).toEqual({ n: 1, d: 3 });
    expect(state.active.a).toEqual({ n: -5, d: 12 });
    expect(state.history).toHaveLength(1);
    expect(state.stats.perLevel.fraction).toBeDefined();
    expect(state.stats.perLevel.boss).toBeDefined();
  });

  it("rejects malformed rational active equations", () => {
    const state = sanitizeState({
      active: { a: { n: 1, d: 0 }, b: 2, r1: 1, r2: 2, level: "boss" },
    });
    expect(state.active).toBeNull();
  });

  it("defaults showChangelogOnStartup to true", () => {
    const state = createDefaultState();
    expect(state.settings.showChangelogOnStartup).toBe(true);
  });

  it("sanitizes showChangelogOnStartup to true when missing", () => {
    const state = sanitizeState({ settings: {} });
    expect(state.settings.showChangelogOnStartup).toBe(true);
  });

  it("sanitizes non-boolean showChangelogOnStartup to true", () => {
    const state = sanitizeState({ settings: { showChangelogOnStartup: "yes" } });
    expect(state.settings.showChangelogOnStartup).toBe(true);
  });

  it("preserves boolean showChangelogOnStartup values", () => {
    const state = sanitizeState({ settings: { showChangelogOnStartup: true } });
    expect(state.settings.showChangelogOnStartup).toBe(true);
  });
});
