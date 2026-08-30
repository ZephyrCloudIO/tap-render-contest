import { type DawProject, type MidiNote, projectEndStep, STEPS_PER_BAR, type Track } from "./model";

export const ARRANGEMENT_EVENT_KIND = {
  note: 0,
  drum: 1,
  audio: 2,
  releaseScope: 3,
} as const;

export type ArrangementEventKind =
  (typeof ARRANGEMENT_EVENT_KIND)[keyof typeof ARRANGEMENT_EVENT_KIND];

export interface ArrangementTrackSource {
  clips: Track["clips"];
  id: string;
  kind: Track["kind"];
  muted: boolean;
  solo: boolean;
}

export interface ArrangementCompilationInput {
  readonly endStep: number;
  readonly patterns: DawProject["patterns"];
  readonly playlistAudioItems: DawProject["playlistAudioItems"];
  readonly playlistItems: DawProject["playlistItems"];
  readonly playlistTracks: DawProject["playlistTracks"];
  readonly tracks: readonly ArrangementTrackSource[];
}

export interface CompiledArrangementEvents {
  readonly audioEventIndices: Uint32Array<ArrayBuffer>;
  readonly endStep: number;
  readonly eventEndSteps: Float64Array<ArrayBuffer>;
  readonly eventKinds: Uint8Array<ArrayBuffer>;
  readonly eventSteps: Float64Array<ArrayBuffer>;
  readonly notes: readonly MidiNote[];
  readonly payloadIndices: Uint32Array<ArrayBuffer>;
  readonly scopeIndices: Uint32Array<ArrayBuffer>;
  readonly scopes: readonly string[];
  readonly stepOffsets: Uint32Array<ArrayBuffer>;
  readonly trackIndices: Uint32Array<ArrayBuffer>;
  readonly trackPreparationEventIndices: Uint32Array<ArrayBuffer>;
  readonly trackPreparationMaxEndSteps: Float64Array<ArrayBuffer>;
  readonly trackPreparationOffsets: Uint32Array<ArrayBuffer>;
  readonly source: {
    readonly patterns: DawProject["patterns"];
    readonly playlistAudioItems: DawProject["playlistAudioItems"];
    readonly playlistItems: DawProject["playlistItems"];
    readonly playlistTracks: DawProject["playlistTracks"];
    readonly tracks: readonly ArrangementTrackSource[];
  };
}

export type CompiledArrangementEventData = Omit<CompiledArrangementEvents, "source">;

type EventVisitor = (
  absoluteStep: number,
  kind: ArrangementEventKind,
  trackIndex: number,
  payload: number | MidiNote,
  scope: string | undefined,
) => void;

function visitArrangementEvents(project: ArrangementCompilationInput, visit: EventVisitor): void {
  const endStep = project.endStep;
  const hasSolo = project.tracks.some((track) => track.solo);
  const canPlay = (track: ArrangementTrackSource) => !track.muted && (!hasSolo || track.solo);
  const emit: EventVisitor = (step, kind, trackIndex, payload, scope) => {
    if (Number.isFinite(step) && step >= 0 && step < endStep) {
      visit(step, kind, trackIndex, payload, scope);
    }
  };

  if (project.playlistItems.length > 0 || project.playlistAudioItems.length > 0) {
    const playlistTracks = project.playlistTracks ?? [];
    const playlistSoloActive = playlistTracks.some((track) => track.solo);
    const laneCanPlay = (lane: number) => {
      const playlistTrack = playlistTracks[lane];
      return !playlistTrack?.muted && (!playlistSoloActive || Boolean(playlistTrack?.solo));
    };
    for (const [audioIndex, item] of project.playlistAudioItems.entries()) {
      if (item.muted || !laneCanPlay(item.lane)) continue;
      emit(item.startBar * STEPS_PER_BAR, ARRANGEMENT_EVENT_KIND.audio, 0, audioIndex, undefined);
    }

    const patterns = new Map(project.patterns.map((pattern) => [pattern.id, pattern]));
    const clipsByTrack = project.tracks.map(
      (track) => new Map(track.clips.map((clip) => [clip.id, clip])),
    );
    for (const item of project.playlistItems) {
      if (item.muted || !laneCanPlay(item.lane)) continue;
      const pattern = patterns.get(item.patternId);
      if (!pattern) continue;
      const startStep = item.startBar * STEPS_PER_BAR;
      const lengthSteps = item.lengthBars * STEPS_PER_BAR;
      const offsetSteps = (item.offsetBars ?? 0) * STEPS_PER_BAR;
      for (const [trackIndex, track] of project.tracks.entries()) {
        if (!canPlay(track)) continue;
        const clipId = pattern.clipIds[track.id];
        const clip = clipsByTrack[trackIndex].get(clipId);
        if (!clip) continue;
        if (track.kind === "drum") {
          for (const [lane, steps] of clip.drumSteps.entries()) {
            for (const [clipStep, enabled] of steps.entries()) {
              if (!enabled) continue;
              const firstRelativeStep =
                (((clipStep - offsetSteps) % STEPS_PER_BAR) + STEPS_PER_BAR) % STEPS_PER_BAR;
              for (
                let relativeStep = firstRelativeStep;
                relativeStep < lengthSteps;
                relativeStep += STEPS_PER_BAR
              ) {
                emit(
                  startStep + relativeStep,
                  ARRANGEMENT_EVENT_KIND.drum,
                  trackIndex,
                  lane,
                  undefined,
                );
              }
            }
          }
          continue;
        }

        const scope = `${item.id}:${track.id}:${clip.id}`;
        for (const note of clip.notes) {
          const relativeStep = note.step - offsetSteps;
          if (relativeStep < 0 || relativeStep >= lengthSteps) continue;
          emit(startStep + relativeStep, ARRANGEMENT_EVENT_KIND.note, trackIndex, note, scope);
        }
        emit(
          startStep + lengthSteps - 1,
          ARRANGEMENT_EVENT_KIND.releaseScope,
          trackIndex,
          0,
          scope,
        );
      }
    }
    return;
  }

  for (const [trackIndex, track] of project.tracks.entries()) {
    if (!canPlay(track)) continue;
    for (const clip of track.clips) {
      const startStep = clip.startBar * STEPS_PER_BAR;
      const lengthSteps = clip.lengthBars * STEPS_PER_BAR;
      if (track.kind === "drum") {
        for (let barOffset = 0; barOffset < clip.lengthBars; barOffset += 1) {
          for (const [lane, steps] of clip.drumSteps.entries()) {
            for (const [clipStep, enabled] of steps.entries()) {
              if (enabled) {
                emit(
                  startStep + barOffset * STEPS_PER_BAR + clipStep,
                  ARRANGEMENT_EVENT_KIND.drum,
                  trackIndex,
                  lane,
                  undefined,
                );
              }
            }
          }
        }
        continue;
      }

      const scope = `${track.id}:${clip.id}`;
      for (const note of clip.notes) {
        if (note.step < lengthSteps) {
          emit(startStep + note.step, ARRANGEMENT_EVENT_KIND.note, trackIndex, note, scope);
        }
      }
    }
  }
}

function trackSources(project: DawProject): ArrangementTrackSource[] {
  return project.tracks.map((track) => ({
    clips: track.clips,
    id: track.id,
    kind: track.kind,
    muted: track.muted,
    solo: track.solo,
  }));
}

export function createArrangementCompilationInput(
  project: DawProject,
): ArrangementCompilationInput {
  return {
    endStep: projectEndStep(project),
    patterns: project.patterns,
    playlistAudioItems: project.playlistAudioItems,
    playlistItems: project.playlistItems,
    playlistTracks: project.playlistTracks,
    tracks: trackSources(project),
  };
}

export function bindArrangementEventSource(
  events: CompiledArrangementEventData,
  project: DawProject,
): CompiledArrangementEvents {
  return {
    ...events,
    source: {
      patterns: project.patterns,
      playlistAudioItems: project.playlistAudioItems,
      playlistItems: project.playlistItems,
      playlistTracks: project.playlistTracks,
      tracks: trackSources(project),
    },
  };
}

export function compileArrangementEvents(project: DawProject): CompiledArrangementEvents {
  return bindArrangementEventSource(
    compileArrangementEventData(createArrangementCompilationInput(project)),
    project,
  );
}

export function compileArrangementEventData(
  project: ArrangementCompilationInput,
): CompiledArrangementEventData {
  const endStep = project.endStep;
  const eventCounts = new Uint32Array(endStep);
  const notes: MidiNote[] = [];
  const noteIndices = new Map<MidiNote, number>();
  const scopes: string[] = [];
  const scopeIndices = new Map<string, number>();
  const noteIndex = (note: MidiNote) => {
    let index = noteIndices.get(note);
    if (index !== undefined) return index;
    index = notes.length;
    notes.push(note);
    noteIndices.set(note, index);
    return index;
  };
  const scopeIndex = (scope: string | undefined) => {
    if (scope === undefined) return 0;
    let index = scopeIndices.get(scope);
    if (index !== undefined) return index;
    index = scopes.length;
    scopes.push(scope);
    scopeIndices.set(scope, index);
    return index;
  };

  visitArrangementEvents(project, (step, kind, _trackIndex, payload, scope) => {
    eventCounts[Math.floor(step)] += 1;
    if (kind === ARRANGEMENT_EVENT_KIND.note) noteIndex(payload as MidiNote);
    if (kind === ARRANGEMENT_EVENT_KIND.note || kind === ARRANGEMENT_EVENT_KIND.releaseScope) {
      scopeIndex(scope);
    }
  });
  const stepOffsets = new Uint32Array(endStep + 1);
  for (let step = 0; step < endStep; step += 1) {
    stepOffsets[step + 1] = stepOffsets[step] + eventCounts[step];
  }
  const eventCount = stepOffsets[endStep];
  const eventSteps = new Float64Array(eventCount);
  const eventEndSteps = new Float64Array(eventCount);
  const eventKinds = new Uint8Array(eventCount);
  const trackIndices = new Uint32Array(eventCount);
  const payloadIndices = new Uint32Array(eventCount);
  const eventScopeIndices = new Uint32Array(eventCount);
  const cursors = stepOffsets.slice(0, endStep);
  const lastSteps = new Float64Array(endStep);
  lastSteps.fill(Number.NEGATIVE_INFINITY);
  const unsortedBuckets = new Set<number>();
  visitArrangementEvents(project, (step, kind, trackIndex, payload, scope) => {
    const bucket = Math.floor(step);
    const eventIndex = cursors[bucket];
    cursors[bucket] += 1;
    if (step < lastSteps[bucket]) unsortedBuckets.add(bucket);
    lastSteps[bucket] = step;
    eventSteps[eventIndex] = step;
    eventEndSteps[eventIndex] =
      kind === ARRANGEMENT_EVENT_KIND.note
        ? step + (payload as MidiNote).lengthSteps
        : kind === ARRANGEMENT_EVENT_KIND.audio
          ? step + (project.playlistAudioItems[Number(payload)]?.lengthBars ?? 0) * STEPS_PER_BAR
          : step;
    eventKinds[eventIndex] = kind;
    trackIndices[eventIndex] = trackIndex;
    payloadIndices[eventIndex] =
      kind === ARRANGEMENT_EVENT_KIND.note
        ? (noteIndices.get(payload as MidiNote) ?? 0)
        : Number(payload);
    eventScopeIndices[eventIndex] = scope === undefined ? 0 : (scopeIndices.get(scope) ?? 0);
  });

  for (const bucket of unsortedBuckets) {
    const start = stepOffsets[bucket];
    const end = stepOffsets[bucket + 1];
    const sorted = Array.from({ length: end - start }, (_, offset) => {
      const index = start + offset;
      return {
        endStep: eventEndSteps[index],
        kind: eventKinds[index],
        payloadIndex: payloadIndices[index],
        scopeIndex: eventScopeIndices[index],
        step: eventSteps[index],
        trackIndex: trackIndices[index],
      };
    }).sort((left, right) => left.step - right.step);
    for (const [offset, event] of sorted.entries()) {
      const index = start + offset;
      eventSteps[index] = event.step;
      eventEndSteps[index] = event.endStep;
      eventKinds[index] = event.kind;
      trackIndices[index] = event.trackIndex;
      payloadIndices[index] = event.payloadIndex;
      eventScopeIndices[index] = event.scopeIndex;
    }
  }

  const trackPreparationCounts = new Uint32Array(project.tracks.length);
  let audioEventCount = 0;
  for (let index = 0; index < eventCount; index += 1) {
    const kind = eventKinds[index];
    if (kind === ARRANGEMENT_EVENT_KIND.audio) audioEventCount += 1;
    if (kind === ARRANGEMENT_EVENT_KIND.note || kind === ARRANGEMENT_EVENT_KIND.drum) {
      trackPreparationCounts[trackIndices[index]] += 1;
    }
  }
  const trackPreparationOffsets = new Uint32Array(project.tracks.length + 1);
  for (let index = 0; index < project.tracks.length; index += 1) {
    trackPreparationOffsets[index + 1] =
      trackPreparationOffsets[index] + trackPreparationCounts[index];
  }
  const trackPreparationEventIndices = new Uint32Array(
    trackPreparationOffsets[trackPreparationOffsets.length - 1],
  );
  const trackPreparationMaxEndSteps = new Float64Array(trackPreparationEventIndices.length);
  const trackPreparationCursors = trackPreparationOffsets.slice(0, project.tracks.length);
  const trackMaximumEndSteps = new Float64Array(project.tracks.length);
  const audioEventIndices = new Uint32Array(audioEventCount);
  let audioCursor = 0;
  for (let index = 0; index < eventCount; index += 1) {
    const kind = eventKinds[index];
    if (kind === ARRANGEMENT_EVENT_KIND.audio) {
      audioEventIndices[audioCursor] = index;
      audioCursor += 1;
    }
    if (kind !== ARRANGEMENT_EVENT_KIND.note && kind !== ARRANGEMENT_EVENT_KIND.drum) continue;
    const trackIndex = trackIndices[index];
    const cursor = trackPreparationCursors[trackIndex];
    trackPreparationCursors[trackIndex] += 1;
    trackPreparationEventIndices[cursor] = index;
    trackMaximumEndSteps[trackIndex] = Math.max(
      trackMaximumEndSteps[trackIndex],
      eventEndSteps[index],
    );
    trackPreparationMaxEndSteps[cursor] = trackMaximumEndSteps[trackIndex];
  }

  return {
    audioEventIndices,
    endStep,
    eventEndSteps,
    eventKinds,
    eventSteps,
    notes,
    payloadIndices,
    scopeIndices: eventScopeIndices,
    scopes,
    stepOffsets,
    trackIndices,
    trackPreparationEventIndices,
    trackPreparationMaxEndSteps,
    trackPreparationOffsets,
  };
}

export function arrangementEventsAreCurrent(
  events: CompiledArrangementEvents,
  project: DawProject,
): boolean {
  if (
    events.source.patterns !== project.patterns ||
    events.source.playlistItems !== project.playlistItems ||
    events.source.playlistAudioItems !== project.playlistAudioItems ||
    events.source.playlistTracks !== project.playlistTracks ||
    events.source.tracks.length !== project.tracks.length
  ) {
    return false;
  }
  return events.source.tracks.every((source, index) => {
    const track = project.tracks[index];
    return (
      source.id === track.id &&
      source.kind === track.kind &&
      source.clips === track.clips &&
      source.muted === track.muted &&
      source.solo === track.solo
    );
  });
}

export function arrangementProjectSourcesAreEqual(left: DawProject, right: DawProject): boolean {
  if (
    left.patterns !== right.patterns ||
    left.playlistItems !== right.playlistItems ||
    left.playlistAudioItems !== right.playlistAudioItems ||
    left.playlistTracks !== right.playlistTracks ||
    left.tracks.length !== right.tracks.length
  ) {
    return false;
  }
  return left.tracks.every((track, index) => {
    const other = right.tracks[index];
    return (
      track.id === other.id &&
      track.kind === other.kind &&
      track.clips === other.clips &&
      track.muted === other.muted &&
      track.solo === other.solo
    );
  });
}
