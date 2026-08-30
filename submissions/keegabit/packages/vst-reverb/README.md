# Gridline Reverb

Gridline Reverb uses `@tap-daw/vst-ui-kit` controls with a Reverb-specific visual treatment.

Gridline Reverb is a stereo algorithmic reverb effect with Mid/Side input selection, input
high/low cuts, free or tempo-synchronized predelay, room size, diffusion, modulation, bass RT60,
high-frequency damping, early/late levels, and wet-field stereo separation.

The Gridline DAW target is a WAM2 effect running entirely inside an `AudioWorklet`. The sibling
native adapter builds VST3 and standalone formats through JUCE. Both expose the stable IDs in the
version-1 parameter schema and implement the same eight-line modulated feedback topology.

## Commands

```sh
pnpm --filter @tap-daw/vst-reverb test
pnpm --filter @tap-daw/vst-reverb dev
pnpm --filter @tap-daw/vst-reverb build:native
```

The normal workspace build validates the dependency-free C++ core and browser TypeScript without
downloading JUCE. `build:native` fetches JUCE 9 and writes native artifacts under `native-build/`.

## Real-time contract

- DSP buffers are allocated during `prepare`/AudioWorklet construction, never per audio block.
- The effect reports zero latency and a tail of `decay × max(1, bass multiplier)` seconds.
- Side mode intentionally produces no reverberation for a mono-correlated stereo input.
- The native and WAM implementations share parameter IDs and topology; bit-identical renders are
  not a goal because the browser implementation is TypeScript rather than the C++ core compiled to
  WASM.
