# Performance baseline

## Scope

This baseline covers representative client-side workloads in Vietaa before further modularisation and before any WebAssembly migration.

## Startup

- `www/js/app.js` is a monolithic classic module entry point with approximately 4,200 lines.
- It currently waits for `window.__langReady`, initialises state, DOM references, event listeners, sync services and reminder services, then calls `init()`.
- Startup cost should be measured in-browser with Performance APIs and DOM Timing; it must not be inferred from source line count.

## Computational candidates

### Quadratic equation generation

The existing generator is a small, bounded loop that uses random integer selection, coefficient arithmetic and duplicate-pair checks. It is not computationally expensive in the application, and moving it across a JavaScript/WASM boundary would add transfer and initialisation overhead.

The generator has been extracted to `www/js/equation-generator.js` as a testable pure module. Its representative workload is 10,000 medium-level generations.

Run with:

```sh
npm run bench:equations
```

### Parabola graph generation

`renderParabola()` generates at most 84 SVG path samples and updates DOM/SVG state only after the calculation. Profiling should distinguish path-string construction and SVG layout from the quadratic arithmetic. The arithmetic is a poor WASM candidate unless a larger batch workload is demonstrated.

### Reminder graph generation

`randomizeReminderGraph()` evaluates up to 240 samples for each of the currently rendered function curves. The workload is small and browser/rendering dominated. Complex per-function branches and SVG path updates are likely more expensive than raw scalar evaluation.

## Baseline methodology

Benchmark equation generation in Node/Vitest and then in-browser:

1. Warm up 1,000 operations.
2. Measure 10,000 medium-level generations.
3. Repeat for easy, medium, hard and extreme settings.
4. Capture cold startup and app initialisation from browser DevTools.
5. Capture DOM and layout time separately from JavaScript execution.
6. Record hardware and browser in the final benchmark report.

No WASM migration is justified from this baseline until representative profiling shows a meaningful improvement.
