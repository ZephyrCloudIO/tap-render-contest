# Webler

Webler is a polyphonic subtractive instrument packaged for Gridline as a native JUCE VST3/standalone app and a browser-native Web Audio/WASM instrument.

## Structure

- `contract/` is the single source of truth for 46 stable parameter IDs, ranges, defaults, persistence, and factory presets.
- `core/` is the dependency-free C++20 DSP engine. Its real-time `process` path does not use JUCE, browser APIs, locks, logging, or file I/O.
- `native/` is the JUCE VST3/standalone adapter and compact native editor.
- `web/` contains the WASM bridge, AudioWorklet, React editor, reusable host wrapper, and browser tests.
- `tests/` contains deterministic core and render fixtures.

The native and browser editors expose every parameter in `contract/parameters.json`. Trigger parameters are visible but are not serialized. Stable IDs are never translated or renamed at the UI boundary.

## Commands

```powershell
pnpm --filter @tap-daw/vst-webler typecheck
pnpm --filter @tap-daw/vst-webler test:web
pnpm --filter @tap-daw/vst-webler test:core
pnpm --filter @tap-daw/vst-webler test:native
pnpm --filter @tap-daw/vst-webler build:web
pnpm --filter @tap-daw/vst-webler build:wasm
```

`build:wasm` expects Emscripten at `<repo>/.tools/emsdk` or `WEBLER_EMSDK_ROOT`. Committed worklet/WASM assets allow normal Studio and web builds without rebuilding Emscripten output.

## Artifacts

- VST3: `native/build/Webler_artefacts/Release/VST3/Webler.vst3`
- Standalone: `native/build/Webler_artefacts/Release/Standalone/Webler.exe`
- Web testbench: `web-dist/`

Explicit non-goals are host-specific file I/O in the DSP core, main-thread audio processing, and parameter aliases outside the versioned contract.
