import type { CompiledArrangementEvents } from "./arrangementEvents";
import { type DawProject, STEPS_PER_BAR } from "./model";

export interface PreparationTarget {
  id: string;
  priority: number;
}

export interface PlaybackPreparationPlan {
  effectChannels: readonly PreparationTarget[];
  instrumentTracks: readonly PreparationTarget[];
  playlistAudio: PreparationTarget | null;
}

function playbackEventDistance(
  project: DawProject,
  eventStep: number,
  eventEndStep: number,
  fromStep: number,
): number {
  if (!project.loopEnabled) {
    const start = Math.max(0, fromStep);
    if (eventStep < start && eventEndStep > start) return 0;
    return eventStep >= start ? eventStep - start : Number.POSITIVE_INFINITY;
  }

  const loopStart = Math.max(0, project.loopStart * STEPS_PER_BAR);
  const loopEnd = Math.max(loopStart, project.loopEnd * STEPS_PER_BAR);
  const start = fromStep >= loopStart && fromStep < loopEnd ? fromStep : loopStart;
  if (eventStep < start && eventEndStep > start) return 0;
  if (eventStep >= start && eventStep < loopEnd) return eventStep - start;
  if (eventStep >= loopStart && eventStep < start) {
    return loopEnd - start + eventStep - loopStart;
  }
  return Number.POSITIVE_INFINITY;
}

function lowerBoundTrackEvent(
  events: CompiledArrangementEvents,
  startOffset: number,
  endOffset: number,
  step: number,
): number {
  let low = startOffset;
  let high = endOffset;
  while (low < high) {
    const middle = low + ((high - low) >> 1);
    const eventIndex = events.trackPreparationEventIndices[middle];
    if (events.eventSteps[eventIndex] < step) low = middle + 1;
    else high = middle;
  }
  return low;
}

function trackEventPriority(
  project: DawProject,
  events: CompiledArrangementEvents,
  trackIndex: number,
  fromStep: number,
): number {
  const startOffset = events.trackPreparationOffsets[trackIndex];
  const endOffset = events.trackPreparationOffsets[trackIndex + 1];
  if (startOffset === endOffset) return Number.POSITIVE_INFINITY;

  const loopStart = project.loopEnabled ? Math.max(0, project.loopStart * STEPS_PER_BAR) : 0;
  const loopEnd = project.loopEnabled
    ? Math.max(loopStart, project.loopEnd * STEPS_PER_BAR)
    : Number.POSITIVE_INFINITY;
  const start = project.loopEnabled
    ? fromStep >= loopStart && fromStep < loopEnd
      ? fromStep
      : loopStart
    : Math.max(0, fromStep);
  const nextOffset = lowerBoundTrackEvent(events, startOffset, endOffset, start);
  if (nextOffset > startOffset && events.trackPreparationMaxEndSteps[nextOffset - 1] > start) {
    return 0;
  }
  if (nextOffset < endOffset) {
    const nextStep = events.eventSteps[events.trackPreparationEventIndices[nextOffset]];
    if (nextStep < loopEnd) return nextStep - start;
  }
  if (!project.loopEnabled) return Number.POSITIVE_INFINITY;
  const wrappedOffset = lowerBoundTrackEvent(events, startOffset, endOffset, loopStart);
  if (wrappedOffset >= endOffset) return Number.POSITIVE_INFINITY;
  const wrappedStep = events.eventSteps[events.trackPreparationEventIndices[wrappedOffset]];
  if (wrappedStep >= start) return Number.POSITIVE_INFINITY;
  return loopEnd - start + wrappedStep - loopStart;
}

function setMinimum(target: Map<string, number>, id: string, priority: number): void {
  if (!Number.isFinite(priority)) return;
  const current = target.get(id);
  if (current === undefined || priority < current) target.set(id, priority);
}

function orderedTargets(priorities: ReadonlyMap<string, number>): PreparationTarget[] {
  return [...priorities]
    .map(([id, priority]) => ({ id, priority }))
    .sort((left, right) => left.priority - right.priority || left.id.localeCompare(right.id));
}

export function createPlaybackPreparationPlan(
  project: DawProject,
  events: CompiledArrangementEvents,
  fromStep: number,
): PlaybackPreparationPlan {
  const instrumentPriorities = new Map<string, number>();
  const channelPriorities = new Map<string, number>();
  const mixerChannelIds = new Set(project.mixerChannels.map((channel) => channel.id));
  let masterPriority = Number.POSITIVE_INFINITY;
  let playlistAudioPriority = Number.POSITIVE_INFINITY;

  for (const index of events.audioEventIndices) {
    const priority = playbackEventDistance(
      project,
      events.eventSteps[index],
      events.eventEndSteps[index],
      fromStep,
    );
    masterPriority = Math.min(masterPriority, priority);
    playlistAudioPriority = Math.min(playlistAudioPriority, priority);
  }
  for (const [trackIndex, track] of project.tracks.entries()) {
    const priority = trackEventPriority(project, events, trackIndex, fromStep);
    if (!Number.isFinite(priority)) continue;
    const channelId = mixerChannelIds.has(track.mixerChannelId)
      ? track.mixerChannelId
      : project.masterChannel.id;
    setMinimum(channelPriorities, channelId, priority);
    if (channelId === project.masterChannel.id) masterPriority = Math.min(masterPriority, priority);
    setMinimum(instrumentPriorities, track.id, priority);
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const channel of project.mixerChannels) {
      const priority = channelPriorities.get(channel.id);
      if (priority === undefined) continue;
      if (channel.masterSendEnabled !== false && priority < masterPriority) {
        masterPriority = priority;
        changed = true;
      }
      for (const send of channel.sends) {
        if (send.level <= 0) continue;
        const previous = channelPriorities.get(send.destinationId);
        if (previous === undefined || priority < previous) {
          channelPriorities.set(send.destinationId, priority);
          changed = true;
        }
      }
    }
  }

  if (Number.isFinite(masterPriority)) {
    setMinimum(channelPriorities, project.masterChannel.id, masterPriority);
  }
  return {
    effectChannels: orderedTargets(channelPriorities),
    instrumentTracks: orderedTargets(instrumentPriorities),
    playlistAudio: Number.isFinite(playlistAudioPriority)
      ? { id: "playlist-audio", priority: playlistAudioPriority }
      : null,
  };
}
