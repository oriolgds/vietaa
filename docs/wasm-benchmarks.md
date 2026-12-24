# WebAssembly benchmarks

## Decision

No computational workload has been migrated to WebAssembly in this stage.

## Candidates considered

| Candidate | Reason not migrated |
| --- | --- |
| Equation generation | Bounded and randomization-dominated; unlikely to benefit from WASM |
| Parabola path generation | At most 84 samples; scalar arithmetic is small relative to SVG construction and layout |
| Reminder graph generation | Small batch size; function branching and DOM/SVG updates dominate |

## Requirement for migration

A WASM implementation should only replace JavaScript when it:

- operates on a batch large enough to amortise transfer and initialisation,
- is measured in representative application workloads,
- improves repeated execution by roughly 20% or more,
- improves the visible interaction rather than only a synthetic microbenchmark, and
- preserves a JavaScript fallback.

## Future integration

If a later profiling stage identifies a suitable batch workload, the implementation should use a small Rust/WASM core, typed-array transfer and an asynchronous loader. The loader must cache the initialization promise, handle unavailable or failed WASM loading, and fall back to the existing JavaScript implementation.
