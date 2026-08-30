# Gridline Delay

Gridline Delay is a tempo-synchronized stereo echo with input level and balance controls, three stereo feedback patterns, a filtered feedback loop, and independent dry level. It ships as a browser-native WAM2 AudioWorklet, a dependency-free C++20 DSP core, and an optional JUCE VST3.

## Controls

### Input

The Input section shapes the signal before it reaches either the dry path or the delay line.

- **PAN** places the incoming signal in the stereo field. Center leaves the input balance unchanged; turning left or right reduces the opposite channel.
- **VOL** controls the level sent through the plugin, including both the direct signal and the signal that creates the echoes.

### Feedback

The Feedback section controls where repeats appear and how they change over time.

- **Normal** preserves the input's left/right placement for every echo.
- **Inverted** swaps the delayed stereo image once. A right-panned input therefore produces its echoes on the left, and those echoes remain on the left.
- **Ping Pong** begins with the same left/right swap as Inverted, then swaps sides again on every following echo so the repeats alternate between channels.
- **VOL** sets both the audible repeat level and the amount returned to the delay line. At minimum there is no echo. At maximum the feedback is unity gain and can continue indefinitely instead of fading away.
- **CUT** is a low-pass cutoff inside the feedback loop. Lower settings remove more high-frequency content from each pass, making later echoes progressively softer and smoother; the maximum setting leaves the loop open.

### Time

The Time section determines the tempo-relative spacing of the echoes and the timing difference between the stereo channels.

- **TIME** is measured in 16th-note steps. Each step contains 48 ticks, which allows exact third-note divisions. The displayed `step:tick` value can be adjusted in 1/48-step increments; hold Ctrl while dragging for slower, finer movement. Right-click TIME and open **Set** to choose the built-in note presets.
- **OFS** adds up to 500 ms to one channel's delay time. Turning left delays only the left channel; turning right delays only the right channel; the center position gives both channels the TIME value. OFS changes timing, not gain or pan. Right-click it and choose **Reset Stereo Offset** to return to `0 ms`.

The TIME presets use these exact values:

| Note value | TIME |
| --- | ---: |
| 1/2 | `8:00` |
| 1/4 | `4:00` |
| 1/8 | `2:00` |
| 1/16 | `1:00` |
| 1/2 dotted | `12:00` |
| 1/4 dotted | `6:00` |
| 1/8 dotted | `3:00` |
| 1/16 dotted | `1:24` |
| 1/2 triplet | `5:16` |
| 1/4 triplet | `2:32` |
| 1/8 triplet | `1:16` |
| 1/16 triplet | `0:32` |

### Dry

- **VOL** sets the level of the direct, non-delayed signal independently of the echoes.

## Parameter contract

| ID | Host name | Range | Default | UI step | Unit | Automation |
| --- | --- | ---: | ---: | ---: | --- | --- |
| `input_pan` | Input Pan | -1–1 | 0 | 0.01 | balance | yes |
| `input_vol` | Input Volume | 0–1 | 1 | 0.01 | gain | yes |
| `feedback_mode` | Feedback Mode | 0–2 | 0 | 1 | choice | yes |
| `feedback_vol` | Feedback Volume | 0–1 | 0.35 | 0.01 | gain | yes |
| `feedback_cut` | Feedback Cutoff | 20–20,000 | 6,500 | 1 | Hz | yes |
| `time` | Time | 0:01–16:00 | 4:00 | 0:01 | 16th-note steps | yes |
| `offset` | Stereo Offset | -500–500 | 0 | 1 | ms | yes |
| `dry_vol` | Dry Volume | 0–1 | 1 | 0.01 | gain | yes |

State schema version: `1`. Parameter IDs are stable across saved state, automation, C++, JUCE, and WAM2. The native adapter reads host tempo and falls back to 120 BPM; the browser host exposes `setTempo(bpm)`.

## Build

```powershell
pnpm --filter @tap-daw/vst-delay build
pnpm --filter @tap-daw/vst-delay test
pnpm --filter @tap-daw/vst-delay build:native
```

`build:native` fetches JUCE 9 and writes the VST3 beneath `build-native/GridlineDelay_artefacts/Release/VST3`. The normal build checks the portable core and browser TypeScript without downloading JUCE.

Gridline loads `DelayHostEffect` from `@tap-daw/vst-delay/host` and sends project tempo to its AudioWorklet. Standalone WAM hosts can use `DelayWebAudioModule` from `@tap-daw/vst-delay/wam`; the descriptor is exported from `@tap-daw/vst-delay/descriptor`.

## Scope and processing behavior

The VST3 supports stereo input and output and reports zero latency. Tails decay when feedback is below 100%; unity feedback can be indefinite, so the native adapter reports an infinite maximum tail. The effect has no modulation, ducking, diffusion, or transport-free sync mode. A 4.25-second floating-point recent-history ring preserves full precision for common delay times while a fixed 16-bit archive retains the complete 8.5-second range. Delay memory is allocated during native `prepare` or AudioWorklet construction; audio callbacks perform no allocation, locking, logging, file I/O, or UI work. Native and WAM2 paths share the same feedback topology, hybrid storage, and parameter/state behavior, although floating-point and automation interpolation can prevent bit-identical output.
