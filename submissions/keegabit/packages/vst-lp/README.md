# Gridline LP

A deliberately small resonant low-pass effect with two stable, automatable parameters: `cutoff` and `resonance`. The package contains a dependency-free C++20 DSP core, deterministic tests, a WAM2 AudioWorklet/editor, and an optional JUCE VST3 adapter.

## Parameters

| ID | Range | Default | Curve |
| --- | --- | --- | --- |
| `cutoff` | 20–20,000 Hz | 8,000 Hz | logarithmic |
| `resonance` | 0.1–20 Q | 0.707 Q | logarithmic |

State schema version: `1`. The IDs are the serialized and automation-facing contract.

## Build

```powershell
pnpm --filter @tap-daw/vst-lp build
pnpm --filter @tap-daw/vst-lp test
pnpm --filter @tap-daw/vst-lp build:native
```

`build:native` fetches JUCE 9 and produces the VST3 under `build-native/GridlineLp_artefacts/Release/VST3`. The normal build stays fast and verifies the portable core plus browser TypeScript.

Gridline loads `LpHostEffect` from the `@tap-daw/vst-lp/host` export. Standalone WAM hosts can use `LpWebAudioModule` from `@tap-daw/vst-lp/wam`; the descriptor is also exported at `@tap-daw/vst-lp/descriptor`.

## Scope

Gridline LP is a stereo/mono insert with no oversampling, modulation, analyzer, presets, or look-ahead. It reports zero latency and no tail. The WAM2 AudioWorklet mirrors the native state-variable topology and shares its parameter/state contract; floating-point and automation interpolation differences mean the renders are equivalent rather than bit-identical.
