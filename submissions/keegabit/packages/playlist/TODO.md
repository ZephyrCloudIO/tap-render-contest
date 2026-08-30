# Playlist TODO

The goal is complete functional parity with the FL Studio Playlist while
remaining easier to reason about and materially more performant at very large
arrangement sizes. Items are grouped by the work required to make them real,
not by visual polish.

## Next package milestones

- [ ] Add a focused clip-source/picker panel with Pattern, Audio, and
  Automation filters, unused-source cleanup, reorder, rename, recolor, and
  drag-to-place.
- [ ] Add clip focus controls and layered-stack selection so overlapping clips
  can be selected by type or together.
- [ ] Add timeline selection as a first-class model with cut, insert, delete,
  copy-move, loop, and render-range commands.
- [ ] Add named time markers, marker dragging, marker menus, jump markers, and
  time-signature markers.
- [x] Add per-track variable heights, dividers, and the first track-header menu
  actions (insert, clone, delete, reorder, and lock-to-size). Groups/subtracks,
  mute/solo, icons, and color editing remain.
- [x] Add core Draw/Paint modifiers: Ctrl selection, Alt no-snap, and
  Shift-drag duplicate. Shift paint, right-hold slice, and remembered
  last-touched source remain.
- [ ] Add zoom-to-selection, quick zoom presets, middle-button two-axis pan,
  fit/restore overview, and a full custom horizontal scrollbar with elastic
  timeline horizon.

## Clip editing parity

- [ ] Make audio clips first-class: waveform caching, gain/fade handles,
  crossfades, zero-cross slicing, stretch/resample modes, pitch preservation,
  source variants, and clip envelope previews. Basic resize-to-stretch metadata
  is now emitted for audio clips.
- [ ] Make automation clips first-class: control points, tension, step mode,
  slide mode, freehand interpolation, pulse drawing, and source targeting.
- [ ] Add pattern clip content previews from the piano roll and channel/event
  data, including ghosted note density at every zoom level.
- [ ] Add duplicate, glue, merge, consolidate/freeze, quantize, nudge,
  normalize, reverse, consolidate-to-audio, and replace/insert/merge commands.
- [ ] Add clip menus, context menus, command palette actions, undo/redo command
  grouping, clipboard serialization, and keyboard-accessible equivalents.

## Host and engine parity

- [ ] Integrate the package into Studio without adapting every render frame:
  stable IDs, controlled selection, one edit transaction, and project
  normalization at the boundary.
- [ ] Connect pattern clips to the piano roll/channel rack and audio clips to
  the sample asset/transport model.
- [ ] Add FL-style track modes linking Playlist, instrument/audio channel, and
  mixer destination while preserving Gridline's free clip-track workflow.
- [ ] Add arrangements: clone, rename, delete, merge, insert, replace, and
  shared channel/mixer safety warnings.
- [ ] Add recording, live performance mode, jump/marker playback, render-range
  semantics, truncated-note behavior, and exact seek/loop crossing behavior.

## Performance goals

- [ ] Keep clip DOM footprint constant at 1,000,000 clips; add a regression
  assertion alongside the piano-roll 50,000-note test.
- [ ] Extend the current memoized clip index into a persistent immutable index
  cache keyed by clip-array identity and incremental edit patches.
- [ ] Add a typed-array spatial index or interval tree when lane counts and
  overlapping clip density make lane buckets insufficient.
- [ ] Cache static grid/ruler/track-header layers in an `OffscreenCanvas` when
  supported; redraw only dirty layers on scroll, zoom, or transport changes.
- [ ] Move waveform decimation and pattern-density extraction to workers, with
  cancellable jobs and a bounded LRU cache keyed by source, zoom, and DPR.
- [ ] Use dirty rectangles for playhead, hover, selection, and marker updates;
  do not repaint the full arrangement for transport-only changes.
- [ ] Add benchmark budgets: <4 ms p95 visible-scene paint on a desktop for
  50,000 clips, <1 ms p95 index hit, no allocation in pointer-move hot paths,
  and no frame-driven React state updates during playback.

## Quality gates

- [ ] Add property-based geometry tests for fractional bars, overlaps,
  zero-length boundaries, negative deltas, and maximum timeline clamping.
- [ ] Add pointer gesture tests for every tool, modifier, cancellation path,
  pointer capture release, and one-transaction-per-gesture behavior.
- [ ] Add visual regression fixtures at 1x/2x/3x DPR, tiny viewports, deep
  scroll, extreme zoom, dense overlaps, muted clips, and long audio previews.
- [ ] Add accessibility parity: keyboard tool commands, focus-visible state,
  screen-reader arrangement summary, and non-pointer clip operations.
