# Adaptive Animation Quality

Vietaa uses a centralized quality controller to choose one of three profiles:

- **Enhanced**: full glass blur and saturation, rich effects, particles, continuous flame and ambient motion.
- **Balanced**: selective blur, fewer particles, shorter motion and reduced continuous decoration. This is the default for inconclusive hardware signals.
- **Performance**: no expensive backdrop filters, lightweight static shadows, minimal particles and transform/opacity-only essential motion.

The initial profile uses `navigator.deviceMemory` and `navigator.hardwareConcurrency` only as hints. Very low memory or core counts select Performance. Two weak hardware signals select Performance. Strong memory and core counts select Enhanced. Missing or mixed information defaults to Balanced. `prefers-reduced-motion: reduce` always selects Performance and disables nonessential particle and ambient effects.

Representative equation, success and flame animations request short frame-timing windows. Vietaa estimates the observed frame cadence, calculates dropped-frame ratio and frame-time percentiles, and ignores work while the document is hidden. Unsupported APIs and frame-monitoring failures do not prevent startup. A long-task observer is used as an additional diagnostic when available.

Sustained poor windows lower quality, severe frame drops can lower it immediately, and five consecutive healthy windows are required for recovery. Upgrades have a 30-second cooldown and cannot exceed the hardware-derived ceiling. The system never exposes or transmits device characteristics or measurements.

Visual validation remains dependent on physical Android and iOS devices or constrained WebViews. This implementation has not been validated against real hardware in the current environment.
