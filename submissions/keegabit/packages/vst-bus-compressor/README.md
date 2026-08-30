# Gridline Bus Compressor

A variable-knee dynamics effect with a dependency-free C++20 core, a browser-native WAM2 AudioWorklet, and an optional JUCE VST3 adapter.

## Parameter contract

| Stable ID | Host name | Range | Default | UI step | Curve | Unit | Automation |
| --- | --- | ---: | ---: | ---: | --- | --- | --- |
| `threshold` | Threshold | -60–0 | -18 | 0.1 | Linear | dB | Yes |
| `ratio` | Ratio | 0.4–30 | 4 | 0.1 | Log | :1 | Yes |
| `makeup` | Gain | -30–30 | 0 | 0.1 | Linear | dB | Yes |
| `sidechain` | Sidechain Input | 0–1 | 0 | 1 | Choice | Internal / External | No |
| `attack` | Attack | 0–400 | 10 | 0.1 | Log | ms | Yes |
| `release` | Release | 1–4000 | 250 | 1 | Log | ms | Yes |
| `type` | Knee Type | 0–7 | 1 | 1 | Choice | Hard, Medium, Vintage, Soft and TCR variants | Yes |
| `report_latency` | Report Latency | 0–1 | 1 | 1 | Choice | Off / On | No |

The released `makeup` ID remains stable even though the control is displayed as **Gain**. Schema v2 explicitly migrates the v1 attack/release values from seconds to milliseconds.

## DSP behavior

- Stereo-linked peak detection with internal or external sidechain selection.
- Ratios below 1:1 provide upward expansion above the threshold.
- Hard (0 dB), Medium (6 dB), Vintage (7 dB), and Soft (15 dB) knee widths.
- Vintage mode progressively returns toward a 1:1 slope at high levels.
- TCR modes extend release according to current gain change; Vintage/TCR uses the slower opto-style release variant.
- A linked, zero-lookahead peak limiter enforces a 0 dBFS output ceiling.
- Mono and stereo program audio are supported. External mono or stereo keys are supported.
- Latency is 0 samples and tail is 0 seconds. `report_latency` is retained for state and host compatibility; with a zero-latency topology both settings report 0.

## Build and test

```powershell
pnpm --filter @tap-daw/vst-bus-compressor typecheck
pnpm --filter @tap-daw/vst-bus-compressor test
pnpm --filter @tap-daw/vst-bus-compressor build:native
```

The default build is offline-friendly and compiles the portable core plus deterministic tests. `build:native` enables JUCE fetching and creates the VST3 under the CMake build directory.

The native and WAM paths use the same transfer, envelope, stereo-link, TCR, sidechain, and limiting topology. Small floating-point and sample-accurate automation interpolation differences are expected.
