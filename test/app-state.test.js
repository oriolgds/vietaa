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

  it("defaults showChangelogOnStartup to false", () => {
    const state = createDefaultState();
    expect(state.settings.showChangelogOnStartup).toBe(false);
  });

  it("sanitizes showChangelogOnStartup to false when missing", () => {
    const state = sanitizeState({ settings: {} });
    expect(state.settings.showChangelogOnStartup).toBe(false);
  });

  it("sanitizes non-boolean showChangelogOnStartup to false", () => {
    const state = sanitizeState({ settings: { showChangelogOnStartup: "yes" } });
    expect(state.settings.showChangelogOnStartup).toBe(false);
  });

  it("preserves boolean showChangelogOnStartup values", () => {
    const state = sanitizeState({ settings: { showChangelogOnStartup: true } });
    expect(state.settings.showChangelogOnStartup).toBe(true);
  });
});
