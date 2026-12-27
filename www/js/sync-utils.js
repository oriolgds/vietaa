import { sanitizeState } from "./app-state.js";

export function canonicalSnapshot(snapshot) {
  const canonical = {
    state: sanitizeState(snapshot.state),
    epoch: Math.max(0, Number(snapshot.epoch) || 0),
    updatedAt: Math.max(0, Number(snapshot.updatedAt) || 0),
  };
  canonical.state.active = null;
  canonical.state.history.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  canonical.state.stats.dailyActivity = Object.fromEntries(
    Object.entries(canonical.state.stats.dailyActivity).sort(([a], [b]) => a.localeCompare(b)),
  );
  return canonical;
}

export function storageStateFingerprint(value) {
  const canonical = sanitizeState(value);
  canonical.active = null;
  canonical.history.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  canonical.stats.dailyActivity = Object.fromEntries(
    Object.entries(canonical.stats.dailyActivity).sort(([a], [b]) => a.localeCompare(b)),
  );
  return JSON.stringify(canonical);
}

export function longestRecordedStreak(dailyActivity) {
  const days = Object.keys(dailyActivity).filter((day) => dailyActivity[day] > 0).sort();
  let longest = 0;
  let currentLength = 0;
  let previous = null;
  for (const day of days) {
    const date = new Date(`${day}T12:00:00Z`);
    const previousDate = previous ? new Date(`${previous}T12:00:00Z`) : null;
    if (previousDate && date - previousDate === 86400000) currentLength++;
    else currentLength = 1;
    longest = Math.max(longest, currentLength);
    previous = day;
  }
  return longest;
}

export function mergeSyncSnapshots(localSnapshot, remoteSnapshot, includeLocalOnEpochChange = false) {
  const local = canonicalSnapshot(localSnapshot);
  if (!remoteSnapshot) return local;
  const remote = canonicalSnapshot(remoteSnapshot);
  if (!includeLocalOnEpochChange && local.epoch !== remote.epoch) {
    return local.epoch > remote.epoch ? local : remote;
  }

  const historyById = new Map();
  for (const entry of [...local.state.history, ...remote.state.history]) {
    const id = typeof entry.id === "string"
      ? entry.id
      : JSON.stringify([entry.a, entry.b, entry.ts, entry.status]);
    if (!historyById.has(id)) historyById.set(id, entry);
  }
  const history = [...historyById.values()].sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
  const solvedEntries = history.filter((entry) => entry.status === "correct" || entry.status === "hinted");
  const summedAttempts = history.reduce((sum, entry) => sum + Math.max(0, Number(entry.attempts) || 0), 0);
  const summedTime = history.reduce((sum, entry) => sum + Math.max(0, Number(entry.timeMs) || 0), 0);
  const dailyActivity = { ...local.state.stats.dailyActivity };
  for (const [day, count] of Object.entries(remote.state.stats.dailyActivity)) {
    dailyActivity[day] = Math.max(Number(dailyActivity[day]) || 0, Number(count) || 0);
  }

  const perLevel = {};
  for (const level of ["easy", "medium", "hard", "extreme", "fraction", "boss"]) {
    const entries = solvedEntries.filter((entry) => entry.level === level);
    perLevel[level] = {
      solved: Math.max(entries.length, local.state.stats.perLevel[level].solved, remote.state.stats.perLevel[level].solved),
      timeMs: Math.max(
        entries.reduce((sum, entry) => sum + (Number(entry.timeMs) || 0), 0),
        local.state.stats.perLevel[level].timeMs,
        remote.state.stats.perLevel[level].timeMs,
      ),
    };
  }

  const stats = {
    solved: Math.max(solvedEntries.length, local.state.stats.solved, remote.state.stats.solved),
    attempts: Math.max(summedAttempts, local.state.stats.attempts, remote.state.stats.attempts),
    firstTry: Math.max(
      solvedEntries.filter((entry) => Number(entry.attempts) === 1).length,
      local.state.stats.firstTry,
      remote.state.stats.firstTry,
    ),
    streak: 0,
    bestStreak: Math.max(
      longestRecordedStreak(dailyActivity),
      local.state.stats.bestStreak,
      remote.state.stats.bestStreak,
    ),
    totalTimeMs: Math.max(summedTime, local.state.stats.totalTimeMs, remote.state.stats.totalTimeMs),
    perLevel,
    dailyActivity,
  };
  const mergedState = sanitizeState({
    ...local.state,
    history,
    stats,
    settings: local.state.settings,
    active: local.state.active,
    eqCounter: Math.max(local.state.eqCounter, remote.state.eqCounter),
  });
  return canonicalSnapshot({
    state: mergedState,
    epoch: Math.max(local.epoch, remote.epoch),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
  });
}
