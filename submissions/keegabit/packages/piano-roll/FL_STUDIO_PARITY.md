# Piano Roll capability and engine ledger

This is the durable implementation ledger for reaching or exceeding FL Studio's
Piano Roll. It is based on Image-Line's current
[Piano Roll manual](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/pianoroll.htm)
and [Piano Roll menu reference](https://www.image-line.com/fl-studio-learning-content/fl-studio-online-manual/html/pianoroll_menu.htm).

Legend: **Done** is implemented and covered in this isolated package. **Next**
belongs to upcoming piano-roll milestones. **Host** requires Gridline project,
transport, channel, plugin, or audio-engine support.

## Foundation and current Gridline parity

- **Done** Constant-size Canvas 2D renderer; no per-cell or per-note DOM.
- **Done** Exact continuous note start/duration geometry, including triplets.
- **Done** Viewport note indexing, high-DPI paint, scroll, horizontal/vertical zoom.
- **Done** Draw with remembered default length/velocity inputs.
- **Done** Single and marquee selection, rigid multi-note move, right-edge resize.
- **Done** Right-drag and erase-tool continuous deletion.
- **Done** Snap divisions with Alt bypass, pattern-tail shading.
- **Done** Preview keyboard and drag-only note audition with pitch-lane retriggering
  and guaranteed release, plus active-pitch display and custom pitch labels.
- **Done** Ghost-note display, hover placement preview, bar ruler, seek, loop editing.
- **Done** Alt-right polyphonic chord scrubbing with exact preview playhead,
  finite/infinite boundaries, per-note glow, and differential voice transitions.
- **Done** Full-width/content-bounded PIP overview with pan, four-edge zoom,
  fit-all/restore, and tiny-viewport handle caps with retained hit targets.
- **Done** Dynamic two-bar score tail, custom Elastic Horizon scrollbar growth and
  retraction, and bidirectional note-drag edge scrolling.
- **Done** Subtle canvas note pitch labels and configurable active key/row feedback.
- **Done** Semitone/octave selection transpose, collective length resize, and a
  nearby non-modal single/batch note-property popup.
- **Done** Velocity/duration editor, slide/portamento flags, infinite trigger notes.
- **Done** Optional pan/mute/fine-pitch/release/modulation/color/group fields are
  backward-compatible with the existing `MidiNote` shape.
- **Next** Left-edge resize preference, drag-to-draw explicit length, last-touched
  note as the default, click-and-hold copy/glue/slide cycling.
- **Next** Clipboard commands, duplicate-to-right, nudge by snap/pixel, axis locks,
  selection stretch/compress handle, group/ungroup, invert selection.

## Editing tools and gestures

- **Next** Paint and monophonic paint; chord painting above/below existing notes.
- **Next** Drum paint mode with half-snap, mute toggle, and drum-note semantics.
- **Next** Dedicated mute tool and mute/unmute selection commands.
- **Next** Slice line tool, quick slice, chord split resizing, and glue.
- **Next** Select tool additions: time-range and pitch-range selection, add/remove,
  magic lasso, odd/muted/color/random selection, quick select presets.
- **Next** Zoom-to-selection, quick zoom presets, zoom-out toggle.
- **Next** Dedicated play/scrub toolbar tool (Alt-right chord scrubbing is done).
- **Next** Middle-drag two-axis pan, right-click/wheel tool cycling, context tool menu.
- **Next** Mouse-wheel velocity/property editing and fine adjustment modifier.
- **Next** Note color chooser, custom colors, color groups, group-aware editing.
- **Next** Slide and portamento entry modes with correct icons and behavior.
- **Next** Multi-touch gestures.

## Musical intelligence and score transforms

- **Next** Scale/key selection, scale-lane highlighting, detected-scale display.
- **Next** Snap edited notes and incoming notes to root/scale.
- **Next** Chord stamp library: melodic chords/scales, percussion, special stamps,
  automatic top-down/bottom-up chords, one-shot/repeating placement.
- **Next** Chord Progression Tool.
- **Next** Riff Machine pipeline: progression, chords, arpeggiation, mirror, levels,
  articulation, groove, range/key fit, preview/seed/accept.
- **Next** Quick legato and Articulate (staccato/portato/legato).
- **Next** Quick quantize, start-only quantize, groove-template quantizer with
  strength, sensitivity, start/duration/velocity controls.
- **Next** Quick chop and advanced Chopper.
- **Next** Arpeggiator with score patterns, direction/alternate, time multiply,
  range, sync mode, and gate.
- **Next** Strum, Flam, Claw Machine, Limit, Flip, Randomize.
- **Next** Scale Levels and LFO generation for event data.
- **Next** Scriptable score-processing API and repeat-last-script.

## Note/event data and lower editor

- **Next** Resizable lower event editor and target chooser.
- **Next** Per-note velocity, pan, release, filter cutoff/Mod X, resonance/Mod Y,
  fine pitch, and other plugin-defined properties.
- **Next** Lollipop/tail display for coincident notes; selection-disambiguated edits.
- **Next** Line drawing, interpolation, reset, scale/offset/invert, log/exponential
  mapping, and LFO tools.
- **Next** True continuous automation-event editing distinct from note properties.
- **Next** Note property dialog for complete numeric editing and color/MIDI channel.

## Context, channels, and arrangement

- **Host** Target-channel selector, used-channel indicators, wheel cycling, auto-locate,
  instrument UI opening, and switching channels through editable ghost notes.
- **Host** Same-pattern solid ghosts and overlapping-playlist open ghosts, with channel,
  track, pattern-clip filters and editable-ghost routing.
- **Host** Per-pattern and ranged time signatures, draggable signature markers,
  partial bars, and pattern-length markers.
- **Host** Time markers and marker types.
- **Host** Background waveform helper with alignment controls.
- **Host** Open/save/import score formats, MIDI import/export, drag/drop, clipboard,
  score merging, and pattern/playlist handoff.
- **Host** Live MIDI recording, input quantize, controller/channel-through mapping,
  and typing-keyboard scale snap.
- **Host** Color groups mapped to independent MIDI channels.
- **Host** External articulation/drum-map labels and keyboard mapping labels
  (built-in per-note pitch labels are done).

## Audio-engine blockers found during this milestone

These are integration blockers, not renderer limitations:

1. **Fractional onsets are not scheduled.** `AudioEngine` advances in integer
   16th-note steps and triggers only when `note.step === clipStep`. Fractional
   notes render and persist accurately but will never sound at their true onset.
   Replace this with a look-ahead event scheduler operating in musical ticks or
   seconds and schedule every onset inside the audio horizon.
2. **Transitions are metadata-only.** `slide` and `portamento` are stored and
   drawn but are not consumed by the built-in synth, sampler, Webler, or Siren
   scheduling paths. Define per-instrument pitch-ramp/legato capabilities and a
   deterministic fallback for plugins without native slide notes.
3. **Only pitch, velocity, duration, and infinite hold reach instruments.** The
   Webler contract exposes `noteOn(id, pitch, velocity, when)` / `noteOff`; Siren
   similarly lacks per-note pan, release, fine pitch, Mod X/Y, mute, and MIDI
   channel/expression input. Expand the voice-event contract.
4. **No sample-accurate automation/event stream.** The lower editor requires
   timestamped parameter events, interpolation curves, and plugin target metadata.
5. **Seek/start behavior needs crossing-note support.** Starting inside a long note,
   looping, or seeking must deterministically retrigger/release straddling notes
   according to a user setting and must never leak held voices.
6. **Musical time is fixed to 4/4 and a constant 16 steps/bar.** Visual time
   signatures, tempo changes, groove templates, tuplets, and partial bars need a
   shared tempo/meter map rather than editor-only decoration.
7. **No per-note channel/MPE model.** Color-group MIDI channels, polyphonic pitch,
   pressure, timbre, and plugin expression require note identity to survive the
   entire scheduler and instrument bridge.
8. **Muted notes need scheduler semantics.** The new optional `muted` flag is
   backwards-compatible, but the current engine does not skip it.
9. **Recording precision is insufficient.** Live MIDI capture needs high-resolution
   timestamps converted through the tempo map without rounding to sequencer cells.
10. **Deterministic offline validation is missing.** Add scheduler golden tests,
    rendered-audio snapshots, voice-leak tests, and timing-error measurements before
    calling the engine complete.

## Test policy for future additions

Every feature above must land with:

- Pure transformation tests for exact note/event output and boundary behavior.
- Pointer/gesture tests for the interaction state machine.
- Visual regression scenarios at multiple zoom levels and pixel ratios.
- Backward/forward serialization fixtures where the project model changes.
- 50,000-note performance coverage whenever renderer/index behavior changes.
- Audio scheduler or rendered-audio tests for every property that affects sound.
