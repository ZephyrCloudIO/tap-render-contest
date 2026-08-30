# `@tap-daw/playlist`

An isolated, canvas-first Playlist/arrangement editor for Gridline. It is the
arrangement counterpart to [`@tap-daw/piano-roll`](../piano-roll/): the DOM is
constant-size, clips are lane-indexed, and each frame builds only the geometry
near the current viewport.

The package is intentionally not wired into Studio yet. The testbench is the
performance and interaction proving ground for that handoff.

## Current features

### Rendering and performance

- One high-DPI Canvas 2D surface for the ruler, lane headers, grid, clips,
  waveforms, automation curves, selection, loop, markers, hover state, and
  playhead.
- No DOM node per clip, track, grid division, ruler number, or waveform.
- Lane-bucketed interval index for viewport queries and pointer hit testing.
- Viewport-only scene construction with overscan, so rendering cost follows
  visible arrangement density rather than total project length.
- Shared canvas pip/minimap with piano-roll-style viewport panning, edge resize
  handles, and double-click fit/restore.
- Deterministic 120, 1,000, 10,000, and 50,000 clip workbench fixtures with
  render p95, visible-clip, and draw-call telemetry.

### Arrangement editing

- Draw one clip from the active clip source and Paint repeated clips while
  dragging.
- Select by click, Shift-add/remove, and marquee drag.
- Ctrl/Meta-click toggles selection, Ctrl/Meta-drag adds to a marquee, and
  Shift-dragging a selected clip duplicates the selected group before moving it.
- Move a clip or selected clip group with boundary clamping.
- Resize selected clips from either edge with group-safe minimum lengths.
- Audio resize records `sourceLengthBars` and `timeStretch` metadata for host
  audio engines.
- Right-drag or Erase mode for continuous deletion.
- Mute, Slice, and Slip tools.
- Alt+right-click previews the clips at a bar with clip glow and a preview
  playhead; optional host callbacks can audition that location.
- Ctrl/Meta+Arrow Up/Down moves a selected group between tracks.
- Individual track rows can be resized from their header dividers and locked
  to a size.
- Track-header context menu with Insert, Clone, Delete, Move up/down, and
  lock-to-size actions, plus parity placeholders for the remaining FL Studio
  track commands.
- Alt temporarily bypasses snap while moving and resizing.
- One controlled `onClipsChange` transaction is emitted when a gesture ends.
- Canvas ruler seeking and Ctrl/Meta-drag loop creation.
- Cursor-anchored time zoom, per-track height zoom, native scrolling, keyboard
  tool shortcuts, and selection delete.

### Clip types

Pattern, audio, and automation clips share one host-neutral model. Optional
`preview` values render pattern density, audio waveform peaks, or automation
curves without creating child elements. A host can attach `sourceId`, color,
gain, mute, lock, and slip-offset metadata without changing the renderer.

## Workbench

```sh
pnpm --filter @tap-daw/playlist dev
```

The workbench runs on port `4192`. Switch between deterministic clip densities,
play the transport, inspect render telemetry, and exercise the editing tools.

## Validation

```sh
pnpm --filter @tap-daw/playlist typecheck
pnpm --filter @tap-daw/playlist check
pnpm --filter @tap-daw/playlist test
pnpm --filter @tap-daw/playlist build
```

## Reference and design direction

The feature inventory follows the [FL Studio Playlist manual](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/playlist.htm),
especially its Draw/Paint/Select/Delete/Mute/Slip/Slice tools, clip focus,
timeline selection, markers, track controls, and horizontal/vertical zoom.
Gridline's target is feature parity with a smaller DOM and a more predictable
interaction contract: viewport indexing, one-frame canvas composition, and
transactional host updates are part of the package design rather than later
optimizations.

See [TODO.md](./TODO.md) for the parity backlog.
