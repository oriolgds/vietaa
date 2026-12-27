<div align="center">

<img src="ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-180@3x.png" width="84" alt="Vietaa icon" />

# Vietaa

**Infinite-loop mental factoring trainer for monic quadratic equations.**

<p>
  <a href="https://vietaa.pages.dev/"><img src="https://img.shields.io/badge/LIVE-vietaa.pages.dev-2dd49a?style=flat-square&labelColor=0d1018" alt="Live app" /></a>
  <img src="https://img.shields.io/badge/PLATFORMS-Web%20%C2%B7%20Android%20%C2%B7%20iOS-688bff?style=flat-square&labelColor=0d1018" alt="Platforms" />
  <img src="https://img.shields.io/badge/LOCALE-ES%20%C2%B7%20EN-f1f4fa?style=flat-square&labelColor=0d1018" alt="Languages" />
  <img src="https://img.shields.io/badge/STACK-Vanilla%20%C2%B7%20Capacitor-8b95a7?style=flat-square&labelColor=0d1018" alt="Stack" />
  <img src="https://img.shields.io/badge/STORAGE-Local--Only-2dd49a?style=flat-square&labelColor=07080d" alt="Local-only storage" />
</p>

<p>
  <a href="#features">Features</a> &nbsp;&middot;&nbsp;
  <a href="#mathematics">Mathematics</a> &nbsp;&middot;&nbsp;
  <a href="#telemetry">Telemetry</a> &nbsp;&middot;&nbsp;
  <a href="#controls">Controls</a> &nbsp;&middot;&nbsp;
  <a href="#notifications">Notifications</a> &nbsp;&middot;&nbsp;
  <a href="#structure">Structure</a> &nbsp;&middot;&nbsp;
  <a href="#setup">Setup</a> &nbsp;&middot;&nbsp;
  <a href="#persistence">Persistence</a>
</p>

<br />

<img src="www/graph.jpeg" width="100%" alt="Vietaa preview" />

</div>

---

$$x^2 + ax + b = (x - x_1)(x - x_2) \quad\Longrightarrow\quad x_1 + x_2 = -a, \qquad x_1 \cdot x_2 = b$$

---

## Overview

**Vietaa** is a distraction-free, local-first trainer for solving monic quadratics ($x^2 + ax + b = 0$) over the integers using Vieta's formulas. There is no multiple choice: you supply both roots directly, receive exact sum-and-product diagnostics on every miss, and advance through an infinite stream of equations with permanent browser-side analytics.

The browser app is vanilla JavaScript served as static files, with no frontend build step, wrapped with **Capacitor** for Android and iOS. Optional daily reminders use on-device local notifications in the native apps and Web Push on the web. Spanish (`es`) is the default language with instant runtime switching to English (`en`).

---

## Features

| Capability | Details |
| :--- | :--- |
| **Direct root entry** | Order-independent validation accepts $(x_1, x_2)$ in either slot with strict integer parsing and Unicode minus normalization. |
| **Vieta diagnostics** | Wrong attempts report your exact sum $u + v$ against $-a$ and product $uv$ against $b$, and explicitly flag inverted sign pairs $(-u, -v)$. |
| **3-step hint engine** | Progressively highlights coefficients $a$ and $b$, deduces the sign pattern, and enumerates factor pairs of $\lvert b \rvert$ (or direct cues for special forms). |
| **Animated SVG parabola** | Hidden until solved, revealed, or skipped. Draws $y = x^2 + ax + b$ dynamically with root intercept markers and vertex label $V(x_v)$. |
| **Typographic chronometer** | Optional tenths-precision timer (`m:ss.t`) with a 60-second hairline baseline sweep, tab-hidden auto-pause, and post-solve delta against your prior average. |
| **Frosted math keypad** | Built-in keypad (`Auto`, `Built-in`, `Native`) automatically activates on coarse pointers or viewports $\le 768\text{ px}$; desktop wells include inline sign toggles. |
| **Tactile feedback** | Rim-sweep glow, expanding ring, radial spark burst (respects `prefers-reduced-motion`), sliding-pill segmented controls, and synthesized Web Audio cues with zero external audio files. |
| **Auto-advance** | Optional post-solve progression (`0.8 s` to `3.0 s`, default `1.2 s`) with a bottom progress bar that pauses on hover or open drawers. |
| **Full i18n & theming** | Runtime `ES` / `EN` switching and `System` / `Dark` / `Light` modes with an anti-FOUC inline `<head>` bootstrap script. |
| **Daily reminders** | Optional 9 PM streak reminder, with delayed permission education and a Web Push Worker for closed-browser delivery. |

---

## Generator

Four Roman-numeral difficulty tiers govern root magnitudes and sampling bias. All levels run through a rolling **20-pair deduplication buffer** so recent root pairs do not repeat.

| Tier | Label | Root bound | Sampling behavior |
| :---: | :--- | :--- | :--- |
| `I` | Basic | $\lvert r \rvert \le 9$ | Uniform signed non-zero integers |
| `II` | Medium *(default)* | $\lvert r \rvert \le 15$ | Uniform signed non-zero integers |
| `III` | Hard | $\lvert r \rvert \le 24$ | Biased toward composite values (divisible by $2$, $3$, or $5$) |
| `IV` | Extreme | $\lvert r \rvert \le 36$ | Biased toward composite values (divisible by $2$, $3$, or $5$) |

### Special-case toggles

All three special forms can be independently enabled or disabled from the **Settings** drawer:

| Setting | Form | Resulting condition |
| :--- | :--- | :--- |
| **Zero root** | $x^2 + ax = 0$ | $b = 0$ (one root is $0$, the other is $-a$) |
| **Double root** | $(x - r)^2 = 0$ | $x_1 = x_2$ |
| **Difference of squares** | $x^2 - k^2 = 0$ | $a = 0$ and $b < 0$ ($x_1 = -k, \; x_2 = k$) |

---

## Mathematics

Expanding the factored form of a monic quadratic directly determines its coefficients from the sum and product of its roots:

$$x^2 + ax + b = (x - x_1)(x - x_2) = x^2 - (x_1 + x_2)x + x_1 x_2$$

### Sign matrix

| Condition | Root signs |
| :--- | :--- |
| $b > 0,\; a < 0$ | $(+, +)$ |
| $b > 0,\; a > 0$ | $(-, -)$ |
| $b < 0$ | Opposite signs; larger magnitude carries the sign of $-a$ |
| $b = 0$ | $0$ and $-a$ |
| $a = 0,\; b < 0$ | $\pm\sqrt{-b}$ |

### Progressive hint pipeline

```text
01  Coefficients   Highlights a and b; displays x1 + x2 = -a and x1 * x2 = b
02  Sign deduction Resolves sign pairing from b and -a (zero, double, symmetric, same, opposite)
03  Factor cues    Lists divisor pairs of |b| (up to 10 pairs: first 3 and last 7 if larger)
                   or notes direct factoring (common factor x / exact square root)
```

---

## Telemetry

Opening **Stats** (or tapping the live telemetry bar under the trainer card) reveals a side drawer on desktop or a swipe-to-dismiss bottom sheet on mobile with two tabs: **Stats** and **History**.

- **Live summary strip** &mdash; Solved count, 1st-try rate, average time, best time, and solves today.
- **9 KPI tiles** &mdash; Solved, 1st try, no-hint rate, current streak, best streak, attempt accuracy, average, median, and fastest solve.
- **Outcome distribution** &mdash; Stacked breakdown across `Exact`, `Hinted`, `Revealed`, and `Skipped`.
- **Pace & consistency** &mdash; Total time, day streak, active days, best day, daily average, total attempts, tries per equation, misses, slowest solve, fast solves ($< 10\text{ s}$), clean vs. hinted averages, last-10 snapshot, hints used (mean step), and pace trend (last 10 vs. previous 10 timed solves).
- **Speed curve** &mdash; Inline SVG area chart of the last 20 timed solves with a median reference line, plus WCA-style trimmed averages (`Ao5`, `Best Ao5`, `Ao12`) and `P90`.
- **Activity & histograms** &mdash; 7-day bar chart, 28-day Monday-aligned consistency heatmap, and 5-bucket solve-time distribution (`< 5s`, `5-10s`, `10-20s`, `20-40s`, `40s+`).
- **Breakdowns** &mdash; Per-level (`I` to `IV`) and per-root-pattern (`(+, +)`, `(-, -)`, `(+, -)`, $b = 0$, $x_1 = x_2$, $x^2 - k^2$) performance rows.
- **Full history log** &mdash; Unlimited, filterable (`All`, `Exact`, `Hint`, `Skip`), and paginated in chunks of 60 records with level and hint-step tags.

---

## Controls

### Desktop keyboard

| Key | Action |
| :--- | :--- |
| `Space` / `,` / `;` / `Tab` | Switch active root slot ($x_1 \leftrightarrow x_2$) |
| `Enter` | Move from empty $x_1$ to $x_2$, check answer, or load next equation |
| `H` | Reveal next hint step (`01` &rarr; `02` &rarr; `03`) |
| `S` | Skip current equation and show roots |
| `R` | Reveal solution, factorization, and parabola |
| `Esc` | Close active drawer |

### Input modes

| Mode | Behavior |
| :--- | :--- |
| `Auto` *(default)* | Uses the frosted built-in keypad on coarse-pointer (touch) devices only; native keyboard input on desktop/fine-pointer devices. |
| `Built-in` | Always renders the custom mathematical keypad with virtual caret. |
| `Native` | Uses standard keyboard input with per-well `±` sign toggles. |

---

## Design System

The interface treats algebra practice as a precision optical instrument: layered translucent cards, specular top-edge highlights, ambient drifting orbs, dot-grid background, and subtle procedural SVG grain.

### Palette tokens

| Token | Dark *(default)* | Light | Role |
| :--- | :---: | :---: | :--- |
| `--bg` | ![#07080d](https://img.shields.io/badge/%2307080d-07080d?style=flat-square) | ![#f2f4f8](https://img.shields.io/badge/%23f2f4f8-f2f4f8?style=flat-square) | Primary canvas |
| `--accent` | ![#688bff](https://img.shields.io/badge/%23688bff-688bff?style=flat-square) | ![#2758f5](https://img.shields.io/badge/%232758f5-2758f5?style=flat-square) | Primary action, hints, parabola |
| `--success` | ![#2dd49a](https://img.shields.io/badge/%232dd49a-2dd49a?style=flat-square) | ![#0b9b68](https://img.shields.io/badge/%230b9b68-0b9b68?style=flat-square) | Solved roots, streaks, records |
| `--amber` | ![#f3b144](https://img.shields.io/badge/%23f3b144-f3b144?style=flat-square) | ![#b87707](https://img.shields.io/badge/%23b87707-b87707?style=flat-square) | Coefficient highlight, revealed |
| `--danger` | ![#f0606e](https://img.shields.io/badge/%23f0606e-f0606e?style=flat-square) | ![#d63649](https://img.shields.io/badge/%23d63649-d63649?style=flat-square) | Validation errors, misses |

### Typography

| Role | Family | Usage |
| :--- | :--- | :--- |
| UI | `Inter` | Controls, labels, drawer headings, body copy |
| Math | `STIX Two Text` | Italicized variables, equation display, factored identity |
| Data | `JetBrains Mono` | Tabular numerals, chronometer, keyboard hints, telemetry |

All animations honor `prefers-reduced-motion`. Drawers, segmented controls, switches, tabs, and live status strips expose ARIA roles and keyboard focus rings.

---

## Structure

```text
vieta/
├── capacitor.config.json          # Capacitor project configuration
├── package.json                   # Project dependencies & scripts
├── package-lock.json              # Locked dependency tree
├── scripts/
│   └── sync-icons.js              # App icon synchronization helper
├── utils/
│   ├── gif_animator.html          # Standalone animation utility
│   └── graph-original.jpeg        # Source banner image
├── www/                           # Web build / static deployment root
│   ├── index.html                 # Self-contained Vietaa application
│   ├── policy.html                # Policy page
│   ├── graph.jpeg                 # Open Graph & Twitter preview image
│   └── google9cc0e07ce3a9f40e.html# Search Console verification file
├── android/                       # Capacitor Android project (dev.pages.vietaa)
│   └── app/src/main/
│       ├── AndroidManifest.xml
│       ├── java/dev/pages/vietaa/MainActivity.java
│       └── res/                   # Adaptive icons & portrait/landscape splash assets
└── ios/                           # Capacitor iOS project (Swift Package Manager)
    └── App/
        ├── App.xcodeproj/
        ├── App/                   # App.swift, AppDelegate, SceneDelegate, CapacitorView
        │   └── Assets.xcassets/   # AppIcon.appiconset & Splash.imageset
        └── CapApp-SPM/            # Local Capacitor SPM package
```

---

## Setup

### Web

No bundler or compilation step is required. Serve `www/` with any static HTTP server (or open `www/index.html` directly in a modern browser):

```bash
git clone https://github.com/oriolgds/vieta.git
cd vieta

# Serve www/ locally (pick any static server)
python3 -m http.server 8080 --directory www
```

Visit `http://localhost:8080` to run the trainer.

### Android & iOS (Capacitor)

Install Node dependencies and sync the web directory into the native shells:

```bash
npm install
npx cap sync
```

- **Android** &mdash; Run `npx cap open android` (or open `android/` in Android Studio) to build and deploy `dev.pages.vietaa`.
- **iOS** &mdash; Run `npx cap open ios` (or open `ios/App/App.xcodeproj` in Xcode) on macOS to build and sign the app.

If you update branding assets, run `node scripts/sync-icons.js` to keep platform icon assets aligned.
For complete native OTA release generation and rollback behavior, see the [OTA update guide](docs/ota-updates.md).
For F-Droid preparation and submission, see the [publishing guide](docs/f-droid.md).

---

## Notifications

Reminders are opt-in and use the device's local time zone. The app does not show a permission prompt on first launch. It offers the explanation only after the user has shown repeat practice and has not solved an equation today; the eligibility threshold stays out of the user-facing prompt. Choosing **Not now** dismisses the automatic prompt; reminders can still be enabled later in **Settings**. The operating-system/browser permission is requested only after the user taps **Enable reminders**.

The reminder is scheduled for 9 PM and is sent only if no equation has been solved that day. Native Android and iOS builds use Capacitor local notifications, so reminder scheduling and solve status stay on-device.

Web Push runs through a Cloudflare Worker. When enabled on the web, the Worker stores the push endpoint and encryption keys, time zone, language, and a yes/no flag for whether an equation has been solved today. It does not receive equation history or roots. Subscription records expire after 90 days without activity and are removed immediately when reminders are disabled. The browser requires HTTPS; iOS web push requires the site to be installed on the Home Screen (iOS 16.4+).

### Cloudflare setup

For ordinary web/PWA deployments, the Pages project deploys this repository with `www/` as its static output directory and keeps the root `functions/` directory available for Pages Functions. Native OTA releases additionally require `npm run release:pages` and deploying its generated `release-pages/` directory so the public manifest and versioned archives are present; see the [OTA update guide](docs/ota-updates.md).

1. Create a KV namespace and copy its returned ID into `workers/wrangler.toml`:

   ```bash
   npx wrangler kv namespace create VIETAA_REMINDERS
   ```

2. Generate VAPID keys and add them as Worker secrets:

   ```bash
   npm exec --yes --package=web-push -- web-push generate-vapid-keys
   npx wrangler secret put VAPID_PUBLIC_KEY
   npx wrangler secret put VAPID_PRIVATE_KEY
   ```

3. Deploy the reminder Worker:

   ```bash
   npx wrangler deploy --config workers/wrangler.toml
   ```

4. In the Cloudflare Pages project, set `REMINDER_WORKER_URL` to the deployed Worker URL (for example, `https://vietaa-reminders.<account>.workers.dev`) and redeploy Pages. If the site uses a different origin, update `ALLOWED_ORIGIN` in `workers/wrangler.toml`.

The same Worker URL serves both reminders and progress sync. Keep the root `functions/` directory available when deploying Pages: `functions/api/sync/[[path]].js` forwards `/api/sync/*` to that Worker. This route is required for the first device to create its sync room as well as for other devices to join it.

When a device is linked, an authenticated WebSocket sends each active-session change immediately, including the equation, in-progress roots, and shared exercise settings. These messages are encrypted in the browser before leaving the device. Exercise settings (level, equation options, timer, graph, auto-advance, and keypad) are shared; theme, language, sound, and reminder preferences remain local. If devices update at the same time, the latest update received by the sync room wins.

Native projects must be synced after installing dependencies so Capacitor adds the Local Notifications plugin:

```bash
npm install
npx cap sync
```

---

## Persistence

By default, practice history, roots, statistics, and active equation data remain local. Optional device sync stores an encrypted copy of progress and the active session in Cloudflare Durable Objects. Web reminders separately store a push subscription and minimal reminder state in Cloudflare KV.

| Detail | Specification |
| :--- | :--- |
| **Storage key** | `localStorage["vietaa:state:v2"]` |
| **Legacy migration** | Non-destructive auto-migration from `vieta_infinite_state_v2` |
| **Retention** | Unlimited history array (no truncation cap) plus active equation, drafts, and elapsed timer |
| **Durability** | Calls `navigator.storage.persist()` best-effort; flushes on `visibilitychange`, `pagehide`, and `beforeunload` |
| **Cross-tab sync** | Listens to the `storage` event to keep multiple open tabs consistent |
| **Cross-device sync** | Optional 8-character code; history/stats use encrypted HTTP sync, while active equation, roots, and exercise settings sync live over an encrypted WebSocket |
| **Backup format** | Export/import `vietaa-backup-YYYY-MM-DD.json` from the drawer footer |
| **Import merge** | Deduplicates by entry `id` (fallback `a:b:ts`), preserves maximum counters, and backfills extended statistics |
| **Web Push** | Stores only the subscription, time zone, language, and solved-today flag; removable in Settings |

---

## FAQ

<details>
<summary><strong>How do the roots relate to $a$ and $b$?</strong></summary>

Expanding $(x - x_1)(x - x_2)$ gives $x^2 - (x_1 + x_2)x + x_1 x_2$. Matching coefficients against $x^2 + ax + b = 0$ yields $x_1 + x_2 = -a$ and $x_1 \cdot x_2 = b$.

</details>

<details>
<summary><strong>How do you deduce the root signs before factoring?</strong></summary>

If $b > 0$, both roots share the sign of $-a$. If $b < 0$, the roots have opposite signs and the one with greater absolute value takes the sign of $-a$. If $b = 0$, one root is $0$ and the other is $-a$.

</details>

<details>
<summary><strong>Where are history, stats, and preferences stored?</strong></summary>

By default, permanently in your browser via `localStorage` (`vietaa:state:v2`) with no entry limit. If device sync is enabled, history and statistics plus the active equation, roots, and exercise settings are encrypted and retained remotely; theme, language, sound, and reminder preferences remain local. The separate web-reminder subscription and solved-today status are stored in Cloudflare KV and can be removed from **Settings**.

</details>

<details>
<summary><strong>Can I move my progress between devices or browsers?</strong></summary>

Yes. Create an 8-character sync code in **Settings** and use it on your other devices. While linked devices are open, equation and root-input changes are sent immediately; history, statistics, and exercise settings are encrypted and retained for later connections. **Stats** &rarr; **Export JSON** remains available for a portable backup.

</details>

---

<div align="center">

<sub>Vietaa &middot; <a href="https://vietaa.pages.dev/">vietaa.pages.dev</a> &middot; Local-first progress, optional reminders.</sub>

</div>