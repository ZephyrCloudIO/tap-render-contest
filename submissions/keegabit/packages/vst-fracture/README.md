# Gridline Fracture

Gridline Fracture is an original WAM2/VST3 multiband distortion effect inspired by the broad workflow of modern multi-engine distortion tools. It does not copy Audio Damage code, DSP tables, presets, artwork, names, or trade dress. Research references were the [Kombinat4 product page](https://www.audiodamage.com/products/ad062-kombinat4) and the official [Kombinat4 4.0 manual](https://audio-damage-inc.github.io/manuals/Kombinat4_Manual.pdf).

## Scope

- One to eight complementary crossover bands in Multiband mode.
- Up to eight full-band engines in Serial mode.
- Thirty-eight engine choices, including bypass, with zero to three contextual controls.
- Per-band gain, mute, and solo.
- Engine-path mix, twelve-mode output filter, compressor with detector high-pass, output feedback envelope, AGC, DC block, and hard bypass.
- Real WAM2 AudioWorklet DSP and an equivalent dependency-free C++20 core.
- Mono and explicit-stereo operation. Stereo separation is preserved.
- Shared WAM/plugin preset selector with factory and versioned user presets.

External compressor sidechain routing, linear-phase crossovers, and folder/ZIP preset import and export are outside the first release. The detector high-pass operates on the internal processed signal. Oversampling uses interpolated substeps and therefore adds no host latency; it is not a linear-phase FIR oversampler. Reported latency is 0 samples and the conservative feedback tail is 3 seconds.

## Presets and state

The factory bank contains Init, Warm Bus, Midrange Muscle, Bass Furnace, Lead Stack, Broken Radio, Industrial Grid, and Cascade Mayhem. The plugin header and Studio preset browser use the shared `PluginPresetSelector`, so factory and user programs apply the complete 85-parameter contract to both project state and the live WAM node.

User presets use the versioned `gridline-user-preset` format and are restricted to `audio.gridline.fracture` with state schema version 1. Fracture's WAM state remains `gridline-plugin-state` and serializes every parameter through `state.parameters`; incompatible plugin IDs or schema versions fail closed.

## Stable parameter contract

All parameters are automatable. `discreteStep` is 1 only for integer choices and switches; continuous WAM parameters use `discreteStep: 0` even when the editor snaps to a fractional step.

| ID | Host name | Range | Default | UI step | Curve / unit |
| --- | --- | ---: | ---: | ---: | --- |
| `mode` | Engine mode | 0–1 | 0 | 1 | Multiband, Serial |
| `band_count` | Band count | 1–8 | 4 | 1 | bands |
| `input_gain` | Input | -40–12 | 0 | 0.1 | dB |
| `oversampling` | Oversampling | 0–2 | 1 | 1 | 1x, 2x, 4x |
| `engine_mix` | Engine mix | 0–100 | 100 | 1 | % |
| `filter_type` | Filter type | 0–11 | 0 | 1 | choice |
| `filter_cutoff` | Filter cutoff | 20–20000 | 12000 | 1 | logarithmic Hz |
| `filter_resonance` | Filter resonance | 0.1–12 | 0.71 | 0.01 | logarithmic Q |
| `compressor_enabled` | Compressor | 0–1 | 1 | 1 | switch |
| `compressor_threshold` | Compressor threshold | -60–0 | -18 | 0.1 | dB |
| `compressor_ratio` | Compressor ratio | 1–20 | 4 | 0.1 | ratio |
| `compressor_attack` | Compressor attack | 0.1–100 | 8 | 0.1 | logarithmic ms |
| `compressor_release` | Compressor release | 10–1000 | 120 | 1 | logarithmic ms |
| `compressor_makeup` | Compressor makeup | 0–30 | 3 | 0.1 | dB |
| `sidechain_hpf` | Sidechain high-pass | 20–1000 | 90 | 1 | logarithmic Hz |
| `feedback_amount` | Feedback amount | 0–95 | 0 | 0.1 | % |
| `feedback_attack` | Feedback attack | 0.1–1000 | 20 | 0.1 | logarithmic ms |
| `feedback_decay` | Feedback decay | 10–2000 | 350 | 1 | logarithmic ms |
| `agc_enabled` | Auto gain | 0–1 | 0 | 1 | switch |
| `dc_block` | DC block | 0–1 | 1 | 1 | switch |
| `bypass` | Bypass | 0–1 | 0 | 1 | switch |
| `output_gain` | Output | -60–12 | -3 | 0.1 | dB |
| `crossover_1` … `crossover_7` | Crossover 1 … 7 | 60–20000 | 120, 350, 900, 2200, 5200, 10000, 16000 | 1 | logarithmic Hz |
| `band_N_algorithm` | Band N algorithm | 0–37 | band-specific | 1 | choice |
| `band_N_control_a` | Band N control A | 0–100 | 42 | 0.1 | % |
| `band_N_control_b` | Band N control B | 0–100 | 50 | 0.1 | % |
| `band_N_control_c` | Band N control C | 0–100 | 50 | 0.1 | % |
| `band_N_gain` | Band N gain | -80–12 | 0 | 0.1 | dB |
| `band_N_mute` | Band N mute | 0–1 | 0 | 1 | switch |
| `band_N_solo` | Band N solo | 0–1 | 0 | 1 | switch |

`N` is 1 through 8. This expands to 56 band parameters; together with 22 global parameters and 7 crossovers, the contract contains 85 stable IDs.

Filter choices are Bypass, Low Pass 12, Low Pass 24, High Pass 12, High Pass 24, Band Pass 12, Band Pass 24, Notch, OTA Low, OTA High, Ladder Band, and Color Pod.

## Engine choices and contextual controls

| # | Engine | Controls A / B / C |
| ---: | --- | --- |
| 0 | Bypass | — |
| 1 | Fuzz | Amount |
| 2 | Saturate | Amount |
| 3 | Distort | Amount, Gain |
| 4 | Clip | Gain, Low, High |
| 5 | Warp | Frequency |
| 6 | Degrade | Rate, Bits, Error |
| 7 | Ring Mod | Amount, Frequency, Shape |
| 8 | Cross Noise | Amount, Frequency, Q |
| 9 | Octaver | Dry, Sub, Upper |
| 10 | Wavy | Amount, Frequency |
| 11 | Rectify | Slope, Round |
| 12 | Tube Clip | Drive, Bite, Mix |
| 13 | Reverse Rage | Threshold, Decay, Gain |
| 14 | Tanh | Drive |
| 15 | Asym Tanh | Drive, Offset |
| 16 | Overdrive | Drive |
| 17 | Polynomial | Drive, Feedback |
| 18 | Linear Distort | Drive, Bias |
| 19 | Sine Drive | Drive |
| 20 | Variable Clip | Drive, Hardness |
| 21 | Gloubi | Drive |
| 22 | Pedal + | Distortion |
| 23 | Soft Clip | Amount |
| 24 | Cubic NLD | Drive, Offset |
| 25 | Wavefold | Drive, Symmetry |
| 26 | Chebyshev | Order, Drive |
| 27 | Bitwise | Operation, Mask, Bits |
| 28 | Slew Limit | Rise, Fall |
| 29 | Comparator | Frequency, Threshold |
| 30 | Diode Clip | Drive, Asymmetry |
| 31 | Feedback FM | Drive, Feedback |
| 32 | Fractal | Iterations, Escape |
| 33 | Dropout | Threshold, Density |
| 34 | Shapeshift | Positive, Negative |
| 35 | Phase Distort | Amount, Resonance |
| 36 | Stutter | Size, Rate, Decay |
| 37 | Erosion | Frequency, Amount |

Every displayed control changes its engine. Unused contextual controls are not rendered but retain their automated values when another engine is selected.

## Build and verify

```powershell
pnpm --filter @tap-daw/vst-fracture typecheck
pnpm --filter @tap-daw/vst-fracture test
pnpm --filter @tap-daw/vst-fracture build:native
```

The default build is offline-friendly and compiles only the C++20 core tests plus TypeScript. `build:native` opts into fetching JUCE 9 and creates the VST3 adapter. WAM and C++ use the same topology and stable IDs; their nonlinear results may differ slightly because of floating-point math and automation interpolation.
