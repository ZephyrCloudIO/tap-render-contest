export interface StandardMidiNote {
  pitch: number;
  ticks: number;
  durationTicks: number;
  velocity: number;
}

export interface StandardMidiTrack {
  name: string;
  notes: StandardMidiNote[];
}

export interface StandardMidiFile {
  ppq: number;
  bpm?: number;
  tracks: StandardMidiTrack[];
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] * 0x1000000 +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint16(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function chunkName(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3],
  );
}

function readVariable(bytes: Uint8Array, cursor: { value: number }, end: number): number {
  let value = 0;
  for (let count = 0; count < 4; count += 1) {
    if (cursor.value >= end) throw new Error("Unexpected end of MIDI event.");
    const byte = bytes[cursor.value++];
    value = (value << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) return value;
  }
  throw new Error("Invalid MIDI variable-length value.");
}

function decodeText(bytes: Uint8Array, start: number, length: number): string {
  let text = "";
  for (let index = start; index < start + length; index += 1) {
    const byte = bytes[index];
    if (byte >= 32 && byte <= 126) text += String.fromCharCode(byte);
  }
  return text.trim();
}

export function parseStandardMidi(bytes: Uint8Array): StandardMidiFile {
  if (bytes.length < 14 || chunkName(bytes, 0) !== "MThd") {
    throw new Error("This is not a standard MIDI file.");
  }
  const headerLength = readUint32(bytes, 4);
  const trackCount = readUint16(bytes, 10);
  const division = readUint16(bytes, 12);
  if ((division & 0x8000) !== 0 || division === 0) {
    throw new Error("SMPTE-timed MIDI files are not supported.");
  }
  let offset = 8 + headerLength;
  let bpm: number | undefined;
  const tracks: StandardMidiTrack[] = [];

  for (let trackIndex = 0; trackIndex < trackCount; trackIndex += 1) {
    if (offset + 8 > bytes.length || chunkName(bytes, offset) !== "MTrk") {
      throw new Error("The MIDI track table is malformed.");
    }
    const length = readUint32(bytes, offset + 4);
    const end = offset + 8 + length;
    if (end > bytes.length) throw new Error("The MIDI track is truncated.");
    const cursor = { value: offset + 8 };
    let ticks = 0;
    let runningStatus = 0;
    let name = "";
    const notes: StandardMidiNote[] = [];
    const active = new Map<string, { ticks: number; velocity: number }[]>();

    while (cursor.value < end) {
      ticks += readVariable(bytes, cursor, end);
      let status = bytes[cursor.value++];
      if (status < 0x80) {
        if (!runningStatus) throw new Error("Invalid MIDI running status.");
        cursor.value -= 1;
        status = runningStatus;
      } else if (status < 0xf0) {
        runningStatus = status;
      }

      if (status === 0xff) {
        const type = bytes[cursor.value++];
        const metaLength = readVariable(bytes, cursor, end);
        if (cursor.value + metaLength > end) throw new Error("Truncated MIDI meta event.");
        if (type === 0x03) name = decodeText(bytes, cursor.value, metaLength);
        if (type === 0x51 && metaLength === 3 && bpm === undefined) {
          const micros =
            (bytes[cursor.value] << 16) | (bytes[cursor.value + 1] << 8) | bytes[cursor.value + 2];
          if (micros > 0) bpm = 60000000 / micros;
        }
        cursor.value += metaLength;
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        cursor.value += readVariable(bytes, cursor, end);
        continue;
      }

      const kind = status & 0xf0;
      const channel = status & 0x0f;
      const data1 = bytes[cursor.value++];
      const data2 = kind === 0xc0 || kind === 0xd0 ? 0 : bytes[cursor.value++];
      if (kind !== 0x80 && kind !== 0x90) continue;
      const key = `${channel}:${data1}`;
      const stack = active.get(key) ?? [];
      if (kind === 0x90 && data2 > 0) {
        stack.push({ ticks, velocity: data2 / 127 });
        active.set(key, stack);
      } else {
        const started = stack.shift();
        if (!started) continue;
        notes.push({
          pitch: data1,
          ticks: started.ticks,
          durationTicks: Math.max(1, ticks - started.ticks),
          velocity: started.velocity,
        });
      }
    }
    tracks.push({ name, notes: notes.sort((left, right) => left.ticks - right.ticks) });
    offset = end;
  }
  return { ppq: division, bpm, tracks };
}

function variableBytes(value: number): number[] {
  let remaining = Math.max(0, Math.round(value));
  let buffer = remaining & 0x7f;
  const result: number[] = [];
  remaining >>= 7;
  while (remaining > 0) {
    buffer <<= 8;
    buffer |= (remaining & 0x7f) | 0x80;
    remaining >>= 7;
  }
  for (;;) {
    result.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return result;
}

function ascii(value: string): number[] {
  return [...value.slice(0, 80)].map((character) => character.charCodeAt(0) & 0x7f);
}

function uint32(value: number): number[] {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

function midiChunk(name: string, data: number[]): number[] {
  return [...ascii(name), ...uint32(data.length), ...data];
}

export function writeStandardMidi(file: StandardMidiFile): Uint8Array {
  const ppq = Math.max(24, Math.min(32767, Math.round(file.ppq)));
  const tempo = Math.max(1, Math.round(60000000 / Math.max(1, file.bpm ?? 120)));
  const tempoTrack = [
    0,
    0xff,
    0x51,
    3,
    (tempo >>> 16) & 255,
    (tempo >>> 8) & 255,
    tempo & 255,
    0,
    0xff,
    0x2f,
    0,
  ];
  const chunks: number[] = [
    ...ascii("MThd"),
    ...uint32(6),
    0,
    1,
    0,
    file.tracks.length + 1,
    (ppq >>> 8) & 255,
    ppq & 255,
    ...midiChunk("MTrk", tempoTrack),
  ];

  for (const [trackIndex, track] of file.tracks.entries()) {
    const events: { tick: number; order: number; bytes: number[] }[] = [];
    const nameBytes = ascii(track.name);
    events.push({
      tick: 0,
      order: -2,
      bytes: [0xff, 0x03, ...variableBytes(nameBytes.length), ...nameBytes],
    });
    const channel = trackIndex === 0 ? 9 : (trackIndex - 1) % 15;
    for (const note of track.notes) {
      const pitch = Math.max(0, Math.min(127, Math.round(note.pitch)));
      const velocity = Math.max(1, Math.min(127, Math.round(note.velocity * 127)));
      events.push({ tick: note.ticks, order: 1, bytes: [0x90 | channel, pitch, velocity] });
      events.push({
        tick: note.ticks + Math.max(1, note.durationTicks),
        order: 0,
        bytes: [0x80 | channel, pitch, 0],
      });
    }
    events.sort((left, right) => left.tick - right.tick || left.order - right.order);
    let previous = 0;
    const data: number[] = [];
    for (const event of events) {
      data.push(...variableBytes(event.tick - previous), ...event.bytes);
      previous = event.tick;
    }
    data.push(0, 0xff, 0x2f, 0);
    chunks.push(...midiChunk("MTrk", data));
  }
  return Uint8Array.from(chunks);
}
