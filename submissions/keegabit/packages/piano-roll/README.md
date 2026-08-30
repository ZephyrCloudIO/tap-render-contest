# `@tap-daw/piano-roll`

An isolated, backward-compatible, high-performance piano-roll editor for
Gridline. It is intentionally not integrated into the Studio application yet;
the package and its testbench are the proving ground for the eventual handoff.

The main grid, ruler, keyboard, notes, selections, labels, playheads, ghosts,
and interaction feedback are painted into one viewport-sized high-DPI Canvas
2D surface. The overview uses one additional canvas. There are no DOM cells,
keys, grid lines, or note elements, so DOM size is independent of score size,
timeline length, pitch range, and snap density.

## Run the isolated testbench

```sh
pnpm --filter @tap-daw/piano-roll dev
```

The testbench runs on port 4191. It provides deterministic 1, 32, 1,000,
10,000, and 50,000-note fixtures; fractional-timing sentinels; render p95,
visible-note, and draw-call telemetry; transport and loop controls; audition
voice state; transaction output; and a Visuals menu for every optional canvas
effect and the empty-tail length.

## Implemented feature inventory

### Rendering and MIDI accuracy

- Continuous floating-point note starts and durations with no integer coercion.
- Exact straight, triplet, quarter-step, third-step, and sixth-step snap values.
- Viewport-only scene construction backed by a pitch-bucketed interval index.
- Correct long-note and infinite-note intersection queries.
- Device-pixel-ratio-aware canvas rendering with viewport-relative geometry.
- Alternate pitch rows, black-key rows, beat/bar grid lines, ruler labels,
  keyboard labels, velocity strips, loop region, pattern tail, and playhead.
- Subtle pitch names inside notes, drawn once per sufficiently wide visible note
  and skipped below the legibility threshold.
- Per-note color, selection border, mute opacity, slide/portamento marker,
  infinite-note marker, preview glow, and active pitch-row feedback.
- Ghost notes from other sources without making them editable DOM instances.

### Note creation, selection, and editing

- Click empty space to create a note; keep holding to position it immediately.
- Click and drag notes to move them with exact group-relative geometry.
- Click selection and Shift-additive marquee selection.
- Move multiple selected notes together with score/pitch boundary clamping.
- Resize a note from its right edge; when multiple notes are selected, the same
  delta applies to all of them and stops shrinking when the shortest reaches
  the minimum duration.
- Right-drag or Erase mode for continuous deletion.
- Draw, Select, and Erase tools with configurable initial tool and snap.
- Alt temporarily bypasses snap during move and resize.
- Shift-Up/Down transposes the selection by one semitone.
- Ctrl-Up/Down (or Meta-Up/Down) transposes by one octave.
- Controlled note transactions: the host receives one `onNotesChange` commit
  when a pointer edit completes, while pointer-frequency previews remain local.

### Note properties and compatibility

- Double-click opens a non-modal popup next to the note rather than a dialog.
- Velocity, duration, pan, slide, portamento, infinite duration, and mute editing.
- Double-clicking a selected note targets the whole selection; Apply performs a
  batch property update and Cancel leaves the notes untouched.
- Backward compatibility with Gridline's existing step-based `MidiNote` shape.
- Optional metadata is preserved for `release`, `finePitch`, `modX`, `modY`,
  `colorGroup`, `groupId`, color, mute, pan, duration mode, and transition.

### Audition and visual feedback

- Piano-key pointer audition with pitch changes while dragging vertically.
- Note audition begins only after an actual note drag and is guaranteed to stop
  on release/cancel; crossing a row releases the previous voice first.
- Alt-right click/drag previews every unmuted note sounding at the exact hovered
  timeline position, including correct finite end boundaries and infinite notes.
- Chord scrubbing performs differential polyphonic note-on/note-off transitions
  rather than restarting pitches that remain active.
- A preview playhead follows chord scrubbing and only the intersected note IDs
  receive the preview glow.
- Pressed keyboard pitches, dragged-note pitches, and chord-preview pitches can
  highlight their keyboard keys and full rows immediately, even without a host
  `activePitches` round trip.
- Preview callbacks are exposed as `onPreviewPitch` / `onPreviewPitchEnd`; active
  pitches may also be supplied by the host for external playback feedback.

### Timeline, zoom, and navigation

- Shift-wheel cursor-anchored horizontal/time zoom.
- Alt-wheel cursor-anchored vertical/pitch zoom.
- Native vertical scrolling and horizontal trackpad/wheel scrolling.
- Ruler seeking plus Ctrl/Meta-drag loop creation and loop removal.
- Transparent picture-in-picture overview spanning the complete visible timeline
  domain and a note-bounded pitch domain with padding and a 24-pitch minimum.
- Drag the blue overview viewport with a four-arrow move cursor to pan.
- Four overview resize handles change horizontal or vertical zoom while anchoring
  the opposite edge. Visible handles never exceed 80% of a tiny viewport's
  corresponding width/height, while transparent 18 px hit targets remain usable.
- Double-click the overview viewport to fit the complete MIDI content; double-click
  again to restore the previous zoom and scroll position.
- The timeline ends two empty bars beyond the occupied score by default and grows
  to include notes placed later, up to the `totalSteps` project ceiling.
- **Elastic Horizon:** pulling the custom bottom scrollbar beyond the current end
  reveals workspace gradually; pulling back retracts unused space without crossing
  notes or the current view.
- Held note drags auto-scroll at either horizontal edge. At the final right edge,
  the same gesture grows Elastic Horizon. Left-edge scrolling is intentionally
  accelerated for fast travel back toward the score start.

## Interaction reference

| Input | Result |
| --- | --- |
| Click empty grid | Create a note |
| Hold and drag after creation | Position the new note |
| Drag note | Move selected note group; audition after drag threshold |
| Drag selected note's right edge | Resize every selected note by the same delta |
| Shift-drag empty grid | Additive marquee selection |
| Right-drag | Continuous erase |
| Double-click note | Open nearby single/batch property popup |
| Shift-Up / Shift-Down | Transpose selection by a semitone |
| Ctrl/Meta-Up / Ctrl/Meta-Down | Transpose selection by an octave |
| Alt during move/resize | Bypass snap |
| Alt-right click/drag | Polyphonic chord preview at the cursor time |
| Click/drag piano key | Audition keyboard pitches |
| Click ruler | Seek |
| Ctrl/Meta-drag ruler | Create/edit loop; click inside loop to disable it |
| Shift-wheel | Time zoom around cursor |
| Alt-wheel | Pitch zoom around cursor |
| Drag overview box | Pan time and pitch view |
| Drag overview edge handle | Zoom one axis |
| Double-click overview box | Fit all / restore previous view |
| Pull scrollbar beyond right edge | Grow Elastic Horizon |

## Configuration

`PianoRoll` is a controlled React component. Important configuration points are:

| Prop | Default | Purpose |
| --- | --- | --- |
| `notes` | required | Continuous step-based MIDI note data |
| `totalSteps` | required | Hard project/timeline ceiling |
| `stepsPerBar` / `beatsPerBar` | `16` / `4` | Grid and ruler meter inputs |
| `verticalGridMode` | `limited` | Cap visible divisions or draw every bar with thin lines |
| `maxVerticalGridLines` | `16` | Maximum visible divisions in `limited` mode |
| `emphasizedBarInterval` | `4` | Thicker bar interval in `all-bars` mode |
| `trailingEmptyBars` | `2` | Empty bars retained after occupied content |
| `minPitch` / `maxPitch` | `0` / `127` | Legal MIDI pitch range |
| `patternEndStep` | unset | Start of shaded pattern tail |
| `ghostNotes` | empty | Read-only contextual notes |
| `selectedNoteIds` | internal | Controlled selection |
| `activePitches` | empty | Host-driven key/row activity |
| `playheadStep` / `loop` | unset | Transport and loop visualization |
| `defaultNoteLength` / `defaultVelocity` | `1` / `0.8` | Initial values before placed-note values are remembered |
| `initialSnapStep` / `initialTool` | `1` / `draw` | Initial editing state |
| `initialFocusPitch` | `60` | Initial vertical focus |
| `pitchLabel` | scientific pitch name | Custom note/key naming |
| `trackColor` | orange | Default note and minimap color |
| `showToolbar` / `showMinimap` | `true` / `true` | Optional editor chrome |
| `theme` | Gridline dark theme | Partial canvas/theme color override |
| `visualOptions` | all enabled | Partial visual-feature override |
| `idFactory` | `crypto.randomUUID` | Deterministic/testable note IDs |
| `onRenderStats` | unset | Frame time, visible notes, and draw calls |

`visualOptions` supports independent switches for:

- `notePitchLabels`
- `activeRowHighlights`
- `activeKeyHighlights`
- `previewPlayhead`
- `previewNoteGlow`

The theme exposes colors for every layer, including `noteLabel`, `activeRow`,
`previewGlow`, `playhead`, keyboard, grid, loop, ghost, selection, and tail colors.

## Performance contract

- No DOM node per note, cell, grid line, key, or ruler division.
- Main rendering cost is proportional to visible rows, grid lines, and notes.
- Note labels add one canvas `fillText` only for visible notes at least 24 px wide.
- Editing hit tests and chord preview use the interval index rather than scanning
  the complete score on pointer movement.
- Canvas backing stores resize only with their viewports, never with score length.
- The deterministic 50,000-note fixture remains interactive; the current testbench
  measured about 4.2 ms render p95 with 2,159 visible labeled notes on the development
  machine (performance varies by device and browser).
- Static-render tests assert identical piano-roll DOM structure for one and 50,000 notes.

## Validation and future parity

```sh
pnpm --filter @tap-daw/piano-roll typecheck
pnpm --filter @tap-daw/piano-roll check
pnpm --filter @tap-daw/piano-roll test
pnpm --filter @tap-daw/piano-roll build
```

See [FL_STUDIO_PARITY.md](./FL_STUDIO_PARITY.md) for the remaining FL Studio
capability backlog and the audio-engine work required before Gridline integration.
