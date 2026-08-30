export type MidiInputStatus = "unsupported" | "disabled" | "requesting" | "enabled" | "error";

export interface MidiInputSnapshot {
  status: MidiInputStatus;
  inputNames: readonly string[];
  error?: string;
}

export interface MidiMessageLike {
  data: ArrayLike<number>;
}

export interface MidiInputLike {
  id: string;
  manufacturer?: string | null;
  name?: string | null;
  state?: "connected" | "disconnected";
  onmidimessage: ((event: MidiMessageLike) => void) | null;
}

export interface MidiAccessLike {
  inputs: ReadonlyMap<string, MidiInputLike>;
  onstatechange: (() => void) | null;
}

export type RequestMidiAccess = () => Promise<MidiAccessLike>;

export interface MidiInputCallbacks {
  onActivePitchesChange?: (pitches: readonly number[]) => void;
  onNoteOff: (pitch: number) => void;
  onNoteOn: (pitch: number, velocity: number) => void;
  onSnapshot: (snapshot: MidiInputSnapshot) => void;
}

interface ActiveMidiNote {
  channel: number;
  inputId: string;
  pitch: number;
  sustained: boolean;
}

const MIDI_NOTE_OFF = 0x80;
const MIDI_NOTE_ON = 0x90;
const MIDI_CONTROL_CHANGE = 0xb0;
const MIDI_SUSTAIN_PEDAL = 64;
const MIDI_ALL_SOUND_OFF = 120;
const MIDI_ALL_NOTES_OFF = 123;
const MIDI_SUSTAIN_THRESHOLD = 64;
const MIDI_KEY_SEPARATOR = "\u0000";

function inputLabel(input: MidiInputLike): string {
  const name = input.name?.trim();
  const manufacturer = input.manufacturer?.trim();
  if (manufacturer && name && !name.toLowerCase().includes(manufacturer.toLowerCase())) {
    return `${manufacturer} ${name}`;
  }
  return name || manufacturer || "MIDI input";
}

function noteKey(inputId: string, channel: number, pitch: number): string {
  return `${inputId}${MIDI_KEY_SEPARATOR}${channel}${MIDI_KEY_SEPARATOR}${pitch}`;
}

function channelKey(inputId: string, channel: number): string {
  return `${inputId}${MIDI_KEY_SEPARATOR}${channel}`;
}

export class MidiInputController {
  private access: MidiAccessLike | null = null;
  private readonly activeNotes = new Map<string, ActiveMidiNote>();
  private readonly boundInputs = new Map<string, MidiInputLike>();
  private callbacks: MidiInputCallbacks;
  private generation = 0;
  private readonly requestAccess: RequestMidiAccess | null;
  private readonly sustainedChannels = new Set<string>();
  private snapshot: MidiInputSnapshot;

  constructor(requestAccess: RequestMidiAccess | null, callbacks: MidiInputCallbacks) {
    this.requestAccess = requestAccess;
    this.callbacks = callbacks;
    this.snapshot = {
      status: requestAccess ? "disabled" : "unsupported",
      inputNames: [],
    };
    callbacks.onSnapshot(this.snapshot);
  }

  setCallbacks(callbacks: MidiInputCallbacks): void {
    this.callbacks = callbacks;
  }

  getSnapshot(): MidiInputSnapshot {
    return this.snapshot;
  }

  async enable(): Promise<void> {
    if (!this.requestAccess || this.snapshot.status === "requesting") return;
    const generation = ++this.generation;
    this.publish({ status: "requesting", inputNames: [] });
    try {
      const access = await this.requestAccess();
      if (generation !== this.generation) return;
      this.access = access;
      access.onstatechange = () => this.syncInputs();
      this.syncInputs();
    } catch (error) {
      if (generation !== this.generation) return;
      this.publish({
        status: "error",
        inputNames: [],
        error: error instanceof Error ? error.message : "MIDI access was not granted.",
      });
    }
  }

  disable(): void {
    this.generation += 1;
    if (this.access) this.access.onstatechange = null;
    for (const input of this.boundInputs.values()) input.onmidimessage = null;
    this.boundInputs.clear();
    this.access = null;
    this.releaseMatching(() => true);
    this.sustainedChannels.clear();
    this.publish({
      status: this.requestAccess ? "disabled" : "unsupported",
      inputNames: [],
    });
  }

  releaseAll(): void {
    this.releaseMatching(() => true);
    this.sustainedChannels.clear();
  }

  private syncInputs(): void {
    if (!this.access) return;
    const connected = new Map(
      [...this.access.inputs.entries()].filter(([, input]) => input.state !== "disconnected"),
    );
    for (const [id, input] of this.boundInputs) {
      if (connected.get(id) === input) continue;
      input.onmidimessage = null;
      this.boundInputs.delete(id);
      this.releaseMatching((note) => note.inputId === id);
      for (const key of this.sustainedChannels) {
        if (key.startsWith(`${id}${MIDI_KEY_SEPARATOR}`)) this.sustainedChannels.delete(key);
      }
    }
    for (const [id, input] of connected) {
      if (this.boundInputs.get(id) === input) continue;
      const previous = this.boundInputs.get(id);
      if (previous) previous.onmidimessage = null;
      input.onmidimessage = (event) => this.handleMessage(id, event.data);
      this.boundInputs.set(id, input);
    }
    this.publish({
      status: "enabled",
      inputNames: [...connected.values()].map(inputLabel),
    });
  }

  private handleMessage(inputId: string, data: ArrayLike<number>): void {
    if (data.length < 2) return;
    const status = Number(data[0]);
    const command = status & 0xf0;
    const channel = status & 0x0f;
    const data1 = Number(data[1]) & 0x7f;
    const data2 = Number(data[2] ?? 0) & 0x7f;
    if (command === MIDI_NOTE_ON && data2 > 0) {
      this.press(inputId, channel, data1, data2 / 127);
      return;
    }
    if (command === MIDI_NOTE_OFF || (command === MIDI_NOTE_ON && data2 === 0)) {
      this.release(inputId, channel, data1);
      return;
    }
    if (command !== MIDI_CONTROL_CHANGE) return;
    if (data1 === MIDI_SUSTAIN_PEDAL) {
      this.setSustain(inputId, channel, data2 >= MIDI_SUSTAIN_THRESHOLD);
    } else if (data1 === MIDI_ALL_SOUND_OFF || data1 === MIDI_ALL_NOTES_OFF) {
      this.releaseMatching((note) => note.inputId === inputId && note.channel === channel);
      this.sustainedChannels.delete(channelKey(inputId, channel));
    }
  }

  private press(inputId: string, channel: number, pitch: number, velocity: number): void {
    const key = noteKey(inputId, channel, pitch);
    if (this.activeNotes.has(key)) this.releaseNote(key);
    const wasInactive = !this.hasPitch(pitch);
    this.activeNotes.set(key, { channel, inputId, pitch, sustained: false });
    if (wasInactive) this.callbacks.onNoteOn(pitch, velocity);
    this.publishActivePitches();
  }

  private release(inputId: string, channel: number, pitch: number): void {
    const key = noteKey(inputId, channel, pitch);
    const note = this.activeNotes.get(key);
    if (!note) return;
    if (this.sustainedChannels.has(channelKey(inputId, channel))) {
      note.sustained = true;
      return;
    }
    this.releaseNote(key);
    this.publishActivePitches();
  }

  private setSustain(inputId: string, channel: number, enabled: boolean): void {
    const key = channelKey(inputId, channel);
    if (enabled) {
      this.sustainedChannels.add(key);
      return;
    }
    this.sustainedChannels.delete(key);
    this.releaseMatching(
      (note) => note.inputId === inputId && note.channel === channel && note.sustained,
    );
  }

  private releaseMatching(predicate: (note: ActiveMidiNote) => boolean): void {
    let changed = false;
    for (const [key, note] of [...this.activeNotes]) {
      if (!predicate(note)) continue;
      this.releaseNote(key);
      changed = true;
    }
    if (changed) this.publishActivePitches();
  }

  private releaseNote(key: string): void {
    const note = this.activeNotes.get(key);
    if (!note) return;
    this.activeNotes.delete(key);
    if (!this.hasPitch(note.pitch)) this.callbacks.onNoteOff(note.pitch);
  }

  private hasPitch(pitch: number): boolean {
    for (const note of this.activeNotes.values()) {
      if (note.pitch === pitch) return true;
    }
    return false;
  }

  private publishActivePitches(): void {
    this.callbacks.onActivePitchesChange?.(
      [...new Set([...this.activeNotes.values()].map((note) => note.pitch))].sort(
        (left, right) => left - right,
      ),
    );
  }

  private publish(snapshot: MidiInputSnapshot): void {
    this.snapshot = snapshot;
    this.callbacks.onSnapshot(snapshot);
  }
}
