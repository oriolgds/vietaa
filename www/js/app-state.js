import { clamp, isRat, makeRat } from "./math-utils.js";

export function createDefaultState() {
  return {
    version: 2,
    history: [],
    stats: {
      solved: 0,
      attempts: 0,
      firstTry: 0,
      streak: 0,
      bestStreak: 0,
      totalTimeMs: 0,
      perLevel: {
        easy: { solved: 0, timeMs: 0 },
        medium: { solved: 0, timeMs: 0 },
        hard: { solved: 0, timeMs: 0 },
        extreme: { solved: 0, timeMs: 0 },
        fraction: { solved: 0, timeMs: 0 },
        boss: { solved: 0, timeMs: 0 },
      },
      dailyActivity: {},
    },
    settings: {
      level: "medium",
      includeZero: true,
      includeDouble: true,
      includeDiffSquares: true,
      showTimer: false,
      autoAdvance: false,
      autoAdvanceMs: 1200,
      showGraph: true,
      sound: false,
      customKeypad: "auto",
      theme: "system",
      lang: "es",
      remindersEnabled: false,
      reminderPromptDismissed: false,
      showChangelogOnStartup: true,
    },
    active: null,
    eqCounter: 0,
  };
}

export function sanitizeState(raw) {
  const def = createDefaultState();
  if (!raw || typeof raw !== "object") return def;

  const rs = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
  const validLevels = ["easy", "medium", "hard", "extreme", "fraction", "boss"];
  const validThemes = ["system", "dark", "light"];
  const validKp = ["auto", "on", "off"];

  const settings = {
    level: validLevels.includes(rs.level) ? rs.level : def.settings.level,
    includeZero: typeof rs.includeZero === "boolean" ? rs.includeZero : def.settings.includeZero,
    includeDouble: typeof rs.includeDouble === "boolean" ? rs.includeDouble : def.settings.includeDouble,
    includeDiffSquares: typeof rs.includeDiffSquares === "boolean" ? rs.includeDiffSquares : def.settings.includeDiffSquares,
    showTimer: typeof rs.showTimer === "boolean" ? rs.showTimer : def.settings.showTimer,
    autoAdvance: typeof rs.autoAdvance === "boolean" ? rs.autoAdvance : def.settings.autoAdvance,
    autoAdvanceMs: clamp(rs.autoAdvanceMs, 800, 3000, def.settings.autoAdvanceMs),
    showGraph: typeof rs.showGraph === "boolean" ? rs.showGraph : def.settings.showGraph,
    sound: typeof rs.sound === "boolean" ? rs.sound : def.settings.sound,
    customKeypad: validKp.includes(rs.customKeypad) ? rs.customKeypad : def.settings.customKeypad,
    theme: validThemes.includes(rs.theme) ? rs.theme : def.settings.theme,
    lang: rs.lang === "en" ? "en" : "es",
    remindersEnabled: typeof rs.remindersEnabled === "boolean" ? rs.remindersEnabled : false,
    reminderPromptDismissed: typeof rs.reminderPromptDismissed === "boolean" ? rs.reminderPromptDismissed : false,
    showChangelogOnStartup: typeof rs.showChangelogOnStartup === "boolean" ? rs.showChangelogOnStartup : true,
  };

  const st = raw.stats && typeof raw.stats === "object" ? raw.stats : {};
  const pl = st.perLevel && typeof st.perLevel === "object" ? st.perLevel : {};
  const daily = st.dailyActivity && typeof st.dailyActivity === "object" ? { ...st.dailyActivity } : {};
  const stats = {
    solved: Math.max(0, Math.floor(Number(st.solved) || 0)),
    attempts: Math.max(0, Math.floor(Number(st.attempts) || 0)),
    firstTry: Math.max(0, Math.floor(Number(st.firstTry) || 0)),
    streak: Math.max(0, Math.floor(Number(st.streak) || 0)),
    bestStreak: Math.max(0, Math.floor(Number(st.bestStreak) || 0)),
    totalTimeMs: Math.max(0, Number(st.totalTimeMs) || 0),
    perLevel: {
      easy: { solved: Math.max(0, Math.floor(Number(pl.easy?.solved) || 0)), timeMs: Math.max(0, Number(pl.easy?.timeMs) || 0) },
      medium: { solved: Math.max(0, Math.floor(Number(pl.medium?.solved) || 0)), timeMs: Math.max(0, Number(pl.medium?.timeMs) || 0) },
      hard: { solved: Math.max(0, Math.floor(Number(pl.hard?.solved) || 0)), timeMs: Math.max(0, Number(pl.hard?.timeMs) || 0) },
      extreme: { solved: Math.max(0, Math.floor(Number(pl.extreme?.solved) || 0)), timeMs: Math.max(0, Number(pl.extreme?.timeMs) || 0) },
      fraction: { solved: Math.max(0, Math.floor(Number(pl.fraction?.solved) || 0)), timeMs: Math.max(0, Number(pl.fraction?.timeMs) || 0) },
      boss: { solved: Math.max(0, Math.floor(Number(pl.boss?.solved) || 0)), timeMs: Math.max(0, Number(pl.boss?.timeMs) || 0) },
    },
    dailyActivity: daily,
  };

  const isScalar = (x) => typeof x === "number" || isRat(x);
  const history = Array.isArray(raw.history)
    ? raw.history.filter((h) => h && isScalar(h.a) && isScalar(h.b) && isScalar(h.r1) && isScalar(h.r2))
    : [];

  const normScalar = (x) => {
    if (typeof x === "number" && Number.isInteger(x)) return x;
    if (isRat(x)) return makeRat(x.n, x.d);
    return null;
  };

  let active = null;
  if (raw.active && typeof raw.active === "object") {
    const ac = raw.active;
    const a = normScalar(ac.a);
    const b = normScalar(ac.b);
    const r1 = normScalar(ac.r1);
    const r2 = normScalar(ac.r2);
    if (a !== null && b !== null && r1 !== null && r2 !== null) {
      active = {
        a,
        b,
        r1,
        r2,
        level: validLevels.includes(ac.level) ? ac.level : settings.level,
        attempts: Math.max(0, Math.floor(Number(ac.attempts) || 0)),
        hintStep: clamp(ac.hintStep, 0, 3, 0),
        elapsedMs: Math.max(0, Number(ac.elapsedMs) || 0),
        draftR1: typeof ac.draftR1 === "string" ? ac.draftR1.slice(0, 12) : "",
        draftR2: typeof ac.draftR2 === "string" ? ac.draftR2.slice(0, 12) : "",
      };
    }
  }

  return {
    version: 2,
    history,
    stats,
    settings,
    active,
    eqCounter: Math.max(0, Math.floor(Number(raw.eqCounter) || history.length + (active ? 1 : 0))),
  };
}
