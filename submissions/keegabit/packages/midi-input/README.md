# @tap-daw/midi-input

Reusable Web MIDI input lifecycle and message handling for Gridline.

The package owns controller discovery, note-on/note-off parsing, velocity normalization, sustain,
multi-device pitch ownership, disconnect cleanup, and all-notes-off handling. It does not depend on
React, the Studio project model, or an audio engine. Hosts inject MIDI access and callbacks, then map
the resulting note events to their own instruments.

```ts
import { MidiInputController } from "@tap-daw/midi-input";

const controller = new MidiInputController(requestAccess, {
  onNoteOn: (pitch, velocity) => instrument.noteOn(pitch, velocity),
  onNoteOff: (pitch) => instrument.noteOff(pitch),
  onSnapshot: (snapshot) => renderMidiStatus(snapshot),
});

await controller.enable();
```

Call `releaseAll()` when the host loses focus or changes performance destinations, and `disable()`
when MIDI input is turned off. System-exclusive messages are intentionally outside this package's
scope.
