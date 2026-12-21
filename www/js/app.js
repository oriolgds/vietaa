(() => {
      "use strict";

      /* ============================================================
         CONSTANTS & I18N DICTIONARY
         ============================================================ */
      const STORAGE_KEY = "vietaa:state:v2";
      const LEGACY_KEY = "vieta_infinite_state_v2";
      const MINUS = "\u2212";

      /* --- Update system constants --- */
      const UPDATE_STORAGE_KEY = "vietaa:update:cachedVersion";
      const UPDATE_HTML_KEY = "vietaa:update:cachedHtml";
      const UPDATE_MANIFEST_URL = "https://vietaa.pages.dev/version.json";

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
        es: {
          docTitle: "Vietaa — Ecuaciones x² + ax + b = 0 por Vieta",
          docDesc: "Entrenador interactivo en bucle infinito para resolver ecuaciones de segundo grado mónicas (x² + ax + b = 0) con las fórmulas de Vieta.",
          streak: "Racha",
          historyBtn: "Historial",
          settingsAria: "Ajustes",
          levelNames: {
            easy: "Básico (|r| ≤ 9; |b| ≤ 81)",
            medium: "Medio (|r| ≤ 15; |b| ≤ 100)",
            hard: "Difícil (|r| ≤ 24)",
            extreme: "Extremo (|r| ≤ 36)"
          },
          hint: "Pista",
          skip: "Omitir",
          reveal: "Mostrar",
          clear: "Limpiar",
          check: "Comprobar",
          next: "Siguiente",
          kpOk: "Ok",
          kpNext: "Sig.",
          kbdSwitch: "cambiar raíz",
          kbdEnter: "comprobar / siguiente",
          kbdHint: "pista",
          kbdSkip: "omitir",
          kbdReveal: "mostrar",
          exact: (sec) => `Exacto · ${sec} s`,
          solvedTries: (n, sec) => `Resuelto · ${n} intentos · ${sec} s`,
          missingBoth: "Introduce x₁ y x₂.",
          invalidInt: "Entero requerido.",
          signsInverted: "Signos invertidos. Prueba (−x₁, −x₂).",
          skippedTag: "Omitida",
          revealedTag: "Mostrada",
          correctTag: "Exacta",
          hintedTag: "Con pista",
          wrongTag: "Fallo",
          skippedLine: (r1, r2) => `Omitida · (${r1}, ${r2})`,
          revealedLine: (r1, r2, t, b) => `(${r1}, ${r2})  ·  ${r1} + ${r2} = ${t},  (${r1})(${r2}) = ${b}`,
          hintStep1: (t, b) => `x₁ + x₂ = ${t},  x₁·x₂ = ${b}`,
          hintSignZeroBoth: "b = 0 y a = 0 ⇒ raíz doble en 0.",
          hintSignZero: (t) => `b = 0 ⇒ una raíz es 0 y la otra es ${t}.`,
          hintSignDiffSq: (k) => `a = 0 y b < 0 ⇒ raíces simétricas ±${k}.`,
          hintSignPosPos: "b > 0 y −a > 0 ⇒ ambas positivas (+, +).",
          hintSignNegNeg: "b > 0 y −a < 0 ⇒ ambas negativas (−, −).",
          hintSignOppPos: "b < 0 y −a > 0 ⇒ signos opuestos; la mayor es positiva.",
          hintSignOppNeg: "b < 0 y −a < 0 ⇒ signos opuestos; la mayor es negativa.",
          hintSignOppZero: "b < 0 ⇒ signos opuestos de igual magnitud.",
          hintFactorsPrefix: "Pares |b|:",
          hintZeroCue: "Factor común directo: x.",
          hintDiffCue: (b) => `Raíz cuadrada exacta de ${b}.`,
          histTitle: "Historial",
          mSolved: "Resueltas",
          mFirst: "1.er int.",
          mBest: "Máx. racha",
          mAvg: "Media",
          mAccuracy: "Precisión",
          mFastest: "Mejor tiempo",
          mTotalTime: "Tiempo total",
          mNoHint: "Sin pista",
          levelStatsTitle: "Por nivel",
          histMoreNote: (shown, total) => `Mostrando ${shown} de ${total} registros (todos guardados).`,
          sparkTitle: "Actividad · 7 días",
          fltAll: "Todas",
          fltCorrect: "Exactas",
          fltHinted: "Pista",
          fltSkipped: "Omit.",
          histEmpty: "Sin registros en este filtro.",
          exportJson: "Exportar JSON",
          clearBtn: "Borrar",
          confirmClear: (n) => `¿Borrar ${n} registros?`,
          cancelBtn: "Cancelar",
          deleteBtn: "Borrar",
          setTitle: "Ajustes",
          setSub: "Preferencias guardadas",
          secAppearance: "Apariencia e idioma",
          lblTheme: "Tema",
          thmSystem: "Sistema",
          thmDark: "Oscuro",
          thmLight: "Claro",
          lblLang: "Idioma",
          secGenerator: "Generador",
          lblZero: "Raíz nula (b = 0)",
          descZero: "x² + ax = 0",
          lblDouble: "Raíz doble (x₁ = x₂)",
          descDouble: "(x − r)² = 0",
          lblDiff: "Diferencia de cuadrados",
          descDiff: "x² − k² = 0",
          secWorkflow: "Flujo",
          lblTimer: "Cronómetro",
          descTimer: "Tiempo por ecuación",
          lblGraph: "Gráfica al resolver",
          descGraph: "Parábola y raíces SVG",
          lblSound: "Sonido táctil",
          descSound: "Síntesis Web Audio local",
          lblAuto: "Auto-avance",
          descAuto: "Siguiente ecuación al acertar",
          lblDelay: "Pausa de avance",
          lblKeypad: "Teclado matemático",
          kpAuto: "Auto",
          kpOn: "Integrado",
          kpOff: "Nativo",
          graphHidden: "y = x² + ax + b · oculta hasta resolver",
          refEyebrow: "Fundamento",
          refTitle: "Relaciones de Vieta",
          refBody: "Al factorizar una cuadrática mónica con raíces enteras y expandir el producto, los coeficientes quedan determinados directamente por la suma y el producto de las raíces.",
          refMatrixEyebrow: "Matriz de signos",
          thCond: "Condición",
          thRoots: "Raíces",
          matrixRows: [
            ["b > 0, a < 0", "(+, +)"],
            ["b > 0, a > 0", "(−, −)"],
            ["b < 0", "Opuestos; domina el signo de −a"],
            ["b = 0", "0 y −a"],
            ["a = 0, b < 0", "±√(−b)"]
          ],
          faqs: [
            ["¿Qué relación guardan las raíces con a y b?", "Si x² + ax + b = (x − x₁)(x − x₂), al expandir resulta x² − (x₁ + x₂)x + x₁x₂. Por identidad de coeficientes: x₁ + x₂ = −a y x₁·x₂ = b."],
            ["¿Cómo deducir los signos antes de factorizar?", "Si b > 0, ambas raíces comparten el signo de −a. Si b < 0, tienen signos opuestos y la de mayor valor absoluto lleva el signo de −a. Si b = 0, una raíz es 0 y la otra es −a."],
            ["¿Dónde se guardan el historial y los ajustes?", "Se guardan de forma permanente en el almacenamiento local de este navegador, sin caducidad ni límite de registros. Incluye historial completo, estadísticas, racha máxima, actividad de 7 días, ajustes y la ecuación activa con sus borradores."]
          ],
          footerNote: "Sin servidor. Almacenamiento local.",
          daysShort: ["D", "L", "M", "X", "J", "V", "S"],
          triesShort: (n) => `${n} int.`,
          update: {
            title: "Actualización disponible",
            body: "Hay una nueva versión de Vietaa. ¿Quieres actualizar ahora?",
            upgrade: "Actualizar",
            close: "Cerrar",
            checking: "Buscando actualizaciones...",
            upToDate: "Ya tienes la última versión",
            failed: "No se pudo buscar actualizaciones. Inténtalo de nuevo más tarde."
          }
        },
        en: {
          docTitle: "Vietaa — x² + ax + b = 0 with Vieta's Formulas",
          docDesc: "Infinite-loop practice tool for monic quadratic equations (x² + ax + b = 0) via Vieta's formulas. Direct root input, sum-product diagnostics, parabola graph, and local persistence.",
          streak: "Streak",
          historyBtn: "History",
          settingsAria: "Settings",
          levelNames: {
            easy: "Basic (|r| ≤ 9; |b| ≤ 81)",
            medium: "Medium (|r| ≤ 15; |b| ≤ 100)",
            hard: "Hard (|r| ≤ 24)",
            extreme: "Extreme (|r| ≤ 36)"
          },
          hint: "Hint",
          skip: "Skip",
          reveal: "Reveal",
          clear: "Clear",
          check: "Check",
          next: "Next",
          kpOk: "Go",
          kpNext: "Next",
          kbdSwitch: "switch root",
          kbdEnter: "check / next",
          kbdHint: "hint",
          kbdSkip: "skip",
          kbdReveal: "reveal",
          exact: (sec) => `Exact · ${sec} s`,
          solvedTries: (n, sec) => `Solved · ${n} attempts · ${sec} s`,
          missingBoth: "Enter both x₁ and x₂.",
          invalidInt: "Integer required.",
          signsInverted: "Signs inverted. Try (−x₁, −x₂).",
          skippedTag: "Skipped",
          revealedTag: "Revealed",
          correctTag: "Exact",
          hintedTag: "Hinted",
          wrongTag: "Miss",
          skippedLine: (r1, r2) => `Skipped · (${r1}, ${r2})`,
          revealedLine: (r1, r2, t, b) => `(${r1}, ${r2})  ·  ${r1} + ${r2} = ${t},  (${r1})(${r2}) = ${b}`,
          hintStep1: (t, b) => `x₁ + x₂ = ${t},  x₁·x₂ = ${b}`,
          hintSignZeroBoth: "b = 0 and a = 0 ⇒ double root at 0.",
          hintSignZero: (t) => `b = 0 ⇒ one root is 0 and the other is ${t}.`,
          hintSignDiffSq: (k) => `a = 0 and b < 0 ⇒ symmetric roots ±${k}.`,
          hintSignPosPos: "b > 0 and −a > 0 ⇒ both positive (+, +).",
          hintSignNegNeg: "b > 0 and −a < 0 ⇒ both negative (−, −).",
          hintSignOppPos: "b < 0 and −a > 0 ⇒ opposite signs; larger magnitude is positive.",
          hintSignOppNeg: "b < 0 and −a < 0 ⇒ opposite signs; larger magnitude is negative.",
          hintSignOppZero: "b < 0 ⇒ opposite signs of equal magnitude.",
          hintFactorsPrefix: "|b| pairs:",
          hintZeroCue: "Direct common factor: x.",
          hintDiffCue: (b) => `Exact square root of ${b}.`,
          histTitle: "History",
          mSolved: "Solved",
          mFirst: "1st try",
          mBest: "Best streak",
          mAvg: "Avg",
          mAccuracy: "Accuracy",
          mFastest: "Fastest",
          mTotalTime: "Total time",
          mNoHint: "No hint",
          levelStatsTitle: "By level",
          histMoreNote: (shown, total) => `Showing ${shown} of ${total} entries (all saved).`,
          sparkTitle: "Activity · 7 days",
          fltAll: "All",
          fltCorrect: "Exact",
          fltHinted: "Hint",
          fltSkipped: "Skip",
          histEmpty: "No entries for this filter.",
          exportJson: "Export JSON",
          clearBtn: "Clear",
          confirmClear: (n) => `Delete ${n} entries?`,
          cancelBtn: "Cancel",
          deleteBtn: "Delete",
          setTitle: "Settings",
          setSub: "Stored preferences",
          secAppearance: "Appearance & language",
          lblTheme: "Theme",
          thmSystem: "System",
          thmDark: "Dark",
          thmLight: "Light",
          lblLang: "Language",
          secGenerator: "Generator",
          lblZero: "Zero root (b = 0)",
          descZero: "x² + ax = 0",
          lblDouble: "Double root (x₁ = x₂)",
          descDouble: "(x − r)² = 0",
          lblDiff: "Difference of squares",
          descDiff: "x² − k² = 0",
          secWorkflow: "Workflow",
          lblTimer: "Timer",
          descTimer: "Elapsed time per equation",
          lblGraph: "Graph on solve",
          descGraph: "SVG parabola and roots",
          lblSound: "Tactile sound",
          descSound: "Local Web Audio synthesis",
          lblAuto: "Auto-advance",
          descAuto: "Move on automatically after solve",
          lblDelay: "Advance delay",
          lblKeypad: "Math keypad",
          kpAuto: "Auto",
          kpOn: "Built-in",
          kpOff: "Native",
          graphHidden: "y = x² + ax + b · hidden until solved",
          refEyebrow: "Foundation",
          refTitle: "Vieta's Formulas",
          refBody: "Expanding a monic quadratic factored over integer roots maps its coefficients directly to the sum and product of the roots.",
          refMatrixEyebrow: "Sign matrix",
          thCond: "Condition",
          thRoots: "Roots",
          matrixRows: [
            ["b > 0, a < 0", "(+, +)"],
            ["b > 0, a > 0", "(−, −)"],
            ["b < 0", "Opposite; sign follows −a"],
            ["b = 0", "0 and −a"],
            ["a = 0, b < 0", "±√(−b)"]
          ],
          faqs: [
            ["How do the roots relate to a and b?", "Expanding (x − x₁)(x − x₂) yields x² − (x₁ + x₂)x + x₁x₂. Matching coefficients gives x₁ + x₂ = −a and x₁·x₂ = b."],
            ["How can you deduce the signs before factoring?", "If b > 0, both roots share the sign of −a. If b < 0, signs are opposite and the larger magnitude matches −a. If b = 0, one root is 0 and the other is −a."],
            ["Where are history and settings stored?", "Saved permanently in this browser's local storage with no expiration or entry limit. It keeps your full history, statistics, best streak, 7-day activity, preferences, and the active equation with drafts."]
          ],
          footerNote: "No server. Local storage only.",
          daysShort: ["S", "M", "T", "W", "T", "F", "S"],
          triesShort: (n) => `${n} tries`,
          update: {
            title: "Update available",
            body: "A new version of Vietaa is available. Do you want to update now?",
            upgrade: "Update",
            close: "Close",
            checking: "Checking for updates...",
            upToDate: "You already have the latest version",
            failed: "Failed to check for updates. Try again later."
          }
        }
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
            lang: "es"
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
          lang: rs.lang === "en" ? "en" : "es"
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

      let saveDebounceId = null;

      function scheduleSaveState() {
        if (saveDebounceId) clearTimeout(saveDebounceId);
        saveDebounceId = setTimeout(() => {
          saveDebounceId = null;
          saveState();
        }, 250);
      }

      function saveState() {
        if (saveDebounceId) {
          clearTimeout(saveDebounceId);
          saveDebounceId = null;
        }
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
        } catch (err) {
          // Ignore quota/privacy restrictions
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
      let activeDrawerId = null;
      let isKeypadActive = false;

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
        lblStreakPrefix: document.getElementById("lbl-streak-prefix"),
        btnHistory: document.getElementById("btn-history"),
        lblHistoryBtn: document.getElementById("lbl-history-btn"),
        historyBadge: document.getElementById("history-badge"),
        btnSettings: document.getElementById("btn-settings"),
        backdrop: document.getElementById("drawer-backdrop"),
        historyDrawer: document.getElementById("history-drawer"),
        settingsDrawer: document.getElementById("settings-drawer"),
        btnCloseHistory: document.getElementById("btn-close-history"),
        btnCloseSettings: document.getElementById("btn-close-settings"),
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
        updateBody: document.getElementById("update-body")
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
        return coarse || window.innerWidth <= 768;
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
        const L = t();
        document.documentElement.setAttribute("lang", state.settings.lang);
        document.title = L.docTitle;
        const descMeta = document.querySelector('meta[name="description"]');
        if (descMeta) descMeta.setAttribute("content", L.docDesc);

        el.lblStreakPrefix.textContent = L.streak;
        el.lblHistoryBtn.textContent = L.historyBtn;
        el.btnSettings.setAttribute("aria-label", L.settingsAria);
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
        el.streakPill.classList.toggle("hot", nextVal >= 3);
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

      function recordDailyActivity() {
        const key = todayKey(0);
        state.stats.dailyActivity[key] = (state.stats.dailyActivity[key] || 0) + 1;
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
          state.stats.streak += 1;
          if (state.stats.streak > state.stats.bestStreak) state.stats.bestStreak = state.stats.streak;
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

          updateStreakOdometer(state.stats.streak);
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
          scheduleAutoAdvance();
        } else {
          state.stats.streak = 0;
          updateStreakOdometer(0);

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

        state.stats.streak = 0;
        updateStreakOdometer(0);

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
          scheduleSaveState();
          return;
        }
        if (/^[0-9]$/.test(key)) {
          const nextVal = sanitizeInputValue(inp.value + key);
          if (nextVal !== inp.value) {
            inp.value = nextVal;
            clearValidationState();
            scheduleSaveState();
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
            updateStreakOdometer(0);
            renderHistory();
            renderClearControls();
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

      function closeAllDrawers() {
        [el.historyDrawer, el.settingsDrawer, el.updateModal].forEach((d) => {
          if (d) d.classList.remove("open");
          if (d) d.style.transform = "";
        });
        el.backdrop.classList.remove("open");
        el.body.classList.remove("scroll-locked");
        el.btnHistory.setAttribute("aria-expanded", "false");
        el.btnSettings.setAttribute("aria-expanded", "false");
        if (el.btnUpdate) el.btnUpdate.setAttribute("aria-expanded", "false");
        activeDrawerId = null;
        if (confirmingClear) {
          confirmingClear = false;
          renderClearControls();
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
      el.btnHistory.addEventListener("click", () => {
        renderHistory();
        renderClearControls();
        openDrawer(el.historyDrawer, el.btnHistory);
      });
      el.btnSettings.addEventListener("click", () => {
        syncSettingsControls();
        openDrawer(el.settingsDrawer, el.btnSettings);
      });
      el.btnCloseHistory.addEventListener("click", closeAllDrawers);
      el.btnCloseSettings.addEventListener("click", closeAllDrawers);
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
        }
      });
      window.addEventListener("pagehide", () => {
        pauseTimer();
        saveState();
      });
      window.addEventListener("beforeunload", saveState);

      // Cross-tab localStorage sync
      window.addEventListener("storage", (e) => {
        if (e.key !== STORAGE_KEY || !e.newValue) return;
        try {
          const incoming = sanitizeState(JSON.parse(e.newValue));
          state.history = incoming.history;
          state.stats = incoming.stats;
          state.settings = incoming.settings;
          lastRenderedStreak = state.stats.streak;
          el.streakOdo.innerHTML = `<span class="odometer-slot">${state.stats.streak}</span>`;
          el.streakPill.classList.toggle("hot", state.stats.streak >= 3);
          applyTheme();
          applyKeypadMode();
          syncSettingsControls();
          applyLang();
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
        applyTheme();
        applyKeypadMode();
        syncSettingsControls();
        lastRenderedStreak = state.stats.streak;
        el.streakOdo.innerHTML = `<span class="odometer-slot">${state.stats.streak}</span>`;
        el.streakPill.classList.toggle("hot", state.stats.streak >= 3);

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

        // Ensure floating segmented pill positions settle cleanly after fonts load
        if (document.fonts && document.fonts.ready) {
          document.fonts.ready.then(() => updateAllIndicators());
        }
        setTimeout(updateAllIndicators, 220);
      }

      init();
    })();
