import { TRANSPORT_EPSILON_STEPS } from "@tap-daw/audio-engine";
import type { CompiledArrangementEvents } from "./arrangementEvents";
import { projectBpmAtStep } from "./automation";
import { type DawProject, projectEndStep, STEPS_PER_BAR } from "./model";
import {
  compileWamSequencerPlan,
  type WamSequencerCompilerInput,
  type WamSequencerPlan,
} from "./wamSequencerCompiler";

export type { WamSequencerCompilerInput, WamSequencerPlan } from "./wamSequencerCompiler";

export interface WamSequencerTarget {
  readonly instanceId: string;
  readonly kind?: "midi" | "sampler" | "drum" | "playlist";
  readonly trackId?: string;
}

export const WAM_SEQUENCER_TARGET_KIND = {
  midi: 0,
  sampler: 1,
  drum: 2,
  playlist: 3,
} as const;

function clampMidi(value: number): number {
  return Math.max(0, Math.min(127, Math.round(value)));
}

function transportFrameOffsets(
  project: DawProject,
  endStep: number,
  sampleRate: number,
): Float64Array<ArrayBuffer> {
  const offsets = new Float64Array(Math.max(2, Math.ceil(endStep) + 1));
  for (let step = 0; step < offsets.length - 1; step += 1) {
    const secondsPerStep = 60 / projectBpmAtStep(project, step) / 4;
    const swingScale = step % 2 === 1 ? Math.max(0, 1 + project.swing) : 1;
    offsets[step + 1] = offsets[step] + secondsPerStep * swingScale * sampleRate;
  }
  return offsets;
}

/** Copies the compact, transferable subset needed by the worker; cached arrangement buffers stay live. */
export function createWamSequencerCompilerInput(
  project: DawProject,
  arrangement: CompiledArrangementEvents,
  targets: readonly WamSequencerTarget[],
  fromStep: number,
  sampleRate: number,
): WamSequencerCompilerInput | null {
  if (targets.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) return null;
  const loopStart = Math.max(0, project.loopStart * STEPS_PER_BAR);
  const loopEnd = Math.max(loopStart + 1 / 16, project.loopEnd * STEPS_PER_BAR);
  const cycleStartStep = project.loopEnabled ? loopStart : 0;
  const cycleEndStep = project.loopEnabled ? loopEnd : projectEndStep(project);
  if (cycleEndStep - cycleStartStep <= TRANSPORT_EPSILON_STEPS) return null;
  const initialStep =
    fromStep < cycleStartStep - TRANSPORT_EPSILON_STEPS ||
    fromStep >= cycleEndStep - TRANSPORT_EPSILON_STEPS
      ? cycleStartStep
      : fromStep;

  const targetByTrackId = new Map(
    targets.flatMap((target, index) =>
      target.trackId ? ([[target.trackId, index]] as const) : [],
    ),
  );
  const targetByTrackIndex = new Int32Array(project.tracks.length);
  targetByTrackIndex.fill(-1);
  for (let trackIndex = 0; trackIndex < project.tracks.length; trackIndex += 1) {
    targetByTrackIndex[trackIndex] = targetByTrackId.get(project.tracks[trackIndex].id) ?? -1;
  }
  const notePitches = new Uint8Array(arrangement.notes.length);
  const noteVelocities = new Uint8Array(arrangement.notes.length);
  for (let index = 0; index < arrangement.notes.length; index += 1) {
    notePitches[index] = clampMidi(arrangement.notes[index].pitch);
    noteVelocities[index] = clampMidi(arrangement.notes[index].velocity * 127);
  }

  return {
    audioItemOffsetSteps: new Float64Array(
      project.playlistAudioItems.map((item) => (item.offsetBars ?? 0) * STEPS_PER_BAR),
    ),
    audioItemSourceLengthSteps: new Float64Array(
      project.playlistAudioItems.map(
        (item) => (item.sourceLengthBars ?? item.lengthBars) * STEPS_PER_BAR,
      ),
    ),
    audioItemStretch: new Uint8Array(
      project.playlistAudioItems.map((item) => (item.stretch ? 1 : 0)),
    ),
    audioItemTimelineLengthSteps: new Float64Array(
      project.playlistAudioItems.map((item) => item.lengthBars * STEPS_PER_BAR),
    ),
    cycleEndStep,
    cycleStartStep,
    eventEndSteps: arrangement.eventEndSteps.slice(),
    eventKinds: arrangement.eventKinds.slice(),
    eventSteps: arrangement.eventSteps.slice(),
    initialStep,
    notePitches,
    noteVelocities,
    payloadIndices: arrangement.payloadIndices.slice(),
    playlistTargetIndex: targets.findIndex((target) => target.kind === "playlist"),
    repeatCycle: project.loopEnabled,
    sampleRate,
    scopeCount: arrangement.scopes.length,
    scopeIndices: arrangement.scopeIndices.slice(),
    secondsPerStep: 60 / project.bpm / 4,
    swing: project.swing,
    targetByTrackIndex,
    targetKinds: new Uint8Array(
      targets.map((target) => WAM_SEQUENCER_TARGET_KIND[target.kind ?? "midi"]),
    ),
    targetInstanceIds: targets.map((target) => target.instanceId),
    transportFrameOffsets: transportFrameOffsets(project, cycleEndStep, sampleRate),
    trackIndices: arrangement.trackIndices.slice(),
  };
}

/** Synchronous compatibility seam used by tests and when module workers are unavailable. */
export function createWamSequencerPlan(
  project: DawProject,
  arrangement: CompiledArrangementEvents,
  targets: readonly WamSequencerTarget[],
  fromStep: number,
  sampleRate: number,
): WamSequencerPlan | null {
  const input = createWamSequencerCompilerInput(
    project,
    arrangement,
    targets,
    fromStep,
    sampleRate,
  );
  return input ? compileWamSequencerPlan(input) : null;
}
