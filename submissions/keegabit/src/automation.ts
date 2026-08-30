import type { WamParameterActionDefinition } from "@tap-daw/vst-ui-kit";
import {
  type AutomationTarget,
  type DawProject,
  MAX_BARS,
  makeId,
  type PlaylistAutomationItem,
  STEPS_PER_BAR,
} from "./model";

const AUTOMATION_PREVIEW_POINTS = 64;

function arrangedSongEndBar(project: DawProject): number {
  return Math.max(
    1,
    ...project.playlistItems.map((item) => item.startBar + item.lengthBars),
    ...(project.playlistAudioItems ?? []).map((item) => item.startBar + item.lengthBars),
  );
}

function intervalsOverlap(
  startA: number,
  lengthA: number,
  startB: number,
  lengthB: number,
): boolean {
  return startA < startB + lengthB && startB < startA + lengthA;
}

function availableAutomationLane(
  project: DawProject,
  startBar: number,
  lengthBars: number,
): number {
  const occupied = [
    ...project.playlistItems,
    ...(project.playlistAudioItems ?? []),
    ...(project.playlistAutomationItems ?? []),
  ];
  for (let lane = 0; lane < 16; lane += 1) {
    if (
      !occupied.some(
        (item) =>
          item.lane === lane &&
          intervalsOverlap(startBar, lengthBars, item.startBar, item.lengthBars),
      )
    ) {
      return lane;
    }
  }
  return 15;
}

export function createParameterAutomationItem(
  project: DawProject,
  target: AutomationTarget,
  parameter: WamParameterActionDefinition,
  currentValue: number,
): PlaylistAutomationItem {
  // FL Studio creates across the time selection or the full song. Gridline does not yet have a
  // playlist time-selection model, so the current contract deliberately uses the full song.
  const startBar = 0;
  const lengthBars = Math.min(MAX_BARS, arrangedSongEndBar(project));
  const value = Math.max(parameter.minValue, Math.min(parameter.maxValue, currentValue));
  return {
    id: makeId("playlist-automation"),
    name: `${parameter.label} automation`,
    startBar,
    lengthBars,
    lane: availableAutomationLane(project, startBar, lengthBars),
    target,
    parameter: {
      label: parameter.label,
      minValue: parameter.minValue,
      maxValue: parameter.maxValue,
      defaultValue: parameter.defaultValue,
    },
    points: [
      { offsetBars: 0, value },
      { offsetBars: lengthBars, value },
    ],
  };
}

export function automationValueAtStep(
  item: PlaylistAutomationItem,
  absoluteStep: number,
): number | undefined {
  if (item.muted) return undefined;
  const offsetBars = absoluteStep / STEPS_PER_BAR - item.startBar;
  if (offsetBars < 0 || offsetBars >= item.lengthBars) return undefined;
  const points = item.points
    .map((point) => ({
      offsetBars: Math.max(0, Math.min(item.lengthBars, point.offsetBars)),
      value: Math.max(item.parameter.minValue, Math.min(item.parameter.maxValue, point.value)),
      curve: Math.max(-1, Math.min(1, point.curve ?? 0)),
    }))
    .sort((left, right) => left.offsetBars - right.offsetBars);
  if (points.length === 0) return item.parameter.defaultValue;
  const first = points[0];
  if (offsetBars <= first.offsetBars) return first.value;
  for (let index = 1; index < points.length; index += 1) {
    const right = points[index];
    if (offsetBars > right.offsetBars) continue;
    const left = points[index - 1];
    const span = Math.max(Number.EPSILON, right.offsetBars - left.offsetBars);
    const progress = (offsetBars - left.offsetBars) / span;
    return automationSegmentValue(
      left.value,
      right.value,
      progress,
      left.curve,
      item.parameter.minValue,
      item.parameter.maxValue,
    );
  }
  return points.at(-1)?.value;
}

/** Resolves transport tempo at a timeline position, including audible playlist automation. */
export function projectBpmAtStep(project: DawProject, absoluteStep: number): number {
  const playlistTracks = project.playlistTracks ?? [];
  const soloActive = playlistTracks.some((track) => track.solo);
  let bpm = project.bpm;
  for (const item of project.playlistAutomationItems ?? []) {
    if (item.target.kind !== "transport" || item.target.parameterId !== "bpm") continue;
    const lane = playlistTracks[item.lane];
    if (lane?.muted || (soloActive && !lane?.solo)) continue;
    const value = automationValueAtStep(item, absoluteStep);
    if (value !== undefined) bpm = value;
  }
  return Math.max(1, Math.min(999, bpm));
}

/** Duration of an arbitrary step range under tempo automation and swing. */
export function projectStepRangeDurationSeconds(
  project: DawProject,
  startStep: number,
  endStep: number,
): number {
  let segmentStart = Math.max(0, startStep);
  const rangeEnd = Math.max(segmentStart, endStep);
  let duration = 0;
  while (segmentStart < rangeEnd) {
    const stepIndex = Math.floor(segmentStart);
    const segmentEnd = Math.min(rangeEnd, stepIndex + 1);
    const secondsPerStep = 60 / projectBpmAtStep(project, stepIndex) / 4;
    const swingScale = stepIndex % 2 === 1 ? Math.max(0, 1 + project.swing) : 1;
    duration += (segmentEnd - segmentStart) * secondsPerStep * swingScale;
    segmentStart = segmentEnd;
  }
  return duration;
}

export function automationSegmentValue(
  startValue: number,
  endValue: number,
  progress: number,
  curve: number,
  minimum: number,
  maximum: number,
): number {
  const t = Math.max(0, Math.min(1, progress));
  const linear = startValue + (endValue - startValue) * t;
  const bulge = 4 * t * (1 - t) * Math.max(-1, Math.min(1, curve)) * (maximum - minimum) * 0.5;
  return Math.max(minimum, Math.min(maximum, linear + bulge));
}

export function automationPreview(item: PlaylistAutomationItem): readonly number[] {
  const range = item.parameter.maxValue - item.parameter.minValue;
  return Array.from({ length: AUTOMATION_PREVIEW_POINTS }, (_, index) => {
    const absoluteStep =
      (item.startBar + (item.lengthBars * index) / (AUTOMATION_PREVIEW_POINTS - 1)) * STEPS_PER_BAR;
    const value = automationValueAtStep(
      item,
      Math.min(absoluteStep, (item.startBar + item.lengthBars) * STEPS_PER_BAR - 1e-6),
    );
    return range > 0
      ? ((value ?? item.parameter.defaultValue) - item.parameter.minValue) / range
      : 0;
  });
}
