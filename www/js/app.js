(async () => {
      "use strict";

      await window.__langReady;

      /* ============================================================
         CONSTANTS & I18N DICTIONARY
         ============================================================ */
      const STORAGE_KEY = "vietaa:state:v2";
      const LEGACY_KEY = "vieta_infinite_state_v2";
      const SYNC_STORAGE_KEY = "vietaa:sync:v1";
      const SYNC_API_BASE = window.Capacitor ? "https://vietaa.pages.dev/api/sync" : "/api/sync";
      const SYNC_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz";
      const LIVE_SYNC_PROTOCOL = "vietaa-live-v1";
      const LIVE_SETTINGS_KEYS = [
        "level", "includeZero", "includeDouble", "includeDiffSquares",
        "showTimer", "autoAdvance", "autoAdvanceMs", "showGraph", "customKeypad"
      ];
      const SYNC_KDF_ITERATIONS = 600000;
      const REMINDER_SUBSCRIPTION_KEY = "vietaa:reminders:subscriptionId";
      const REMINDER_API_BASE = "/api/reminders";
      const MINUS = "\u2212";

      /* --- Update system constants --- */
      const UPDATE_STORAGE_KEY = "vietaa:update:cachedVersion";
      const UPDATE_HTML_KEY = "vietaa:update:cachedHtml";
      const UPDATE_MANIFEST_URL = "https://vietaa.pages.dev/version.json";
      const APP_SHARE_URL = document.querySelector('link[rel="canonical"]')?.href || window.location.href;

      const LEVEL_LIMITS = {
        easy: 9,
        medium: 15,
        hard: 24,
        extreme: 36
      };

      const LEVEL_PRODUCT_LIMITS = {
        easy: 81,
        medium: 100
      };

      const I18N = {
        es: window.__I18N_ES || {},
        en: window.__I18N_EN || {}
      };

      /* ============================================================
         DEFAULT STATE & PERSISTENCE
         ============================================================ */
      function createDefaultState() {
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
              extreme: { solved: 0, timeMs: 0 }
            },
            dailyActivity: {}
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
            reminderPromptDismissed: false
          },
          active: null,
          eqCounter: 0
        };
      }

      /* ============================================================
         UPDATE SYSTEM — check / download / apply remote updates
         ============================================================ */
      let updateChecking = false;

      function tUpdate() {
        return t().update;
      }

      function showUpdateModal() {
        if (!el.updateModal || !el.btnUpdate) return;
        const L = tUpdate();
        if (el.updateTitle) el.updateTitle.textContent = L.title;
        if (el.updateBody) el.updateBody.textContent = L.body;
        if (el.btnUpdateClose) el.btnUpdateClose.textContent = L.close;
        if (el.btnUpdateUpgrade) el.btnUpdateUpgrade.textContent = L.upgrade;
        el.updateModal.classList.add("open");
        el.backdrop.classList.add("open");
        el.body.classList.add("scroll-locked");
        el.btnUpdate.setAttribute("aria-expanded", "true");
        activeDrawerId = "update-modal";
        pauseAutoAdvance();
      }

      function hideUpdateModal() {
        if (!el.updateModal) return;
        el.updateModal.classList.remove("open");
        el.backdrop.classList.remove("open");
        el.body.classList.remove("scroll-locked");
        if (el.btnUpdate) el.btnUpdate.setAttribute("aria-expanded", "false");
        activeDrawerId = null;
        resumeAutoAdvance();
      }

      async function checkForUpdate() {
        // Update button/modal only make sense on native builds; skip on web
        if (!window.Capacitor) return;
        if (updateChecking) return;
        updateChecking = true;

        try {
          const manifestRes = await fetch(UPDATE_MANIFEST_URL, { cache: "no-cache" });
          if (!manifestRes.ok) throw new Error("manifest fetch failed");
          const manifest = await manifestRes.json();
          const remoteVersion = String(manifest.version || "");

          const cachedVersion = localStorage.getItem(UPDATE_STORAGE_KEY);

          if (remoteVersion && remoteVersion !== cachedVersion) {
            // New version available — show the green update button
            if (el.btnUpdate) {
              el.btnUpdate.style.display = "flex";
              el.btnUpdate.classList.add("show-dot");
            }
          } else {
            // Already up to date
            if (el.btnUpdate) el.btnUpdate.style.display = "none";
          }
        } catch (err) {
          // Silent fail — user may be offline; bundled app still works
          console.warn("[vietaa] update check failed:", err);
        } finally {
          updateChecking = false;
        }
      }

      async function applyUpdate() {
        if (!el.btnUpdateUpgrade) return;
        const L = tUpdate();

        // Show "checking" state on the upgrade button while we download
        const origLabel = el.btnUpdateUpgrade.textContent;
        el.btnUpdateUpgrade.textContent = L.checking;
        el.btnUpdateUpgrade.disabled = true;

        try {
          const manifestRes = await fetch(UPDATE_MANIFEST_URL, { cache: "no-cache" });
          if (!manifestRes.ok) throw new Error("manifest fetch failed");
          const manifest = await manifestRes.json();
          const htmlUrl = manifest.htmlUrl;

          if (!htmlUrl) throw new Error("no htmlUrl in manifest");

          const htmlRes = await fetch(htmlUrl, { cache: "no-cache" });
          if (!htmlRes.ok) throw new Error("html fetch failed");
          const html = await htmlRes.text();

          // Cache the remote HTML and version in localStorage
          localStorage.setItem(UPDATE_HTML_KEY, html);
          localStorage.setItem(UPDATE_STORAGE_KEY, String(manifest.version || ""));

          hideUpdateModal();

          // Apply the update by replacing the current document with the cached remote HTML
          document.open();
          document.write(html);
          document.close();
        } catch (err) {
          console.warn("[vietaa] apply update failed:", err);
          el.btnUpdateUpgrade.textContent = origLabel;
          el.btnUpdateUpgrade.disabled = false;
          // Optionally show a toast here; for now just fail silently
        }
      }

      function todayKey(offsetDays = 0) {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() + offsetDays);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
      }

      function calculateDayStreak() {
        const daily = state.stats.dailyActivity || {};
        let streak = 0;
        // Start from today; if no activity today, start from yesterday
        let offset = 0;
        if (!daily[todayKey(0)]) offset = 1;
        for (let i = offset; i < 3650; i++) {
          if (daily[todayKey(-i)]) {
            streak++;
          } else {
            break;
          }
        }
        return streak;
      }

      function clamp(val, min, max, fallback) {
        const n = Number(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
      }

      function sanitizeState(raw) {
        const def = createDefaultState();
        if (!raw || typeof raw !== "object") return def;

        const rs = raw.settings && typeof raw.settings === "object" ? raw.settings : {};
        const validLevels = ["easy", "medium", "hard", "extreme"];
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
          reminderPromptDismissed: typeof rs.reminderPromptDismissed === "boolean" ? rs.reminderPromptDismissed : false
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
            extreme: { solved: Math.max(0, Math.floor(Number(pl.extreme?.solved) || 0)), timeMs: Math.max(0, Number(pl.extreme?.timeMs) || 0) }
          },
          dailyActivity: daily
        };

        const history = Array.isArray(raw.history)
          ? raw.history.filter((h) => h && typeof h.a === "number" && typeof h.b === "number" && typeof h.r1 === "number" && typeof h.r2 === "number")
          : [];

        let active = null;
        if (raw.active && typeof raw.active === "object") {
          const ac = raw.active;
          if (Number.isInteger(ac.a) && Number.isInteger(ac.b) && Number.isInteger(ac.r1) && Number.isInteger(ac.r2)) {
            active = {
              a: ac.a,
              b: ac.b,
              r1: ac.r1,
              r2: ac.r2,
              level: validLevels.includes(ac.level) ? ac.level : settings.level,
              attempts: Math.max(0, Math.floor(Number(ac.attempts) || 0)),
              hintStep: clamp(ac.hintStep, 0, 3, 0),
              elapsedMs: Math.max(0, Number(ac.elapsedMs) || 0),
              draftR1: typeof ac.draftR1 === "string" ? ac.draftR1.slice(0, 6) : "",
              draftR2: typeof ac.draftR2 === "string" ? ac.draftR2.slice(0, 6) : ""
            };
          }
        }

        return {
          version: 2,
          history,
          stats,
          settings,
          active,
          eqCounter: Math.max(0, Math.floor(Number(raw.eqCounter) || history.length + (active ? 1 : 0)))
        };
      }

      function loadState() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (raw) return sanitizeState(JSON.parse(raw));

          // Non-destructive migration from legacy key if present
          const legacyRaw = localStorage.getItem(LEGACY_KEY);
          if (legacyRaw) {
            const old = JSON.parse(legacyRaw);
            const mappedLevel = old.level === "basic" ? "easy" : old.level === "intermediate" ? "medium" : old.level === "hard" ? "hard" : "medium";
            const migrated = createDefaultState();
            migrated.settings.level = mappedLevel;
            if (old.theme === "dark" || old.theme === "light") migrated.settings.theme = old.theme;
            if (typeof old.showTimer === "boolean") migrated.settings.showTimer = old.showTimer;
            if (typeof old.autoAdvance === "boolean") migrated.settings.autoAdvance = old.autoAdvance;
            if (old.stats) {
              migrated.stats.solved = Math.max(0, Number(old.stats.solved) || 0);
              migrated.stats.streak = Math.max(0, Number(old.stats.streak) || 0);
              migrated.stats.bestStreak = Math.max(0, Number(old.stats.bestStreak) || 0);
              migrated.stats.totalTimeMs = Math.max(0, Number(old.stats.totalTimeMs) || 0);
              migrated.stats.attempts = Math.max(0, Number(old.stats.totalTries) || 0);
            }
            return migrated;
          }
        } catch (err) {
          // Recover cleanly if localStorage is corrupt or disabled
        }
        return createDefaultState();
      }

      let suppressLivePublish = false;

      function saveState() {
        try {
          if (current && status === "active") {
            state.active = {
              a: current.a,
              b: current.b,
              r1: current.r1,
              r2: current.r2,
              level: current.level,
              attempts: current.attempts,
              hintStep: current.hintStep,
              elapsedMs: getElapsedMs(),
              draftR1: el.input1.value,
              draftR2: el.input2.value
            };
          } else {
            state.active = null;
          }
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
          syncMeta.updatedAt = Date.now();
          persistSyncMeta();
          scheduleCloudSync();
          if (!suppressLivePublish) scheduleLivePublish();
        } catch (err) {
          // Ignore quota/privacy restrictions
        }
      }

      function loadSyncMeta() {
        try {
          const raw = localStorage.getItem(SYNC_STORAGE_KEY);
          const value = raw ? JSON.parse(raw) : {};
          const code = typeof value.code === "string" && /^[23456789A-HJ-NP-Za-hj-np-z]{8}$/.test(value.code)
            ? value.code
            : "";
          return {
            code,
            epoch: Math.max(0, Number(value.epoch) || 0),
            updatedAt: Math.max(0, Number(value.updatedAt) || 0),
            initialized: value.initialized === true
          };
        } catch (err) {
          console.error("[vietaa] sync settings could not be loaded:", err);
          return { code: "", epoch: 0, updatedAt: 0, initialized: false };
        }
      }

      function persistSyncMeta() {
        const serialized = JSON.stringify(syncMeta);
        if (localStorage.getItem(SYNC_STORAGE_KEY) !== serialized) {
          localStorage.setItem(SYNC_STORAGE_KEY, serialized);
        }
      }

      function base64UrlEncode(value) {
        const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
      }

      function base64UrlDecode(value) {
        const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
        const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
        return Uint8Array.from(binary, (char) => char.charCodeAt(0));
      }

      let derivedSyncKeys = null;
      async function getSyncKeys(code) {
        if (derivedSyncKeys && derivedSyncKeys.code === code) return derivedSyncKeys;
        const roomDigest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(`vietaa-sync-v1:${code}`)
        );
        const roomId = base64UrlEncode(roomDigest);
        const password = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode(code),
          "PBKDF2",
          false,
          ["deriveBits"]
        );
        const material = await crypto.subtle.deriveBits({
          name: "PBKDF2",
          salt: roomDigest,
          iterations: SYNC_KDF_ITERATIONS,
          hash: "SHA-256"
        }, password, 512);
        const bytes = new Uint8Array(material);
        const encryptionKey = await crypto.subtle.importKey(
          "raw",
          bytes.slice(0, 32),
          { name: "AES-GCM" },
          false,
          ["encrypt", "decrypt"]
        );
        const proofKey = await crypto.subtle.importKey(
          "raw",
          bytes.slice(32),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"]
        );
        const proof = base64UrlEncode(await crypto.subtle.sign(
          "HMAC",
          proofKey,
          new TextEncoder().encode(roomId)
        ));
        derivedSyncKeys = { code, roomId, encryptionKey, proof };
        return derivedSyncKeys;
      }

      async function encryptSyncSnapshot(snapshot, keys) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const plaintext = new TextEncoder().encode(JSON.stringify(snapshot));
        const ciphertext = await crypto.subtle.encrypt({
          name: "AES-GCM",
          iv,
          additionalData: new TextEncoder().encode(keys.roomId)
        }, keys.encryptionKey, plaintext);
        return JSON.stringify({
          iv: base64UrlEncode(iv),
          ciphertext: base64UrlEncode(ciphertext)
        });
      }

      async function decryptSyncSnapshot(payload, keys) {
        const envelope = JSON.parse(payload);
        if (!envelope || typeof envelope.iv !== "string" || typeof envelope.ciphertext !== "string") {
          throw new Error("Invalid encrypted sync record.");
        }
        const plaintext = await crypto.subtle.decrypt({
          name: "AES-GCM",
          iv: base64UrlDecode(envelope.iv),
          additionalData: new TextEncoder().encode(keys.roomId)
        }, keys.encryptionKey, base64UrlDecode(envelope.ciphertext));
        const parsed = JSON.parse(new TextDecoder().decode(plaintext));
        if (!parsed || typeof parsed !== "object" || !parsed.state || typeof parsed.state !== "object") {
          throw new Error("Invalid decrypted sync state.");
        }
        return {
          state: sanitizeState(parsed.state),
          epoch: Math.max(0, Number(parsed.epoch) || 0),
          updatedAt: Math.max(0, Number(parsed.updatedAt) || 0)
        };
      }

      async function encryptLiveSnapshot(snapshot, keys) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const plaintext = new TextEncoder().encode(JSON.stringify(snapshot));
        const ciphertext = await crypto.subtle.encrypt({
          name: "AES-GCM",
          iv,
          additionalData: new TextEncoder().encode(`${keys.roomId}:live-v1`)
        }, keys.encryptionKey, plaintext);
        return {
          iv: base64UrlEncode(iv),
          ciphertext: base64UrlEncode(ciphertext)
        };
      }

      async function decryptLiveSnapshot(payload, keys) {
        if (!payload || typeof payload.iv !== "string" || typeof payload.ciphertext !== "string") {
          throw new Error("Invalid encrypted live sync state.");
        }
        const plaintext = await crypto.subtle.decrypt({
          name: "AES-GCM",
          iv: base64UrlDecode(payload.iv),
          additionalData: new TextEncoder().encode(`${keys.roomId}:live-v1`)
        }, keys.encryptionKey, base64UrlDecode(payload.ciphertext));
        return sanitizeLiveSnapshot(JSON.parse(new TextDecoder().decode(plaintext)));
      }

      function createSyncSnapshot() {
        const snapshotState = sanitizeState(state);
        snapshotState.active = null;
        snapshotState.settings = createDefaultState().settings;
        return {
          state: snapshotState,
          epoch: syncMeta.epoch,
          updatedAt: syncMeta.updatedAt
        };
      }

      function canonicalSnapshot(snapshot) {
        const canonical = {
          state: sanitizeState(snapshot.state),
          epoch: Math.max(0, Number(snapshot.epoch) || 0),
          updatedAt: Math.max(0, Number(snapshot.updatedAt) || 0)
        };
        canonical.state.active = null;
        canonical.state.history.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
        canonical.state.stats.dailyActivity = Object.fromEntries(
          Object.entries(canonical.state.stats.dailyActivity).sort(([a], [b]) => a.localeCompare(b))
        );
        return canonical;
      }

      function storageStateFingerprint(value) {
        const canonical = sanitizeState(value);
        canonical.active = null;
        canonical.history.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
        canonical.stats.dailyActivity = Object.fromEntries(
          Object.entries(canonical.stats.dailyActivity).sort(([a], [b]) => a.localeCompare(b))
        );
        return JSON.stringify(canonical);
      }

      function longestRecordedStreak(dailyActivity) {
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

      function mergeSyncSnapshots(localSnapshot, remoteSnapshot, includeLocalOnEpochChange = false) {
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
        for (const level of ["easy", "medium", "hard", "extreme"]) {
          const entries = solvedEntries.filter((entry) => entry.level === level);
          perLevel[level] = {
            solved: Math.max(
              entries.length,
              local.state.stats.perLevel[level].solved,
              remote.state.stats.perLevel[level].solved
            ),
            timeMs: Math.max(
              entries.reduce((sum, entry) => sum + (Number(entry.timeMs) || 0), 0),
              local.state.stats.perLevel[level].timeMs,
              remote.state.stats.perLevel[level].timeMs
            )
          };
        }

        const stats = {
          solved: Math.max(solvedEntries.length, local.state.stats.solved, remote.state.stats.solved),
          attempts: Math.max(summedAttempts, local.state.stats.attempts, remote.state.stats.attempts),
          firstTry: Math.max(
            solvedEntries.filter((entry) => Number(entry.attempts) === 1).length,
            local.state.stats.firstTry,
            remote.state.stats.firstTry
          ),
          streak: 0,
          bestStreak: Math.max(
            longestRecordedStreak(dailyActivity),
            local.state.stats.bestStreak,
            remote.state.stats.bestStreak
          ),
          totalTimeMs: Math.max(summedTime, local.state.stats.totalTimeMs, remote.state.stats.totalTimeMs),
          perLevel,
          dailyActivity
        };
        const mergedState = sanitizeState({
          ...local.state,
          history,
          stats,
          settings: local.state.settings,
          active: local.state.active,
          eqCounter: Math.max(local.state.eqCounter, remote.state.eqCounter)
        });
        return canonicalSnapshot({
          state: mergedState,
          epoch: Math.max(local.epoch, remote.epoch),
          updatedAt: Math.max(local.updatedAt, remote.updatedAt)
        });
      }

      let syncMeta = loadSyncMeta();
      let syncInFlight = false;
      let syncQueued = false;
      let syncDebounceId = null;
      let syncPollId = null;
      let syncStatusKey = "";
      let liveSocket = null;
      let liveSocketCode = "";
      let liveSocketGeneration = 0;
      let liveReconnectTimeout = null;
      let livePingInterval = null;
      let liveReconnectDelay = 1000;
      let liveInitialSnapshotReceived = false;
      let liveLastSequence = 0;
      let liveQueuedRevision = 0;
      let liveAcknowledgedRevision = 0;
      let livePendingSnapshot = null;
      let liveSendChain = Promise.resolve();
      let liveReceiveChain = Promise.resolve();
      const liveSenderId = base64UrlEncode(crypto.getRandomValues(new Uint8Array(16)));
      let liveNeedsPublish = false;

      function setSyncStatus(key) {
        syncStatusKey = key;
        const working = key === "creating" || key === "syncing";
        if (el.btnSyncCreate) el.btnSyncCreate.disabled = working;
        if (el.btnSyncJoin) el.btnSyncJoin.disabled = working;
        if (el.syncStatusText) el.syncStatusText.textContent = key ? (t().sync || {})[key] || key : "";
        if (el.syncStatusIcon) {
          el.syncStatusIcon.hidden = !key;
          el.syncStatusIcon.classList.toggle("is-spinning", working);
        }
      }

      function updateSyncControls() {
        if (!el.syncCodeInput) return;
        if (syncMeta.code && document.activeElement !== el.syncCodeInput) {
          el.syncCodeInput.value = syncMeta.code;
        }
        setSyncStatus(syncStatusKey);
      }

      function updateStateFromSync(snapshot) {
        const currentActive = state.active;
        const currentSettings = state.settings;
        state = sanitizeState(snapshot.state);
        state.active = currentActive;
        state.settings = currentSettings;
        state.stats.streak = calculateDayStreak();
        syncMeta.epoch = snapshot.epoch;
        syncMeta.updatedAt = snapshot.updatedAt;
        persistSyncMeta();
        const storedState = localStorage.getItem(STORAGE_KEY);
        let progressChanged = !storedState;
        if (storedState) {
          try {
            progressChanged = storageStateFingerprint(JSON.parse(storedState)) !== storageStateFingerprint(state);
          } catch (error) {
            console.warn("[vietaa] replacing malformed local state with synced progress:", error);
            progressChanged = true;
          }
        }
        if (progressChanged) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        }
        recentPairs = [];
        for (const entry of state.history.slice(0, 20)) {
          recentPairs.push(entry.r1 <= entry.r2 ? `${entry.r1},${entry.r2}` : `${entry.r2},${entry.r1}`);
        }
        lastRenderedStreak = state.stats.streak;
        el.streakOdo.innerHTML = `<span class="odometer-slot">${state.stats.streak}</span>`;
        const todaySolved = reminderTodaySolved();
        el.streakPill.classList.toggle("hot", state.stats.streak > 0 && todaySolved);
        el.streakPill.classList.toggle("unsolved", state.stats.streak > 0 && !todaySolved);
        el.historyBadge.textContent = String(state.history.length);
        applyTheme();
        syncSettingsControls();
        applyLang();
        if (activeDrawerId === "history-drawer") renderHistory();
        if (progressChanged && state.settings.remindersEnabled) {
          syncReminderState().catch((error) => {
            console.error("[vietaa] synced progress reminder update failed:", error);
            setReminderStatus(error.message || t().reminders.syncFailed);
          });
        }
      }

      async function parseSyncResponse(response) {
        const contentType = response.headers.get("Content-Type") || "";
        if (!/application\/(?:[\w.+-]+\+)?json/i.test(contentType)) {
          throw new Error(
            `Sync API returned ${contentType || "an unexpected response"} instead of JSON. ` +
            "Check that the /api/sync Pages Function is deployed and REMINDER_WORKER_URL is configured."
          );
        }
        return response.json();
      }

      async function requestSyncRecord(keys) {
        const response = await fetch(`${SYNC_API_BASE}/${keys.roomId}`, {
          headers: { "X-Sync-Access": keys.proof },
          cache: "no-store"
        });
        const body = await parseSyncResponse(response);
        if (!response.ok) throw new Error(body.error || `Sync request failed (${response.status}).`);
        return body;
      }

      async function writeSyncRecord(keys, revision, payload) {
        const response = await fetch(`${SYNC_API_BASE}/${keys.roomId}`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-Sync-Access": keys.proof
          },
          body: JSON.stringify({ revision, payload })
        });
        const body = await parseSyncResponse(response);
        if (response.status === 409) return { conflict: true, record: body };
        if (!response.ok) {
          const error = new Error(body.error || `Sync request failed (${response.status}).`);
          error.status = response.status;
          throw error;
        }
        return { conflict: false, record: body };
      }

      async function synchronizeProgress() {
        if (!syncMeta.code) return;
        if (syncInFlight) {
          syncQueued = true;
          return;
        }
        syncInFlight = true;
        try {
          setSyncStatus("syncing");
          const keys = await getSyncKeys(syncMeta.code);
          let record = await requestSyncRecord(keys);
          for (let attempt = 0; attempt < 5; attempt++) {
            const remoteSnapshot = record.payload
              ? await decryptSyncSnapshot(record.payload, keys)
              : null;
            const localSnapshot = createSyncSnapshot();
            const merged = mergeSyncSnapshots(
              localSnapshot,
              remoteSnapshot,
              !syncMeta.initialized
            );
            updateStateFromSync(merged);
            const alreadyEqual = remoteSnapshot &&
              JSON.stringify(canonicalSnapshot(remoteSnapshot)) === JSON.stringify(merged);
            if (alreadyEqual) {
              syncMeta.initialized = true;
              persistSyncMeta();
              setSyncStatus("synced");
              return;
            }
            const payload = await encryptSyncSnapshot(merged, keys);
            const result = await writeSyncRecord(keys, record.revision, payload);
            if (result.conflict) {
              record = result.record;
              continue;
            }
            syncMeta.initialized = true;
            persistSyncMeta();
            setSyncStatus("synced");
            return;
          }
          throw new Error("Sync changed repeatedly; retrying on the next cycle.");
        } catch (error) {
          console.error("[vietaa] device sync failed:", error);
          setSyncStatus(error.status === 413 ? "tooLarge" : "failed");
        } finally {
          syncInFlight = false;
          if (syncQueued) {
            syncQueued = false;
            setTimeout(synchronizeProgress, 0);
          }
        }
      }

      function scheduleCloudSync() {
        if (!syncMeta.code) return;
        if (syncDebounceId !== null) clearTimeout(syncDebounceId);
        syncDebounceId = setTimeout(() => {
          syncDebounceId = null;
          synchronizeProgress();
        }, 700);
      }

      function getLiveExerciseSettings(settings = state.settings) {
        return Object.fromEntries(LIVE_SETTINGS_KEYS.map((key) => [key, settings[key]]));
      }

      function sanitizeLiveSnapshot(raw) {
        if (!raw || typeof raw !== "object") throw new Error("Invalid live sync state.");
        const validLevels = ["easy", "medium", "hard", "extreme"];
        const validStatuses = ["active", "correct", "revealed", "skipped"];
        let liveCurrent = null;
        if (raw.current !== null) {
          const item = raw.current;
          if (!item || !Number.isSafeInteger(item.a) || !Number.isSafeInteger(item.b) ||
              !Number.isSafeInteger(item.r1) || !Number.isSafeInteger(item.r2) ||
              item.a !== -(item.r1 + item.r2) || item.b !== item.r1 * item.r2 ||
              !validLevels.includes(item.level)) {
            throw new Error("Invalid live equation.");
          }
          liveCurrent = {
            a: item.a,
            b: item.b,
            r1: item.r1,
            r2: item.r2,
            level: item.level,
            attempts: Math.max(0, Math.floor(Number(item.attempts) || 0)),
            hintStep: clamp(item.hintStep, 0, 3, 0)
          };
        }
        const cleanedSettings = sanitizeState({
          settings: { ...state.settings, ...(raw.settings && typeof raw.settings === "object" ? raw.settings : {}) }
        }).settings;
        return {
          current: liveCurrent,
          status: liveCurrent && validStatuses.includes(raw.status) ? raw.status : "active",
          draftR1: sanitizeInputValue(typeof raw.draftR1 === "string" ? raw.draftR1 : ""),
          draftR2: sanitizeInputValue(typeof raw.draftR2 === "string" ? raw.draftR2 : ""),
          elapsedMs: Math.max(0, Number(raw.elapsedMs) || 0),
          eqCounter: Math.max(0, Math.floor(Number(raw.eqCounter) || 0)),
          settings: getLiveExerciseSettings(cleanedSettings)
        };
      }

      function createLiveSnapshot() {
        return {
          current: current ? {
            a: current.a,
            b: current.b,
            r1: current.r1,
            r2: current.r2,
            level: current.level,
            attempts: current.attempts,
            hintStep: current.hintStep
          } : null,
          status: current ? status : "active",
          draftR1: el.input1.value,
          draftR2: el.input2.value,
          elapsedMs: current ? Math.max(0, Math.round(getElapsedMs())) : 0,
          eqCounter: state.eqCounter,
          settings: getLiveExerciseSettings()
        };
      }

      function scheduleLivePublish() {
        if (!syncMeta.code || suppressLivePublish) return;
        const queued = {
          snapshot: createLiveSnapshot(),
          clientRevision: ++liveQueuedRevision
        };
        livePendingSnapshot = queued;
        liveNeedsPublish = true;
        if (liveSocket && liveSocket.readyState === WebSocket.OPEN && liveInitialSnapshotReceived) {
          enqueueLiveSnapshot(queued, liveSocket, liveSocketGeneration, liveSocketCode);
        }
      }

      function enqueueLiveSnapshot(queued, socket, generation, code) {
        liveSendChain = liveSendChain.then(async () => {
          if (socket !== liveSocket || socket.readyState !== WebSocket.OPEN ||
              generation !== liveSocketGeneration || code !== syncMeta.code) return;
          const keys = await getSyncKeys(code);
          const payload = await encryptLiveSnapshot(queued.snapshot, keys);
          if (socket !== liveSocket || socket.readyState !== WebSocket.OPEN ||
              generation !== liveSocketGeneration || code !== syncMeta.code) return;
          socket.send(JSON.stringify({
            type: "snapshot",
            senderId: liveSenderId,
            clientRevision: queued.clientRevision,
            payload
          }));
          setSyncStatus("syncing");
        }).catch((error) => {
          console.error("[vietaa] live sync send failed:", error);
          if (socket === liveSocket) socket.close(1011, "Live sync send failed.");
        });
      }

      function acknowledgeLiveSnapshot(message) {
        liveAcknowledgedRevision = Math.max(liveAcknowledgedRevision, Number(message.clientRevision) || 0);
        if (liveAcknowledgedRevision >= liveQueuedRevision) {
          liveNeedsPublish = false;
          livePendingSnapshot = null;
          setSyncStatus("synced");
        }
      }

      async function applyLiveSnapshot(snapshot) {
        const beforeSettings = JSON.stringify(getLiveExerciseSettings());
        const sameQuestion = current && snapshot.current &&
          state.eqCounter === snapshot.eqCounter &&
          current.a === snapshot.current.a &&
          current.b === snapshot.current.b &&
          current.r1 === snapshot.current.r1 &&
          current.r2 === snapshot.current.r2;
        const previousStatus = status;
        suppressLivePublish = true;
        try {
          Object.assign(state.settings, snapshot.settings);
          state.eqCounter = snapshot.eqCounter;
          if (beforeSettings !== JSON.stringify(getLiveExerciseSettings())) {
            syncSettingsControls();
            applyKeypadMode();
          }

          if (!snapshot.current) {
            saveState();
            return;
          }

          if (!sameQuestion) {
            loadEquation(snapshot.current, false, snapshot.draftR1, snapshot.draftR2, snapshot.elapsedMs);
          } else {
            current = { ...snapshot.current };
            if (el.input1.value !== snapshot.draftR1) el.input1.value = snapshot.draftR1;
            if (el.input2.value !== snapshot.draftR2) el.input2.value = snapshot.draftR2;
          }

          status = snapshot.status;
          if (status === "active") {
            if (previousStatus !== "active" && sameQuestion) startTimer(snapshot.elapsedMs);
            clearValidationState();
            el.stageCard.classList.remove("state-correct", "state-wrong", "sweep-play", "shake");
            el.factorCollapse.classList.remove("open");
            document.getElementById("factor-check").style.display = "none";
            setInputsEditable(true);
            updatePrimaryButton();
            el.eqDisplay.innerHTML = formatEquationHTML(current.a, current.b, current.hintStep >= 1, current.hintStep >= 1);
            if (current.hintStep > 0) renderHintFeedback();
            else hideFeedback();
            renderParabola(false, false);
          } else {
            stopTimer();
            cancelAutoAdvance();
            clearValidationState();
            setInputsEditable(false);
            updatePrimaryButton();
            el.eqDisplay.innerHTML = formatEquationHTML(current.a, current.b, false, false);
            el.factorText.innerHTML = formatFactorizedHTML(current.r1, current.r2);
            el.factorCollapse.classList.add("open");
            if (status === "correct") {
              const elapsedSeconds = (snapshot.elapsedMs / 1000).toFixed(1);
              const result = current.attempts === 1 ? t().exact(elapsedSeconds) : t().solvedTries(current.attempts, elapsedSeconds);
              el.stageCard.classList.add("state-correct");
              el.well1.classList.add("correct");
              el.well2.classList.add("correct");
              el.factorBadge.className = "factor-badge";
              document.getElementById("factor-check").style.display = "block";
              showFeedback("correct", `<div class="feedback-head"><span>${result}</span><span>(${fmtNum(current.r1)}, ${fmtNum(current.r2)})</span></div>`);
              renderParabola(true, true);
            } else {
              el.factorBadge.className = "factor-badge neutral";
              document.getElementById("factor-check").style.display = "none";
              const line = status === "skipped"
                ? t().skippedLine(fmtNum(current.r1), fmtNum(current.r2))
                : t().revealedLine(fmtNum(current.r1), fmtNum(current.r2), fmtNum(-current.a), fmtNum(current.b));
              showFeedback("neutral", `<div class="feedback-head"><span class="tabular">${line}</span></div>`);
              renderParabola(true, false);
            }
          }
          saveState();
        } finally {
          suppressLivePublish = false;
        }
      }

      async function handleLiveMessage(socket, data) {
        if (socket !== liveSocket) return;
        const message = JSON.parse(typeof data === "string" ? data : new TextDecoder().decode(data));
        if (message.type === "pong") return;
        if (message.type !== "snapshot" || !Number.isSafeInteger(message.sequence) ||
            message.sequence < 0 || (message.payload !== null && !message.payload)) {
          throw new Error("Invalid live sync response.");
        }

        if (!liveInitialSnapshotReceived) {
          liveInitialSnapshotReceived = true;
          liveLastSequence = message.sequence;
          if (liveNeedsPublish && livePendingSnapshot) {
            enqueueLiveSnapshot(livePendingSnapshot, socket, liveSocketGeneration, liveSocketCode);
            return;
          }
          if (!message.payload) {
            const queued = {
              snapshot: createLiveSnapshot(),
              clientRevision: ++liveQueuedRevision
            };
            livePendingSnapshot = queued;
            liveNeedsPublish = true;
            enqueueLiveSnapshot(queued, socket, liveSocketGeneration, liveSocketCode);
            return;
          }
        } else {
          if (message.sequence <= liveLastSequence) return;
          liveLastSequence = message.sequence;
        }

        if (message.senderId === liveSenderId) {
          acknowledgeLiveSnapshot(message);
          return;
        }
        const keys = await getSyncKeys(liveSocketCode);
        const snapshot = await decryptLiveSnapshot(message.payload, keys);
        if (socket !== liveSocket || message.sequence < liveLastSequence) return;
        await applyLiveSnapshot(snapshot);
        setSyncStatus("synced");
      }

      function scheduleLiveReconnect(generation, code, socket = null) {
        if (generation !== liveSocketGeneration || syncMeta.code !== code ||
            (socket && socket !== liveSocket) || liveReconnectTimeout !== null) return;
        if (livePingInterval !== null) {
          clearInterval(livePingInterval);
          livePingInterval = null;
        }
        liveSocket = null;
        liveInitialSnapshotReceived = false;
        const delay = liveReconnectDelay;
        liveReconnectDelay = Math.min(liveReconnectDelay * 2, 30000);
        liveReconnectTimeout = setTimeout(() => {
          liveReconnectTimeout = null;
          connectLiveSync();
        }, delay);
      }

      async function connectLiveSync() {
        if (!syncMeta.code || !syncMeta.initialized || typeof WebSocket === "undefined") return;
        if (liveSocket && liveSocketCode === syncMeta.code &&
            (liveSocket.readyState === WebSocket.CONNECTING || liveSocket.readyState === WebSocket.OPEN)) return;
        if (liveReconnectTimeout !== null) {
          clearTimeout(liveReconnectTimeout);
          liveReconnectTimeout = null;
        }

        const code = syncMeta.code;
        const generation = ++liveSocketGeneration;
        liveSocketCode = code;
        try {
          const keys = await getSyncKeys(code);
          const endpointResponse = await fetch(`${SYNC_API_BASE}/live-endpoint`, { cache: "no-store" });
          const endpoint = await parseSyncResponse(endpointResponse);
          if (!endpointResponse.ok) throw new Error(endpoint.error || `Live sync setup failed (${endpointResponse.status}).`);
          if (typeof endpoint.webSocketBase !== "string") throw new Error("Live sync endpoint is missing.");

          const socketUrl = new URL(endpoint.webSocketBase);
          if (socketUrl.protocol !== "wss:") throw new Error("Live sync requires a secure WebSocket.");
          socketUrl.pathname = `/api/sync/${keys.roomId}/live`;
          const socket = new WebSocket(socketUrl, [LIVE_SYNC_PROTOCOL, keys.proof]);
          liveSocket = socket;
          liveInitialSnapshotReceived = false;

          socket.addEventListener("open", () => {
            if (generation !== liveSocketGeneration) {
              socket.close(1000, "Sync code changed.");
              return;
            }
            liveReconnectDelay = 1000;
            if (livePingInterval !== null) clearInterval(livePingInterval);
            livePingInterval = setInterval(() => {
              if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "ping" }));
            }, 25000);
          });
          socket.addEventListener("message", (event) => {
            liveReceiveChain = liveReceiveChain
              .then(() => handleLiveMessage(socket, event.data))
              .catch((error) => {
                console.error("[vietaa] live sync receive failed:", error);
                if (socket === liveSocket) socket.close(1008, "Live sync response invalid.");
              });
          });
          socket.addEventListener("close", () => scheduleLiveReconnect(generation, code, socket));
          socket.addEventListener("error", () => {
            if (socket === liveSocket) socket.close();
          });
        } catch (error) {
          console.error("[vietaa] live sync connection failed:", error);
          scheduleLiveReconnect(generation, code);
        }
      }

      function closeLiveSync() {
        liveSocketGeneration++;
        if (liveReconnectTimeout !== null) clearTimeout(liveReconnectTimeout);
        if (livePingInterval !== null) clearInterval(livePingInterval);
        liveReconnectTimeout = null;
        livePingInterval = null;
        if (liveSocket && liveSocket.readyState < WebSocket.CLOSING) {
          liveSocket.close(1000, "Sync code changed.");
        }
        liveSocket = null;
        liveSocketCode = "";
        liveInitialSnapshotReceived = false;
        liveLastSequence = 0;
        liveQueuedRevision = 0;
        liveAcknowledgedRevision = 0;
        livePendingSnapshot = null;
        liveNeedsPublish = false;
      }

      function normalizeSyncCode(value) {
        return String(value || "").replace(/[^23456789A-HJ-NP-Za-hj-np-z]/g, "").slice(0, 8);
      }

      function generateSyncCode() {
        let code = "";
        const bytes = new Uint8Array(16);
        while (code.length < 8) {
          crypto.getRandomValues(bytes);
          for (const byte of bytes) {
            if (byte >= 256 - (256 % SYNC_CODE_ALPHABET.length)) continue;
            code += SYNC_CODE_ALPHABET[byte % SYNC_CODE_ALPHABET.length];
            if (code.length === 8) break;
          }
        }
        return code;
      }

      async function startDeviceSync(code) {
        if (syncInFlight) return;
        if (code.length !== 8) {
          setSyncStatus("invalidCode");
          return;
        }
        el.btnSyncCreate.disabled = true;
        el.btnSyncJoin.disabled = true;
        setSyncStatus("creating");
        try {
          await getSyncKeys(code);
          const sameRoom = syncMeta.code === code;
          if (!sameRoom) closeLiveSync();
          syncMeta = {
            code,
            epoch: sameRoom ? syncMeta.epoch : 0,
            updatedAt: sameRoom ? syncMeta.updatedAt : Date.now(),
            initialized: sameRoom && syncMeta.initialized
          };
          persistSyncMeta();
          updateSyncControls();
          await synchronizeProgress();
          if (syncMeta.initialized) connectLiveSync();
          if (syncPollId === null) syncPollId = setInterval(synchronizeProgress, 15000);
        } catch (error) {
          console.error("[vietaa] could not start device sync:", error);
          setSyncStatus(error.status === 413 ? "tooLarge" : "failed");
        } finally {
          el.btnSyncCreate.disabled = false;
          el.btnSyncJoin.disabled = false;
        }
      }

      /* ============================================================
         RUNTIME STATE
         ============================================================ */
      let state = loadState();
      let current = null;            // { a, b, r1, r2, level, attempts, hintStep }
      let status = "active";         // "active" | "correct" | "revealed" | "skipped"
      let activeSlot = 0;            // 0 = x1, 1 = x2
      let historyFilter = "all";
      let confirmingClear = false;
      let recentPairs = [];
      let timerBaseMs = 0;
      let timerRunStart = 0;
      let timerRAF = null;
      let autoTimerId = null;
      let swapTimerId = null;
      let autoPaused = false;
      let autoRemainingMs = 0;
      let autoStartedAt = 0;
      let audioCtx = null;
      let lastRenderedStreak = state.stats.streak;
      let streakShareCardBlob = null;
      let streakShareCardCount = 0;
      let activeDrawerId = null;
      let isKeypadActive = false;
      let reminderPublicKey = null;
      let reminderStatusMessage = "";
      let reminderCountdownInterval = null;
      let lastReminderFunctionSignature = "";

      /* Seed recentPairs from stored history */
      for (const h of state.history.slice(0, 20)) {
        const pair = h.r1 <= h.r2 ? `${h.r1},${h.r2}` : `${h.r2},${h.r1}`;
        recentPairs.push(pair);
      }

      /* ============================================================
         DOM REFERENCES
         ============================================================ */
      const el = {
        body: document.body,
        stageCard: document.getElementById("stage-card"),
        fxLayer: document.getElementById("fx-layer"),
        fxRing: document.getElementById("fx-ring"),
        eqDisplay: document.getElementById("equation-display"),
        eqIndex: document.getElementById("eq-index"),
        timerPill: document.getElementById("timer-pill"),
        timerMain: document.getElementById("timer-main"),
        timerFrac: document.getElementById("timer-frac"),
        timerUnit: document.getElementById("timer-unit"),
        factorCollapse: document.getElementById("factor-collapse"),
        factorBadge: document.getElementById("factor-badge"),
        factorText: document.getElementById("factor-text"),
        parabolaCollapse: document.getElementById("parabola-collapse"),
        parabolaSvg: document.getElementById("parabola-svg"),
        graphCaption: document.getElementById("graph-caption"),
        well1: document.getElementById("well-r1"),
        well2: document.getElementById("well-r2"),
        input1: document.getElementById("input-r1"),
        input2: document.getElementById("input-r2"),
        signBtns: Array.from(document.querySelectorAll(".well-sign-btn")),
        feedbackCollapse: document.getElementById("feedback-collapse"),
        feedbackStrip: document.getElementById("feedback-strip"),
        btnHint: document.getElementById("btn-hint"),
        btnSkip: document.getElementById("btn-skip"),
        btnReveal: document.getElementById("btn-reveal"),
        btnSubmit: document.getElementById("btn-submit"),
        lblSubmit: document.getElementById("lbl-submit"),
        lblHint: document.getElementById("lbl-hint"),
        lblSkip: document.getElementById("lbl-skip"),
        lblReveal: document.getElementById("lbl-reveal"),
        autoFill: document.getElementById("auto-progress-fill"),
        streakPill: document.getElementById("streak-pill"),
        streakOdo: document.getElementById("streak-odometer"),
        streakFlame: document.getElementById("streak-flame"),
        streakShareModal: document.getElementById("streak-share-modal"),
        streakShareTitle: document.getElementById("streak-share-title"),
        streakShareDescription: document.getElementById("streak-share-description"),
        streakSharePreview: document.getElementById("streak-share-preview"),
        streakShareStatus: document.getElementById("streak-share-status"),
        btnCloseStreakShare: document.getElementById("btn-close-streak-share"),
        btnShareStreak: document.getElementById("btn-share-streak"),
        lblShareStreak: document.getElementById("lbl-share-streak"),
        btnDownloadStreak: document.getElementById("btn-download-streak"),
        lblDownloadStreak: document.getElementById("lbl-download-streak"),
        lblStreakPrefix: document.getElementById("lbl-streak-prefix"),
        btnHistory: document.getElementById("btn-history"),
        lblHistoryBtn: document.getElementById("lbl-history-btn"),
        historyBadge: document.getElementById("history-badge"),
        btnGithub: document.getElementById("btn-github"),
        githubDrawer: document.getElementById("github-modal"),
        githubTitle: document.getElementById("github-title"),
        githubSubtitle: document.getElementById("github-subtitle"),
        githubDescription: document.getElementById("github-description"),
        githubRepoLabel: document.getElementById("github-repo-label"),
        btnCloseGithub: document.getElementById("btn-close-github"),
        btnSettings: document.getElementById("btn-settings"),
        backdrop: document.getElementById("drawer-backdrop"),
        historyDrawer: document.getElementById("history-drawer"),
        settingsDrawer: document.getElementById("settings-drawer"),
        btnCloseHistory: document.getElementById("btn-close-history"),
        btnCloseSettings: document.getElementById("btn-close-settings"),
        reminderModal: document.getElementById("reminder-modal"),
        reminderArt: document.querySelector(".reminder-art"),
        reminderCountdown: document.getElementById("reminder-countdown"),
        btnCloseReminder: document.getElementById("btn-close-reminder"),
        btnReminderSettings: document.getElementById("btn-reminder-settings"),
        btnReminderEnable: document.getElementById("btn-reminder-enable"),
        btnReminderLater: document.getElementById("btn-reminder-later"),
        reminderTitle: document.getElementById("reminder-title"),
        reminderDescription: document.getElementById("reminder-description"),
        reminderBody: document.getElementById("reminder-body"),
        reminderPermissionNote: document.getElementById("reminder-permission-note"),
        reminderSettingsStatus: document.getElementById("reminder-settings-status"),
        reminderModalStatus: document.getElementById("reminder-modal-status"),
        syncCodeInput: document.getElementById("sync-code"),
        btnSyncCreate: document.getElementById("btn-sync-create"),
        btnSyncJoin: document.getElementById("btn-sync-join"),
        syncStatusIcon: document.getElementById("sync-status-icon"),
        syncStatusText: document.getElementById("sync-status-text"),
        mSolved: document.getElementById("m-solved"),
        mFirst: document.getElementById("m-first"),
        mBest: document.getElementById("m-best"),
        mAvg: document.getElementById("m-avg"),
        mAccuracy: document.getElementById("m-accuracy"),
        mFastest: document.getElementById("m-fastest"),
        mTotalTime: document.getElementById("m-total-time"),
        mNoHint: document.getElementById("m-nohint"),
        levelStatsRows: document.getElementById("level-stats-rows"),
        levelStatsAttempts: document.getElementById("level-stats-attempts"),
        sparkBars: document.getElementById("spark-bars"),
        sparkTotal: document.getElementById("spark-total"),
        historyList: document.getElementById("history-list"),
        btnExport: document.getElementById("btn-export-json"),
        clearZone: document.getElementById("clear-zone"),
        keypadDock: document.getElementById("keypad-dock"),
        kpHintLbl: document.getElementById("kp-hint-lbl"),
        kpSubmit: document.getElementById("kp-submit"),
        kpSubmitLbl: document.getElementById("kp-submit-lbl"),
        mBtnSkip: document.getElementById("m-btn-skip"),
        mBtnReveal: document.getElementById("m-btn-reveal"),
        mBtnClear: document.getElementById("m-btn-clear"),
        swZero: document.getElementById("sw-zero"),
        swDouble: document.getElementById("sw-double"),
        swDiff: document.getElementById("sw-diff"),
        swTimer: document.getElementById("sw-timer"),
        swGraph: document.getElementById("sw-graph"),
        swSound: document.getElementById("sw-sound"),
        swAuto: document.getElementById("sw-auto"),
        rngDelay: document.getElementById("rng-delay"),
        valDelay: document.getElementById("val-delay"),
        autoDelayRow: document.getElementById("auto-delay-row"),
        levelSeg: document.getElementById("level-segmented"),
        themeSeg: document.getElementById("theme-segmented"),
        langSeg: document.getElementById("lang-segmented"),
        keypadSeg: document.getElementById("keypad-segmented"),
        filterSeg: document.getElementById("filter-segmented"),
        btnUpdate: document.getElementById("btn-update"),
        updateModal: document.getElementById("update-modal"),
        btnCloseUpdate: document.getElementById("btn-close-update"),
        btnUpdateClose: document.getElementById("btn-update-close"),
        btnUpdateUpgrade: document.getElementById("btn-update-upgrade"),
        updateTitle: document.getElementById("update-title"),
        updateBody: document.getElementById("update-body"),
        appPromoModal: document.getElementById("app-promo-modal"),
        appPromoTitle: document.getElementById("app-promo-title"),
        appPromoBody: document.getElementById("app-promo-body"),
        btnCloseAppPromo: document.getElementById("btn-close-app-promo"),
        btnAppPromoCta: document.getElementById("btn-app-promo-cta"),
        btnAppPromoNever: document.getElementById("btn-app-promo-never"),
        btnAppPromoClose: document.getElementById("btn-app-promo-close"),
        changelogModal: document.getElementById("changelog-modal"),
        changelogTitle: document.getElementById("changelog-title"),
        btnCloseChangelog: document.getElementById("btn-close-changelog"),
        changelogBody: document.getElementById("changelog-body"),
        btnChangelogClose: document.getElementById("btn-changelog-close")
      };

      const t = () => I18N[state.settings.lang] || I18N.es;

      /* ============================================================
         MATH FORMATTING & VALIDATION
         ============================================================ */
      function normalizeZero(n) {
        return Object.is(n, -0) || n === 0 ? 0 : n;
      }

      function fmtNum(n) {
        const v = normalizeZero(n);
        return v < 0 ? `${MINUS}${Math.abs(v)}` : String(v);
      }

      function formatEquationHTML(a, b, hlA = false, hlB = false) {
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

        html += `<span class="eq-op">=</span><span>0</span>`;
        return html;
      }

      function formatEquationPlain(a, b) {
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

      function formatFactorizedHTML(r1, r2) {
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

      function parseStrictInt(raw) {
        const s = String(raw || "").trim().replace(/\u2212/g, "-");
        if (!/^-?\d+$/.test(s)) return null;
        const n = Number(s);
        if (!Number.isSafeInteger(n) || Math.abs(n) > 99999) return null;
        return normalizeZero(n);
      }

      function factorPairs(absB) {
        const pairs = [];
        const lim = Math.floor(Math.sqrt(absB));
        for (let d = 1; d <= lim; d++) {
          if (absB % d === 0) pairs.push([d, absB / d]);
        }
        if (pairs.length > 10) {
          // Keep smallest 3 and largest 7 (closest to sqrt)
          return [...pairs.slice(0, 3), ...pairs.slice(-7)];
        }
        return pairs;
      }

      /* ============================================================
         INFINITE EQUATION GENERATOR
         ============================================================ */
      function randInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
      }

      function pickCompositeBiased(maxAbs) {
        // Favor integers with multiple small factors for Hard / Extreme levels
        for (let i = 0; i < 6; i++) {
          const v = randInt(2, maxAbs);
          if (v % 2 === 0 || v % 3 === 0 || v % 5 === 0 || Math.random() < 0.35) {
            return Math.random() < 0.5 ? -v : v;
          }
        }
        const v = randInt(1, maxAbs);
        return Math.random() < 0.5 ? -v : v;
      }

      function generateEquation() {
        const level = state.settings.level;
        const maxAbs = LEVEL_LIMITS[level] || 15;
        const maxProduct = LEVEL_PRODUCT_LIMITS[level];
        const allowZero = state.settings.includeZero;
        const allowDouble = state.settings.includeDouble;
        const allowDiff = state.settings.includeDiffSquares;

        for (let attempt = 0; attempt < 90; attempt++) {
          let r1, r2;
          const roll = Math.random();

          if (allowZero && roll < 0.1) {
            r1 = 0;
            r2 = randInt(1, maxAbs) * (Math.random() < 0.5 ? -1 : 1);
          } else if (allowDouble && roll < 0.18) {
            const r = randInt(1, Math.min(maxAbs, 20)) * (Math.random() < 0.5 ? -1 : 1);
            r1 = r;
            r2 = r;
          } else if (allowDiff && roll < 0.26) {
            const k = randInt(2, Math.min(maxAbs, 20));
            r1 = -k;
            r2 = k;
          } else if (level === "hard" || level === "extreme") {
            r1 = pickCompositeBiased(maxAbs);
            r2 = pickCompositeBiased(maxAbs);
          } else {
            r1 = randInt(1, maxAbs) * (Math.random() < 0.5 ? -1 : 1);
            r2 = randInt(1, maxAbs) * (Math.random() < 0.5 ? -1 : 1);
          }

          if (!allowZero && (r1 === 0 || r2 === 0)) continue;
          if (!allowDouble && r1 === r2) continue;
          if (!allowDiff && r1 === -r2 && r1 !== 0) continue;
          if (maxProduct !== undefined && Math.abs(r1 * r2) > maxProduct) continue;

          if (r1 > r2) [r1, r2] = [r2, r1];
          const pairKey = `${r1},${r2}`;
          if (recentPairs.includes(pairKey)) continue;

          recentPairs.push(pairKey);
          if (recentPairs.length > 20) recentPairs.shift();

          return {
            r1: normalizeZero(r1),
            r2: normalizeZero(r2),
            a: normalizeZero(-(r1 + r2)),
            b: normalizeZero(r1 * r2),
            level,
            attempts: 0,
            hintStep: 0
          };
        }

        // Guaranteed fallback
        const r1 = randInt(1, Math.min(maxAbs, 9));
        let r2 = randInt(1, Math.min(maxAbs, 9));
        if (!allowDouble && r1 === r2) r2 = r1 === 1 ? 2 : r1 - 1;
        const [lo, hi] = r1 <= r2 ? [r1, r2] : [r2, r1];
        return {
          r1: lo,
          r2: hi,
          a: -(lo + hi),
          b: lo * hi,
          level,
          attempts: 0,
          hintStep: 0
        };
      }

      /* ============================================================
         THEME, LANGUAGE & KEYPAD MODE
         ============================================================ */
      const prefersDarkMQ = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

      function applyTheme() {
        const mode = state.settings.theme || "system";
        const resolved = mode === "system"
          ? (prefersDarkMQ && prefersDarkMQ.matches ? "dark" : "light")
          : mode;
        document.documentElement.setAttribute("data-theme", resolved);

        // Update theme-color meta tags smoothly for mobile browser chrome
        const hex = resolved === "light" ? "#f2f4f8" : "#07080d";
        document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
          m.setAttribute("content", hex);
        });
        syncSegmented(el.themeSeg, mode, "themeVal");
      }

      if (prefersDarkMQ) {
        const onSchemeChange = () => {
          if (state.settings.theme === "system") applyTheme();
        };
        if (prefersDarkMQ.addEventListener) prefersDarkMQ.addEventListener("change", onSchemeChange);
        else if (prefersDarkMQ.addListener) prefersDarkMQ.addListener(onSchemeChange);
      }

      function computeKeypadActive() {
        const mode = state.settings.customKeypad;
        if (mode === "on") return true;
        if (mode === "off") return false;
        const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
        return coarse;
      }

      function applyKeypadMode() {
        isKeypadActive = computeKeypadActive();
        el.body.classList.toggle("keypad-active", isKeypadActive);
        if (isKeypadActive) {
          el.input1.setAttribute("readonly", "readonly");
          el.input2.setAttribute("readonly", "readonly");
          el.input1.setAttribute("inputmode", "none");
          el.input2.setAttribute("inputmode", "none");
        } else {
          el.input1.removeAttribute("readonly");
          el.input2.removeAttribute("readonly");
          el.input1.setAttribute("inputmode", "numeric");
          el.input2.setAttribute("inputmode", "numeric");
        }
        syncSegmented(el.keypadSeg, state.settings.customKeypad, "kpMode");
      }

      function applyLang() {
        const L = t() || I18N.es;
        document.documentElement.setAttribute("lang", state.settings.lang);
        document.title = L.docTitle;
        const descMeta = document.querySelector('meta[name="description"]');
        if (descMeta) descMeta.setAttribute("content", L.docDesc);

        el.lblStreakPrefix.textContent = L.streak;
        const share = L.streakShare || {};
        el.streakShareTitle.textContent = share.title || "";
        el.streakShareDescription.textContent = share.description || "";
        el.btnCloseStreakShare.setAttribute("aria-label", share.close || "");
        el.streakSharePreview.alt = typeof share.alt === "function" ? share.alt(state.stats.streak) : "";
        el.btnShareStreak.querySelector("span").textContent = share.share || "";
        el.btnDownloadStreak.querySelector("span").textContent = share.download || "";
        el.lblHistoryBtn.textContent = L.historyBtn;
        el.btnSettings.setAttribute("aria-label", L.settingsAria);
        const github = L.github || {};
        el.githubTitle.textContent = github.title || "";
        el.githubSubtitle.textContent = github.subtitle || "";
        el.githubDescription.textContent = github.description || "";
        el.githubRepoLabel.textContent = github.viewRepository || "";
        el.btnCloseGithub.setAttribute("aria-label", github.close || "");
        const sync = L.sync || {};
        document.getElementById("sec-sync").textContent = sync.section || "";
        document.getElementById("lbl-sync").textContent = sync.label || "";
        document.getElementById("desc-sync").textContent = sync.description || "";
        document.getElementById("lbl-sync-code").textContent = sync.codeLabel || "";
        el.syncCodeInput.setAttribute("aria-label", sync.codeLabel || "");
        el.btnSyncCreate.textContent = sync.create || "";
        el.btnSyncJoin.textContent = sync.join || "";
        updateSyncControls();
        el.lblHint.textContent = L.hint;
        el.lblSkip.textContent = L.skip;
        el.lblReveal.textContent = L.reveal;
        el.kpHintLbl.textContent = L.hint;
        el.mBtnSkip.textContent = L.skip;
        el.mBtnReveal.textContent = L.reveal;
        el.mBtnClear.textContent = L.clear;

        document.getElementById("lbl-kbd-switch").textContent = L.kbdSwitch;
        document.getElementById("lbl-kbd-enter").textContent = L.kbdEnter;
        document.getElementById("lbl-kbd-hint").textContent = L.kbdHint;
        document.getElementById("lbl-kbd-skip").textContent = L.kbdSkip;
        document.getElementById("lbl-kbd-reveal").textContent = L.kbdReveal;

        // Level tooltips
        el.levelSeg.querySelectorAll(".seg-btn").forEach((btn) => {
          btn.setAttribute("title", L.levelNames[btn.dataset.level] || "");
        });

        // History Drawer
        document.getElementById("hist-title").textContent = L.histTitle;
        document.getElementById("ml-solved").textContent = L.mSolved;
        document.getElementById("ml-first").textContent = L.mFirst;
        document.getElementById("ml-best").textContent = L.mBest;
        document.getElementById("ml-avg").textContent = L.mAvg;
        document.getElementById("ml-accuracy").textContent = L.mAccuracy;
        document.getElementById("ml-fastest").textContent = L.mFastest;
        document.getElementById("ml-total-time").textContent = L.mTotalTime;
        document.getElementById("ml-nohint").textContent = L.mNoHint;
        document.getElementById("level-stats-title").textContent = L.levelStatsTitle;
        document.getElementById("spark-title").textContent = L.sparkTitle;
        document.getElementById("flt-all").textContent = L.fltAll;
        document.getElementById("flt-correct").textContent = L.fltCorrect;
        document.getElementById("flt-hinted").textContent = L.fltHinted;
        document.getElementById("flt-skipped").textContent = L.fltSkipped;
        el.btnExport.textContent = L.exportJson;

        // Settings Drawer
        document.getElementById("set-title").textContent = L.setTitle;
        document.getElementById("set-sub").textContent = L.setSub;
        document.getElementById("sec-appearance").textContent = L.secAppearance;
        document.getElementById("lbl-theme").textContent = L.lblTheme;
        document.getElementById("thm-system").textContent = L.thmSystem;
        document.getElementById("thm-dark").textContent = L.thmDark;
        document.getElementById("thm-light").textContent = L.thmLight;
        document.getElementById("lbl-lang").textContent = L.lblLang;
        document.getElementById("sec-generator").textContent = L.secGenerator;
        document.getElementById("lbl-opt-zero").textContent = L.lblZero;
        document.getElementById("desc-opt-zero").textContent = L.descZero;
        document.getElementById("lbl-opt-double").textContent = L.lblDouble;
        document.getElementById("desc-opt-double").textContent = L.descDouble;
        document.getElementById("lbl-opt-diff").textContent = L.lblDiff;
        document.getElementById("desc-opt-diff").textContent = L.descDiff;
        document.getElementById("sec-workflow").textContent = L.secWorkflow;
        document.getElementById("lbl-opt-timer").textContent = L.lblTimer;
        document.getElementById("desc-opt-timer").textContent = L.descTimer;
        document.getElementById("lbl-opt-graph").textContent = L.lblGraph;
        document.getElementById("desc-opt-graph").textContent = L.descGraph;
        document.getElementById("lbl-opt-sound").textContent = L.lblSound;
        document.getElementById("desc-opt-sound").textContent = L.descSound;
        document.getElementById("lbl-opt-auto").textContent = L.lblAuto;
        document.getElementById("desc-opt-auto").textContent = L.descAuto;
        document.getElementById("lbl-opt-delay").textContent = L.lblDelay;
        document.getElementById("lbl-opt-keypad").textContent = L.lblKeypad;
        document.getElementById("kp-auto").textContent = L.kpAuto;
        document.getElementById("kp-on").textContent = L.kpOn;
        document.getElementById("kp-off").textContent = L.kpOff;
        const reminders = L.reminders || {};
        document.getElementById("sec-reminders").textContent = reminders.section || "";
        document.getElementById("lbl-reminder-setting").textContent = reminders.label || "";
        document.getElementById("desc-reminder-setting").textContent = reminders.description || "";
        el.reminderTitle.textContent = reminders.title || "";
        el.reminderDescription.textContent = reminders.subtitle || "";
        el.reminderBody.textContent = reminders.body || "";
        el.reminderPermissionNote.textContent = reminders.permissionNote || "";
        el.btnCloseReminder.setAttribute("aria-label", reminders.close || "");
        el.btnReminderLater.textContent = reminders.later || "";
        updateReminderControls();

        // Reference & FAQ
        document.getElementById("ref-eyebrow").textContent = L.refEyebrow;
        document.getElementById("ref-title").textContent = L.refTitle;
        document.getElementById("ref-body").textContent = L.refBody;
        document.getElementById("ref-matrix-eyebrow").textContent = L.refMatrixEyebrow;
        document.getElementById("th-cond").textContent = L.thCond;
        document.getElementById("th-roots").textContent = L.thRoots;
        document.getElementById("matrix-tbody").innerHTML = L.matrixRows
          .map(([c, r]) => `<tr><td>${c}</td><td>${r}</td></tr>`)
          .join("");
        for (let i = 0; i < 3; i++) {
          document.getElementById(`faq-q${i + 1}`).textContent = L.faqs[i][0];
          document.getElementById(`faq-a${i + 1}`).textContent = L.faqs[i][1];
        }
        document.getElementById("footer-note").textContent = L.footerNote;

        updatePrimaryButton();
        el.historyBadge.textContent = String(state.history.length);
        if (activeDrawerId === "history-drawer") {
          renderClearControls();
          renderHistory();
        }
        if (current) {
          if (status === "active" && current.hintStep > 0) renderHintFeedback();
          if (state.settings.showGraph) renderParabola(status !== "active", status === "correct");
        }
        syncSegmented(el.langSeg, state.settings.lang, "langVal");
        requestAnimationFrame(updateAllIndicators);
      }

      /* ============================================================
         APP PROMO MODAL (Android only)
         ============================================================ */
      const APP_PROMO_KEY = "vietaa:appPromo:never";
      const APP_PROMO_URL = "https://play.google.com/store/apps/details?id=dev.pages.vietaa";

      function isAndroidNative() {
        return !!(window.Capacitor || (window.androidBridge && window.androidBridge.isAndroid)) ||
          /Android/.test(navigator.userAgent);
      }

      function showAppPromo() {
        if (!el.appPromoModal) return;
        if (localStorage.getItem(APP_PROMO_KEY) === "true") return;
        if (!isAndroidNative()) return;

        const L = t().appPromo || {};
        if (el.appPromoTitle) el.appPromoTitle.textContent = L.title || "Get the official app";
        if (el.appPromoBody) el.appPromoBody.textContent = L.body || "Enjoy Vietaa on your Android device.";
        if (el.btnAppPromoCta) {
          el.btnAppPromoCta.href = APP_PROMO_URL;
          el.btnAppPromoCta.textContent = L.cta || "Open Google Play";
        }
        if (el.btnAppPromoNever) el.btnAppPromoNever.textContent = L.never || "Never show again";
        if (el.btnAppPromoClose) el.btnAppPromoClose.textContent = L.close || "Maybe later";

        el.appPromoModal.classList.add("open");
        el.backdrop.classList.add("open");
        el.body.classList.add("scroll-locked");
        activeDrawerId = "app-promo-modal";
        pauseAutoAdvance();
      }

      function hideAppPromo() {
        if (!el.appPromoModal) return;
        el.appPromoModal.classList.remove("open");
        el.backdrop.classList.remove("open");
        el.body.classList.remove("scroll-locked");
        if (el.btnAppPromoClose) el.btnAppPromoClose.setAttribute("aria-expanded", "false");
        activeDrawerId = null;
        resumeAutoAdvance();
      }

      /* ============================================================
         CHANGELOG SYSTEM
         ============================================================ */
      const CHANGELOG_KEY = "vietaa:lastSeenVersion";

      async function loadChangelog() {
        try {
          const res = await fetch("changelog.json", { cache: "no-cache" });
          if (!res.ok) return null;
          return await res.json();
        } catch (err) {
          console.warn("[vietaa] changelog load failed:", err);
          return null;
        }
      }

      async function loadAppVersion() {
        try {
          const res = await fetch("version.json", { cache: "no-cache" });
          if (!res.ok) return null;
          const data = await res.json();
          if (typeof data.version !== "string" || !data.version) {
            throw new Error("Invalid version.json: missing version");
          }
          return data.version;
        } catch (err) {
          console.warn("[vietaa] app version load failed:", err);
          return null;
        }
      }

      function parseVersion(v) {
        return String(v || "0").split(".").map(Number);
      }

      function versionGreater(a, b) {
        const pa = parseVersion(a);
        const pb = parseVersion(b);
        const len = Math.max(pa.length, pb.length);
        for (let i = 0; i < len; i++) {
          const x = pa[i] || 0;
          const y = pb[i] || 0;
          if (x > y) return true;
          if (x < y) return false;
        }
        return false;
      }

      function getNewVersions(sinceVersion, versions) {
        if (!versions || !versions.length) return [];
        return versions.filter((v) => versionGreater(v.version, sinceVersion));
      }

      function renderChangelog(newVersions) {
        const L = t().changelog || {};
        if (!el.changelogBody) return;
        if (!newVersions || newVersions.length === 0) {
          el.changelogBody.innerHTML = `<p style="color:var(--ink-secondary);font-size:0.88rem;">No hay novedades disponibles.</p>`;
          return;
        }

        const sorted = [...newVersions].sort((a, b) => versionGreater(b.version, a.version) ? 1 : -1);

        const html = sorted.map((ver) => {
          const localeSuffix = state.settings.lang === "es" ? "Es" : "";
          const fixes = (ver[`bugFixes${localeSuffix}`] || ver.bugFixes || []).map((f) => `<li>${f}</li>`).join("");
          const impr = (ver[`improvements${localeSuffix}`] || ver.improvements || []).map((i) => `<li>${i}</li>`).join("");
          return `
            <section class="changelog-version" style="margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--glass-border);">
              <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
                <span style="font-weight:600;font-size:0.9rem;color:var(--ink);">v${ver.version}</span>
                <span style="font-size:0.72rem;color:var(--ink-tertiary);">${ver.date || ""}</span>
              </div>
              ${fixes ? `<div style="margin-bottom:8px;"><span style="display:block;font-size:0.72rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--ink-tertiary);margin-bottom:4px;">${L.bugFixes || "Bug fixes"}</span><ul style="margin:0;padding-left:16px;color:var(--ink-secondary);font-size:0.85rem;line-height:1.5;">${fixes}</ul></div>` : ""}
              ${impr ? `<div style="margin-bottom:8px;"><span style="display:block;font-size:0.72rem;text-transform:uppercase;letter-spacing:0.08em;color:var(--ink-tertiary);margin-bottom:4px;">${L.improvements || "Improvements"}</span><ul style="margin:0;padding-left:16px;color:var(--ink-secondary);font-size:0.85rem;line-height:1.5;">${impr}</ul></div>` : ""}
            </section>
          `;
        }).join("");

        el.changelogBody.innerHTML = html;
      }

      async function checkChangelog() {
        const [appVersion, changelogData] = await Promise.all([
          loadAppVersion(),
          loadChangelog()
        ]);
        if (!appVersion || !changelogData) return;

        const lastSeen = localStorage.getItem(CHANGELOG_KEY);
        if (!lastSeen) {
          // First visit — record current version but don't show the changelog
          localStorage.setItem(CHANGELOG_KEY, appVersion);
          return;
        }
        const newVersions = getNewVersions(lastSeen, changelogData.versions);

        if (newVersions.length > 0) {
          renderChangelog(newVersions);
          if (el.changelogModal) {
            const L = t().changelog || {};
            if (el.changelogTitle) el.changelogTitle.textContent = L.title || "What's new";
            if (el.btnChangelogClose) el.btnChangelogClose.textContent = L.close || "Continue";
            el.changelogModal.classList.add("open");
            el.backdrop.classList.add("open");
            el.body.classList.add("scroll-locked");
            activeDrawerId = "changelog-modal";
            pauseAutoAdvance();
          }
        }

        localStorage.setItem(CHANGELOG_KEY, appVersion);
      }

      function hideChangelog() {
        if (!el.changelogModal) return;
        el.changelogModal.classList.remove("open");
        el.backdrop.classList.remove("open");
        el.body.classList.remove("scroll-locked");
        if (el.btnChangelogClose) el.btnChangelogClose.setAttribute("aria-expanded", "false");
        activeDrawerId = null;
        resumeAutoAdvance();
      }

      /* ============================================================
         ANIMATED SLIDING-PILL SEGMENTED CONTROLS
         ============================================================ */
      function positionIndicator(segEl) {
        if (!segEl) return;
        const indicator = segEl.querySelector(".seg-indicator");
        const activeBtn = segEl.querySelector(".seg-btn.active");
        if (!indicator || !activeBtn) return;
        const width = activeBtn.offsetWidth;
        const left = activeBtn.offsetLeft;
        if (width === 0) return;
        indicator.style.width = `${width}px`;
        indicator.style.transform = `translate3d(${left}px, 0, 0)`;
        indicator.style.opacity = "1";
      }

      function syncSegmented(segEl, value, dataKey) {
        if (!segEl) return;
        segEl.querySelectorAll(".seg-btn").forEach((btn) => {
          const isMatch = btn.dataset[dataKey] === value;
          btn.classList.toggle("active", isMatch);
          btn.setAttribute("aria-pressed", String(isMatch));
        });
        positionIndicator(segEl);
      }

      function updateAllIndicators() {
        [el.levelSeg, el.themeSeg, el.langSeg, el.keypadSeg, el.filterSeg].forEach(positionIndicator);
      }

      /* ============================================================
         SYNTHESIZED WEB AUDIO (ZERO EXTERNAL FILES)
         ============================================================ */
      function getAudioContext() {
        if (!state.settings.sound) return null;
        try {
          if (!audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) audioCtx = new Ctx();
          }
          if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
          return audioCtx;
        } catch (err) {
          return null;
        }
      }

      function playSound(type) {
        const ctx = getAudioContext();
        if (!ctx) return;
        try {
          const now = ctx.currentTime;
          if (type === "tick") {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(980, now);
            osc.frequency.exponentialRampToValueAtTime(420, now + 0.024);
            gain.gain.setValueAtTime(0.032, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.028);
          } else if (type === "success") {
            [523.25, 659.25, 783.99].forEach((freq, i) => {
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = "sine";
              const st = now + i * 0.048;
              osc.frequency.setValueAtTime(freq, st);
              gain.gain.setValueAtTime(0.0001, st);
              gain.gain.linearRampToValueAtTime(0.04, st + 0.015);
              gain.gain.exponentialRampToValueAtTime(0.0001, st + 0.34);
              osc.connect(gain).connect(ctx.destination);
              osc.start(st);
              osc.stop(st + 0.36);
            });
          } else if (type === "error") {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(190, now);
            osc.frequency.exponentialRampToValueAtTime(132, now + 0.095);
            gain.gain.setValueAtTime(0.045, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.11);
          } else if (type === "hint") {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(440, now);
            osc.frequency.exponentialRampToValueAtTime(554.37, now + 0.12);
            gain.gain.setValueAtTime(0.028, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
            osc.connect(gain).connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 0.15);
          }
        } catch (err) {
          // Audio playback non-fatal
        }
      }

      /* ============================================================
         TIMER & AUTO-ADVANCE
         ============================================================ */
      function getElapsedMs() {
        if (timerRunStart > 0) return timerBaseMs + (performance.now() - timerRunStart);
        return timerBaseMs;
      }

      let lastRenderedTenths = -1;

      function renderTimerText(force = false) {
        const totalTenths = Math.floor(Math.max(0, getElapsedMs()) / 100);
        if (!force && totalTenths === lastRenderedTenths) return;
        lastRenderedTenths = totalTenths;
        const tenths = totalTenths % 10;
        const totalSec = Math.floor(totalTenths / 10);
        if (totalSec >= 60) {
          const mins = Math.floor(totalSec / 60);
          const secs = String(totalSec % 60).padStart(2, "0");
          el.timerMain.textContent = `${mins}:${secs}`;
          el.timerFrac.textContent = `.${tenths}`;
          el.timerUnit.textContent = "";
        } else {
          el.timerMain.textContent = String(totalSec);
          el.timerFrac.textContent = `.${tenths}`;
          el.timerUnit.textContent = "s";
        }
      }

      function startTimer(initialMs = 0) {
        stopTimer();
        timerBaseMs = initialMs;
        timerRunStart = performance.now();
        el.timerPill.classList.toggle("visible", state.settings.showTimer);
        renderTimerText(true);
        timerRAF = setInterval(() => {
          if (status !== "active" || timerRunStart === 0) return;
          if (state.settings.showTimer) renderTimerText();
        }, 100);
      }

      function pauseTimer() {
        if (timerRunStart > 0) {
          timerBaseMs += performance.now() - timerRunStart;
          timerRunStart = 0;
        }
        if (timerRAF) {
          clearInterval(timerRAF);
          timerRAF = null;
        }
      }

      function resumeTimer() {
        if (status !== "active" || timerRunStart > 0) return;
        timerRunStart = performance.now();
        timerRAF = setInterval(() => {
          if (status !== "active" || timerRunStart === 0) return;
          if (state.settings.showTimer) renderTimerText();
        }, 100);
      }

      function stopTimer() {
        pauseTimer();
        renderTimerText(true);
      }

      function cancelAutoAdvance() {
        if (autoTimerId) {
          clearTimeout(autoTimerId);
          autoTimerId = null;
        }
        autoPaused = false;
        el.autoFill.style.transition = "none";
        el.autoFill.style.transform = "scaleX(0)";
      }

      function scheduleAutoAdvance() {
        cancelAutoAdvance();
        if (!state.settings.autoAdvance || status !== "correct") return;
        autoRemainingMs = state.settings.autoAdvanceMs;
        autoStartedAt = performance.now();
        el.autoFill.style.transition = "none";
        el.autoFill.style.transform = "scaleX(0)";
        void el.autoFill.offsetWidth;
        el.autoFill.style.transition = `transform ${autoRemainingMs}ms linear`;
        el.autoFill.style.transform = "scaleX(1)";
        autoTimerId = setTimeout(() => {
          if (status === "correct") goNext();
        }, autoRemainingMs);
      }

      function pauseAutoAdvance() {
        if (!autoTimerId || autoPaused) return;
        autoPaused = true;
        clearTimeout(autoTimerId);
        autoTimerId = null;
        const elapsed = performance.now() - autoStartedAt;
        autoRemainingMs = Math.max(200, autoRemainingMs - elapsed);
        const pct = Math.min(1, Math.max(0, 1 - autoRemainingMs / state.settings.autoAdvanceMs));
        el.autoFill.style.transition = "none";
        el.autoFill.style.transform = `scaleX(${pct})`;
      }

      function resumeAutoAdvance() {
        if (!autoPaused || status !== "correct" || !state.settings.autoAdvance) return;
        autoPaused = false;
        autoStartedAt = performance.now();
        el.autoFill.style.transition = `transform ${autoRemainingMs}ms linear`;
        el.autoFill.style.transform = "scaleX(1)";
        autoTimerId = setTimeout(() => {
          if (status === "correct") goNext();
        }, autoRemainingMs);
      }

      /* ============================================================
         PARABOLA VISUALIZER (SVG)
         ============================================================ */
      function renderParabola(showTrue, isCorrect) {
        el.parabolaCollapse.classList.toggle("open", Boolean(state.settings.showGraph));
        if (!state.settings.showGraph || !current) return;

        const W = 420;
        const H = 140;
        const padX = 32;
        const padY = 18;
        const svg = el.parabolaSvg;

        if (!showTrue) {
          el.graphCaption.textContent = t().graphHidden;
          svg.innerHTML = `
            <line x1="${padX}" y1="${H * 0.62}" x2="${W - padX}" y2="${H * 0.62}" stroke="var(--graph-axis)" stroke-width="1" />
            <line x1="${W * 0.5}" y1="${padY}" x2="${W * 0.5}" y2="${H - 12}" stroke="var(--graph-axis)" stroke-width="1" stroke-dasharray="3 4" />
            <path d="M ${padX + 24} ${padY + 14} Q ${W * 0.5} ${H + 14} ${W - padX - 24} ${padY + 14}" fill="none" stroke="var(--graph-preview)" stroke-width="1.6" stroke-dasharray="5 5" />
          `;
          return;
        }

        const { a, b, r1, r2 } = current;
        const vx = -a / 2;
        const vy = vx * vx + a * vx + b;
        el.graphCaption.textContent = `y = ${formatEquationPlain(a, b).replace(" = 0", "")}`;

        const spanX = Math.max(6, Math.abs(r2 - r1) * 1.45, Math.abs(vx) * 2.2);
        const xCenter = (r1 + r2) / 2;
        let xMin = Math.min(xCenter - spanX * 0.62, r1 - 2.5, -1.5);
        let xMax = Math.max(xCenter + spanX * 0.62, r2 + 2.5, 1.5);
        if (xMax - xMin < 4) {
          xMin -= 2;
          xMax += 2;
        }

        // Sample y limits near the roots and vertex
        const yEdge = Math.max(
          2,
          Math.abs(vy) * 1.3,
          Math.abs(b) <= Math.abs(vy) * 2.6 + 6 ? Math.abs(b) : Math.abs(vy) * 1.4 + 4
        );
        const yMin = Math.min(vy - yEdge * 0.28, -yEdge * 0.22);
        const yMax = Math.max(yEdge * 0.88, Math.abs(vy) * 0.35 + 3);
        const yRange = Math.max(2, yMax - yMin);
        const xRange = Math.max(2, xMax - xMin);

        const toX = (x) => padX + ((x - xMin) / xRange) * (W - padX * 2);
        const toY = (y) => (H - padY) - ((y - yMin) / yRange) * (H - padY * 2);

        const samples = 84;
        let pathD = "";
        let totalLen = 0;
        let prevPt = null;
        for (let i = 0; i <= samples; i++) {
          const x = xMin + (xRange * i) / samples;
          const y = x * x + a * x + b;
          const px = toX(x);
          const py = Math.max(-24, Math.min(H + 24, toY(y)));
          pathD += i === 0 ? `M ${px.toFixed(1)} ${py.toFixed(1)}` : ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
          if (prevPt) totalLen += Math.hypot(px - prevPt[0], py - prevPt[1]);
          prevPt = [px, py];
        }

        const x0 = toX(0);
        const y0 = Math.max(padY, Math.min(H - padY, toY(0)));
        const pvx = toX(vx);
        const pvy = Math.max(padY, Math.min(H - padY, toY(vy)));
        const pr1 = toX(r1);
        const pr2 = toX(r2);
        const rootCls = isCorrect ? "graph-label root" : "graph-label root revealed";
        const rootColor = isCorrect ? "var(--success)" : "var(--accent)";

        const yInterceptVisible = b >= yMin && b <= yMax && x0 >= padX && x0 <= W - padX;
        const yIntSVG = yInterceptVisible && b !== 0
          ? `<circle cx="${x0.toFixed(1)}" cy="${toY(b).toFixed(1)}" r="2.8" fill="var(--amber)" class="graph-dot-enter" style="animation-delay:380ms" />`
          : "";

        let rootsSVG = "";
        if (r1 === r2) {
          rootsSVG = `
            <circle cx="${pr1.toFixed(1)}" cy="${y0.toFixed(1)}" r="7" fill="${rootColor}" fill-opacity="0.18" class="graph-dot-enter" style="animation-delay:420ms" />
            <circle cx="${pr1.toFixed(1)}" cy="${y0.toFixed(1)}" r="4" fill="${rootColor}" class="graph-dot-enter" style="animation-delay:420ms" />
            <text x="${pr1.toFixed(1)}" y="${(y0 + 15).toFixed(1)}" text-anchor="middle" class="${rootCls}">${fmtNum(r1)}</text>
          `;
        } else {
          const offset1 = Math.abs(pr2 - pr1) < 28 ? -10 : 0;
          const offset2 = Math.abs(pr2 - pr1) < 28 ? 10 : 0;
          rootsSVG = `
            <circle cx="${pr1.toFixed(1)}" cy="${y0.toFixed(1)}" r="4" fill="${rootColor}" class="graph-dot-enter" style="animation-delay:400ms" />
            <circle cx="${pr2.toFixed(1)}" cy="${y0.toFixed(1)}" r="4" fill="${rootColor}" class="graph-dot-enter" style="animation-delay:480ms" />
            <text x="${(pr1 + offset1).toFixed(1)}" y="${(y0 - 9).toFixed(1)}" text-anchor="middle" class="${rootCls}">${fmtNum(r1)}</text>
            <text x="${(pr2 + offset2).toFixed(1)}" y="${(y0 - 9).toFixed(1)}" text-anchor="middle" class="${rootCls}">${fmtNum(r2)}</text>
          `;
        }

        const axisYVisible = x0 >= padX - 8 && x0 <= W - padX + 8;

        svg.innerHTML = `
          ${axisYVisible ? `<line x1="${x0.toFixed(1)}" y1="8" x2="${x0.toFixed(1)}" y2="${H - 8}" stroke="var(--graph-axis)" stroke-width="1" />` : ""}
          <line x1="${padX - 8}" y1="${y0.toFixed(1)}" x2="${W - padX + 8}" y2="${y0.toFixed(1)}" stroke="var(--graph-axis)" stroke-width="1.2" />
          <line x1="${pvx.toFixed(1)}" y1="10" x2="${pvx.toFixed(1)}" y2="${H - 10}" stroke="var(--graph-grid)" stroke-width="1" stroke-dasharray="3 4" />
          <path d="${pathD}" class="parabola-curve-true ${isCorrect ? "solved" : ""} animate-draw" style="stroke-dasharray:${Math.ceil(totalLen + 40)};stroke-dashoffset:${Math.ceil(totalLen + 40)};" />
          <circle cx="${pvx.toFixed(1)}" cy="${pvy.toFixed(1)}" r="2.8" fill="var(--ink-secondary)" class="graph-dot-enter" style="animation-delay:320ms" />
          ${yIntSVG}
          ${rootsSVG}
        `;
      }

      /* ============================================================
         REFINED GEOMETRIC PARTICLE BURST
         ============================================================ */
      function triggerSuccessFX() {
        el.stageCard.classList.remove("sweep-play");
        void el.stageCard.offsetWidth;
        el.stageCard.classList.add("sweep-play");

        el.fxRing.classList.remove("pulse");
        void el.fxRing.offsetWidth;
        el.fxRing.classList.add("pulse");

        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduce) return;

        // Clean up old sparks
        el.fxLayer.querySelectorAll(".fx-spark").forEach((n) => n.remove());

        const count = 14;
        for (let i = 0; i < count; i++) {
          const spark = document.createElement("span");
          spark.className = i % 3 === 0 ? "fx-spark alt" : "fx-spark";
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
          const dist = 54 + Math.random() * 68;
          const dx = Math.cos(angle) * dist;
          const dy = Math.sin(angle) * dist * 0.72;
          el.fxLayer.appendChild(spark);

          spark.animate(
            [
              { transform: "translate3d(0,0,0) scale(1)", opacity: 0.9 },
              { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(0.2)`, opacity: 0 }
            ],
            {
              duration: 580 + Math.random() * 200,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              fill: "forwards"
            }
          ).onfinish = () => spark.remove();
        }
      }

      /* ============================================================
         STREAK ODOMETER ROLL
         ============================================================ */
      function updateStreakOdometer(nextVal) {
        const todaySolved = reminderTodaySolved();
        el.streakPill.classList.toggle("hot", nextVal > 0 && todaySolved);
        el.streakPill.classList.toggle("unsolved", nextVal > 0 && !todaySolved);
        if (nextVal === lastRenderedStreak) return;
        const oldText = String(lastRenderedStreak);
        lastRenderedStreak = nextVal;

        const outSpan = document.createElement("span");
        outSpan.className = "odometer-slot roll-out";
        outSpan.textContent = oldText;

        const inSpan = document.createElement("span");
        inSpan.className = "odometer-slot roll-in";
        inSpan.textContent = String(nextVal);

        el.streakOdo.innerHTML = "";
        el.streakOdo.appendChild(outSpan);
        el.streakOdo.appendChild(inSpan);

        setTimeout(() => {
          if (outSpan.parentNode === el.streakOdo) outSpan.remove();
        }, 380);
      }

      /* ============================================================
         FEEDBACK & HINT RENDERING
         ============================================================ */
      function showFeedback(variant, html) {
        el.feedbackStrip.className = `feedback-strip ${variant}`;
        el.feedbackStrip.innerHTML = html;
        el.feedbackCollapse.classList.add("open");
      }

      function hideFeedback() {
        el.feedbackCollapse.classList.remove("open");
      }

      function renderHintFeedback() {
        if (!current || current.hintStep <= 0) return;
        const L = t();
        const { a, b } = current;
        const target = -a;
        const lines = [];

        // Highlight a & b cleanly on equation
        el.eqDisplay.innerHTML = formatEquationHTML(a, b, current.hintStep >= 1, current.hintStep >= 1);

        if (current.hintStep >= 1) {
          lines.push(`<div class="hint-step-row"><span class="hint-num">01</span><span class="tabular">${L.hintStep1(fmtNum(target), fmtNum(b))}</span></div>`);
        }

        if (current.hintStep >= 2) {
          let cue = "";
          if (b === 0 && a === 0) cue = L.hintSignZeroBoth;
          else if (b === 0) cue = L.hintSignZero(fmtNum(target));
          else if (a === 0 && b < 0) cue = L.hintSignDiffSq(Math.round(Math.sqrt(-b)));
          else if (b > 0 && target > 0) cue = L.hintSignPosPos;
          else if (b > 0 && target < 0) cue = L.hintSignNegNeg;
          else if (b < 0 && target > 0) cue = L.hintSignOppPos;
          else if (b < 0 && target < 0) cue = L.hintSignOppNeg;
          else cue = L.hintSignOppZero;
          lines.push(`<div class="hint-step-row"><span class="hint-num">02</span><span>${cue}</span></div>`);
        }

        if (current.hintStep >= 3) {
          if (b === 0) {
            lines.push(`<div class="hint-step-row"><span class="hint-num">03</span><span>${L.hintZeroCue}</span></div>`);
          } else if (a === 0 && b < 0) {
            lines.push(`<div class="hint-step-row"><span class="hint-num">03</span><span>${L.hintDiffCue(Math.abs(b))}</span></div>`);
          } else {
            const list = factorPairs(Math.abs(b)).map(([p, q]) => `${p}·${q}`).join("  ·  ");
            lines.push(`<div class="hint-step-row"><span class="hint-num">03</span><span class="factor-pairs-line">${L.hintFactorsPrefix} ${list}</span></div>`);
          }
        }

        showFeedback("hint", `<div class="feedback-lines">${lines.join("")}</div>`);
      }

      /* ============================================================
         INPUT FOCUS & SANITIZATION
         ============================================================ */
      function setActiveSlot(slot, focusNative = true) {
        activeSlot = slot === 1 ? 1 : 0;
        el.well1.classList.toggle("focused", activeSlot === 0);
        el.well2.classList.toggle("focused", activeSlot === 1);
        if (focusNative && !isKeypadActive && status === "active") {
          const inp = activeSlot === 0 ? el.input1 : el.input2;
          inp.focus();
        }
      }

      function clearValidationState() {
        el.well1.classList.remove("wrong", "correct");
        el.well2.classList.remove("wrong", "correct");
        el.stageCard.classList.remove("state-wrong");
      }

      function sanitizeInputValue(raw) {
        let s = String(raw || "").replace(/\u2212/g, "-").replace(/[^0-9-]/g, "");
        const isNeg = s.startsWith("-");
        const digits = s.replace(/-/g, "").slice(0, 5);
        return isNeg ? `-${digits}` : digits;
      }

      function updatePrimaryButton() {
        const L = t();
        const isDone = status !== "active";
        el.btnSubmit.classList.toggle("next-mode", isDone);
        el.lblSubmit.textContent = isDone ? L.next : L.check;
        el.kpSubmit.classList.toggle("next-mode", isDone);
        el.kpSubmitLbl.textContent = isDone ? L.kpNext : L.kpOk;
      }

      function setInputsEditable(editable) {
        el.well1.classList.toggle("editable", editable);
        el.well2.classList.toggle("editable", editable);
        el.input1.disabled = !editable;
        el.input2.disabled = !editable;
        el.signBtns.forEach((b) => { b.disabled = !editable; });
        el.btnHint.disabled = !editable;
        el.btnSkip.disabled = !editable;
        el.btnReveal.disabled = !editable;
      }

      /* ============================================================
         CORE TRAINER ACTIONS
         ============================================================ */
      function loadEquation(eqObj, animateSwap = true, initialDraft1 = "", initialDraft2 = "", initialElapsed = 0) {
        cancelAutoAdvance();
        if (swapTimerId) {
          clearTimeout(swapTimerId);
          swapTimerId = null;
        }
        current = eqObj;
        status = "active";

        const applyContent = () => {
          el.eqDisplay.innerHTML = formatEquationHTML(current.a, current.b, current.hintStep >= 1, current.hintStep >= 1);
          el.eqIndex.textContent = `#${state.eqCounter}`;
          el.stageCard.classList.remove("state-correct", "state-wrong", "sweep-play", "shake");
          el.factorCollapse.classList.remove("open");
          clearValidationState();
          setInputsEditable(true);
          el.input1.value = initialDraft1;
          el.input2.value = initialDraft2;
          updatePrimaryButton();

          if (current.hintStep > 0) renderHintFeedback();
          else hideFeedback();

          renderParabola(false, false);
          setActiveSlot(0, !isKeypadActive);
          startTimer(initialElapsed);
          saveState();
        };

        if (animateSwap) {
          el.eqDisplay.classList.remove("enter-prep");
          el.eqDisplay.classList.add("exit");
          swapTimerId = setTimeout(() => {
            swapTimerId = null;
            el.eqDisplay.classList.remove("exit");
            el.eqDisplay.classList.add("enter-prep");
            applyContent();
            void el.eqDisplay.offsetWidth;
            const reveal = () => el.eqDisplay.classList.remove("enter-prep");
            requestAnimationFrame(() => requestAnimationFrame(reveal));
            setTimeout(reveal, 60);
          }, 150);
        } else {
          el.eqDisplay.classList.remove("exit", "enter-prep");
          applyContent();
        }
      }

      function goNext() {
        state.eqCounter += 1;
        loadEquation(generateEquation(), true, "", "", 0);
      }

      function triggerFlameIgnite() {
        if (!el.streakFlame || !el.streakPill) return;
        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduce) return;

        // Flame animation
        el.streakFlame.classList.remove("ignite");
        void el.streakFlame.offsetWidth;
        el.streakFlame.classList.add("ignite");

        // Pill glow
        el.streakPill.classList.remove("igniting");
        void el.streakPill.offsetWidth;
        el.streakPill.classList.add("igniting");

        // Get flame position relative to viewport
        const flameRect = el.streakFlame.getBoundingClientRect();
        const centerX = flameRect.left + flameRect.width / 2;
        const centerY = flameRect.top + flameRect.height / 2;

        // Create shockwave rings
        for (let i = 0; i < 2; i++) {
          const ring = document.createElement("div");
          ring.className = "flame-shockwave";
          const size = 20 + i * 10;
          ring.style.cssText = `
            left: ${centerX - size / 2}px;
            top: ${centerY - size / 2}px;
            width: ${size}px;
            height: ${size}px;
            animation: shockwave-expand ${800 + i * 200}ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
            animation-delay: ${i * 150}ms;
          `;
          document.body.appendChild(ring);
          setTimeout(() => ring.remove(), 1200 + i * 200);
        }

        // Create ember particles
        const emberCount = 12;
        for (let i = 0; i < emberCount; i++) {
          const ember = document.createElement("div");
          ember.className = "flame-ember";
          const angle = (Math.PI * 2 * i) / emberCount + (Math.random() - 0.5) * 0.5;
          const dist = 30 + Math.random() * 50;
          const dx = Math.cos(angle) * dist;
          const dy = Math.sin(angle) * dist - 20 - Math.random() * 30;
          const size = 2 + Math.random() * 3;
          
          ember.style.cssText = `
            left: ${centerX - size / 2}px;
            top: ${centerY - size / 2}px;
            width: ${size}px;
            height: ${size}px;
          `;
          document.body.appendChild(ember);
          
          ember.animate(
            [
              { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
              { transform: `translate3d(${dx * 0.5}px, ${dy * 0.5}px, 0) scale(0.8)`, opacity: 0.8, offset: 0.5 },
              { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.2)`, opacity: 0 }
            ],
            {
              duration: 600 + Math.random() * 400,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              fill: "forwards"
            }
          ).onfinish = () => ember.remove();
        }

        // Cleanup classes
        setTimeout(() => {
          el.streakFlame.classList.remove("ignite");
          el.streakPill.classList.remove("igniting");
        }, 1400);
      }

      function recordDailyActivity() {
        const key = todayKey(0);
        const isFirstOfDay = !state.stats.dailyActivity[key] || state.stats.dailyActivity[key] === 0;
        state.stats.dailyActivity[key] = (state.stats.dailyActivity[key] || 0) + 1;
        const newStreak = calculateDayStreak();
        state.stats.streak = newStreak;
        if (newStreak > state.stats.bestStreak) state.stats.bestStreak = newStreak;
        updateStreakOdometer(newStreak);
        
        // Trigger spectacular flame ignite animation on first solve of the day
        if (isFirstOfDay) {
          triggerFlameIgnite();
        }
      }

      function pushHistory(entry) {
        state.history.unshift(entry);
        el.historyBadge.textContent = String(state.history.length);
        if (activeDrawerId === "history-drawer") renderHistory();
      }

      function checkAnswer() {
        if (status !== "active") {
          goNext();
          return;
        }

        const L = t();
        const r1Raw = el.input1.value.trim();
        const r2Raw = el.input2.value.trim();

        if (r1Raw !== "" && r2Raw === "") {
          setActiveSlot(1, !isKeypadActive);
          return;
        }
        if (r1Raw === "" && r2Raw !== "") {
          setActiveSlot(0, !isKeypadActive);
          return;
        }
        if (r1Raw === "" || r2Raw === "") {
          setActiveSlot(activeSlot === 0 ? 1 : 0, !isKeypadActive);
          return;
        }

        const u = parseStrictInt(r1Raw);
        const v = parseStrictInt(r2Raw);
        if (u === null || v === null) {
          showFeedback("wrong", `<div class="feedback-head">${L.invalidInt}</div>`);
          el.stageCard.classList.remove("shake");
          void el.stageCard.offsetWidth;
          el.stageCard.classList.add("shake");
          playSound("error");
          return;
        }

        current.attempts += 1;
        state.stats.attempts += 1;

        const isCorrect =
          (u === current.r1 && v === current.r2) ||
          (u === current.r2 && v === current.r1);

        if (isCorrect) {
          const elapsedMs = Math.max(0, Math.round(getElapsedMs()));
          const sec = (elapsedMs / 1000).toFixed(1);
          status = "correct";
          stopTimer();

          state.stats.solved += 1;
          if (current.attempts === 1) state.stats.firstTry += 1;
          state.stats.totalTimeMs += elapsedMs;
          const lv = state.stats.perLevel[current.level] || (state.stats.perLevel[current.level] = { solved: 0, timeMs: 0 });
          lv.solved += 1;
          lv.timeMs += elapsedMs;
          recordDailyActivity();

          el.stageCard.classList.remove("state-wrong", "shake");
          el.stageCard.classList.add("state-correct");
          el.well1.classList.add("correct");
          el.well2.classList.add("correct");
          setInputsEditable(false);
          updatePrimaryButton();

          // Reveal clean equation without hint tint
          el.eqDisplay.classList.remove("exit", "enter-prep");
          el.eqDisplay.innerHTML = formatEquationHTML(current.a, current.b, false, false);

          // Animated factored identity
          el.factorBadge.className = "factor-badge";
          el.factorText.innerHTML = formatFactorizedHTML(current.r1, current.r2);
          document.getElementById("factor-check").style.display = "block";
          el.factorCollapse.classList.add("open");

          const msg = current.attempts === 1 ? L.exact(sec) : L.solvedTries(current.attempts, sec);
          showFeedback("correct", `<div class="feedback-head"><span>${msg}</span><span>(${fmtNum(current.r1)}, ${fmtNum(current.r2)})</span></div>`);

          renderParabola(true, true);
          triggerSuccessFX();
          playSound("success");
          if (navigator.vibrate) navigator.vibrate([10, 24, 14]);

          pushHistory({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            a: current.a,
            b: current.b,
            r1: current.r1,
            r2: current.r2,
            userR1: u,
            userR2: v,
            status: current.hintStep > 0 ? "hinted" : "correct",
            attempts: current.attempts,
            hintStep: current.hintStep,
            timeMs: elapsedMs,
            level: current.level,
            ts: Date.now()
          });

          saveState();
          if (state.settings.remindersEnabled) {
            syncReminderState().catch((err) => {
              console.error("[vietaa] daily reminder sync failed:", err);
              setReminderStatus(err.message || t().reminders.syncFailed);
            });
          }
          scheduleAutoAdvance();
        } else {
          el.stageCard.classList.add("state-wrong");
          el.well1.classList.add("wrong");
          el.well2.classList.add("wrong");
          el.stageCard.classList.remove("shake");
          void el.stageCard.offsetWidth;
          el.stageCard.classList.add("shake");
          playSound("error");
          if (navigator.vibrate) navigator.vibrate(28);

          const S = normalizeZero(u + v);
          const P = normalizeZero(u * v);
          const T = normalizeZero(-current.a);
          const B = current.b;

          const exactNegated =
            (u === -current.r1 && v === -current.r2) ||
            (u === -current.r2 && v === -current.r1);

          let detail;
          if (exactNegated) {
            detail = L.signsInverted;
          } else {
            const sumPart = S === T ? `x₁ + x₂ = ${fmtNum(S)} ✓` : `x₁ + x₂ = ${fmtNum(S)} ≠ ${fmtNum(T)}`;
            const prodPart = P === B ? `x₁·x₂ = ${fmtNum(P)} ✓` : `x₁·x₂ = ${fmtNum(P)} ≠ ${fmtNum(B)}`;
            detail = `${sumPart}  ·  ${prodPart}`;
          }

          showFeedback("wrong", `<div class="feedback-head"><span class="tabular">${detail}</span></div>`);
          saveState();
        }
      }

      function stepHint() {
        if (status !== "active" || !current) return;
        if (current.hintStep < 3) {
          current.hintStep += 1;
          playSound("hint");
          if (navigator.vibrate) navigator.vibrate(8);
        }
        renderHintFeedback();
        saveState();
      }

      function concludeWithoutSolve(kind) {
        if (status !== "active" || !current) return;
        const L = t();
        const elapsedMs = Math.max(0, Math.round(getElapsedMs()));
        status = kind;
        stopTimer();

        el.input1.value = fmtNum(current.r1);
        el.input2.value = fmtNum(current.r2);
        setInputsEditable(false);
        updatePrimaryButton();
        el.eqDisplay.innerHTML = formatEquationHTML(current.a, current.b, false, false);

        el.factorBadge.className = "factor-badge neutral";
        el.factorText.innerHTML = formatFactorizedHTML(current.r1, current.r2);
        document.getElementById("factor-check").style.display = "none";
        el.factorCollapse.classList.add("open");

        const line = kind === "skipped"
          ? L.skippedLine(fmtNum(current.r1), fmtNum(current.r2))
          : L.revealedLine(fmtNum(current.r1), fmtNum(current.r2), fmtNum(-current.a), fmtNum(current.b));

        showFeedback("neutral", `<div class="feedback-head"><span class="tabular">${line}</span></div>`);
        renderParabola(true, false);

        pushHistory({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          a: current.a,
          b: current.b,
          r1: current.r1,
          r2: current.r2,
          userR1: null,
          userR2: null,
          status: kind,
          attempts: current.attempts,
          hintStep: current.hintStep,
          timeMs: elapsedMs,
          level: current.level,
          ts: Date.now()
        });

        saveState();
      }

      function toggleSign(slot) {
        if (status !== "active") return;
        const inp = slot === 0 ? el.input1 : el.input2;
        let v = inp.value.trim().replace(/\u2212/g, "-");
        if (v.startsWith("-")) v = v.slice(1);
        else v = `-${v}`;
        inp.value = sanitizeInputValue(v);
        clearValidationState();
        playSound("tick");
        saveState();
      }

      function handleKeypad(key) {
        if (key === "submit") {
          playSound("tick");
          if (navigator.vibrate) navigator.vibrate(10);
          checkAnswer();
          return;
        }
        if (status !== "active") return;

        if (navigator.vibrate) navigator.vibrate(8);
        playSound("tick");

        const inp = activeSlot === 0 ? el.input1 : el.input2;
        if (key === "switch") {
          setActiveSlot(activeSlot === 0 ? 1 : 0, false);
          return;
        }
        if (key === "hint") {
          stepHint();
          return;
        }
        if (key === "neg") {
          toggleSign(activeSlot);
          return;
        }
        if (key === "back") {
          inp.value = inp.value.slice(0, -1);
          clearValidationState();
          saveState();
          return;
        }
        if (/^[0-9]$/.test(key)) {
          const nextVal = sanitizeInputValue(inp.value + key);
          if (nextVal !== inp.value) {
            inp.value = nextVal;
            clearValidationState();
            saveState();
          }
        }
      }

      /* ============================================================
         HISTORY, SPARKLINE & EXPORT
         ============================================================ */
      function renderSparkline() {
        const L = t();
        const counts = [];
        let maxC = 1;
        let total = 0;

        for (let i = 6; i >= 0; i--) {
          const key = todayKey(-i);
          const c = state.stats.dailyActivity[key] || 0;
          const d = new Date();
          d.setDate(d.getDate() - i);
          counts.push({ label: L.daysShort[d.getDay()], c });
          if (c > maxC) maxC = c;
          total += c;
        }

        el.sparkTotal.textContent = String(total);
        el.sparkBars.innerHTML = counts
          .map(({ label, c }) => {
            const pct = c === 0 ? 8 : Math.max(16, Math.round((c / maxC) * 100));
            return `
              <div class="spark-col" title="${c}">
                <div class="spark-bar ${c > 0 ? "active" : ""}" style="height:${pct}%"></div>
                <span class="spark-day">${label}</span>
              </div>
            `;
          })
          .join("");
      }

      function formatDurationShort(ms) {
        if (!ms || ms <= 0) return "—";
        const totalSec = Math.round(ms / 1000);
        if (totalSec < 60) return `${(ms / 1000).toFixed(0)}s`;
        const h = Math.floor(totalSec / 3600);
        const m = Math.floor((totalSec % 3600) / 60);
        const s = totalSec % 60;
        if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
        return `${m}m ${String(s).padStart(2, "0")}s`;
      }

      function renderLevelStats() {
        const L = t();
        const perLevel = state.stats.perLevel || {};
        const levels = [
          { key: "easy", label: "I" },
          { key: "medium", label: "II" },
          { key: "hard", label: "III" },
          { key: "extreme", label: "IV" }
        ];
        const maxSolved = Math.max(1, ...levels.map((lv) => perLevel[lv.key]?.solved || 0));
        el.levelStatsAttempts.textContent = L.triesShort(state.stats.attempts || 0);
        el.levelStatsRows.innerHTML = levels.map(({ key, label }) => {
          const entry = perLevel[key] || { solved: 0, timeMs: 0 };
          const pct = entry.solved > 0 ? Math.max(4, Math.round((entry.solved / maxSolved) * 100)) : 0;
          const avg = entry.solved > 0 && entry.timeMs > 0 ? `${(entry.timeMs / entry.solved / 1000).toFixed(1)}s` : "—";
          return `
            <div class="level-stat-row">
              <span class="level-stat-name">${label}</span>
              <div class="level-stat-track"><div class="level-stat-fill" style="width:${pct}%"></div></div>
              <span class="level-stat-count">${entry.solved}</span>
              <span class="level-stat-avg">${avg}</span>
            </div>
          `;
        }).join("");
      }

      function renderHistory() {
        const L = t();
        el.historyBadge.textContent = String(state.history.length);

        const { solved, attempts, firstTry, bestStreak, totalTimeMs } = state.stats;
        el.mSolved.textContent = String(solved);
        el.mFirst.textContent = solved > 0 ? `${Math.round((firstTry / solved) * 100)}%` : "—";
        el.mBest.textContent = String(bestStreak);
        el.mAvg.textContent = solved > 0 && totalTimeMs > 0 ? `${(totalTimeMs / solved / 1000).toFixed(1)}s` : "—";

        // Extended stats derived from all stored history & cumulative counters
        el.mAccuracy.textContent = attempts > 0 ? `${Math.round((solved / attempts) * 100)}%` : "—";
        let fastestMs = Infinity;
        let solvedInHist = 0;
        let cleanInHist = 0;
        for (const h of state.history) {
          if (h.status === "correct" || h.status === "hinted") {
            solvedInHist += 1;
            if (h.status === "correct") cleanInHist += 1;
            if (typeof h.timeMs === "number" && h.timeMs > 0 && h.timeMs < fastestMs) {
              fastestMs = h.timeMs;
            }
          }
        }
        el.mFastest.textContent = Number.isFinite(fastestMs) ? `${(fastestMs / 1000).toFixed(1)}s` : "—";
        el.mTotalTime.textContent = totalTimeMs > 0 ? formatDurationShort(totalTimeMs) : "—";
        el.mNoHint.textContent = solvedInHist > 0 ? `${Math.round((cleanInHist / solvedInHist) * 100)}%` : "—";

        renderLevelStats();
        renderSparkline();

        const filtered = state.history.filter((h) => {
          if (historyFilter === "all") return true;
          if (historyFilter === "correct") return h.status === "correct";
          if (historyFilter === "hinted") return h.status === "hinted";
          if (historyFilter === "skipped") return h.status === "skipped" || h.status === "revealed";
          return true;
        });

        if (filtered.length === 0) {
          el.historyList.innerHTML = `<div class="history-empty">${L.histEmpty}</div>`;
          return;
        }

        const tagMap = {
          correct: { text: L.correctTag, cls: "correct" },
          hinted: { text: L.hintedTag, cls: "hinted" },
          skipped: { text: L.skippedTag, cls: "" },
          revealed: { text: L.revealedTag, cls: "" },
          wrong: { text: L.wrongTag, cls: "wrong" }
        };

        const MAX_RENDER = 200;
        const slice = filtered.slice(0, MAX_RENDER);
        const listHTML = slice.map((h) => {
          const tag = tagMap[h.status] || tagMap.skipped;
          const timeStr = typeof h.timeMs === "number" ? `${(h.timeMs / 1000).toFixed(1)}s` : "";
          const triesStr = h.attempts > 1 ? ` · ${L.triesShort(h.attempts)}` : "";
          return `
            <div class="history-item">
              <div class="history-top">
                <div class="history-eq">${formatEquationPlain(h.a, h.b)}</div>
                <span class="status-dot-tag ${tag.cls}">${tag.text}</span>
              </div>
              <div class="history-meta">
                <span>(${fmtNum(h.r1)}, ${fmtNum(h.r2)})</span>
                <span>${timeStr}${triesStr}</span>
              </div>
            </div>
          `;
        }).join("");
        const moreNote = filtered.length > MAX_RENDER
          ? `<div class="history-more-note">${L.histMoreNote(slice.length, filtered.length)}</div>`
          : "";
        el.historyList.innerHTML = listHTML + moreNote;
      }

      function renderClearControls() {
        const L = t();
        if (!confirmingClear) {
          el.clearZone.innerHTML = `<button class="btn-mini danger" id="btn-clear-init" type="button" ${state.history.length === 0 && state.stats.solved === 0 ? "disabled style='opacity:0.4;pointer-events:none;'" : ""}>${L.clearBtn}</button>`;
          const btn = document.getElementById("btn-clear-init");
          if (btn) {
            btn.addEventListener("click", () => {
              confirmingClear = true;
              renderClearControls();
            });
          }
        } else {
          el.clearZone.innerHTML = `
            <div class="confirm-group">
              <span>${L.confirmClear(state.history.length)}</span>
              <button class="btn-mini" id="btn-clear-cancel" type="button">${L.cancelBtn}</button>
              <button class="btn-mini danger-solid" id="btn-clear-confirm" type="button">${L.deleteBtn}</button>
            </div>
          `;
          document.getElementById("btn-clear-cancel").addEventListener("click", () => {
            confirmingClear = false;
            renderClearControls();
          });
          document.getElementById("btn-clear-confirm").addEventListener("click", () => {
            confirmingClear = false;
            state.history = [];
            state.stats = createDefaultState().stats;
            state.eqCounter = 0;
            recentPairs = [];
            state.stats.streak = 0;
            updateStreakOdometer(0);
            renderHistory();
            renderClearControls();
            syncMeta.epoch = Math.max(Date.now(), syncMeta.epoch + 1);
            syncMeta.updatedAt = Date.now();
            syncMeta.initialized = Boolean(syncMeta.code);
            persistSyncMeta();
            goNext();
            saveState();
          });
        }
      }

      function exportHistoryJSON() {
        try {
          const payload = {
            app: "Vietaa",
            url: "https://vietaa.pages.dev/",
            exportedAt: new Date().toISOString(),
            stats: state.stats,
            history: state.history
          };
          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = "vietaa-history.json";
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (err) {
          // Non-fatal
        }
      }

      /* ============================================================
         DRAWERS & MOBILE SWIPE-DOWN GESTURE
         ============================================================ */
      function openDrawer(drawerEl, triggerBtn) {
        if (activeDrawerId && activeDrawerId !== drawerEl.id) closeAllDrawers();
        drawerEl.style.transform = "";
        drawerEl.classList.add("open");
        el.backdrop.classList.add("open");
        el.body.classList.add("scroll-locked");
        activeDrawerId = drawerEl.id;
        if (triggerBtn) triggerBtn.setAttribute("aria-expanded", "true");
        requestAnimationFrame(() => {
          updateAllIndicators();
        });
        pauseAutoAdvance();
      }

      function fillRoundedRect(context, x, y, width, height, radius) {
        traceRoundedRect(context, x, y, width, height, radius);
        context.fill();
      }

      function traceRoundedRect(context, x, y, width, height, radius) {
        context.beginPath();
        context.moveTo(x + radius, y);
        context.lineTo(x + width - radius, y);
        context.quadraticCurveTo(x + width, y, x + width, y + radius);
        context.lineTo(x + width, y + height - radius);
        context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        context.lineTo(x + radius, y + height);
        context.quadraticCurveTo(x, y + height, x, y + height - radius);
        context.lineTo(x, y + radius);
        context.quadraticCurveTo(x, y, x + radius, y);
        context.closePath();
      }

      async function getRandomQuote() {
        const response = await fetch("quotes.json");
        if (!response.ok) throw new Error("quotes.json request failed");
        const data = await response.json();
        const lang = state.settings.lang === "en" ? "en" : "es";
        const quotes = Array.isArray(data.quotes)
          ? data.quotes.filter((quote) => quote && quote.text && typeof quote.text[lang] === "string" && quote.text[lang].trim())
          : [];
        if (!quotes.length) throw new Error("No quotes available for the current language");
        return quotes[Math.floor(Math.random() * quotes.length)];
      }

      function wrapCanvasText(context, text, maxWidth) {
        const words = String(text).trim().split(/\s+/);
        const lines = [];
        let line = "";
        for (const word of words) {
          const candidate = line ? `${line} ${word}` : word;
          if (line && context.measureText(candidate).width > maxWidth) {
            lines.push(line);
            line = word;
          } else {
            line = candidate;
          }
        }
        if (line) lines.push(line);
        return lines;
      }

      function createStreakShareCanvas(streak, quote) {
        const canvas = document.createElement("canvas");
        canvas.width = 1080;
        canvas.height = 1350;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas 2D context is unavailable");

        const background = context.createLinearGradient(0, 0, 1080, 1350);
        background.addColorStop(0, "#111522");
        background.addColorStop(0.55, "#090b12");
        background.addColorStop(1, "#17101a");
        context.fillStyle = background;
        context.fillRect(0, 0, canvas.width, canvas.height);

        const halo = context.createRadialGradient(540, 500, 20, 540, 500, 520);
        halo.addColorStop(0, "rgba(249, 115, 22, 0.18)");
        halo.addColorStop(0.48, "rgba(239, 68, 68, 0.08)");
        halo.addColorStop(1, "rgba(239, 68, 68, 0)");
        context.fillStyle = halo;
        context.fillRect(0, 0, canvas.width, canvas.height);

        context.strokeStyle = "rgba(255, 255, 255, 0.08)";
        context.lineWidth = 2;
        traceRoundedRect(context, 34, 34, 1012, 1282, 42);
        context.stroke();

        const markSize = 112;
        const brandGap = 26;
        context.font = "600 68px Inter, Arial, sans-serif";
        const brandNameWidth = context.measureText("Vietaa").width;
        const brandLeft = (canvas.width - markSize - brandGap - brandNameWidth) / 2;
        context.fillStyle = "rgba(255, 255, 255, 0.08)";
        fillRoundedRect(context, brandLeft, 72, markSize, markSize, 30);
        context.fillStyle = "#f4f6fb";
        context.font = "italic 600 64px Georgia, serif";
        context.textAlign = "center";
        context.fillText("x²", brandLeft + markSize / 2, 148);
        context.textAlign = "left";
        context.font = "600 68px Inter, Arial, sans-serif";
        context.fillText("Vietaa", brandLeft + markSize + brandGap, 148);

        const L = (t() || {}).streakShare || {};
        context.textAlign = "center";
        context.fillStyle = "rgba(255, 255, 255, 0.66)";
        context.font = "600 27px Inter, Arial, sans-serif";
        context.fillText(L.eyebrow || "", 540, 252);

        const outerFlame = new Path2D("M12 2C12 2 8 6 8 10C8 10 6 8 6 10C6 10 4 14 4 17C4 20.5 7.5 22 12 22C16.5 22 20 20.5 20 17C20 14 18 10 18 10C18 10 16 12 16 12C16 12 14 8 14 6C14 6 12 2 12 2Z");
        const innerFlame = new Path2D("M12 8C12 8 10 10 10 12C10 12 9 11 9 12C9 12 8 14 8 16C8 18 9.5 19 12 19C14.5 19 16 18 16 16C16 14 15 12 15 12C15 12 14 13 14 13C14 13 13 11 13 10C13 10 12 8 12 8Z");
        const flameGradient = context.createRadialGradient(540, 485, 6, 540, 490, 190);
        flameGradient.addColorStop(0, "#f97316");
        flameGradient.addColorStop(0.58, "#f97316");
        flameGradient.addColorStop(1, "#ef4444");

        context.save();
        context.translate(540, 490);
        context.scale(16, 16);
        context.translate(-12, -12);
        context.shadowColor = "rgba(249, 115, 22, 0.6)";
        context.shadowBlur = 70;
        context.fillStyle = flameGradient;
        context.fill(outerFlame);
        context.shadowBlur = 0;
        const coreGradient = context.createRadialGradient(12, 13, 0, 12, 13, 7);
        coreGradient.addColorStop(0, "#fff1a8");
        coreGradient.addColorStop(0.55, "#fbbf24");
        coreGradient.addColorStop(1, "#f97316");
        context.fillStyle = coreGradient;
        context.fill(innerFlame);
        context.restore();

        context.fillStyle = "#fbbf24";
        [[508, 315, 5], [566, 350, 4], [548, 292, 3]].forEach(([x, y, radius]) => {
          context.beginPath();
          context.arc(x, y, radius, 0, Math.PI * 2);
          context.fill();
        });

        const numberGradient = context.createLinearGradient(350, 750, 730, 925);
        numberGradient.addColorStop(0, "#fff1a8");
        numberGradient.addColorStop(0.55, "#fbbf24");
        numberGradient.addColorStop(1, "#f97316");
        context.fillStyle = numberGradient;
        context.font = "700 250px Inter, Arial, sans-serif";
        context.textAlign = "center";
        context.fillText(new Intl.NumberFormat(state.settings.lang).format(streak), 540, 900, 800);
        context.fillStyle = "rgba(255, 255, 255, 0.78)";
        context.font = "500 40px Inter, Arial, sans-serif";
        context.fillText(L.days(streak), 540, 966);

        const lang = state.settings.lang === "en" ? "en" : "es";
        let quoteFontSize = 38;
        context.font = `500 ${quoteFontSize}px Inter, Arial, sans-serif`;
        let quoteLines = wrapCanvasText(context, quote.text[lang], 900);
        while (quoteLines.length > 4 && quoteFontSize > 28) {
          quoteFontSize -= 2;
          context.font = `500 ${quoteFontSize}px Inter, Arial, sans-serif`;
          quoteLines = wrapCanvasText(context, quote.text[lang], 900);
        }
        const quoteLineHeight = quoteFontSize * 1.25;
        const quoteStartY = 1100 - ((quoteLines.length - 1) * quoteLineHeight) / 2;
        context.fillStyle = "#f4f6fb";
        quoteLines.forEach((line, index) => {
          context.fillText(line, 540, quoteStartY + index * quoteLineHeight, 900);
        });
        if (quote.author) {
          context.fillStyle = "rgba(255, 255, 255, 0.58)";
          context.font = "500 26px Inter, Arial, sans-serif";
          context.fillText(`— ${quote.author}`, 540, 1210, 900);
        }
        context.fillStyle = "rgba(255, 255, 255, 0.46)";
        context.font = "500 26px Inter, Arial, sans-serif";
        context.fillText("vietaa.pages.dev", 540, 1255);
        return canvas;
      }

      async function prepareStreakShareCard() {
        const L = (t() || {}).streakShare || {};
        el.btnShareStreak.disabled = true;
        el.btnDownloadStreak.disabled = true;
        el.streakShareStatus.textContent = L.preparing || "";
        streakShareCardBlob = null;
        streakShareCardCount = Math.max(0, Math.floor(Number(state.stats.streak) || 0));
        el.streakSharePreview.alt = typeof L.alt === "function" ? L.alt(streakShareCardCount) : "";

        try {
          const quote = await getRandomQuote();
          const canvas = createStreakShareCanvas(streakShareCardCount, quote);
          el.streakSharePreview.src = canvas.toDataURL("image/png");
          streakShareCardBlob = await new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
              if (blob) resolve(blob);
              else reject(new Error("Canvas could not create a PNG blob"));
            }, "image/png");
          });
          el.btnShareStreak.disabled = false;
          el.btnDownloadStreak.disabled = false;
          el.streakShareStatus.textContent = L.ready;
        } catch (err) {
          console.error("[vietaa] streak card generation failed:", err);
          el.streakShareStatus.textContent = L.imageError;
        }
      }

      function downloadStreakShareCard() {
        if (!streakShareCardBlob) return;
        try {
          const url = URL.createObjectURL(streakShareCardBlob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `vietaa-streak-${streakShareCardCount}.png`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          el.streakShareStatus.textContent = (t() || {}).streakShare?.downloaded || "";
        } catch (err) {
          console.error("[vietaa] streak card download failed:", err);
          el.streakShareStatus.textContent = (t() || {}).streakShare?.imageError || "";
        }
      }

      async function shareStreakCard() {
        if (!streakShareCardBlob) return;
        const L = (t() || {}).streakShare || {};
        const shareText = typeof L.message === "function" ? L.message(streakShareCardCount) : "";

        if (!navigator.share) {
          el.streakShareStatus.textContent = L.shareFallback || "";
          return;
        }

        try {
          const file = typeof File === "function"
            ? new File([streakShareCardBlob], `vietaa-streak-${streakShareCardCount}.png`, { type: "image/png" })
            : null;
          if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file], title: L.title || "", text: shareText });
          } else {
            await navigator.share({ title: L.title || "", text: shareText, url: APP_SHARE_URL });
          }
          el.streakShareStatus.textContent = L.shared || "";
        } catch (err) {
          if (err.name === "AbortError") return;
          console.error("[vietaa] streak share failed:", err);
          el.streakShareStatus.textContent = L.shareError || "";
        }
      }

      function closeAllDrawers() {
        const closingReminderPrompt = activeDrawerId === "reminder-modal" && !state.settings.remindersEnabled;
        if (activeDrawerId === "reminder-modal" && reminderCountdownInterval !== null) {
          clearInterval(reminderCountdownInterval);
          reminderCountdownInterval = null;
        }
        if (closingReminderPrompt) {
          state.settings.reminderPromptDismissed = true;
          saveState();
        }
        [el.historyDrawer, el.settingsDrawer, el.githubDrawer, el.reminderModal, el.streakShareModal, el.updateModal, el.appPromoModal, el.changelogModal].forEach((d) => {
          if (d) d.classList.remove("open");
          if (d) d.style.transform = "";
        });
        el.backdrop.classList.remove("open");
        el.body.classList.remove("scroll-locked");
        el.btnHistory.setAttribute("aria-expanded", "false");
        el.btnSettings.setAttribute("aria-expanded", "false");
        el.btnGithub.setAttribute("aria-expanded", "false");
        el.streakPill.setAttribute("aria-expanded", "false");
        if (el.btnUpdate) el.btnUpdate.setAttribute("aria-expanded", "false");
        activeDrawerId = null;
        if (confirmingClear) {
          confirmingClear = false;
          renderClearControls();
        }
        if (!state.settings.reminderPromptDismissed && !state.settings.remindersEnabled) {
          setTimeout(maybePromptForReminders, 0);
        }
      }

      function attachSheetSwipe(grabEl, drawerEl) {
        let startY = 0;
        let currentDelta = 0;
        let dragging = false;

        grabEl.addEventListener("touchstart", (e) => {
          if (window.innerWidth > 768) return;
          dragging = true;
          startY = e.touches[0].clientY;
          currentDelta = 0;
          drawerEl.style.transition = "none";
        }, { passive: true });

        grabEl.addEventListener("touchmove", (e) => {
          if (!dragging) return;
          currentDelta = Math.max(0, e.touches[0].clientY - startY);
          drawerEl.style.transform = `translate3d(0, ${currentDelta}px, 0)`;
        }, { passive: true });

        grabEl.addEventListener("touchend", () => {
          if (!dragging) return;
          dragging = false;
          drawerEl.style.transition = "";
          if (currentDelta > 90) closeAllDrawers();
          else drawerEl.style.transform = "";
        });
      }

      /* ============================================================
         SETTINGS SYNC
         ============================================================ */
      function syncSettingsControls() {
        const s = state.settings;
        el.swZero.checked = s.includeZero;
        el.swDouble.checked = s.includeDouble;
        el.swDiff.checked = s.includeDiffSquares;
        el.swTimer.checked = s.showTimer;
        el.swGraph.checked = s.showGraph;
        el.swSound.checked = s.sound;
        el.swAuto.checked = s.autoAdvance;
        el.rngDelay.value = String(s.autoAdvanceMs);
        el.valDelay.textContent = `${(s.autoAdvanceMs / 1000).toFixed(1)} s`;
        const pct = ((s.autoAdvanceMs - 800) / (3000 - 800)) * 100;
        el.rngDelay.style.setProperty("--pct", `${pct}%`);
        el.rngDelay.disabled = !s.autoAdvance;
        el.autoDelayRow.style.opacity = s.autoAdvance ? "1" : "0.52";
        el.timerPill.classList.toggle("visible", s.showTimer);

        syncSegmented(el.levelSeg, s.level, "level");
        syncSegmented(el.themeSeg, s.theme, "themeVal");
        syncSegmented(el.langSeg, s.lang, "langVal");
        syncSegmented(el.keypadSeg, s.customKeypad, "kpMode");
        syncSegmented(el.filterSeg, historyFilter, "filter");
        updateReminderControls();
      }

      function updateReminderControls() {
        const L = (t() || {}).reminders || {};
        el.btnReminderSettings.textContent = state.settings.remindersEnabled ? L.disable : L.enable;
        el.btnReminderEnable.textContent = L.enable;
        const status = reminderStatusMessage || (state.settings.remindersEnabled ? L.enabled : L.disabled);
        el.reminderSettingsStatus.textContent = status;
        el.reminderModalStatus.textContent = reminderStatusMessage;
      }

      function setReminderStatus(message) {
        reminderStatusMessage = message;
        updateReminderControls();
      }

      function isNativeApp() {
        return Boolean(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
      }

      function isWebPushSupported() {
        return Boolean(window.isSecureContext && "Notification" in window && "serviceWorker" in navigator && "PushManager" in window);
      }

      function reminderTodaySolved() {
        return Number(state.stats.dailyActivity[todayKey()]) > 0;
      }

      async function reminderApiRequest(path, method = "GET", body = null) {
        const response = await fetch(`${REMINDER_API_BASE}/${path}`, {
          method,
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined
        });
        if (!response.ok && [403, 404, 503].includes(response.status)) {
          throw new Error(t().reminders.webUnavailable);
        }
        const responseText = await response.text();
        let payload = null;
        if (responseText) {
          try {
            payload = JSON.parse(responseText);
          } catch {
            throw new Error("The reminder service returned an invalid response.");
          }
        }
        if (!response.ok) {
          throw new Error(payload && payload.error ? payload.error : `${t().reminders.syncFailed} (${response.status})`);
        }
        return payload;
      }

      async function loadReminderConfig() {
        if (reminderPublicKey) return;
        if (isNativeApp() || !isWebPushSupported()) return;
        try {
          const config = await reminderApiRequest("config");
          if (!config || typeof config.publicKey !== "string" || !config.publicKey) {
            throw new Error(t().reminders.webUnavailable);
          }
          reminderPublicKey = config.publicKey;
        } catch (err) {
          console.warn("[vietaa] web reminder config unavailable:", err);
        }
      }

      function base64UrlToBytes(value) {
        const padding = "=".repeat((4 - (value.length % 4)) % 4);
        const normalized = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
        const binary = atob(normalized);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes;
      }

      async function saveWebPushSubscription(requestPermission) {
        if (!window.isSecureContext || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
          throw new Error(t().reminders.unsupported);
        }
        if (!reminderPublicKey) throw new Error(t().reminders.webUnavailable);

        let permission = Notification.permission;
        if (permission === "default" && requestPermission) {
          permission = await Notification.requestPermission();
        }
        if (permission !== "granted") throw new Error(t().reminders.permissionDenied);

        const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        // register() resolves while the worker may still be installing;
        // pushManager.subscribe() requires an active service worker.
        if (!registration.active) {
          const worker = registration.installing || registration.waiting;
          if (!worker) throw new Error(t().reminders.syncFailed);
          await new Promise((resolve, reject) => {
            const onStateChange = () => {
              if (worker.state === "activated") resolve();
              else if (worker.state === "redundant") reject(new Error(t().reminders.syncFailed));
            };
            worker.addEventListener("statechange", onStateChange);
            onStateChange();
          });
        }
        let subscription = await registration.pushManager.getSubscription();
        if (!subscription) {
          subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64UrlToBytes(reminderPublicKey)
          });
        }

        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        const result = await reminderApiRequest("subscribe", "POST", {
          subscription: subscription.toJSON(),
          timezone,
          language: state.settings.lang,
          solvedToday: reminderTodaySolved()
        });
        if (!result || typeof result.id !== "string" || !result.id) {
          throw new Error(t().reminders.syncFailed);
        }
        localStorage.setItem(REMINDER_SUBSCRIPTION_KEY, result.id);
        return { registration, subscription, id: result.id };
      }

      function getNativeLocalNotifications() {
        if (!isNativeApp() || typeof window.Capacitor.registerPlugin !== "function") return null;
        return window.Capacitor.registerPlugin("LocalNotifications");
      }

      async function scheduleNativeReminder(enable, requestPermission = false) {
        const plugin = getNativeLocalNotifications();
        if (!plugin) throw new Error(t().reminders.unsupported);

        if (!enable) {
          await plugin.cancel({ notifications: [{ id: 2100 }] });
          return;
        }

        let permissions = await plugin.checkPermissions();
        if (permissions.display !== "granted" && requestPermission) {
          permissions = await plugin.requestPermissions();
        }
        if (permissions.display !== "granted") throw new Error(t().reminders.permissionDenied);

        if (window.Capacitor.getPlatform() === "android") {
          await plugin.createChannel({
            id: "daily-reminders",
            name: t().reminders.channel,
            description: t().reminders.description,
            importance: 5,
            visibility: 1,
            vibration: true,
            lights: true,
            lightColor: "#ef4444"
          });
        }

        await plugin.cancel({ notifications: [{ id: 2100 }] });
        const at = new Date();
        at.setHours(21, 0, 0, 0);
        if (reminderTodaySolved() || at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
        await plugin.schedule({
          notifications: [{
            id: 2100,
            title: t().reminders.notificationTitle,
            body: t().reminders.notificationBody,
            schedule: { at, repeats: true },
            isExactNotification: false,
            channelId: "daily-reminders",
            iconColor: "#ef4444",
            extra: { url: "/" }
          }]
        });
      }

      async function removeWebReminderSubscription() {
        const id = localStorage.getItem(REMINDER_SUBSCRIPTION_KEY);
        if (!id) return;
        await reminderApiRequest("subscription", "DELETE", { id });
        localStorage.removeItem(REMINDER_SUBSCRIPTION_KEY);
        if ("serviceWorker" in navigator) {
          const registration = await navigator.serviceWorker.getRegistration("/");
          const subscription = registration && await registration.pushManager.getSubscription();
          if (subscription) await subscription.unsubscribe();
        }
      }

      async function syncReminderState() {
        if (isNativeApp()) {
          await scheduleNativeReminder(state.settings.remindersEnabled);
          setReminderStatus(state.settings.remindersEnabled ? t().reminders.enabled : t().reminders.disabled);
          return;
        }
        if (!state.settings.remindersEnabled) {
          await removeWebReminderSubscription();
          setReminderStatus(t().reminders.disabled);
          return;
        }
        if (!("Notification" in window)) throw new Error(t().reminders.unsupported);
        if (Notification.permission !== "granted") throw new Error(t().reminders.permissionDenied);
        const { id } = await saveWebPushSubscription(false);
        await reminderApiRequest("activity", "POST", { id, solvedToday: reminderTodaySolved() });
        setReminderStatus(t().reminders.enabled);
      }

      async function enableReminders() {
        el.btnReminderEnable.disabled = true;
        try {
          if (isNativeApp()) {
            await scheduleNativeReminder(true, true);
          } else {
            await saveWebPushSubscription(true);
          }
          state.settings.remindersEnabled = true;
          state.settings.reminderPromptDismissed = true;
          saveState();
          setReminderStatus(t().reminders.enabled);
          closeAllDrawers();
        } catch (err) {
          state.settings.reminderPromptDismissed = true;
          saveState();
          console.error("[vietaa] enabling reminders failed:", err);
          setReminderStatus(err.message || t().reminders.syncFailed);
        } finally {
          el.btnReminderEnable.disabled = false;
        }
      }

      async function disableReminders() {
        state.settings.remindersEnabled = false;
        saveState();
        try {
          await syncReminderState();
        } catch (err) {
          console.error("[vietaa] disabling reminders failed:", err);
          setReminderStatus(err.message || t().reminders.syncFailed);
        }
      }

      function randomizeReminderGraph() {
        if (!el.reminderArt) return;
        const curves = Array.from(el.reminderArt.querySelectorAll(".reminder-curve"));
        const functionTypes = [
          "sin", "cos", "tan", "tanh", "arctan", "reciprocal",
          "square", "cube", "sqrt", "log", "exp", "inverse",
          "bell", "abs", "cbrt", "asinh", "sigmoid", "cosh"
        ];
        const shuffled = functionTypes.slice();
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }

        const selected = shuffled.slice(0, curves.length);
        const signature = selected.slice().sort().join(",");
        if (signature === lastReminderFunctionSignature) {
          selected[0] = functionTypes.find((name) => !selected.includes(name));
        }
        lastReminderFunctionSignature = selected.slice().sort().join(",");

        const randomBetween = (min, max) => min + Math.random() * (max - min);
        const xMin = -4;
        const xMax = 4;
        const yLimit = 2.8;
        const samples = 240;

        curves.forEach((curve, index) => {
          const functionName = selected[index];
          const frequency = randomBetween(0.7, 1.35);
          const phase = randomBetween(-Math.PI, Math.PI);
          const amplitude = randomBetween(0.9, 1.65);
          const offset = randomBetween(-0.4, 0.4);
          const evaluate = (x) => {
            const value = x * frequency + phase;
            switch (functionName) {
              case "sin": return Math.sin(value) * amplitude + offset;
              case "cos": return Math.cos(value) * amplitude + offset;
              case "tan": return Math.tan(value) * amplitude * 0.55 + offset;
              case "tanh": return Math.tanh(value) * amplitude + offset;
              case "arctan": return Math.atan(value) * amplitude + offset;
              case "reciprocal": return amplitude / (1 - (x * frequency) ** 2) + offset;
              case "square": return 0.065 * value ** 2 * amplitude - 0.6 + offset;
              case "cube": return 0.009 * value ** 3 * amplitude + offset;
              case "sqrt": return Math.sqrt(value) * amplitude + offset;
              case "log": return Math.log(value) * 0.75 * amplitude + offset;
              case "exp": return Math.exp(value * 0.55) * 0.13 * amplitude - 0.3 + offset;
              case "inverse": return amplitude / value + offset;
              case "bell": return amplitude / (1 + value ** 2) - 0.35 + offset;
              case "abs": return (Math.abs(value) - 2) * amplitude * 0.55 + offset;
              case "cbrt": return Math.cbrt(value) * amplitude * 0.85 + offset;
              case "asinh": return Math.asinh(value) * amplitude * 0.8 + offset;
              case "sigmoid": return 2 / (1 + Math.exp(-value)) - 1 + offset;
              case "cosh": return Math.cosh(value * 0.5) * 0.2 * amplitude - 0.4 + offset;
              default: return 0;
            }
          };

          let pathData = "";
          let previousPoint = null;
          for (let i = 0; i <= samples; i++) {
            const x = xMin + (i / samples) * (xMax - xMin);
            const y = evaluate(x);
            if (!Number.isFinite(y) || Math.abs(y) > yLimit) {
              previousPoint = null;
              continue;
            }

            const point = {
              x: ((x - xMin) / (xMax - xMin)) * 360,
              y: 80 - y * 24
            };
            const command = previousPoint && Math.abs(point.y - previousPoint.y) < 28 ? "L" : "M";
            pathData += `${command}${point.x.toFixed(2)} ${point.y.toFixed(2)} `;
            previousPoint = point;
          }

          curve.setAttribute("d", pathData.trim());
          curve.setAttribute("data-function", functionName);
        });
      }

      function updateReminderCountdown() {
        if (!el.reminderCountdown) return;
        const now = new Date();
        const hours = String(now.getHours()).padStart(2, "0");
        const minutes = String(now.getMinutes()).padStart(2, "0");
        const seconds = String(now.getSeconds()).padStart(2, "0");
        el.reminderCountdown.textContent = `${hours}:${minutes}:${seconds}`;
      }

      function showReminderModal() {
        if (!el.reminderModal) return;
        setReminderStatus("");
        randomizeReminderGraph();
        updateReminderCountdown();
        if (reminderCountdownInterval !== null) clearInterval(reminderCountdownInterval);
        reminderCountdownInterval = setInterval(updateReminderCountdown, 1000);
        openDrawer(el.reminderModal);
        if (!isNativeApp()) {
          if (!isWebPushSupported()) {
            el.btnReminderEnable.disabled = true;
            setReminderStatus(t().reminders.unsupported);
            return;
          }
          el.btnReminderEnable.disabled = true;
          loadReminderConfig().then(() => {
            el.btnReminderEnable.disabled = !reminderPublicKey;
            if (!reminderPublicKey) setReminderStatus(t().reminders.webUnavailable);
          });
        }
      }

      function reminderPromptEligible() {
        const activeDays = Object.entries(state.stats.dailyActivity)
          .filter(([day, count]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number(count) > 0)
          .length;
        return state.stats.solved >= 3 &&
          activeDays >= 2 &&
          !reminderTodaySolved() &&
          !state.settings.remindersEnabled &&
          !state.settings.reminderPromptDismissed;
      }

      function maybePromptForReminders() {
        if (!activeDrawerId && reminderPromptEligible()) showReminderModal();
      }

      /* ============================================================
         EVENT BINDINGS
         ============================================================ */
      // Interactive pointer spotlight on the main glass stage
      let spotlightRAF = null;
      el.stageCard.addEventListener("pointermove", (e) => {
        if (e.pointerType !== "mouse") return;
        const rect = el.stageCard.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        if (spotlightRAF) cancelAnimationFrame(spotlightRAF);
        spotlightRAF = requestAnimationFrame(() => {
          el.stageCard.style.setProperty("--mx", `${x.toFixed(1)}%`);
          el.stageCard.style.setProperty("--my", `${y.toFixed(1)}%`);
        });
      });

      // Pause auto-advance when interacting with the stage card
      el.stageCard.addEventListener("pointerenter", () => {
        if (status === "correct") pauseAutoAdvance();
      });
      el.stageCard.addEventListener("pointerleave", () => {
        if (status === "correct" && !activeDrawerId) resumeAutoAdvance();
      });

      // Segmented: Level
      el.levelSeg.addEventListener("click", (e) => {
        const btn = e.target.closest(".seg-btn");
        if (!btn) return;
        const lvl = btn.dataset.level;
        if (!lvl || lvl === state.settings.level) return;
        state.settings.level = lvl;
        syncSegmented(el.levelSeg, lvl, "level");
        playSound("tick");
        goNext();
      });

      // Segmented: Theme
      el.themeSeg.addEventListener("click", (e) => {
        const btn = e.target.closest(".seg-btn");
        if (!btn) return;
        state.settings.theme = btn.dataset.themeVal;
        applyTheme();
        saveState();
      });

      // Segmented: Language
      el.langSeg.addEventListener("click", (e) => {
        const btn = e.target.closest(".seg-btn");
        if (!btn) return;
        state.settings.lang = btn.dataset.langVal;
        applyLang();
        saveState();
        if (state.settings.remindersEnabled) {
          syncReminderState().catch((err) => {
            console.error("[vietaa] reminder language sync failed:", err);
            setReminderStatus(err.message || t().reminders.syncFailed);
          });
        }
      });

      // Segmented: Keypad mode
      el.keypadSeg.addEventListener("click", (e) => {
        const btn = e.target.closest(".seg-btn");
        if (!btn) return;
        state.settings.customKeypad = btn.dataset.kpMode;
        applyKeypadMode();
        saveState();
      });

      // Segmented: History filter
      el.filterSeg.addEventListener("click", (e) => {
        const btn = e.target.closest(".seg-btn");
        if (!btn) return;
        historyFilter = btn.dataset.filter;
        syncSegmented(el.filterSeg, historyFilter, "filter");
        renderHistory();
      });

      // Toggle Switches
      el.swZero.addEventListener("change", () => {
        state.settings.includeZero = el.swZero.checked;
        saveState();
      });
      el.swDouble.addEventListener("change", () => {
        state.settings.includeDouble = el.swDouble.checked;
        saveState();
      });
      el.swDiff.addEventListener("change", () => {
        state.settings.includeDiffSquares = el.swDiff.checked;
        saveState();
      });
      el.swTimer.addEventListener("change", () => {
        state.settings.showTimer = el.swTimer.checked;
        el.timerPill.classList.toggle("visible", state.settings.showTimer);
        saveState();
      });
      el.swGraph.addEventListener("change", () => {
        state.settings.showGraph = el.swGraph.checked;
        renderParabola(status !== "active", status === "correct");
        saveState();
      });
      el.swSound.addEventListener("change", () => {
        state.settings.sound = el.swSound.checked;
        if (state.settings.sound) playSound("tick");
        saveState();
      });
      el.swAuto.addEventListener("change", () => {
        state.settings.autoAdvance = el.swAuto.checked;
        syncSettingsControls();
        if (!state.settings.autoAdvance) cancelAutoAdvance();
        saveState();
      });

      // Range Slider
      el.rngDelay.addEventListener("input", () => {
        const val = Number(el.rngDelay.value);
        state.settings.autoAdvanceMs = val;
        el.valDelay.textContent = `${(val / 1000).toFixed(1)} s`;
        const pct = ((val - 800) / (3000 - 800)) * 100;
        el.rngDelay.style.setProperty("--pct", `${pct}%`);
        saveState();
      });

      // Wells & Inputs
      [el.well1, el.well2].forEach((well, idx) => {
        well.addEventListener("pointerdown", (e) => {
          if (e.target.closest(".well-sign-btn")) return;
          if (status !== "active") return;
          setActiveSlot(idx, !isKeypadActive);
        });
      });

      [el.input1, el.input2].forEach((inp, idx) => {
        inp.addEventListener("focus", () => {
          setActiveSlot(idx, false);
        });
        inp.addEventListener("input", () => {
          const clean = sanitizeInputValue(inp.value);
          if (clean !== inp.value) inp.value = clean;
          clearValidationState();
          saveState();
        });
        inp.addEventListener("keydown", (e) => {
          if (e.key === " " || e.key === "," || e.key === ";") {
            e.preventDefault();
            setActiveSlot(idx === 0 ? 1 : 0, true);
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (status !== "active") {
              goNext();
            } else if (idx === 0 && el.input2.value.trim() === "") {
              setActiveSlot(1, true);
            } else {
              checkAnswer();
            }
          }
        });
      });

      el.signBtns.forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleSign(Number(btn.dataset.signSlot));
        });
      });

      // Primary Actions
      el.btnSubmit.addEventListener("click", checkAnswer);
      el.btnHint.addEventListener("click", stepHint);
      el.btnSkip.addEventListener("click", () => concludeWithoutSolve("skipped"));
      el.btnReveal.addEventListener("click", () => concludeWithoutSolve("revealed"));

      // Mobile Util Bar
      el.mBtnSkip.addEventListener("click", () => concludeWithoutSolve("skipped"));
      el.mBtnReveal.addEventListener("click", () => concludeWithoutSolve("revealed"));
      el.mBtnClear.addEventListener("click", () => {
        if (status !== "active") return;
        el.input1.value = "";
        el.input2.value = "";
        clearValidationState();
        setActiveSlot(0, false);
        playSound("tick");
        saveState();
      });

      // Built-in Keypad (instant pointerdown response on touch/mobile)
      let keypadHandledPointer = false;
      el.keypadDock.addEventListener("pointerdown", (e) => {
        const keyBtn = e.target.closest(".kp-key");
        if (!keyBtn) return;
        e.preventDefault();
        keypadHandledPointer = true;
        handleKeypad(keyBtn.dataset.kp);
      });
      el.keypadDock.addEventListener("click", (e) => {
        if (keypadHandledPointer) {
          keypadHandledPointer = false;
          return;
        }
        const keyBtn = e.target.closest(".kp-key");
        if (!keyBtn) return;
        handleKeypad(keyBtn.dataset.kp);
      });

      // Global Desktop Shortcuts
      document.addEventListener("keydown", (e) => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "Escape") {
          if (activeDrawerId) closeAllDrawers();
          return;
        }
        if (activeDrawerId) return;

        const k = e.key.toLowerCase();
        if (k === "h") {
          e.preventDefault();
          stepHint();
        } else if (k === "s") {
          e.preventDefault();
          concludeWithoutSolve("skipped");
        } else if (k === "r") {
          e.preventDefault();
          concludeWithoutSolve("revealed");
        } else if (e.key === "Enter" && document.activeElement !== el.input1 && document.activeElement !== el.input2) {
          if (document.activeElement && document.activeElement.tagName === "BUTTON") return;
          e.preventDefault();
          checkAnswer();
        }
      });

      // Drawers
      el.streakPill.addEventListener("click", () => {
        openDrawer(el.streakShareModal, el.streakPill);
        prepareStreakShareCard();
      });
      el.btnHistory.addEventListener("click", () => {
        renderHistory();
        renderClearControls();
        openDrawer(el.historyDrawer, el.btnHistory);
      });
      el.btnSettings.addEventListener("click", () => {
        syncSettingsControls();
        openDrawer(el.settingsDrawer, el.btnSettings);
      });
      el.btnGithub.addEventListener("click", () => {
        openDrawer(el.githubDrawer, el.btnGithub);
      });
      el.btnReminderSettings.addEventListener("click", () => {
        if (state.settings.remindersEnabled) disableReminders();
        else showReminderModal();
      });
      el.syncCodeInput.addEventListener("input", () => {
        const code = normalizeSyncCode(el.syncCodeInput.value);
        if (el.syncCodeInput.value !== code) el.syncCodeInput.value = code;
      });
      el.syncCodeInput.addEventListener("click", () => el.syncCodeInput.select());
      el.btnSyncCreate.addEventListener("click", () => {
        const code = generateSyncCode();
        el.syncCodeInput.value = code;
        startDeviceSync(code);
      });
      el.btnSyncJoin.addEventListener("click", () => {
        startDeviceSync(normalizeSyncCode(el.syncCodeInput.value));
      });
      el.btnReminderEnable.addEventListener("click", enableReminders);
      el.btnReminderLater.addEventListener("click", closeAllDrawers);
      el.btnCloseReminder.addEventListener("click", closeAllDrawers);
      el.btnCloseHistory.addEventListener("click", closeAllDrawers);
      el.btnCloseSettings.addEventListener("click", closeAllDrawers);
      el.btnCloseGithub.addEventListener("click", closeAllDrawers);
      el.btnCloseStreakShare.addEventListener("click", closeAllDrawers);
      el.btnShareStreak.addEventListener("click", shareStreakCard);
      el.btnDownloadStreak.addEventListener("click", downloadStreakShareCard);
      el.backdrop.addEventListener("click", closeAllDrawers);
      el.btnExport.addEventListener("click", exportHistoryJSON);

      document.querySelectorAll("[data-drag-drawer]").forEach((grab) => {
        const target = document.getElementById(grab.dataset.dragDrawer);
        if (target) attachSheetSwipe(grab, target);
      });

      // --- Update button & modal ---
      if (el.btnUpdate) {
        el.btnUpdate.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          showUpdateModal();
        });
      }
      if (el.btnCloseUpdate) el.btnCloseUpdate.addEventListener("click", hideUpdateModal);
      if (el.btnUpdateClose) el.btnUpdateClose.addEventListener("click", hideUpdateModal);
      if (el.btnUpdateUpgrade) {
        el.btnUpdateUpgrade.addEventListener("click", async () => {
          hideUpdateModal();
          await applyUpdate();
        });
      }

      // --- App Promo modal ---
      if (el.btnCloseAppPromo) el.btnCloseAppPromo.addEventListener("click", hideAppPromo);
      if (el.btnAppPromoNever) el.btnAppPromoNever.addEventListener("click", () => {
        localStorage.setItem(APP_PROMO_KEY, "true");
        hideAppPromo();
      });
      if (el.btnAppPromoClose) el.btnAppPromoClose.addEventListener("click", hideAppPromo);

      // --- Changelog modal ---
      if (el.btnCloseChangelog) el.btnCloseChangelog.addEventListener("click", hideChangelog);
      if (el.btnChangelogClose) el.btnChangelogClose.addEventListener("click", hideChangelog);

      // Close update modal on Escape via the global keydown handler (activeDrawerId check)

      // Custom Animated FAQ Accordion
      document.querySelectorAll(".accordion-trigger").forEach((trigger) => {
        trigger.addEventListener("click", () => {
          const item = trigger.closest(".accordion-item");
          const isOpen = item.classList.toggle("open");
          trigger.setAttribute("aria-expanded", String(isOpen));
        });
      });

      // Pause/Resume timer on tab visibility change & flush state before unload
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          pauseTimer();
          saveState();
        } else {
          resumeTimer();
          synchronizeProgress();
          connectLiveSync();
        }
      });
      window.addEventListener("online", () => {
        synchronizeProgress();
        connectLiveSync();
      });
      window.addEventListener("pagehide", () => {
        pauseTimer();
        saveState();
      });
      window.addEventListener("beforeunload", saveState);

      // Cross-tab localStorage sync
      window.addEventListener("storage", (e) => {
        if (e.key === SYNC_STORAGE_KEY) {
          const previousCode = syncMeta.code;
          syncMeta = loadSyncMeta();
          if (previousCode !== syncMeta.code) closeLiveSync();
          updateSyncControls();
          if (syncMeta.code) {
            synchronizeProgress().finally(() => {
              if (syncMeta.initialized) connectLiveSync();
            });
            if (syncPollId === null) syncPollId = setInterval(synchronizeProgress, 15000);
          }
          return;
        }
        if (e.key !== STORAGE_KEY || !e.newValue) return;
        try {
          const incoming = sanitizeState(JSON.parse(e.newValue));
          state.history = incoming.history;
          state.stats = incoming.stats;
          state.settings = incoming.settings;
          const dayStreak = calculateDayStreak();
          state.stats.streak = dayStreak;
          lastRenderedStreak = dayStreak;
          el.streakOdo.innerHTML = `<span class="odometer-slot">${dayStreak}</span>`;
          const todaySolved = reminderTodaySolved();
          el.streakPill.classList.toggle("hot", dayStreak > 0 && todaySolved);
          el.streakPill.classList.toggle("unsolved", dayStreak > 0 && !todaySolved);
          applyTheme();
          applyKeypadMode();
          syncSettingsControls();
          applyLang();
          syncReminderState().catch((err) => {
            console.error("[vietaa] cross-tab reminder sync failed:", err);
            setReminderStatus(err.message || t().reminders.syncFailed);
          });
          scheduleCloudSync();
        } catch (err) {
          // Ignore malformed cross-tab update
        }
      });

      // Resize handler for keypad auto-mode & segmented indicators
      let resizeTimer = null;
      window.addEventListener("resize", () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          applyKeypadMode();
          updateAllIndicators();
        }, 120);
      });

      /* ============================================================
         INITIALIZATION
         ============================================================ */
      function requestPersistentStorage() {
        try {
          if (navigator.storage && typeof navigator.storage.persist === "function") {
            navigator.storage.persist().catch(() => {});
          }
        } catch (err) {
          // Ignore if unsupported
        }
      }

      function init() {
        requestPersistentStorage();
        updateSyncControls();
        applyTheme();
        applyKeypadMode();
        syncSettingsControls();
        const dayStreak = calculateDayStreak();
        state.stats.streak = dayStreak;
        lastRenderedStreak = dayStreak;
        el.streakOdo.innerHTML = `<span class="odometer-slot">${dayStreak}</span>`;
        const todaySolved = reminderTodaySolved();
        el.streakPill.classList.toggle("hot", dayStreak > 0 && todaySolved);
        el.streakPill.classList.toggle("unsolved", dayStreak > 0 && !todaySolved);

        if (state.active) {
          if (state.eqCounter === 0) state.eqCounter = 1;
          loadEquation(
            {
              a: state.active.a,
              b: state.active.b,
              r1: state.active.r1,
              r2: state.active.r2,
              level: state.active.level,
              attempts: state.active.attempts,
              hintStep: state.active.hintStep
            },
            false,
            state.active.draftR1 || "",
            state.active.draftR2 || "",
            state.active.elapsedMs || 0
          );
        } else {
          state.eqCounter = Math.max(1, state.eqCounter + 1);
          loadEquation(generateEquation(), false, "", "", 0);
        }

        applyLang();

        // Check for a newer web version on vietaa.pages.dev (non-blocking)
        checkForUpdate();

        // Show changelog for versions newer than last seen
        checkChangelog();

        // Show Android app promo modal if applicable
        showAppPromo();

        // Ensure floating segmented pill positions settle cleanly after fonts load
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => updateAllIndicators());
        }
        setTimeout(updateAllIndicators, 220);
      }

      // Debug: expose flame ignite trigger globally for testing
      window.triggerFlameIgnite = triggerFlameIgnite;

      suppressLivePublish = true;
      try {
        init();
      } finally {
        suppressLivePublish = false;
      }
      if (syncMeta.code) {
        synchronizeProgress().finally(() => {
          if (syncMeta.initialized) connectLiveSync();
        });
        syncPollId = setInterval(synchronizeProgress, 15000);
      }
      const syncStartupReminders = () => {
        syncReminderState().catch((err) => {
          console.error("[vietaa] startup reminder sync failed:", err);
          setReminderStatus(err.message || t().reminders.syncFailed);
        });
      };
      if (isNativeApp()) {
        syncStartupReminders();
      } else if (state.settings.remindersEnabled || localStorage.getItem(REMINDER_SUBSCRIPTION_KEY)) {
        if (state.settings.remindersEnabled) loadReminderConfig().then(syncStartupReminders);
        else syncStartupReminders();
      }
      setTimeout(maybePromptForReminders, 1200);
    })();
