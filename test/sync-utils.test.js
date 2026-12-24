import { describe, expect, it } from "vitest";
import {
  canonicalSnapshot,
  longestRecordedStreak,
  mergeSyncSnapshots,
  storageStateFingerprint,
} from "../www/js/sync-utils.js";

describe("sync utilities", () => {
  it("canonicalizes snapshot metadata and sorts history", () => {
    const snapshot = canonicalSnapshot({
      state: { history: [
        { a: 1, b: 1, r1: -1, r2: -1, ts: 1 },
        { a: -3, b: 2, r1: 1, r2: 2, ts: 3 },
      ] },
      epoch: -1,
      updatedAt: "bad",
    });
    expect(snapshot.epoch).toBe(0);
    expect(snapshot.updatedAt).toBe(0);
    expect(snapshot.state.history.map((entry) => entry.ts)).toEqual([3, 1]);
  });

  it("creates stable storage fingerprints independent of active exercise", () => {
    const base = { history: [{ a: 1, b: 1, r1: -1, r2: -1, ts: 1 }], active: { r1: 2 } };
    const other = { history: [{ a: 1, b: 1, r1: -1, r2: -1, ts: 1 }], active: { r1: 4 } };
    expect(storageStateFingerprint(base)).toBe(storageStateFingerprint(other));
  });

  it("calculates consecutive recorded activity", () => {
    expect(longestRecordedStreak({
      "2026-12-20": 1,
      "2026-12-21": 2,
      "2026-12-23": 1,
    })).toBe(2);
  });

  it("merges distinct history entries", () => {
    const local = {
      state: { history: [{ id: "a", a: -2, b: 1, r1: 1, r2: 1, ts: 1, status: "correct", attempts: 1, timeMs: 1000 }] },
      epoch: 1,
      updatedAt: 10,
    };
    const remote = {
      state: { history: [{ id: "b", a: -3, b: 2, r1: 1, r2: 2, ts: 2, status: "hinted", attempts: 2, timeMs: 2000 }] },
      epoch: 1,
      updatedAt: 20,
    };
    const merged = mergeSyncSnapshots(local, remote, true);
    expect(merged.state.history.map((entry) => entry.id)).toEqual(["b", "a"]);
  });
});
