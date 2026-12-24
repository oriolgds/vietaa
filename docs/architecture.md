# Architecture

## Current structure

Vietaa remains a vanilla JavaScript and Capacitor application. `www/index.html` preserves the early theme and language bootstrap, then loads `window.__langReady` before the application module.

The main entry remains `www/js/app.js`. It owns application orchestration, global runtime state, DOM references, event registration and feature coordination. Independent pure logic is extracted incrementally into ES modules under `www/js/`.

## Existing extracted modules

- `www/js/math-utils.js`: parsing, formatting and pure numerical helpers.
- `www/js/equation-generator.js`: quadratic root/equation generation and level constraints.
- `www/js/motion-quality.js`: adaptive animation profile selection and frame sampling.
- `www/js/app-state.js`: default state creation and persisted-state sanitisation.
- `www/js/graph-utils.js`: pure curve evaluation and reminder SVG path generation.
- `www/js/audio-utils.js`: small Web Audio synthesised tone player.
- `www/js/ui-controls.js`: segmented-control indicator positioning.
- `www/js/version-utils.js`: semantic-style version parsing and changelog filtering.
- `www/js/sync-utils.js`: snapshot canonicalisation, fingerprints, streak derivation and snapshot merging.

## Shared state

The application state remains in `app.js` for the incremental migration:

- `state` is the persisted application state.
- `current` is the active equation and attempt state.
- `status` is the active exercise state.
- `recentPairs` prevents recently repeated equations.
- Feature-specific state remains local to the relevant section until that section is extracted.

## Module boundaries

Pure modules must not access `window`, `document`, local storage or application state. They receive explicit inputs and return values or small objects. DOM modules may be extracted later but must preserve the existing bootstrap and event registration order.

## Adding functionality

1. Identify a cohesive responsibility.
2. Extract pure logic and add a focused Vitest test.
3. Keep the wrapper in `app.js` responsible for state and DOM updates.
4. Update documentation for the new boundary.
5. Run the narrow test, then the full suite and relevant Capacitor checks.
