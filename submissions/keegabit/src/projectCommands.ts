import type { PlaylistChange, PlaylistClip } from "@tap-daw/playlist";
import {
  type AudioAsset,
  type Clip,
  clipPatternLengthSteps,
  createClip,
  type DawProject,
  MAX_BARS,
  type MixerChannel,
  moveItem,
  type PatternGroup,
  type ProjectLibrary,
  STEPS_PER_BAR,
  type Track,
} from "./model";

export type ProjectMetadataPatch = Partial<Pick<DawProject, "bpm" | "name">>;
export type PatternPatch = Partial<Pick<PatternGroup, "color" | "lengthBars" | "name">>;
export interface PatternClipInsertion {
  trackId: string;
  clip: Clip;
}

export function insertActivePattern(
  library: ProjectLibrary,
  pattern: PatternGroup,
  insertions: readonly PatternClipInsertion[],
  playlistItemId?: string,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  if (project.patterns.some((candidate) => candidate.id === pattern.id)) return library;

  let tracks = project.tracks;
  const clonedTrackIndices = new Set<number>();
  const trackIndices = new Map(project.tracks.map((track, index) => [track.id, index]));
  for (const { trackId, clip } of insertions) {
    const trackIndex = trackIndices.get(trackId);
    if (
      trackIndex === undefined ||
      project.tracks[trackIndex].clips.some((item) => item.id === clip.id)
    )
      continue;
    if (tracks === project.tracks) tracks = [...project.tracks];
    if (!clonedTrackIndices.has(trackIndex)) {
      tracks[trackIndex] = {
        ...tracks[trackIndex],
        clips: [...tracks[trackIndex].clips],
      };
      clonedTrackIndices.add(trackIndex);
    }
    tracks[trackIndex].clips.push(clip);
  }

  let playlistItems = project.playlistItems;
  if (playlistItemId) {
    const itemIndex = project.playlistItems.findIndex((item) => item.id === playlistItemId);
    if (itemIndex >= 0) {
      playlistItems = [...project.playlistItems];
      playlistItems[itemIndex] = { ...playlistItems[itemIndex], patternId: pattern.id };
    }
  }

  const projects = [...library.projects];
  projects[projectIndex] = {
    ...project,
    patterns: [...project.patterns, pattern],
    playlistItems,
    tracks,
    updatedAt,
  };
  return { ...library, projects };
}

export function removeActivePattern(
  library: ProjectLibrary,
  patternId: string,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  if (project.patterns.length <= 1 || !project.patterns.some((pattern) => pattern.id === patternId))
    return library;
  const projects = [...library.projects];
  projects[projectIndex] = {
    ...project,
    patterns: project.patterns.filter((pattern) => pattern.id !== patternId),
    playlistItems: project.playlistItems.filter((item) => item.patternId !== patternId),
    updatedAt,
  };
  return { ...library, projects };
}

export function updateActivePattern(
  library: ProjectLibrary,
  patternId: string,
  patch: PatternPatch,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const patternIndex = project.patterns.findIndex((pattern) => pattern.id === patternId);
  if (patternIndex < 0) return library;
  const source = project.patterns[patternIndex];
  const next = { ...source, ...patch };
  if (
    next.color === source.color &&
    next.lengthBars === source.lengthBars &&
    next.name === source.name
  )
    return library;
  const patterns = [...project.patterns];
  patterns[patternIndex] = next;
  const projects = [...library.projects];
  projects[projectIndex] = { ...project, patterns, updatedAt };
  return { ...library, projects };
}

export function updateActivePlaylistClips(
  library: ProjectLibrary,
  clips: readonly PlaylistClip[],
  change: PlaylistChange,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0 || change.affectedClipIds.length === 0) return library;
  const project = library.projects[projectIndex];
  const affectedIds = new Set(change.affectedClipIds);
  const nextAffected = new Map<string, PlaylistClip>();
  for (const clip of clips) {
    if (affectedIds.has(clip.id)) nextAffected.set(clip.id, clip);
  }

  const previousPatterns = new Map(project.playlistItems.map((item) => [item.id, item]));
  const previousAudio = new Map(project.playlistAudioItems.map((item) => [item.id, item]));
  const previousAutomation = new Map(
    project.playlistAutomationItems.map((item) => [item.id, item]),
  );
  const nextPatterns = new Map<string, (typeof project.playlistItems)[number]>();
  const nextAudio = new Map<string, (typeof project.playlistAudioItems)[number]>();
  const nextAutomation = new Map<string, (typeof project.playlistAutomationItems)[number]>();
  let samplesById: Map<string, AudioAsset> | undefined;

  for (const [id, clip] of nextAffected) {
    if (clip?.kind === "pattern" && clip.sourceId) {
      const previous = previousPatterns.get(id);
      const startBar = Math.max(0, Math.min(MAX_BARS - 1 / STEPS_PER_BAR, clip.startBar));
      nextPatterns.set(id, {
        id: clip.id,
        patternId: clip.sourceId,
        startBar,
        lengthBars: Math.max(1 / STEPS_PER_BAR, Math.min(MAX_BARS - startBar, clip.lengthBars)),
        lane: Math.max(0, Math.min(15, Math.round(clip.lane))),
        muted: clip.muted ?? previous?.muted,
        offsetBars: clip.offsetBars ?? previous?.offsetBars,
      });
      continue;
    }
    if (clip?.kind === "audio" && clip.sourceId) {
      const previous = previousAudio.get(id);
      samplesById ??= new Map((library.samples ?? []).map((sample) => [sample.id, sample]));
      const sample = samplesById.get(clip.sourceId);
      const startBar = Math.max(0, Math.min(MAX_BARS - 1 / STEPS_PER_BAR, clip.startBar));
      const lengthBars = Math.max(
        1 / STEPS_PER_BAR,
        Math.min(MAX_BARS - startBar, clip.lengthBars),
      );
      nextAudio.set(id, {
        id: clip.id,
        sampleId: clip.sourceId,
        name: previous?.name ?? sample?.name ?? clip.name,
        startBar,
        lengthBars,
        lane: Math.max(0, Math.min(15, Math.round(clip.lane))),
        gain: clip.gain ?? previous?.gain ?? 0.82,
        muted: clip.muted ?? previous?.muted,
        offsetBars: clip.offsetBars ?? previous?.offsetBars,
        sourceLengthBars: clip.sourceLengthBars ?? previous?.sourceLengthBars ?? lengthBars,
        timeStretch: clip.timeStretch ?? previous?.timeStretch,
        stretch: clip.stretch ?? previous?.stretch,
      });
      continue;
    }
    if (clip?.kind === "automation") {
      const previous = previousAutomation.get(id);
      if (!previous) continue;
      const startBar = Math.max(0, Math.min(MAX_BARS - 1 / STEPS_PER_BAR, clip.startBar));
      const lengthBars = Math.max(
        1 / STEPS_PER_BAR,
        Math.min(MAX_BARS - startBar, clip.lengthBars),
      );
      nextAutomation.set(id, {
        ...previous,
        startBar,
        lengthBars,
        lane: Math.max(0, Math.min(15, Math.round(clip.lane))),
        muted: clip.muted ?? previous.muted,
        points: previous.points.map((point) => ({
          ...point,
          offsetBars: Math.max(0, Math.min(lengthBars, point.offsetBars)),
        })),
      });
    }
  }

  const patternsChanged =
    nextPatterns.size > 0 || [...affectedIds].some((id) => previousPatterns.has(id));
  const audioChanged = nextAudio.size > 0 || [...affectedIds].some((id) => previousAudio.has(id));
  const automationChanged =
    nextAutomation.size > 0 || [...affectedIds].some((id) => previousAutomation.has(id));
  const playlistItems = patternsChanged
    ? project.playlistItems.flatMap((item) => {
        if (!affectedIds.has(item.id)) return [item];
        const replacement = nextPatterns.get(item.id);
        nextPatterns.delete(item.id);
        return replacement ? [replacement] : [];
      })
    : project.playlistItems;
  if (patternsChanged) playlistItems.push(...nextPatterns.values());
  const playlistAudioItems = audioChanged
    ? project.playlistAudioItems.flatMap((item) => {
        if (!affectedIds.has(item.id)) return [item];
        const replacement = nextAudio.get(item.id);
        nextAudio.delete(item.id);
        return replacement ? [replacement] : [];
      })
    : project.playlistAudioItems;
  if (audioChanged) playlistAudioItems.push(...nextAudio.values());
  const playlistAutomationItems = automationChanged
    ? project.playlistAutomationItems.flatMap((item) => {
        if (!affectedIds.has(item.id)) return [item];
        const replacement = nextAutomation.get(item.id);
        nextAutomation.delete(item.id);
        return replacement ? [replacement] : [];
      })
    : project.playlistAutomationItems;
  if (automationChanged) playlistAutomationItems.push(...nextAutomation.values());

  const projects = [...library.projects];
  projects[projectIndex] = {
    ...project,
    playlistItems,
    playlistAudioItems,
    playlistAutomationItems,
    updatedAt,
  };
  return { ...library, projects };
}

export function reorderActiveTrack(
  library: ProjectLibrary,
  fromIndex: number,
  toIndex: number,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const tracks = moveItem(project.tracks, fromIndex, toIndex);
  if (tracks === project.tracks) return library;

  const projects = [...library.projects];
  projects[projectIndex] = { ...project, tracks, updatedAt };
  return { ...library, projects };
}

export function addActiveTrack(
  library: ProjectLibrary,
  sourceTrack: Track,
  activePatternId?: string,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  if (project.tracks.some((track) => track.id === sourceTrack.id)) return library;

  const selectedPattern =
    project.patterns.find((pattern) => pattern.id === activePatternId) ?? project.patterns[0];
  const clips = [...sourceTrack.clips];
  const firstClip = clips[0];
  const patterns = project.patterns.map((pattern) => {
    let clip = pattern.id === selectedPattern?.id ? firstClip : undefined;
    if (!clip) {
      clip = createClip(sourceTrack.kind, 0, pattern.name);
      clips.push(clip);
    }
    if (clip.lengthBars !== pattern.lengthBars) {
      const clipIndex = clips.indexOf(clip);
      clip = { ...clip, lengthBars: pattern.lengthBars };
      clips[clipIndex] = clip;
    }
    return {
      ...pattern,
      clipIds: { ...pattern.clipIds, [sourceTrack.id]: clip.id },
    };
  });
  const track = { ...sourceTrack, clips };
  const projects = [...library.projects];
  projects[projectIndex] = {
    ...project,
    tracks: [...project.tracks, track],
    patterns,
    updatedAt,
  };
  return { ...library, projects };
}

export function insertActiveTrackDuplicate(
  library: ProjectLibrary,
  sourceTrackId: string,
  duplicate: Track,
  toIndex: number,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const source = project.tracks.find((track) => track.id === sourceTrackId);
  if (!source || project.tracks.some((track) => track.id === duplicate.id)) return library;

  const sourceClipIndices = new Map(source.clips.map((clip, index) => [clip.id, index]));
  const patterns = project.patterns.map((pattern) => {
    const sourceClipId = pattern.clipIds[source.id];
    const sourceClipIndex = sourceClipId ? sourceClipIndices.get(sourceClipId) : undefined;
    const duplicateClip =
      sourceClipIndex === undefined ? undefined : duplicate.clips[sourceClipIndex];
    if (!duplicateClip) return pattern;
    return {
      ...pattern,
      clipIds: { ...pattern.clipIds, [duplicate.id]: duplicateClip.id },
    };
  });
  const tracks = [...project.tracks];
  tracks.splice(Math.max(0, Math.min(tracks.length, toIndex)), 0, duplicate);
  const projects = [...library.projects];
  projects[projectIndex] = { ...project, tracks, patterns, updatedAt };
  return { ...library, projects };
}

export function removeActiveTrack(
  library: ProjectLibrary,
  trackId: string,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const removedTrackIndex = project.tracks.findIndex((track) => track.id === trackId);
  if (removedTrackIndex < 0 || project.tracks.length <= 1) return library;

  const tracks = project.tracks.filter((track) => track.id !== trackId);
  const trackIndices = new Map(tracks.map((track, index) => [track.id, index]));
  const clipIndices = new Map(
    tracks.map((track) => [track.id, new Map(track.clips.map((clip, index) => [clip.id, index]))]),
  );
  const clonedTrackIndices = new Set<number>();
  const patternLengths = new Map<string, number>();

  const patterns = project.patterns.map((pattern) => {
    const { [trackId]: _removedClipId, ...clipIds } = pattern.clipIds;
    const referencedClips = Object.entries(clipIds).flatMap(([referencedTrackId, clipId]) => {
      const referencedTrackIndex = trackIndices.get(referencedTrackId);
      const referencedClipIndex = clipIndices.get(referencedTrackId)?.get(clipId);
      if (referencedTrackIndex === undefined || referencedClipIndex === undefined) return [];
      return [tracks[referencedTrackIndex].clips[referencedClipIndex]];
    });
    const lengthBars = Math.min(
      MAX_BARS,
      Math.max(1, ...referencedClips.map((clip) => clipPatternLengthSteps(clip) / STEPS_PER_BAR)),
    );
    patternLengths.set(pattern.id, lengthBars);

    for (const [referencedTrackId, clipId] of Object.entries(clipIds)) {
      const referencedTrackIndex = trackIndices.get(referencedTrackId);
      const referencedClipIndex = clipIndices.get(referencedTrackId)?.get(clipId);
      if (referencedTrackIndex === undefined || referencedClipIndex === undefined) continue;
      const referencedTrack = tracks[referencedTrackIndex];
      const referencedClip = referencedTrack.clips[referencedClipIndex];
      const nextLength = Math.min(MAX_BARS - referencedClip.startBar, lengthBars);
      if (referencedClip.lengthBars === nextLength) continue;
      if (!clonedTrackIndices.has(referencedTrackIndex)) {
        tracks[referencedTrackIndex] = {
          ...referencedTrack,
          clips: [...referencedTrack.clips],
        };
        clonedTrackIndices.add(referencedTrackIndex);
      }
      tracks[referencedTrackIndex].clips[referencedClipIndex] = {
        ...tracks[referencedTrackIndex].clips[referencedClipIndex],
        lengthBars: nextLength,
      };
    }

    return {
      ...pattern,
      clipIds,
      lengthBars,
    };
  });
  let playlistItems = project.playlistItems;
  const nextPlaylistItems = project.playlistItems.map((item) => {
    const lengthBars = patternLengths.get(item.patternId);
    if (lengthBars === undefined) return item;
    const nextLength = Math.min(MAX_BARS - item.startBar, lengthBars);
    if (item.lengthBars === nextLength) return item;
    return { ...item, lengthBars: nextLength };
  });
  if (nextPlaylistItems.some((item, index) => item !== project.playlistItems[index])) {
    playlistItems = nextPlaylistItems;
  }

  const projects = [...library.projects];
  projects[projectIndex] = {
    ...project,
    tracks,
    patterns,
    playlistItems,
    updatedAt,
  };
  return { ...library, projects };
}

export function updateActiveProjectMetadata(
  library: ProjectLibrary,
  patch: ProjectMetadataPatch,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;

  const projects = [...library.projects];
  projects[projectIndex] = {
    ...projects[projectIndex],
    ...patch,
    updatedAt,
  };
  return { ...library, projects };
}

export function updateActiveMixerChannel(
  library: ProjectLibrary,
  channelId: string,
  recipe: (channel: MixerChannel) => void,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];

  let masterChannel = project.masterChannel;
  let mixerChannels = project.mixerChannels;
  if (channelId === "master") {
    masterChannel = structuredClone(project.masterChannel);
    recipe(masterChannel);
  } else {
    const channelIndex = project.mixerChannels.findIndex((channel) => channel.id === channelId);
    if (channelIndex < 0) return library;
    mixerChannels = [...project.mixerChannels];
    const channel = structuredClone(mixerChannels[channelIndex]);
    recipe(channel);
    mixerChannels[channelIndex] = channel;
  }

  const projects = [...library.projects];
  projects[projectIndex] = {
    ...project,
    masterChannel,
    mixerChannels,
    updatedAt,
  };
  return { ...library, projects };
}

export function updateActiveMixerSendLevel(
  library: ProjectLibrary,
  sourceId: string,
  destinationId: string,
  level: number,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const channelIndex = project.mixerChannels.findIndex((channel) => channel.id === sourceId);
  const source = project.mixerChannels[channelIndex];
  const sendIndex = source?.sends.findIndex((send) => send.destinationId === destinationId) ?? -1;
  const send = source?.sends[sendIndex];
  if (!source || !send || sendIndex < 0) return library;

  const nextLevel = Math.max(0, Math.min(1.25, level));
  if (send.level === nextLevel) return library;
  const sends = [...source.sends];
  sends[sendIndex] = { ...send, level: nextLevel };
  const mixerChannels = [...project.mixerChannels];
  mixerChannels[channelIndex] = { ...source, sends };
  const projects = [...library.projects];
  projects[projectIndex] = { ...project, mixerChannels, updatedAt };
  return { ...library, projects };
}

export function updateActiveMixerRouting(
  library: ProjectLibrary,
  sourceId: string,
  recipe: (source: MixerChannel, channels: readonly MixerChannel[]) => void,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const channelIndex = project.mixerChannels.findIndex((channel) => channel.id === sourceId);
  const original = project.mixerChannels[channelIndex];
  if (!original || channelIndex < 0) return library;

  const source = { ...original, sends: original.sends.map((send) => ({ ...send })) };
  const mixerChannels = [...project.mixerChannels];
  mixerChannels[channelIndex] = source;
  recipe(source, mixerChannels);

  const projects = [...library.projects];
  projects[projectIndex] = { ...project, mixerChannels, updatedAt };
  return { ...library, projects };
}

export function updateActiveTrackSettings(
  library: ProjectLibrary,
  trackId: string,
  recipe: (track: Track) => void,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const trackIndex = project.tracks.findIndex((track) => track.id === trackId);
  if (trackIndex < 0) return library;

  const tracks = [...project.tracks];
  const track = structuredClone(tracks[trackIndex]);
  recipe(track);
  tracks[trackIndex] = track;

  const projects = [...library.projects];
  projects[projectIndex] = { ...project, tracks, updatedAt };
  return { ...library, projects };
}

export function updateActiveClip(
  library: ProjectLibrary,
  trackId: string,
  clipId: string,
  recipe: (clip: Clip) => void,
  updatedAt = Date.now(),
): ProjectLibrary {
  const projectIndex = library.projects.findIndex(
    (project) => project.id === library.activeProjectId,
  );
  if (projectIndex < 0) return library;
  const project = library.projects[projectIndex];
  const trackIndex = project.tracks.findIndex((track) => track.id === trackId);
  const sourceTrack = project.tracks[trackIndex];
  const clipIndex = sourceTrack?.clips.findIndex((clip) => clip.id === clipId) ?? -1;
  if (!sourceTrack || clipIndex < 0) return library;

  const tracks = [...project.tracks];
  const targetClips = [...sourceTrack.clips];
  const targetClip = structuredClone(targetClips[clipIndex]);
  recipe(targetClip);
  targetClips[clipIndex] = targetClip;
  tracks[trackIndex] = { ...sourceTrack, clips: targetClips };

  let patterns = project.patterns;
  let playlistItems = project.playlistItems;
  const clonedTrackIndices = new Set([trackIndex]);
  const affectedPatterns = project.patterns.filter(
    (pattern) => pattern.clipIds[trackId] === clipId,
  );

  const resizeReferencedClip = (
    referencedTrackId: string,
    referencedClipId: string,
    lengthBars: number,
  ) => {
    const referencedTrackIndex = tracks.findIndex((track) => track.id === referencedTrackId);
    const referencedTrack = tracks[referencedTrackIndex];
    const referencedClipIndex = referencedTrack?.clips.findIndex(
      (clip) => clip.id === referencedClipId,
    );
    if (!referencedTrack || referencedClipIndex === undefined || referencedClipIndex < 0) return;
    const referencedClip = referencedTrack.clips[referencedClipIndex];
    const nextLength = Math.min(MAX_BARS - referencedClip.startBar, lengthBars);
    if (referencedClip.lengthBars === nextLength) return;

    let nextTrack = referencedTrack;
    if (!clonedTrackIndices.has(referencedTrackIndex)) {
      nextTrack = { ...referencedTrack, clips: [...referencedTrack.clips] };
      tracks[referencedTrackIndex] = nextTrack;
      clonedTrackIndices.add(referencedTrackIndex);
    }
    nextTrack.clips[referencedClipIndex] = {
      ...nextTrack.clips[referencedClipIndex],
      lengthBars: nextLength,
    };
  };

  for (const pattern of affectedPatterns) {
    const referencedClips = Object.entries(pattern.clipIds).flatMap(
      ([referencedTrackId, referencedClipId]) => {
        const clip = tracks
          .find((track) => track.id === referencedTrackId)
          ?.clips.find((candidate) => candidate.id === referencedClipId);
        return clip ? [clip] : [];
      },
    );
    const lengthBars = Math.min(
      MAX_BARS,
      Math.max(1, ...referencedClips.map((clip) => clipPatternLengthSteps(clip) / STEPS_PER_BAR)),
    );
    if (pattern.lengthBars !== lengthBars) {
      if (patterns === project.patterns) patterns = [...project.patterns];
      const patternIndex = project.patterns.indexOf(pattern);
      patterns[patternIndex] = { ...pattern, lengthBars };
    }
    for (const [referencedTrackId, referencedClipId] of Object.entries(pattern.clipIds)) {
      resizeReferencedClip(referencedTrackId, referencedClipId, lengthBars);
    }
    if (project.playlistItems.some((item) => item.patternId === pattern.id)) {
      if (playlistItems === project.playlistItems) playlistItems = [...project.playlistItems];
      playlistItems = playlistItems.map((item) =>
        item.patternId === pattern.id
          ? { ...item, lengthBars: Math.min(MAX_BARS - item.startBar, lengthBars) }
          : item,
      );
    }
  }

  const projects = [...library.projects];
  projects[projectIndex] = {
    ...project,
    tracks,
    patterns,
    playlistItems,
    updatedAt,
  };
  return { ...library, projects };
}
