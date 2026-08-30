import type { AutomationPoint, DawProject, PlaylistAutomationItem } from "./model";

const POINT_EPSILON_BARS = 1e-4;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function automationPointFromNormalizedPosition(
  item: PlaylistAutomationItem,
  normalizedX: number,
  normalizedY: number,
): AutomationPoint {
  const range = item.parameter.maxValue - item.parameter.minValue;
  return {
    offsetBars: clamp(normalizedX, 0, 1) * item.lengthBars,
    value: item.parameter.maxValue - clamp(normalizedY, 0, 1) * range,
  };
}

export function replaceAutomationPoint(
  item: PlaylistAutomationItem,
  index: number,
  requested: AutomationPoint,
): AutomationPoint[] {
  if (!item.points[index]) return [...item.points];
  const lastIndex = item.points.length - 1;
  const previous = item.points[index - 1];
  const next = item.points[index + 1];
  const minimumOffset = index === 0 ? 0 : (previous?.offsetBars ?? 0) + POINT_EPSILON_BARS;
  const maximumOffset =
    index === lastIndex
      ? item.lengthBars
      : (next?.offsetBars ?? item.lengthBars) - POINT_EPSILON_BARS;
  const offsetBars =
    index === 0
      ? 0
      : index === lastIndex
        ? item.lengthBars
        : clamp(requested.offsetBars, minimumOffset, maximumOffset);
  const value = clamp(requested.value, item.parameter.minValue, item.parameter.maxValue);
  return item.points.map((point, pointIndex) =>
    pointIndex === index ? { ...point, offsetBars, value } : point,
  );
}

export function insertAutomationPoint(
  item: PlaylistAutomationItem,
  point: AutomationPoint,
): AutomationPoint[] {
  const offsetBars = clamp(point.offsetBars, 0, item.lengthBars);
  const value = clamp(point.value, item.parameter.minValue, item.parameter.maxValue);
  const duplicateIndex = item.points.findIndex(
    (candidate) => Math.abs(candidate.offsetBars - offsetBars) < POINT_EPSILON_BARS,
  );
  if (duplicateIndex >= 0) {
    return item.points.map((candidate, index) =>
      index === duplicateIndex
        ? { ...candidate, offsetBars: candidate.offsetBars, value }
        : candidate,
    );
  }
  return [...item.points, { offsetBars, value }].sort(
    (left, right) => left.offsetBars - right.offsetBars,
  );
}

export function replaceAutomationCurve(
  item: PlaylistAutomationItem,
  index: number,
  requestedMidpointValue: number,
): AutomationPoint[] {
  const left = item.points[index];
  const right = item.points[index + 1];
  const range = item.parameter.maxValue - item.parameter.minValue;
  if (!left || !right || range <= 0) return [...item.points];
  const linearMidpoint = (left.value + right.value) / 2;
  const curve = clamp((requestedMidpointValue - linearMidpoint) / (range * 0.5), -1, 1);
  return item.points.map((point, pointIndex) =>
    pointIndex === index ? { ...point, curve } : point,
  );
}

export function removeAutomationPoint(
  item: PlaylistAutomationItem,
  index: number,
): AutomationPoint[] {
  if (index <= 0 || index >= item.points.length - 1) return [...item.points];
  return item.points.filter((_, pointIndex) => pointIndex !== index);
}

export function automationTargetLabel(project: DawProject, item: PlaylistAutomationItem): string {
  const target = item.target;
  if (target.kind === "transport") return `Transport - ${item.parameter.label}`;
  if (target.kind === "instrument") {
    const track = project.tracks.find((candidate) => candidate.id === target.trackId);
    return `${track?.name ?? target.pluginId} - ${item.parameter.label}`;
  }
  const channel = [...project.mixerChannels, project.masterChannel].find(
    (candidate) => candidate.id === target.channelId,
  );
  const instance = channel?.inserts.find((candidate) => candidate.id === target.instanceId);
  return `${instance?.name ?? target.pluginId} - ${channel?.name ?? target.channelId} - ${item.parameter.label}`;
}
