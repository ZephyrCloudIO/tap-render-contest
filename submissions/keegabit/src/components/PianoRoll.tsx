import {
  PianoRoll as CanvasPianoRoll,
  noteName as formatNoteName,
  type PianoRollChange,
  type PianoRollNote,
} from "@tap-daw/piano-roll";
import { type Clip, MAX_BARS, type MidiNote, STEPS_PER_BAR, type Track } from "../model";

export interface PianoRollGhostNote {
  id: string;
  pitch: number;
  step: number;
  lengthSteps: number;
  color: string;
}

export function noteName(pitch: number): string {
  return formatNoteName(pitch);
}

export interface PianoRollProps {
  track: Track;
  clip: Clip;
  playheadStep: number;
  selectedNoteId: string | null;
  selectedNoteIds?: readonly string[];
  onCreate: (note: PianoRollNote, options?: { preview?: boolean }) => void;
  onDelete: (noteId: string) => void;
  onResize: (noteId: string, lengthSteps: number) => void;
  onMove?: (noteId: string, pitch: number, step: number) => void;
  onMoveMany?: (noteIds: readonly string[], pitchDelta: number, stepDelta: number) => void;
  onUpdate?: (noteId: string, patch: Partial<MidiNote>) => void;
  /** Receives the complete result of one canvas gesture as one persistent edit. */
  onCommitNotes?: (notes: readonly PianoRollNote[], change: PianoRollChange) => void;
  onSelect: (noteId: string) => void;
  onSelectMany?: (noteIds: string[]) => void;
  onPreview: (pitch: number) => void;
  onAudition?: (pitch: number) => void;
  onAuditionEnd?: (pitch: number) => void;
  activePitches?: readonly number[];
  ghostNotes?: readonly PianoRollGhostNote[];
  pitchRange?: { lowest: number; highest: number };
  pitches?: readonly number[];
  pitchLabel?: (pitch: number) => string;
  loopEnabled: boolean;
  loopStartStep: number;
  loopEndStep: number;
  onSeekStep: (step: number) => void;
  onSetLoopSteps: (startStep: number, endStep: number) => void;
  onClearLoop: () => void;
}

interface ChangeCallbacks {
  onCreate: PianoRollProps["onCreate"];
  onDelete: PianoRollProps["onDelete"];
  onResize: PianoRollProps["onResize"];
  onMove?: PianoRollProps["onMove"];
  onMoveMany?: PianoRollProps["onMoveMany"];
  onUpdate?: PianoRollProps["onUpdate"];
}

const EDITABLE_NOTE_PROPERTIES = [
  "lengthSteps",
  "velocity",
  "durationMode",
  "transition",
  "muted",
  "pan",
  "release",
  "finePitch",
  "modX",
  "modY",
  "colorGroup",
  "groupId",
  "color",
] as const satisfies readonly (keyof MidiNote)[];

/**
 * Converts one atomic canvas edit into the legacy Gridline clip operations.
 * Keeping this seam explicit means existing project/drum behavior remains stable
 * while the renderer and interaction model come entirely from the new package.
 */
export function applyPianoRollChange(
  previousNotes: readonly MidiNote[],
  nextNotes: readonly PianoRollNote[],
  change: PianoRollChange,
  callbacks: ChangeCallbacks,
): void {
  const previousById = new Map(previousNotes.map((note) => [note.id, note]));
  const nextById = new Map(nextNotes.map((note) => [note.id, note]));

  if (change.reason === "create" || change.reason === "duplicate") {
    for (const id of change.affectedNoteIds) {
      const note = nextById.get(id);
      if (note && !previousById.has(id)) {
        if (change.reason === "duplicate") callbacks.onCreate(note, { preview: false });
        else callbacks.onCreate(note);
      }
    }
    return;
  }

  if (change.reason === "delete") {
    for (const id of change.affectedNoteIds) {
      if (previousById.has(id) && !nextById.has(id)) callbacks.onDelete(id);
    }
    return;
  }

  const changed = change.affectedNoteIds.flatMap((id) => {
    const previous = previousById.get(id);
    const next = nextById.get(id);
    return previous && next ? [{ previous, next }] : [];
  });

  if (change.reason === "move") {
    if (changed.length > 1 && callbacks.onMoveMany) {
      const first = changed[0];
      callbacks.onMoveMany(
        changed.map(({ previous }) => previous.id),
        first.next.pitch - first.previous.pitch,
        first.next.step - first.previous.step,
      );
      return;
    }
    for (const { previous, next } of changed) {
      callbacks.onMove?.(previous.id, next.pitch, next.step);
    }
    return;
  }

  if (change.reason === "resize") {
    for (const { previous, next } of changed) {
      callbacks.onResize(previous.id, next.lengthSteps);
    }
    return;
  }

  for (const { previous, next } of changed) {
    if (!callbacks.onUpdate) continue;
    const patch: Partial<MidiNote> = {};
    for (const property of EDITABLE_NOTE_PROPERTIES) {
      if (previous[property] !== next[property]) {
        Object.assign(patch, { [property]: next[property] });
      }
    }
    if (Object.keys(patch).length) callbacks.onUpdate(previous.id, patch);
  }
}

export function PianoRoll({
  track,
  clip,
  playheadStep,
  selectedNoteId,
  selectedNoteIds = [],
  onCreate,
  onDelete,
  onResize,
  onMove,
  onMoveMany,
  onUpdate,
  onCommitNotes,
  onSelect,
  onSelectMany,
  onPreview,
  onAudition,
  onAuditionEnd,
  activePitches = [],
  ghostNotes = [],
  pitchRange,
  pitches,
  pitchLabel,
  loopEnabled,
  loopStartStep,
  loopEndStep,
  onSeekStep,
  onSetLoopSteps,
  onClearLoop,
}: PianoRollProps): React.JSX.Element {
  const pitchValues = pitches?.length ? pitches : undefined;
  const minPitch = pitchRange?.lowest ?? (pitchValues ? Math.min(...pitchValues) : 0);
  const maxPitch = pitchRange?.highest ?? (pitchValues ? Math.max(...pitchValues) : 127);
  const effectiveSelection = selectedNoteIds.length
    ? selectedNoteIds
    : selectedNoteId
      ? [selectedNoteId]
      : [];
  const focusedNote = clip.notes.find((note) => effectiveSelection.includes(note.id));
  const initialFocusPitch = focusedNote?.pitch ?? clip.notes[0]?.pitch ?? 60;
  const localPlayheadStep = Math.max(0, playheadStep - clip.startBar * STEPS_PER_BAR);

  return (
    <div className="piano-roll-adapter piano-roll-canvas-adapter">
      <CanvasPianoRoll
        notes={clip.notes}
        totalSteps={(MAX_BARS - clip.startBar) * STEPS_PER_BAR}
        stepsPerBar={STEPS_PER_BAR}
        trailingEmptyBars={2}
        patternEndStep={clip.lengthBars * STEPS_PER_BAR}
        minPitch={minPitch}
        maxPitch={maxPitch}
        ghostNotes={ghostNotes}
        selectedNoteIds={effectiveSelection}
        onSelectedNoteIdsChange={(noteIds) => {
          const ids = [...noteIds];
          if (onSelectMany) onSelectMany(ids);
          else if (ids[0]) onSelect(ids[0]);
        }}
        activePitches={activePitches}
        playheadStep={localPlayheadStep}
        loop={{ enabled: loopEnabled, startStep: loopStartStep, endStep: loopEndStep }}
        onSeekStep={onSeekStep}
        onLoopChange={(loop) => {
          if (loop.enabled) onSetLoopSteps(loop.startStep, loop.endStep);
          else onClearLoop();
        }}
        onPreviewPitch={onAudition ?? onPreview}
        onPreviewPitchEnd={onAuditionEnd}
        pitchLabel={pitchLabel}
        trackColor={track.color}
        defaultNoteLength={2}
        defaultVelocity={0.72}
        initialFocusPitch={initialFocusPitch}
        onNotesChange={(notes, change) => {
          if (onCommitNotes) onCommitNotes(notes, change);
          else
            applyPianoRollChange(clip.notes, notes, change, {
              onCreate,
              onDelete,
              onResize,
              onMove,
              onMoveMany,
              onUpdate,
            });
          if (change.reason === "duplicate" && change.affectedNoteIds.length > 1) {
            if (onSelectMany) onSelectMany([...change.affectedNoteIds]);
            else if (change.affectedNoteIds[0]) onSelect(change.affectedNoteIds[0]);
          }
        }}
      />
    </div>
  );
}
