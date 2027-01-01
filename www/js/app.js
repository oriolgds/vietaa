import { clamp, parseStrictInt, parseStrictRat, factorPairs, fmtNum, formatEquationPlain, formatEquationHTML, formatFactorizedHTML, formatDurationShort, isRat, ratAdd, ratAbs, ratCmp, ratEq, ratKey, ratMul, ratNeg, ratSqrt, ratSign, ratIsZero, ratToNumber, toRat } from "./math-utils.js";
import { generateEquation as generateEquationPure, isFractionLevel } from "./equation-generator.js";
import { createDefaultState, sanitizeState } from "./app-state.js";
import { generateReminderCurvePath } from "./graph-utils.js";
import { createSynthTonePlayer } from "./audio-utils.js";
import { positionIndicator, syncSegmented } from "./ui-controls.js";
import { versionGreater, getNewVersions } from "./version-utils.js";
import { canonicalSnapshot, storageStateFingerprint, longestRecordedStreak, mergeSyncSnapshots } from "./sync-utils.js";
import { capacitorPlugin } from "./capacitor-utils.js";
import { createNativeReleaseManager } from "./release-manager.js";
import { LEGACY_UPDATE_KEYS } from "./release-utils.js";
import { burstWinterSnow, initWinterDecoration, setWinterSnowProgress } from "./winter-decoration.js";
import "./motion-quality.js";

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
      /* --- Native release update system --- */
      let localAppVersion = "";
      let releaseManagerPromise = null;
      let releaseManagerUnavailable = false;
      let updateChecking = false;
      let updateInstalling = false;
      let pendingUpdate = null;
      const APP_SHARE_URL = document.querySelector('link[rel="canonical"]')?.href || window.location.href;

      const I18N = {
        es: window.__I18N_ES || {},
        en: window.__I18N_EN || {}
      };

      /* ============================================================
         UPDATE SYSTEM — verified native releases, never DOM replacement
         ============================================================ */
      function tUpdate() {
        return t().update;
      }

      function getReleaseManager() {
        if (!window.Capacitor || !isNativeApp() || releaseManagerUnavailable) return Promise.resolve(null);
        if (!releaseManagerPromise) {
          releaseManagerPromise = createNativeReleaseManager().catch((error) => {
            releaseManagerUnavailable = true;
            console.warn("[vietaa] native release manager unavailable:", error);
            return null;
          });
        }
        return releaseManagerPromise;
      }

      function migrateLegacyUpdateData() {
        for (const key of LEGACY_UPDATE_KEYS) {
          try {
            localStorage.removeItem(key);
          } catch (error) {
            // Storage can be unavailable in hardened WebViews; startup must continue.
          }
        }
      }

      function setUpdateControlsBusy(busy) {
        updateInstalling = busy;
        [el.btnUpdateUpgrade, el.btnUpdateClose, el.btnCloseUpdate, el.btnUpdate].forEach((button) => {
          if (button) button.disabled = busy;
        });
        updateManualUpdateControls();
      }

      function showUpdateModal() {
        if (!el.updateModal || !el.btnUpdate) return;
        const L = tUpdate();
        if (!updateInstalling) {
          if (el.updateTitle) el.updateTitle.textContent = L.title;
          if (el.updateBody) el.updateBody.textContent = L.body;
          if (el.updateStatus) el.updateStatus.textContent = "";
          if (el.updateProgress) el.updateProgress.style.display = "none";
          if (el.btnUpdateUpgrade) el.btnUpdateUpgrade.textContent = L.upgrade;
        }
        if (el.btnUpdateClose) el.btnUpdateClose.textContent = L.close;
        setUpdateControlsBusy(updateInstalling);
        el.updateModal.classList.add("open");
        el.backdrop.classList.add("open");
        el.body.classList.add("scroll-locked");
        el.btnUpdate.setAttribute("aria-expanded", "true");
        activeDrawerId = "update-modal";
        pauseAutoAdvance();
      }

      function hideUpdateModal() {
        if (!el.updateModal || updateInstalling) return;
        el.updateModal.classList.remove("open");
        el.backdrop.classList.remove("open");
        el.body.classList.remove("scroll-locked");
        if (el.btnUpdate) el.btnUpdate.setAttribute("aria-expanded", "false");
        activeDrawerId = null;
        resumeAutoAdvance();
      }

      function updateUpdateButton(result) {
        if (!el.btnUpdate) return;
        el.btnUpdate.style.display = result && !updateInstalling ? "flex" : "none";
        el.btnUpdate.classList.toggle("show-dot", Boolean(result));
      }

      async function fetchUpdateState() {
        const manager = await getReleaseManager();
        if (!manager) return { result: null, managerAvailable: false };
        const result = await manager.checkForUpdate(localAppVersion);
        pendingUpdate = result;
        updateUpdateButton(result);
        return { result, managerAvailable: true };
      }

      async function checkForUpdate() {
        if (!window.Capacitor || !isNativeApp() || updateChecking) return null;
        updateChecking = true;
        try {
          const { result } = await fetchUpdateState();
          return result;
        } catch (err) {
          // Offline and unsupported-manifest failures leave the current release usable.
          console.warn("[vietaa] update check failed:", err);
          return null;
        } finally {
          updateChecking = false;
          requestAnimationFrame(() => applyTopbarLayout());
          updateManualUpdateControls();
        }
      }

      function setManualUpdateStatus(message) {
        if (el.manualUpdateStatus) el.manualUpdateStatus.textContent = message || "";
      }

      function setUpdateProgress(percent) {
        if (!el.updateProgress) return;
        if (percent === null) {
          el.updateProgress.classList.add("is-indeterminate");
          el.updateProgress.removeAttribute("aria-valuenow");
          if (el.updateProgressValue) el.updateProgressValue.textContent = "";
          return;
        }
        el.updateProgress.classList.remove("is-indeterminate");
        const clamped = Math.max(0, Math.min(100, Math.round(percent)));
        el.updateProgress.style.setProperty("--pct", `${clamped}%`);
        el.updateProgress.setAttribute("aria-valuenow", String(clamped));
        if (el.updateProgressValue) el.updateProgressValue.textContent = `${clamped}%`;
      }

      function updateManualUpdateControls() {
        const available = isNativeApp();
        if (el.secUpdate) el.secUpdate.style.display = available ? "" : "none";
        if (el.updateSettingRow) el.updateSettingRow.style.display = available ? "" : "none";
        if (el.btnManualUpdate) el.btnManualUpdate.disabled = !available || updateChecking || updateInstalling;
      }

      async function manualUpdateCheck() {
        const L = tUpdate() || {};
        if (!isNativeApp()) {
          setManualUpdateStatus(L.nativeUnavailable || L.failed || "");
          return;
        }
        if (updateChecking || updateInstalling) return;
        updateChecking = true;
        updateManualUpdateControls();
        setManualUpdateStatus(L.checking || "");
        try {
          const { result, managerAvailable } = await fetchUpdateState();
          if (!managerAvailable) throw new Error(L.nativeUnavailable || L.failed || "Native updates are unavailable.");
          if (result) {
            setManualUpdateStatus(L.available || L.title || "");
            closeAllDrawers();
            showUpdateModal();
          } else {
            setManualUpdateStatus(L.upToDate || "");
          }
        } catch (error) {
          console.warn("[vietaa] manual update check failed:", error);
          setManualUpdateStatus(error?.message || L.failed || "");
        } finally {
          updateChecking = false;
          updateManualUpdateControls();
          requestAnimationFrame(() => applyTopbarLayout());
        }
      }

      async function reportStartupHealth() {
        try {
          const manager = await getReleaseManager();
          if (manager) await manager.reportStartupHealthy();
        } catch (error) {
          // The native startup watchdog remains responsible for recovery.
          console.warn("[vietaa] startup health report failed:", error);
        }
      }

      async function applyUpdate() {
        if (!el.btnUpdateUpgrade || updateInstalling) return;
        const L = tUpdate();
        setUpdateControlsBusy(true);
        if (el.updateTitle) el.updateTitle.textContent = L.installTitle || L.title;
        if (el.updateBody) el.updateBody.textContent = L.downloading;
        if (el.updateStatus) el.updateStatus.textContent = L.downloading;
        if (el.updateProgress) {
          el.updateProgress.style.display = "flex";
          setUpdateProgress(0);
          el.updateProgress.setAttribute("aria-label", L.progressLabel || L.downloading);
        }
        if (el.btnUpdateUpgrade) el.btnUpdateUpgrade.textContent = L.downloadingShort || L.checking;

        try {
          const manager = await getReleaseManager();
          if (!manager) throw new Error(L.nativeUnavailable || L.installFailed);
          let result = pendingUpdate;
          if (!result) result = await manager.checkForUpdate(localAppVersion);
          if (!result) throw new Error(L.upToDate);
          pendingUpdate = result;

          const staged = await manager.stageRelease(result.manifest, (progress) => {
            if (progress.phase === "writing") {
              if (el.updateBody) el.updateBody.textContent = L.validating;
              if (el.updateStatus) el.updateStatus.textContent = `${L.validating} ${progress.written}/${progress.total}`;
              setUpdateProgress(null);
              return;
            }
            if (progress.total) {
              const percent = Math.min(99, Math.round((progress.loaded / progress.total) * 100));
              setUpdateProgress(percent);
              if (el.updateBody) el.updateBody.textContent = `${L.downloading} ${percent}%`;
              if (el.updateStatus) el.updateStatus.textContent = `${L.downloading} ${percent}%`;
            }
          });

          if (el.updateBody) el.updateBody.textContent = L.validating;
          if (el.updateStatus) el.updateStatus.textContent = L.validating;
          if (el.btnUpdateUpgrade) el.btnUpdateUpgrade.textContent = L.activating;
          await manager.activate(staged.releaseId);

          // The native plugin performs a full WebView navigation to the new entrypoint.
          // Keep this drawer and its confirmation visible until that navigation replaces it.
          if (el.updateBody) el.updateBody.textContent = L.restarting;
          if (el.updateStatus) el.updateStatus.textContent = L.restarting;
          if (el.updateProgress) setUpdateProgress(100);
          if (el.btnUpdateUpgrade) el.btnUpdateUpgrade.textContent = L.restarting;
          const activatedId = staged.releaseId;
          setTimeout(() => {
            if (!updateInstalling || pendingUpdate?.manifest.id !== activatedId) return;
            setUpdateControlsBusy(false);
            if (el.updateBody) el.updateBody.textContent = L.restartFailed || L.installFailed;
            if (el.updateStatus) el.updateStatus.textContent = L.restartFailed || L.installFailed;
          }, 20000);
        } catch (err) {
          console.warn("[vietaa] apply update failed:", err);
          setUpdateControlsBusy(false);
          if (el.updateBody) el.updateBody.textContent = L.installFailed || L.failed;
          if (el.updateStatus) el.updateStatus.textContent = err.message || L.failed;
          if (el.updateProgress) el.updateProgress.style.display = "none";
          if (el.btnUpdateUpgrade) el.btnUpdateUpgrade.textContent = L.retry || L.upgrade;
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
        setWinterSnowProgress(state.stats.solved);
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
        const previousStreak = state.stats.streak;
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
          recentPairs.push(rootPairKey(entry.r1, entry.r2));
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
        if (previousStreak !== state.stats.streak) prepareStreakShareCard();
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
        const validLevels = ["easy", "medium", "hard", "extreme", "fraction", "boss"];
        const validStatuses = ["active", "correct", "revealed", "skipped"];
        const isScalar = (x) => Number.isSafeInteger(x) || isRat(x);
        let liveCurrent = null;
        if (raw.current !== null) {
          const item = raw.current;
          if (!item || !isScalar(item.a) || !isScalar(item.b) ||
              !isScalar(item.r1) || !isScalar(item.r2) ||
              !validLevels.includes(item.level) ||
              !ratEq(item.a, ratNeg(ratAdd(item.r1, item.r2))) ||
              !ratEq(item.b, ratMul(item.r1, item.r2))) {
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
          draftR1: sanitizeInputValue(typeof raw.draftR1 === "string" ? raw.draftR1 : "", cleanedSettings.level),
          draftR2: sanitizeInputValue(typeof raw.draftR2 === "string" ? raw.draftR2 : "", cleanedSettings.level),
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
          ratEq(current.a, snapshot.current.a) &&
          ratEq(current.b, snapshot.current.b) &&
          ratEq(current.r1, snapshot.current.r1) &&
          ratEq(current.r2, snapshot.current.r2);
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
                : t().revealedLine(fmtNum(current.r1), fmtNum(current.r2), fmtNum(ratNeg(current.a)), fmtNum(current.b));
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
      let streakShareCardPreparationId = 0;
      let activeDrawerId = null;
      let isKeypadActive = false;
      let reminderPublicKey = null;
      let reminderStatusMessage = "";
      let reminderCountdownInterval = null;
      let lastReminderFunctionSignature = "";

      /* Seed recentPairs from stored history */
      for (const h of state.history.slice(0, 20)) {
        recentPairs.push(rootPairKey(h.r1, h.r2));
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
        githubRepoLink: document.getElementById("github-repo-link"),
        githubAboutTitle: document.getElementById("github-about-title"),
        githubAboutDesc: document.getElementById("github-about-desc"),
        githubInstagramLabel: document.getElementById("github-instagram-label"),
        githubInstagramLink: document.getElementById("github-instagram-link"),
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
        secUpdate: document.getElementById("sec-update"),
        updateSettingRow: document.getElementById("update-setting-row"),
        btnManualUpdate: document.getElementById("btn-manual-update"),
        manualUpdateStatus: document.getElementById("manual-update-status"),
        updateProgressValue: document.getElementById("update-progress-value"),
        btnViewChangelog: document.getElementById("btn-view-changelog"),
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
        swShowChangelog: document.getElementById("sw-show-changelog"),
        rngDelay: document.getElementById("rng-delay"),
        valDelay: document.getElementById("val-delay"),
        autoDelayRow: document.getElementById("auto-delay-row"),
        levelSeg: document.getElementById("level-segmented"),
        themeSeg: document.getElementById("theme-segmented"),
        langSeg: document.getElementById("lang-segmented"),
        keypadSeg: document.getElementById("keypad-segmented"),
        filterSeg: document.getElementById("filter-segmented"),
        btnUpdate: document.getElementById("btn-update"),
        topbar: document.querySelector(".topbar"),
        topbarRight: document.querySelector(".topbar-right"),
        brand: document.querySelector(".brand"),
        brandMark: document.querySelector(".brand-mark"),
        brandName: document.querySelector(".brand-name"),
        brandSub: document.querySelector(".brand-sub"),
        updateModal: document.getElementById("update-modal"),
        btnCloseUpdate: document.getElementById("btn-close-update"),
        btnUpdateClose: document.getElementById("btn-update-close"),
        btnUpdateUpgrade: document.getElementById("btn-update-upgrade"),
        updateTitle: document.getElementById("update-title"),
        updateBody: document.getElementById("update-body"),
        updateStatus: document.getElementById("update-status"),
        updateProgress: document.getElementById("update-progress"),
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

      initWinterDecoration();
      setWinterSnowProgress(state.stats.solved);

      const t = () => I18N[state.settings.lang] || I18N.es;

      /* ============================================================
         MATH FORMATTING & VALIDATION
         ============================================================ */
      /* ============================================================
         INFINITE EQUATION GENERATOR
         ============================================================ */
      function rootPairKey(r1, r2) {
        const a = toRat(r1);
        const b = toRat(r2);
        if (!a || !b) return `${r1},${r2}`;
        const [lo, hi] = ratCmp(a, b) <= 0 ? [a, b] : [b, a];
        return `${ratKey(lo)},${ratKey(hi)}`;
      }

      function generateEquation() {
        const equation = generateEquationPure(state.settings, recentPairs);
        recentPairs.push(rootPairKey(equation.r1, equation.r2));
        if (recentPairs.length > 20) recentPairs.shift();
        return equation;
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
          const frac = isFractionLevel(state.settings.level);
          el.input1.setAttribute("inputmode", frac ? "text" : "numeric");
          el.input2.setAttribute("inputmode", frac ? "text" : "numeric");
        }
        syncSegmented(el.keypadSeg, state.settings.customKeypad, "kpMode");
      }

       /* ============================================================
          TOP BAR: MEASURE-DRIVEN LAYOUT
          Hides/compresses top bar elements by priority based on the
          space actually measured, so dynamic buttons (e.g. update)
          and future additions are handled without fixed breakpoints.
          Priority:
            1. equation subtitle — hide first (lowest priority)
            2. streak & history button text — compress next
            3. Vietaa name — hide before the logo
          Logo mark is ALWAYS visible.
          ============================================================ */
      function applyTopbarLayout() {
        if (!el.topbar || !el.topbarRight || !el.brand || !el.brandMark) return;

        // Reset all classes first so they can be reapplied cleanly.
        el.topbar.classList.remove("compact");
        el.topbarRight.classList.remove("compact-btns");
        el.streakPill.classList.remove("compact");
        el.brand.classList.remove("compact");
        el.brandName.classList.remove("brand-name-hidden");
        el.brandSub.classList.remove("brand-sub-hidden");

        const topbarRect = el.topbar.getBoundingClientRect();
        const availableW = topbarRect.width;
        if (availableW <= 0) return;

        // Fast path: if nothing overflows, show everything (logo always visible).
        if (!el.topbar.scrollWidth || el.topbar.scrollWidth <= availableW + 1) {
          return;
        }

        // --- Priority 1: hide equation subtitle (lowest priority) ---
        el.brandSub.classList.add("brand-sub-hidden");

        // If it fits now after hiding subtitle, stop.
        if (el.topbar.scrollWidth <= availableW + 1) {
          return;
        }

        // --- Priority 2: compress streak + history button text ---
        el.topbar.classList.add("compact");
        el.brand.classList.add("compact");
        el.topbarRight.classList.add("compact-btns");
        el.streakPill.classList.add("compact");

        // If it fits now after compressing buttons, stop.
        if (el.topbar.scrollWidth <= availableW + 1) {
          return;
        }

        // --- Priority 3: hide Vietaa name (keep logo always visible) ---
        el.brandName.classList.add("brand-name-hidden");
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
        el.githubAboutTitle.textContent = github.aboutAuthor || "";
        el.githubAboutDesc.textContent = github.aboutAuthorDesc || "";
        el.githubInstagramLabel.textContent = github.instagram || "";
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

        const updateStrings = L.update || {};
        document.getElementById("sec-update").textContent = updateStrings.section || "";
        document.getElementById("lbl-manual-update").textContent = updateStrings.label || "";
        document.getElementById("desc-manual-update").textContent = updateStrings.settingsDesc || "";
        if (el.btnManualUpdate) el.btnManualUpdate.textContent = updateStrings.checkNow || updateStrings.upgrade || "";
        updateManualUpdateControls();

        // Changelog on startup setting
        document.getElementById("lbl-view-changelog").textContent = L.viewChangelog || "View changelog";
        document.getElementById("desc-view-changelog").textContent = L.showChangelogOnStartupDesc || "See the full changelog whenever a new version is released";
        document.getElementById("lbl-show-changelog").textContent = L.showChangelogOnStartup || "Show changelog on startup";
        document.getElementById("desc-show-changelog").textContent = L.showChangelogOnStartupDesc || "Show the changelog when a new version is available";

        const changelog = L.changelog || {};
        if (el.changelogTitle) el.changelogTitle.textContent = changelog.title || "What's new";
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
        return !!(window.Capacitor || (window.androidBridge && window.androidBridge.isAndroid));
      }

      function isAndroidWeb() {
        return /Android/.test(navigator.userAgent) && !isAndroidNative();
      }

      function showAppPromo() {
        if (!el.appPromoModal) return;
        if (localStorage.getItem(APP_PROMO_KEY) === "true") return;
        if (!isAndroidWeb()) return;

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

      async function showChangelogModal() {
        const changelogData = await loadChangelog();
        if (!changelogData) return;
        const L = t().changelog || {};
        const versions = Array.isArray(changelogData.versions) ? changelogData.versions : [];
        const sorted = [...versions].sort((a, b) => versionGreater(b.version, a.version) ? 1 : -1);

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

        if (el.changelogBody) el.changelogBody.innerHTML = html || `<p style="color:var(--ink-secondary);font-size:0.88rem;">No hay novedades disponibles.</p>`;

        if (el.changelogModal) {
          if (el.changelogTitle) el.changelogTitle.textContent = L.title || "What's new";
          if (el.btnChangelogClose) el.btnChangelogClose.textContent = L.close || "Continue";
          el.changelogModal.classList.add("open");
          el.backdrop.classList.add("open");
          el.body.classList.add("scroll-locked");
          activeDrawerId = "changelog-modal";
          pauseAutoAdvance();
        }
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
        if (!state.settings.showChangelogOnStartup) {
          // User opted out of changelog on startup — just record the version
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

      const playSound = createSynthTonePlayer({ getContext: getAudioContext });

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
        if (showTrue && window.VietaaMotion) {
          window.VietaaMotion.beginPerformanceSample("parabola");
        }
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
        const aN = ratToNumber(a);
        const bN = ratToNumber(b);
        const r1N = ratToNumber(r1);
        const r2N = ratToNumber(r2);
        const vx = -aN / 2;
        const vy = vx * vx + aN * vx + bN;
        el.graphCaption.textContent = `y = ${formatEquationPlain(a, b).replace(" = 0", "")}`;

        const spanX = Math.max(6, Math.abs(r2N - r1N) * 1.45, Math.abs(vx) * 2.2);
        const xCenter = (r1N + r2N) / 2;
        let xMin = Math.min(xCenter - spanX * 0.62, r1N - 2.5, -1.5);
        let xMax = Math.max(xCenter + spanX * 0.62, r2N + 2.5, 1.5);
        if (xMax - xMin < 4) {
          xMin -= 2;
          xMax += 2;
        }

        // Sample y limits near the roots and vertex
        const yEdge = Math.max(
          2,
          Math.abs(vy) * 1.3,
          Math.abs(bN) <= Math.abs(vy) * 2.6 + 6 ? Math.abs(bN) : Math.abs(vy) * 1.4 + 4
        );
        const yMin = Math.min(vy - yEdge * 0.28, -yEdge * 0.22);
        const yMax = Math.max(yEdge * 0.88, Math.abs(vy) * 0.35 + 3);
        const yRange = Math.max(2, yMax - yMin);
        const xRange = Math.max(2, xMax - xMin);

        const toX = (x) => padX + ((x - xMin) / xRange) * (W - padX * 2);
        const toY = (y) => (H - padY) - ((y - yMin) / yRange) * (H - padY * 2);

        const profile = window.VietaaMotion ? window.VietaaMotion.getProfile() : "balanced";
        const samples = profile === "enhanced" ? 84 : profile === "balanced" ? 64 : 42;
        let pathD = "";
        let totalLen = 0;
        let prevPt = null;
        for (let i = 0; i <= samples; i++) {
          const x = xMin + (xRange * i) / samples;
          const y = x * x + aN * x + bN;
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
        const pr1 = toX(r1N);
        const pr2 = toX(r2N);
        const rootCls = isCorrect ? "graph-label root" : "graph-label root revealed";
        const rootColor = isCorrect ? "var(--success)" : "var(--accent)";

        const yInterceptVisible = bN >= yMin && bN <= yMax && x0 >= padX && x0 <= W - padX;
        const yIntSVG = yInterceptVisible && bN !== 0
          ? `<circle cx="${x0.toFixed(1)}" cy="${toY(bN).toFixed(1)}" r="2.8" fill="var(--amber)" class="graph-dot-enter" style="animation-delay:380ms" />`
          : "";

        let rootsSVG = "";
        if (ratEq(r1, r2)) {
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
        if (window.VietaaMotion) window.VietaaMotion.beginPerformanceSample("success");
        el.stageCard.classList.remove("sweep-play");
        void el.stageCard.offsetWidth;
        el.stageCard.classList.add("sweep-play");

        el.fxRing.classList.remove("pulse");
        void el.fxRing.offsetWidth;
        el.fxRing.classList.add("pulse");

        if (window.VietaaEquationsCardPixi?.isActive()) {
          window.VietaaEquationsCardPixi.triggerSuccess();
          return;
        }

        const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduce) {
          if (window.VietaaMotion) window.VietaaMotion.endPerformanceSample("success");
          return;
        }

        // Clean up old sparks
        el.fxLayer.querySelectorAll(".fx-spark").forEach((n) => n.remove());

        const count = window.VietaaMotion
          ? window.VietaaMotion.getParticleBudget("success")
          : 14;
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
         INSTAGRAM CLICK PARTICLE BURST
         ============================================================ */
      function burstParticles(anchor, colors, className) {
        if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

        const rect = anchor.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxDist = Math.max(rect.width, rect.height) * 1.5;
        const count = 24;

        for (let i = 0; i < count; i++) {
          const particle = document.createElement("span");
          particle.className = className;
          particle.style.cssText = `
            position: fixed;
            left: ${cx}px;
            top: ${cy}px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: ${colors[i % colors.length]};
            pointer-events: none;
            z-index: 9999;
            opacity: 1;
            transform: translate(-50%, -50%) scale(1);
            transition: transform 2.5s cubic-bezier(0.25, 0.46, 0.45, 0.94), opacity 2.5s ease-out;
          `;

          document.body.appendChild(particle);
          void particle.offsetHeight;

          const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
          const dist = maxDist * (0.3 + Math.random() * 0.7);
          const endX = Math.cos(angle) * dist;
          const endY = Math.sin(angle) * dist + dist * 0.5;

          requestAnimationFrame(() => {
            particle.style.transform = `translate(calc(-50% + ${endX}px), calc(-50% + ${endY}px)) scale(0.2)`;
            particle.style.opacity = "0";
          });

          setTimeout(() => particle.remove(), 2600);
        }
      }

      function burstInstagramParticles(anchor) {
        burstParticles(anchor, ["#f09433", "#e6683c", "#dc2743", "#cc2366", "#bc1888"], "ig-particle");
      }

      function burstGitHubParticles(anchor) {
        burstParticles(anchor, ["#e6edf3", "#8b949e", "#6e7681", "#484f58", "#30363d"], "gh-particle");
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
        const aR = toRat(a);
        const bR = toRat(b);
        const target = ratNeg(aR);
        const lines = [];

        // Highlight a & b cleanly on equation
        el.eqDisplay.innerHTML = formatEquationHTML(a, b, current.hintStep >= 1, current.hintStep >= 1);

        if (current.hintStep >= 1) {
          lines.push(`<div class="hint-step-row"><span class="hint-num">01</span><span class="tabular">${L.hintStep1(fmtNum(target), fmtNum(bR))}</span></div>`);
        }

        if (current.hintStep >= 2) {
          let cue = "";
          const bZero = ratIsZero(bR);
          const aZero = ratIsZero(aR);
          const bNeg = ratSign(bR) < 0;
          const tPos = ratSign(target) > 0;
          const tNeg = ratSign(target) < 0;
          if (bZero && aZero) cue = L.hintSignZeroBoth;
          else if (bZero) cue = L.hintSignZero(fmtNum(target));
          else if (aZero && bNeg) {
            const k = ratSqrt(ratNeg(bR));
            cue = k ? L.hintSignDiffSq(fmtNum(k)) : L.hintSignOppZero;
          }
          else if (!bNeg && tPos) cue = L.hintSignPosPos;
          else if (!bNeg && tNeg) cue = L.hintSignNegNeg;
          else if (bNeg && tPos) cue = L.hintSignOppPos;
          else if (bNeg && tNeg) cue = L.hintSignOppNeg;
          else cue = L.hintSignOppZero;
          lines.push(`<div class="hint-step-row"><span class="hint-num">02</span><span>${cue}</span></div>`);
        }

        if (current.hintStep >= 3) {
          if (ratIsZero(bR)) {
            lines.push(`<div class="hint-step-row"><span class="hint-num">03</span><span>${L.hintZeroCue}</span></div>`);
          } else if (ratIsZero(aR) && ratSign(bR) < 0) {
            lines.push(`<div class="hint-step-row"><span class="hint-num">03</span><span>${L.hintDiffCue(fmtNum(ratAbs(bR)))}</span></div>`);
          } else if (bR.d === 1) {
            const list = factorPairs(Math.abs(bR.n)).map(([p, q]) => `${p}·${q}`).join("  ·  ");
            lines.push(`<div class="hint-step-row"><span class="hint-num">03</span><span class="factor-pairs-line">${L.hintFactorsPrefix} ${list}</span></div>`);
          } else {
            const numList = factorPairs(Math.abs(bR.n)).map(([p, q]) => `${p}·${q}`).join(" · ");
            const denList = factorPairs(bR.d).map(([p, q]) => `${p}·${q}`).join(" · ");
            lines.push(`<div class="hint-step-row"><span class="hint-num">03</span><span class="factor-pairs-line">${L.hintFactorsPrefix} ${Math.abs(bR.n)}: ${numList} / ${bR.d}: ${denList}</span></div>`);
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

      function sanitizeInputValue(raw, level = state.settings.level) {
        const allowFrac = isFractionLevel(level);
        const s = String(raw || "").replace(/\u2212/g, "-");
        if (!allowFrac) {
          const clean = s.replace(/[^0-9-]/g, "");
          const isNeg = clean.startsWith("-");
          const digits = clean.replace(/-/g, "").slice(0, 5);
          return isNeg ? `-${digits}` : digits;
        }
        const clean = s.replace(/[^0-9/-]/g, "");
        const isNeg = clean.startsWith("-");
        const body = isNeg ? clean.slice(1) : clean;
        const slash = body.indexOf("/");
        const num = (slash < 0 ? body : body.slice(0, slash)).replace(/-/g, "").slice(0, 5);
        if (num === "") return isNeg ? "-" : "";
        if (slash < 0) return `${isNeg ? "-" : ""}${num}`;
        const den = body.slice(slash + 1).replace(/[^0-9]/g, "").slice(0, 5);
        return `${isNeg ? "-" : ""}${num}/${den}`;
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
        el.body.classList.toggle("fraction-mode", isFractionLevel(current.level));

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
          if (window.VietaaMotion) window.VietaaMotion.beginPerformanceSample("equation");
          const profile = window.VietaaMotion ? window.VietaaMotion.getProfile() : "balanced";
          const exitDuration = profile === "performance" ? 90 : profile === "balanced" ? 120 : 150;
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
          }, exitDuration);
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
        if (window.VietaaMotion) window.VietaaMotion.beginPerformanceSample("flame");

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
        const ringCount = window.VietaaMotion
          ? window.VietaaMotion.getParticleBudget("flameRing")
          : 2;
        for (let i = 0; i < ringCount; i++) {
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
        const emberCount = window.VietaaMotion
          ? window.VietaaMotion.getParticleBudget("flameEmber")
          : 12;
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
        const previousStreak = state.stats.streak;
        const key = todayKey(0);
        const isFirstOfDay = !state.stats.dailyActivity[key] || state.stats.dailyActivity[key] === 0;
        state.stats.dailyActivity[key] = (state.stats.dailyActivity[key] || 0) + 1;
        const newStreak = calculateDayStreak();
        state.stats.streak = newStreak;
        if (newStreak > state.stats.bestStreak) state.stats.bestStreak = newStreak;
        updateStreakOdometer(newStreak);
        if (newStreak !== previousStreak) prepareStreakShareCard();
        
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

        const fracMode = isFractionLevel(current.level);
        const u = fracMode ? parseStrictRat(r1Raw) : parseStrictInt(r1Raw);
        const v = fracMode ? parseStrictRat(r2Raw) : parseStrictInt(r2Raw);
        if (u === null || v === null) {
          showFeedback("wrong", `<div class="feedback-head">${fracMode ? L.invalidRat : L.invalidInt}</div>`);
          el.stageCard.classList.remove("shake");
          void el.stageCard.offsetWidth;
          el.stageCard.classList.add("shake");
          playSound("error");
          return;
        }

        current.attempts += 1;
        state.stats.attempts += 1;

        const isCorrect =
          (ratEq(u, current.r1) && ratEq(v, current.r2)) ||
          (ratEq(u, current.r2) && ratEq(v, current.r1));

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
          burstWinterSnow();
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

          const S = ratAdd(u, v);
          const P = ratMul(u, v);
          const T = ratNeg(current.a);
          const B = current.b;

          const exactNegated =
            (ratEq(u, ratNeg(current.r1)) && ratEq(v, ratNeg(current.r2))) ||
            (ratEq(u, ratNeg(current.r2)) && ratEq(v, ratNeg(current.r1)));

          let detail;
          if (exactNegated) {
            detail = L.signsInverted;
          } else {
            const sumPart = ratEq(S, T) ? `x₁ + x₂ = ${fmtNum(S)} ✓` : `x₁ + x₂ = ${fmtNum(S)} ≠ ${fmtNum(T)}`;
            const prodPart = ratEq(P, B) ? `x₁·x₂ = ${fmtNum(P)} ✓` : `x₁·x₂ = ${fmtNum(P)} ≠ ${fmtNum(B)}`;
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
          : L.revealedLine(fmtNum(current.r1), fmtNum(current.r2), fmtNum(ratNeg(current.a)), fmtNum(current.b));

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
        if (/^[0-9/]$/.test(key)) {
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

      function renderLevelStats() {
        const L = t();
        const perLevel = state.stats.perLevel || {};
        const levels = [
          { key: "easy", label: "I" },
          { key: "medium", label: "II" },
          { key: "hard", label: "III" },
          { key: "extreme", label: "IV" },
          { key: "fraction", label: "V" },
          { key: "boss", label: "VI" }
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
            prepareStreakShareCard();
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
        const count = Math.max(0, Math.floor(Number(state.stats.streak) || 0));
        const preparationId = ++streakShareCardPreparationId;
        el.btnShareStreak.disabled = true;
        el.btnDownloadStreak.disabled = true;
        el.streakShareStatus.textContent = L.preparing || "";
        el.streakSharePreview.alt = typeof L.alt === "function" ? L.alt(count) : "";

        try {
          const quote = await getRandomQuote();
          if (preparationId !== streakShareCardPreparationId) return;
          const canvas = createStreakShareCanvas(count, quote);
          const dataUrl = canvas.toDataURL("image/png");
          const blob = await new Promise((resolve, reject) => {
            canvas.toBlob((result) => {
              if (result) resolve(result);
              else reject(new Error("Canvas could not create a PNG blob"));
            }, "image/png");
          });
          if (preparationId !== streakShareCardPreparationId) return;
          streakShareCardBlob = blob;
          streakShareCardCount = count;
          el.streakSharePreview.src = dataUrl;
          el.streakSharePreview.alt = typeof L.alt === "function" ? L.alt(count) : "";
          el.btnShareStreak.disabled = false;
          el.btnDownloadStreak.disabled = false;
          el.streakShareStatus.textContent = L.ready;
        } catch (err) {
          if (preparationId !== streakShareCardPreparationId) return;
          console.error("[vietaa] streak card generation failed:", err);
          el.streakShareStatus.textContent = L.imageError;
        }
      }

      async function nativeDownloadStreakCard() {
        const filesystem = capacitorPlugin("Filesystem");
        if (!filesystem || !filesystem.writeFile) return false;
        try {
          const base64 = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result.split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(streakShareCardBlob);
          });
          await filesystem.writeFile({
            path: `vietaa-streak-${streakShareCardCount}.png`,
            data: base64,
            directory: "DATA",
          });
          el.streakShareStatus.textContent = (t() || {}).streakShare?.downloaded || "";
          return true;
        } catch (err) {
          console.error("[vietaa] native streak card download failed:", err);
          return false;
        }
      }

      function downloadStreakShareCard() {
        if (!streakShareCardBlob) return;
        if (isNativeApp()) {
          nativeDownloadStreakCard().catch((err) => {
            console.error("[vietaa] streak card download failed:", err);
            el.streakShareStatus.textContent = (t() || {}).streakShare?.imageError || "";
          });
          return;
        }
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

      async function nativeShareStreakCard() {
        const share = capacitorPlugin("Share");
        const filesystem = capacitorPlugin("Filesystem");
        if (!share || !share.share || !filesystem || !filesystem.writeFile) return false;
        try {
          const base64 = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result.split(",")[1]);
            reader.onerror = reject;
            reader.readAsDataURL(streakShareCardBlob);
          });
          const fileName = `vietaa-streak-${streakShareCardCount}.png`;
          await filesystem.writeFile({
            path: fileName,
            data: base64,
            directory: "CACHE",
          });
          const { uri } = await filesystem.getUri({ path: fileName, directory: "CACHE" });
          const L = (t() || {}).streakShare || {};
          const shareText = typeof L.message === "function" ? L.message(streakShareCardCount) : "";
          await share.share({
            title: L.title || "",
            text: shareText,
            url: uri,
          });
          el.streakShareStatus.textContent = L.shared || "";
          return true;
        } catch (err) {
          console.error("[vietaa] native streak share failed:", err);
          return false;
        }
      }

      async function shareStreakCard() {
        if (!streakShareCardBlob) return;
        const L = (t() || {}).streakShare || {};
        const shareText = typeof L.message === "function" ? L.message(streakShareCardCount) : "";

        if (isNativeApp()) {
          const shared = await nativeShareStreakCard();
          if (!shared) {
            el.streakShareStatus.textContent = L.shareError || "";
          }
          return;
        }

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
        if (updateInstalling && activeDrawerId === "update-modal") return;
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
        el.swShowChangelog.checked = s.showChangelogOnStartup;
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
        if (!isNativeApp()) return null;
        return capacitorPlugin("LocalNotifications", window.Capacitor);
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
        const samples = 240;

        curves.forEach((curve, index) => {
          const functionName = selected[index];
          const frequency = randomBetween(0.7, 1.35);
          const phase = randomBetween(-Math.PI, Math.PI);
          const amplitude = randomBetween(0.9, 1.65);
          const offset = randomBetween(-0.4, 0.4);
          const pathData = generateReminderCurvePath(functionName, {
            frequency,
            phase,
            amplitude,
            offset,
          }, samples);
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
        applyKeypadMode();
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
        const languageChanged = state.settings.lang !== btn.dataset.langVal;
        state.settings.lang = btn.dataset.langVal;
        applyLang();
        saveState();
        if (languageChanged) prepareStreakShareCard();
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

      el.swShowChangelog.addEventListener("change", () => {
        state.settings.showChangelogOnStartup = el.swShowChangelog.checked;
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
      if (el.btnViewChangelog) {
        el.btnViewChangelog.addEventListener("click", () => {
          closeAllDrawers();
          showChangelogModal();
        });
      }
      if (el.btnManualUpdate) {
        el.btnManualUpdate.addEventListener("click", () => {
          manualUpdateCheck();
        });
      }
      el.btnGithub.addEventListener("click", () => {
        openDrawer(el.githubDrawer, el.btnGithub);
      });
      const igLink = document.getElementById("github-instagram-link");
      if (igLink) {
        igLink.addEventListener("click", (e) => {
          e.preventDefault();
          playSound("chime");
          burstInstagramParticles(e.currentTarget);
          const href = e.currentTarget.getAttribute("href");
          setTimeout(() => {
            window.open(href, "_blank", "noopener,noreferrer");
          }, 600);
        }, { passive: false });
      }
      const ghLink = document.getElementById("github-repo-link");
      if (ghLink) {
        ghLink.addEventListener("click", (e) => {
          e.preventDefault();
          playSound("chime");
          burstGitHubParticles(e.currentTarget);
          const href = e.currentTarget.getAttribute("href");
          setTimeout(() => {
            window.open(href, "_blank", "noopener,noreferrer");
          }, 600);
        }, { passive: false });
      }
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
          const previousStreak = state.stats.streak;
          const previousLang = state.settings.lang;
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
          if (previousStreak !== dayStreak || previousLang !== state.settings.lang) prepareStreakShareCard();
          syncReminderState().catch((err) => {
            console.error("[vietaa] cross-tab reminder sync failed:", err);
            setReminderStatus(err.message || t().reminders.syncFailed);
          });
          scheduleCloudSync();
        } catch (err) {
          // Ignore malformed cross-tab update
        }
      });

      // Resize handler for keypad auto-mode, segmented indicators & top bar layout
      let resizeTimer = null;
      window.addEventListener("resize", () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          applyKeypadMode();
          updateAllIndicators();
          applyTopbarLayout();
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

      async function init() {
        migrateLegacyUpdateData();
        requestPersistentStorage();
        updateSyncControls();
        applyTheme();
        applyKeypadMode();
        syncSettingsControls();

        // Load the local app version so the update check can compare major versions
        const loadedVersion = await loadAppVersion();
        if (loadedVersion) localAppVersion = loadedVersion;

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
        await reportStartupHealth();

        // Apply top bar layout once the DOM is painted (fonts may affect widths)
        requestAnimationFrame(() => applyTopbarLayout());

        // Check for a compatible native release (non-blocking)
        checkForUpdate();

        // Show changelog for versions newer than last seen
        checkChangelog();

        // Show Android app promo modal if applicable
        showAppPromo();

        // Ensure floating segmented pill positions settle cleanly after fonts load
        const settleTopbar = () => requestAnimationFrame(() => applyTopbarLayout());
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => {
            updateAllIndicators();
            settleTopbar();
          });
        }
        setTimeout(() => {
          updateAllIndicators();
          settleTopbar();
        }, 220);
        window.addEventListener("load", settleTopbar, { once: true });

        await prepareStreakShareCard();
      }

      // Debug: expose flame ignite trigger globally for testing
      window.triggerFlameIgnite = triggerFlameIgnite;

      suppressLivePublish = true;
      try {
        await init();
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
