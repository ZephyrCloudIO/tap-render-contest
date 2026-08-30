import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PianoRoll } from "../PianoRoll";
import type {
  PianoRollChange,
  PianoRollGhostNote,
  PianoRollLoop,
  PianoRollNote,
  PianoRollRenderStats,
} from "../types";
import { DEFAULT_PIANO_ROLL_VISUAL_OPTIONS, type PianoRollVisualOptions } from "../types";

const TOTAL_STEPS = 1024;
const STRESS_CONTENT_STEPS = 256;
const STRESS_LEVELS = [1, 32, 1_000, 10_000, 50_000] as const;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function generateStressNotes(count: number, seed = 0x51a7): PianoRollNote[] {
  if (count === 1) {
    return [
      {
        id: "single-note-context",
        step: 48,
        pitch: 60,
        lengthSteps: 4,
        velocity: 0.8,
      },
    ];
  }
  const random = mulberry32(seed);
  const notes: PianoRollNote[] = [];
  for (let index = 0; index < count; index += 1) {
    const step = random() * (STRESS_CONTENT_STEPS - 8);
    const lengthSteps = 0.125 + random() * 7.875;
    notes.push({
      id: `stress-${seed}-${index}`,
      step: Number(step.toFixed(6)),
      pitch: 24 + Math.floor(random() * 85),
      lengthSteps: Number(lengthSteps.toFixed(6)),
      velocity: Number((0.15 + random() * 0.85).toFixed(4)),
      ...(index % 211 === 0 ? { transition: "slide" as const } : {}),
      ...(index % 307 === 0 ? { muted: true } : {}),
      ...(index % 401 === 0 ? { durationMode: "infinite" as const } : {}),
    });
  }
  // Fixed sentinels make fractional accuracy easy to inspect and assert.
  if (notes.length >= 3) {
    notes[0] = {
      id: "fractional-one-third",
      step: 16 / 3,
      pitch: 60,
      lengthSteps: 7 / 3,
      velocity: 0.731,
      color: "#58c7bd",
    };
    notes[1] = {
      id: "fractional-quarter",
      step: 8.25,
      pitch: 64,
      lengthSteps: 3.75,
      velocity: 0.54,
      transition: "slide",
    };
    notes[2] = {
      id: "legacy-shape",
      step: 16,
      pitch: 67,
      lengthSteps: 4,
      velocity: 0.82,
    };
  }
  return notes;
}

function makeGhostNotes(): PianoRollGhostNote[] {
  return [
    { id: "ghost-c", sourceId: "Chords", step: 0, pitch: 48, lengthSteps: 16, color: "#6d83d6" },
    { id: "ghost-g", sourceId: "Chords", step: 16, pitch: 55, lengthSteps: 16, color: "#6d83d6" },
    { id: "ghost-a", sourceId: "Lead", step: 32, pitch: 57, lengthSteps: 8, color: "#ba6dd6" },
  ];
}

interface AudioPreview {
  context: AudioContext;
  voices: Map<number, { oscillator: OscillatorNode; gain: GainNode }>;
}

export function PianoRollTestbench(): React.JSX.Element {
  const [stressCount, setStressCount] = useState<(typeof STRESS_LEVELS)[number]>(1_000);
  const [notes, setNotes] = useState<PianoRollNote[]>(() => generateStressNotes(1_000));
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [ghostsVisible, setGhostsVisible] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [loop, setLoop] = useState<PianoRollLoop>({ enabled: true, startStep: 0, endStep: 64 });
  const [lastChange, setLastChange] = useState("Ready");
  const [activePitches, setActivePitches] = useState<readonly number[]>([]);
  const [lastAudition, setLastAudition] = useState("None");
  const [trailingEmptyBars, setTrailingEmptyBars] = useState(2);
  const [visualOptions, setVisualOptions] = useState<PianoRollVisualOptions>(
    DEFAULT_PIANO_ROLL_VISUAL_OPTIONS,
  );
  const [stats, setStats] = useState<PianoRollRenderStats>({
    frameMs: 0,
    visibleNotes: 0,
    totalNotes: notes.length,
    drawCalls: 0,
  });
  const frameSamples = useRef<number[]>([]);
  const audio = useRef<AudioPreview | null>(null);

  const toggleVisualOption = (option: keyof PianoRollVisualOptions) => {
    setVisualOptions((current) => ({ ...current, [option]: !current[option] }));
  };

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let previous = performance.now();
    const animate = (now: number) => {
      const deltaSeconds = (now - previous) / 1000;
      previous = now;
      setPlayhead((current) => {
        const next = current + deltaSeconds * 8;
        if (loop.enabled && next >= loop.endStep) return loop.startStep;
        return next >= TOTAL_STEPS ? 0 : next;
      });
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [loop, playing]);

  useEffect(
    () => () => {
      if (!audio.current) return;
      for (const { oscillator } of audio.current.voices.values()) oscillator.stop();
      void audio.current.context.close();
    },
    [],
  );

  const loadScenario = (count: (typeof STRESS_LEVELS)[number]) => {
    setStressCount(count);
    setNotes(generateStressNotes(count));
    setSelectedIds([]);
    frameSamples.current = [];
    setLastChange(`Loaded deterministic ${count.toLocaleString()}-note score`);
  };

  const handleNotesChange = (next: readonly PianoRollNote[], change: PianoRollChange) => {
    setNotes([...next]);
    setLastChange(
      `${change.reason}: ${change.affectedNoteIds.length.toLocaleString()} note${change.affectedNoteIds.length === 1 ? "" : "s"}`,
    );
  };

  const handleStats = useCallback((next: PianoRollRenderStats) => {
    const samples = frameSamples.current;
    samples.push(next.frameMs);
    if (samples.length > 120) samples.shift();
    const ordered = [...samples].sort((left, right) => left - right);
    const p95 = ordered[Math.floor((ordered.length - 1) * 0.95)] ?? next.frameMs;
    setStats({ ...next, frameMs: p95 });
  }, []);

  const previewPitch = useCallback((pitch: number) => {
    setActivePitches((current) => (current.includes(pitch) ? current : [...current, pitch]));
    setLastAudition(`start MIDI ${pitch}`);
    const instance =
      audio.current ??
      (() => {
        const context = new AudioContext({ latencyHint: "interactive" });
        const created = { context, voices: new Map() };
        audio.current = created;
        return created;
      })();
    void instance.context.resume();
    const existing = instance.voices.get(pitch);
    if (existing) return;
    const oscillator = instance.context.createOscillator();
    const gain = instance.context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
    gain.gain.setValueAtTime(0.0001, instance.context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, instance.context.currentTime + 0.012);
    oscillator.connect(gain).connect(instance.context.destination);
    oscillator.start();
    instance.voices.set(pitch, { oscillator, gain });
  }, []);

  const endPreviewPitch = useCallback((pitch: number) => {
    setActivePitches((current) => current.filter((candidate) => candidate !== pitch));
    setLastAudition(`stop MIDI ${pitch}`);
    const instance = audio.current;
    const voice = instance?.voices.get(pitch);
    if (!instance || !voice) return;
    voice.gain.gain.cancelScheduledValues(instance.context.currentTime);
    voice.gain.gain.setTargetAtTime(0.0001, instance.context.currentTime, 0.018);
    voice.oscillator.stop(instance.context.currentTime + 0.12);
    instance.voices.delete(pitch);
  }, []);

  const sentinels = useMemo(
    () => notes.filter((note) => note.id.startsWith("fractional") || note.id === "legacy-shape"),
    [notes],
  );
  const ghostNotes = useMemo(makeGhostNotes, []);

  return (
    <main className="piano-testbench">
      <header className="piano-testbench__header">
        <div>
          <span className="piano-testbench__eyebrow">GRIDLINE LABS / ISOLATED PACKAGE</span>
          <h1>High-performance Piano Roll</h1>
          <p>
            Viewport canvas rendering, exact fractional MIDI geometry, and deterministic stress
            fixtures.
          </p>
        </div>
        <button
          type="button"
          className={playing ? "is-active" : ""}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? "Pause" : "Play"}
        </button>
      </header>
      <section className="piano-testbench__controls">
        <div>
          <strong>Score density</strong>
          <div className="piano-testbench__scenario-buttons">
            {STRESS_LEVELS.map((count) => (
              <button
                type="button"
                key={count}
                className={stressCount === count ? "is-active" : ""}
                onClick={() => loadScenario(count)}
              >
                {count.toLocaleString()}
              </button>
            ))}
          </div>
        </div>
        <label>
          <input
            type="checkbox"
            checked={ghostsVisible}
            onChange={(event) => setGhostsVisible(event.target.checked)}
          />
          Ghost channels
        </label>
        <button
          type="button"
          onClick={() => setLoop((current) => ({ ...current, enabled: !current.enabled }))}
        >
          Loop {loop.enabled ? "on" : "off"}
        </button>
        <details className="piano-testbench__visual-options">
          <summary>Visuals</summary>
          <div>
            {(
              [
                ["notePitchLabels", "Note labels"],
                ["activeRowHighlights", "Active rows"],
                ["activeKeyHighlights", "Active keys"],
                ["previewPlayhead", "Preview playhead"],
                ["previewNoteGlow", "Preview glow"],
              ] as const
            ).map(([option, label]) => (
              <label key={option}>
                <input
                  type="checkbox"
                  checked={visualOptions[option]}
                  onChange={() => toggleVisualOption(option)}
                />
                {label}
              </label>
            ))}
            <label>
              Empty tail
              <select
                value={trailingEmptyBars}
                onChange={(event) => setTrailingEmptyBars(Number(event.target.value))}
              >
                {[0, 1, 2, 4, 8].map((bars) => (
                  <option key={bars} value={bars}>
                    {bars} bars
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>
        <div className="piano-testbench__stats">
          <span>
            <b>{stats.frameMs.toFixed(2)} ms</b> render p95
          </span>
          <span>
            <b>{stats.visibleNotes.toLocaleString()}</b> visible
          </span>
          <span>
            <b>{stats.drawCalls.toLocaleString()}</b> draw calls
          </span>
        </div>
      </section>
      <section className="piano-testbench__workspace">
        <div className="piano-testbench__editor">
          <PianoRoll
            notes={notes}
            onNotesChange={handleNotesChange}
            totalSteps={TOTAL_STEPS}
            stepsPerBar={16}
            beatsPerBar={4}
            trailingEmptyBars={trailingEmptyBars}
            patternEndStep={256}
            minPitch={0}
            maxPitch={127}
            ghostNotes={ghostsVisible ? ghostNotes : undefined}
            selectedNoteIds={selectedIds}
            onSelectedNoteIdsChange={setSelectedIds}
            activePitches={activePitches}
            playheadStep={playhead}
            loop={loop}
            onSeekStep={setPlayhead}
            onLoopChange={setLoop}
            onPreviewPitch={previewPitch}
            onPreviewPitchEnd={endPreviewPitch}
            trackColor="#dc8145"
            initialFocusPitch={60}
            visualOptions={visualOptions}
            onRenderStats={handleStats}
          />
        </div>
        <aside className="piano-testbench__inspector">
          <section>
            <span>LAST TRANSACTION</span>
            <strong>{lastChange}</strong>
          </section>
          <section>
            <span>SELECTION</span>
            <strong>{selectedIds.length.toLocaleString()} notes</strong>
          </section>
          <section>
            <span>DRAG AUDITION</span>
            <strong>{activePitches.length} active voices</strong>
            <code>{lastAudition}</code>
          </section>
          <section>
            <span>ACCURACY SENTINELS</span>
            {sentinels.map((note) => (
              <code key={note.id}>
                {note.id}
                <br />
                step {note.step} · length {note.lengthSteps}
                <br />
                velocity {note.velocity}
              </code>
            ))}
          </section>
          <section className="piano-testbench__instructions">
            <span>GESTURES</span>
            <p>
              Draw on empty space. Drag notes to move. Drag a selected note’s right edge to resize
              the selection.
            </p>
            <p>
              Shift-drag or Select mode for a marquee. Right-drag or Erase mode to delete
              continuously.
            </p>
            <p>Double-click a note for properties. Ctrl-drag the ruler to set a loop.</p>
            <p>
              Alt-right-drag shows a playhead and glows every MIDI note sounding under the cursor.
            </p>
            <p>Shift-Up/Down transposes a semitone. Ctrl-Up/Down transposes an octave.</p>
            <p>
              Elastic Horizon: pull the bottom scrollbar past the end to grow workspace; drag back
              to retract unused space. Held note drags scroll at either edge and grow the rightmost
              horizon automatically.
            </p>
          </section>
        </aside>
      </section>
    </main>
  );
}
