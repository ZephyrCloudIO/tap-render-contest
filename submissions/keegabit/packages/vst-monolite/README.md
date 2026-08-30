# Monolite DSP core

This package is the first migration step from Monolite's per-note Web Audio graph to one reusable polyphonic processor.

## Current guarantees

- 32 fixed voice slots with deterministic release-first/oldest voice stealing.
- Sample-offset note-on, note-off, and all-notes-off events.
- Independent note IDs, including overlapping notes at the same MIDI pitch.
- Fixed storage and allocation-free, lock-free block processing.
- Sine, square, sawtooth, and triangle oscillators, ADSR, velocity, and low-pass/Q controls matching Studio's Monolite surface.
- Native test coverage at 44.1, 48, and 96 kHz; mono/stereo; and 32-1024 sample blocks.
- A deterministic native render fixture for browser/WASM parity tests.

## Migration boundary

Studio still uses the existing Web Audio node implementation. The next increment will expose this core through Emscripten and an AudioWorklet/WAM adapter, compare its render against the native fixture, then switch one Monolite processor per track behind a fallback flag. DSP will remain off the UI thread.

## Commands

```sh
pnpm --filter @tap-daw/vst-monolite test
pnpm --filter @tap-daw/vst-monolite perf
```
