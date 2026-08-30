# Siren

Siren is an original, cross-platform wavetable synthesizer. It will share one portable DSP core
between a VST3/standalone adapter and a WebAssembly + AudioWorklet/WAM adapter.

## Status

The first audible vertical slice is in place: a stable shared parameter schema, a three-level
factory browser of 12 original morphable wavetables shared by both oscillators, switchable 2D/3D
table previews, 16-voice note handling with deterministic voice stealing, a
sample-accurate event API, an amplitude ADSR, a routed four-pole low-pass filter, and mono/stereo
rendering. Four tabbed LFO panels include editable point-and-bend curves, radio restart modes, and
tempo/anchor/triplet/dotted switches. A versioned full-state preset catalog restores every source,
filter, envelope, LFO, modulation route, and master value through the same stable parameter IDs.
The render path uses fixed storage and is suitable for wrapping in both VST3 and WebAssembly hosts.

The current factory tables are deliberately simple prototypes and are not yet band-limited. Additional
filter models, host adapters, preset-file export, and production wavetable import remain roadmap work.

## Product direction

Siren aims to deliver independently designed versions of the major capability areas found in
modern wavetable synths:

- two wavetable oscillators plus sub and noise sources
- unison, detune, warp processing, and polyphonic voice management
- dual filters, three envelopes, four LFOs, and a flexible modulation matrix
- arpeggiation, macro controls, preset/state migration, and audio-rate-safe automation
- distortion, chorus, delay, reverb, compressor, and EQ effects

This is a roadmap, not a statement that those features already ship. The name, UI, DSP, presets,
and assets must remain original; do not copy Serum or its protected materials.

## Build the core checks

```powershell
pnpm --filter @tap-daw/vst-siren test
```

The portable core is intentionally the first executable target. Add native and web adapters only
after their parameter and state mappings are specified against this contract.
Oscillator panels are instances of the same parameter-prefix-driven `OscillatorPanel`. Adding another oscillator is a new control prefix plus a lightweight wrapper; unison visualization and interaction behavior remain shared. The portable core and WAM2 worklet both render up to 16 unison voices per played note with symmetric detuning.
