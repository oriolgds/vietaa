/*
 * Semantic DOM adapter for the equations card.
 * PixiJS renders the visible card; these elements keep the existing
 * application state, native inputs and keyboard interactions connected.
 */
(() => {
  const card = document.getElementById("stage-card");
  if (!card || card.querySelector(".stage-inner")) return;

  const template = document.createElement("template");
  template.innerHTML = `
    <div class="rim-sweep" aria-hidden="true"></div>
    <div class="stage-inner">
      <div class="card-top">
        <div class="segmented" id="level-segmented" role="group" aria-label="Nivel de dificultad">
          <div class="seg-indicator" aria-hidden="true"></div>
          <button class="seg-btn" type="button" data-level="easy" aria-pressed="false" title="Básico (|r| ≤ 9; |b| ≤ 81)">I</button>
          <button class="seg-btn active" type="button" data-level="medium" aria-pressed="true" title="Medio (|r| ≤ 15; |b| ≤ 100)">II</button>
          <button class="seg-btn" type="button" data-level="hard" aria-pressed="false" title="Difícil (|r| ≤ 24)">III</button>
          <button class="seg-btn" type="button" data-level="extreme" aria-pressed="false" title="Extremo (|r| ≤ 36)">IV</button>
          <span class="seg-divider" aria-hidden="true"></span>
          <button class="seg-btn boss" type="button" data-level="fraction" aria-pressed="false" title="Fracciones (den ≤ 8)">V</button>
          <button class="seg-btn boss" type="button" data-level="boss" aria-pressed="false" title="Jefe · fracciones grandes (|r| ≤ 48)">VI</button>
        </div>

        <div class="card-meta">
          <div class="chrono" id="timer-pill" role="timer" aria-live="off">
            <span class="chrono-main" id="timer-main">0</span><span class="chrono-frac" id="timer-frac">.0</span><span class="chrono-unit" id="timer-unit">s</span>
          </div>
          <span id="eq-index">#1</span>
        </div>
      </div>

      <div class="equation-zone">
        <div class="fx-layer" id="fx-layer" aria-hidden="true">
          <div class="fx-ring" id="fx-ring"></div>
        </div>

        <div class="equation-viewport">
          <h1 class="equation-display" id="equation-display" aria-live="polite">
            <span class="eq-var">x</span><span class="eq-sup">2</span>
          </h1>
        </div>

        <div class="factor-collapse" id="factor-collapse">
          <div class="factor-inner">
            <div class="factor-badge" id="factor-badge">
              <svg class="check-svg" id="factor-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
              <span id="factor-text"></span>
            </div>
          </div>
        </div>
      </div>

      <div class="parabola-collapse" id="parabola-collapse">
        <div class="parabola-inner">
          <div class="parabola-box">
            <span class="graph-caption" id="graph-caption">y = x² + ax + b</span>
            <svg class="parabola-svg" id="parabola-svg" viewBox="0 0 420 140" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Gráfica parabólica"></svg>
          </div>
        </div>
      </div>

      <div class="roots-row">
        <div class="root-well focused editable" id="well-r1" data-slot="0">
          <label class="root-prefix" for="input-r1">x<sub>1</sub>=</label>
          <div class="root-input-area">
            <input
              id="input-r1"
              class="root-input"
              type="text"
              inputmode="numeric"
              enterkeyhint="next"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              spellcheck="false"
              placeholder="·"
              aria-label="Primera raíz x₁"
            />
            <span class="virtual-caret" aria-hidden="true"></span>
          </div>
          <button class="well-sign-btn" type="button" data-sign-slot="0" aria-label="Invertir signo x₁" title="±">±</button>
        </div>

        <div class="root-well editable" id="well-r2" data-slot="1">
          <label class="root-prefix" for="input-r2">x<sub>2</sub>=</label>
          <div class="root-input-area">
            <input
              id="input-r2"
              class="root-input"
              type="text"
              inputmode="numeric"
              enterkeyhint="done"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              spellcheck="false"
              placeholder="·"
              aria-label="Segunda raíz x₂"
            />
            <span class="virtual-caret" aria-hidden="true"></span>
          </div>
          <button class="well-sign-btn" type="button" data-sign-slot="1" aria-label="Invertir signo x₂" title="±">±</button>
        </div>
      </div>

      <div class="feedback-collapse" id="feedback-collapse" aria-live="polite">
        <div class="feedback-inner">
          <div class="feedback-strip" id="feedback-strip"></div>
        </div>
      </div>

      <div class="actions-row">
        <div class="actions-secondary">
          <button class="btn-subtle" id="btn-hint" type="button">
            <span id="lbl-hint">Pista</span>
            <kbd>H</kbd>
          </button>
          <button class="btn-subtle" id="btn-skip" type="button">
            <span id="lbl-skip">Omitir</span>
            <kbd>S</kbd>
          </button>
          <button class="btn-subtle" id="btn-reveal" type="button">
            <span id="lbl-reveal">Mostrar</span>
            <kbd>R</kbd>
          </button>
        </div>

        <button class="btn-primary" id="btn-submit" type="button">
          <span id="lbl-submit">Comprobar</span>
          <kbd>↵</kbd>
        </button>
      </div>
    </div>
    <div class="auto-progress" aria-hidden="true">
      <div class="auto-progress-fill" id="auto-progress-fill"></div>
    </div>
  `;

  const canvas = card.querySelector("#pixi-equations-canvas");
  card.insertBefore(template.content.cloneNode(true), canvas);
})();
