import { Button } from "@blueprintjs/core";
import type { MidiLayoutNote } from "@tap-daw/midi-layout-preview";
import {
  Playlist,
  type PlaylistAutomationPoint,
  type PlaylistCell,
  type PlaylistChange,
  type PlaylistClip,
  type PlaylistTrack,
} from "@tap-daw/playlist";
import { type ComponentProps, useEffect, useMemo, useState } from "react";
import { automationPreview } from "../automation";
import { automationTargetLabel } from "../automationEditorModel";
import { samplePreviewCollections } from "../midiPreview";
import {
  type AudioAsset,
  type AutomationPoint,
  type DawProject,
  MAX_BARS,
  type PatternGroup,
  type PlaylistAudioItem,
  type PlaylistAutomationItem,
  type PlaylistItem,
  type PlaylistTrackLayout,
  STEPS_PER_BAR,
} from "../model";
import { getSample } from "../storage";

interface PatternPlaylistProps {
  project: DawProject;
  samples: readonly AudioAsset[];
  selectedPatternId: string;
  selectedItemId: string | null;
  selectedItemIds?: readonly string[];
  playheadStep: number;
  editModeShortcutsEnabled?: boolean;
  onSelectPattern: (id: string) => void;
  onOpenChannelRack: (patternId: string) => void;
  onOpenAutomation: (itemId: string) => void;
  onCreatePattern: () => void;
  onAddItem: (patternId: string, bar: number, lane: number) => void;
  onAddAudioItem: (sampleId: string, bar: number, lane: number) => void;
  onMoveItem: (id: string, bar: number, lane: number) => void;
  onSelectItem: (id: string) => void;
  onSelectItems?: (ids: readonly string[]) => void;
  onChangeClips?: (clips: readonly PlaylistClip[], change: PlaylistChange) => void;
  onChangeTracks?: (tracks: readonly PlaylistTrack[]) => void;
  onBeginAutomationEdit?: (itemId: string) => void;
  onAutomationPointsChange?: (itemId: string, points: readonly AutomationPoint[]) => void;
  onDuplicateItem: (id: string, bar?: number, lane?: number) => void;
  onSeek: (step: number) => void;
  onSetLoop: (startStep: number, endStep: number) => void;
  onDisableLoop: () => void;
  onPatternContextMenu: (event: React.MouseEvent, pattern: PatternGroup) => void;
  onItemContextMenu: (
    event: React.MouseEvent | React.PointerEvent,
    item: PlaylistItem | PlaylistAudioItem | PlaylistAutomationItem,
  ) => void;
}

const DEFAULT_TRACK_COLORS = ["#4c565c"];
const VISIBLE_TRACK_COUNT = 256;
const AUDIO_PREVIEW_BINS = 64;
const audioPreviewCache = new Map<string, Promise<readonly number[] | null>>();

export function playlistSampleSources(
  samples: readonly AudioAsset[],
  items: readonly PlaylistAudioItem[],
): AudioAsset[] {
  const samplesById = new Map(samples.map((sample) => [sample.id, sample]));
  const seen = new Set<string>();
  const result: AudioAsset[] = [];
  for (const item of items) {
    if (seen.has(item.sampleId)) continue;
    seen.add(item.sampleId);
    result.push(
      samplesById.get(item.sampleId) ?? {
        id: item.sampleId,
        name: item.name,
        type: "audio",
      },
    );
  }
  return result;
}

type SmoothPlaylistProps = Omit<ComponentProps<typeof Playlist>, "playheadBar"> & {
  playheadStep: number;
};

function SmoothPlaylist({
  playheadStep,
  ...playlistProps
}: SmoothPlaylistProps): React.JSX.Element {
  return <Playlist {...playlistProps} playheadBar={playheadStep / STEPS_PER_BAR} />;
}

function patternBrowserFontSize(name: string): number {
  const length = name.trim().length;
  return Math.max(7, Math.min(10, 10 - Math.max(0, length - 12) * 0.24));
}

function loadAudioPreview(sampleId: string): Promise<readonly number[] | null> {
  const cached = audioPreviewCache.get(sampleId);
  if (cached) return cached;
  const pending = getSample(sampleId)
    .then(async (blob) => {
      if (!blob || typeof OfflineAudioContext === "undefined") return null;
      const context = new OfflineAudioContext(1, 1, 44_100);
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      const preview: number[] = [];
      const blockSize = Math.max(1, Math.floor(buffer.length / AUDIO_PREVIEW_BINS));
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
        buffer.getChannelData(index),
      );
      for (let bin = 0; bin < AUDIO_PREVIEW_BINS; bin += 1) {
        const start = bin * blockSize;
        const end = bin === AUDIO_PREVIEW_BINS - 1 ? buffer.length : start + blockSize;
        let peak = 0;
        for (const channel of channels) {
          for (let index = start; index < end; index += 1)
            peak = Math.max(peak, Math.abs(channel[index] ?? 0));
        }
        preview.push(Math.min(1, peak));
      }
      return preview;
    })
    .catch(() => null);
  audioPreviewCache.set(sampleId, pending);
  return pending;
}

function useAudioPreviews(items: readonly PlaylistAudioItem[]): Record<string, readonly number[]> {
  const [previews, setPreviews] = useState<Record<string, readonly number[]>>({});
  useEffect(() => {
    let disposed = false;
    void Promise.all(
      items.map(async (item) => [item.sampleId, await loadAudioPreview(item.sampleId)] as const),
    ).then((entries) => {
      if (disposed) return;
      setPreviews((current) => {
        const next = { ...current };
        for (const [sampleId, preview] of entries) if (preview) next[sampleId] = preview;
        return next;
      });
    });
    return () => {
      disposed = true;
    };
  }, [items]);
  return previews;
}

function defaultTracks(): PlaylistTrackLayout[] {
  return Array.from({ length: 16 }, (_, lane) => ({
    id: `playlist-track-${lane + 1}`,
    name: `Track ${lane + 1}`,
    color: DEFAULT_TRACK_COLORS[lane % DEFAULT_TRACK_COLORS.length],
  }));
}

const PLAYLIST_MIDI_PREVIEW_BUDGET = 4_096;

function midiNotesForPattern(
  tracks: DawProject["tracks"],
  pattern: PatternGroup,
): MidiLayoutNote[] {
  const clips = tracks.flatMap((track) => {
    const clipId = pattern.clipIds[track.id];
    const clip = track.clips.find((candidate) => candidate.id === clipId);
    return clip ? [clip] : [];
  });
  const drumNotes: MidiLayoutNote[] = [];
  for (const clip of clips) {
    for (const [pad, steps] of clip.drumSteps.entries()) {
      for (const [step, active] of steps.entries()) {
        if (active) drumNotes.push({ step, pitch: 36 + pad, lengthSteps: 0.75 });
      }
    }
  }
  const noteBudget = Math.max(0, PLAYLIST_MIDI_PREVIEW_BUDGET - drumNotes.length);
  return [
    ...samplePreviewCollections(
      clips.map((clip) => clip.notes),
      noteBudget,
    ),
    ...drumNotes,
  ].slice(0, PLAYLIST_MIDI_PREVIEW_BUDGET);
}

function toPlaylistClips(
  project: DawProject,
  audioPreviews: Readonly<Record<string, readonly number[]>>,
  midiNotesByPattern: ReadonlyMap<string, readonly MidiLayoutNote[]>,
): PlaylistClip[] {
  const patterns = new Map(project.patterns.map((pattern) => [pattern.id, pattern]));
  return [
    ...project.playlistItems.flatMap((item) => {
      const pattern = patterns.get(item.patternId);
      return pattern
        ? [
            {
              id: item.id,
              kind: "pattern" as const,
              sourceId: pattern.id,
              name: pattern.name,
              startBar: item.startBar,
              lengthBars: item.lengthBars,
              lane: item.lane,
              muted: item.muted,
              offsetBars: item.offsetBars,
              color: pattern.color,
              sourceLengthBars: pattern.lengthBars,
              midiNotes: midiNotesByPattern.get(pattern.id) ?? [],
            },
          ]
        : [];
    }),
    ...(project.playlistAudioItems ?? []).map((item) => ({
      id: item.id,
      kind: "audio" as const,
      sourceId: item.sampleId,
      name: item.name,
      startBar: item.startBar,
      lengthBars: item.lengthBars,
      lane: item.lane,
      muted: item.muted,
      offsetBars: item.offsetBars,
      sourceLengthBars: item.sourceLengthBars ?? item.lengthBars,
      timeStretch: item.timeStretch,
      stretch: item.stretch,
      color: "#62b8d4",
      gain: item.gain,
      preview: audioPreviews[item.sampleId],
    })),
    ...(project.playlistAutomationItems ?? []).map((item) => ({
      id: item.id,
      kind: "automation" as const,
      name: item.name,
      startBar: item.startBar,
      lengthBars: item.lengthBars,
      lane: item.lane,
      muted: item.muted,
      color: "#f08bb2",
      preview: automationPreview(item),
      automationPoints: item.points.map((point) => ({
        offsetBars: point.offsetBars,
        value:
          item.parameter.maxValue > item.parameter.minValue
            ? (point.value - item.parameter.minValue) /
              (item.parameter.maxValue - item.parameter.minValue)
            : 0.5,
        curve: point.curve,
      })),
    })),
  ];
}

function modelItemForClip(
  project: DawProject,
  clip: PlaylistClip,
): PlaylistItem | PlaylistAudioItem | PlaylistAutomationItem | undefined {
  if (clip.kind === "audio") return project.playlistAudioItems?.find((item) => item.id === clip.id);
  if (clip.kind === "automation")
    return project.playlistAutomationItems?.find((item) => item.id === clip.id);
  return project.playlistItems.find((item) => item.id === clip.id);
}

export function PatternPlaylist({
  project,
  samples,
  selectedPatternId,
  selectedItemId,
  selectedItemIds,
  playheadStep,
  editModeShortcutsEnabled = true,
  onSelectPattern,
  onOpenChannelRack,
  onOpenAutomation,
  onCreatePattern,
  onAddItem,
  onAddAudioItem,
  onMoveItem,
  onSelectItem,
  onSelectItems,
  onChangeClips,
  onChangeTracks,
  onBeginAutomationEdit,
  onAutomationPointsChange,
  onDuplicateItem,
  onSeek,
  onSetLoop,
  onDisableLoop,
  onPatternContextMenu,
  onItemContextMenu,
}: PatternPlaylistProps): React.JSX.Element {
  const audioItems = project.playlistAudioItems ?? [];
  const playlistSamples = useMemo(
    () => playlistSampleSources(samples, audioItems),
    [audioItems, samples],
  );
  const audioPreviews = useAudioPreviews(audioItems);
  const midiNotesByPattern = useMemo(
    () =>
      new Map(
        project.patterns.map((pattern) => [
          pattern.id,
          midiNotesForPattern(project.tracks, pattern),
        ]),
      ),
    [project.patterns, project.tracks],
  );
  const clips = useMemo(
    () => toPlaylistClips(project, audioPreviews, midiNotesByPattern),
    [audioPreviews, midiNotesByPattern, project],
  );
  const tracks = project.playlistTracks ?? defaultTracks();
  const selected = selectedItemIds ?? (selectedItemId ? [selectedItemId] : []);
  const activePattern = project.patterns.find((pattern) => pattern.id === selectedPatternId);

  const selectClips = (ids: readonly string[]) => {
    const primary = ids.at(-1);
    const primaryClip = clips.find((clip) => clip.id === primary);
    if (primaryClip?.kind === "pattern" && primaryClip.sourceId) {
      onSelectPattern(primaryClip.sourceId);
    }
    if (onSelectItems) onSelectItems(ids);
    else if (primary) onSelectItem(primary);
  };

  const handleDrop = (event: React.DragEvent<HTMLCanvasElement>, cell: PlaylistCell) => {
    const itemId = event.dataTransfer.getData("application/x-gridline-playlist-item");
    const patternId = event.dataTransfer.getData("application/x-gridline-pattern");
    const sampleId = event.dataTransfer.getData("application/x-gridline-sample");
    const duplicate =
      event.altKey || event.dataTransfer.getData("application/x-gridline-playlist-copy") === "true";
    if (itemId && duplicate) onDuplicateItem(itemId, cell.bar, cell.lane);
    else if (itemId) onMoveItem(itemId, cell.bar, cell.lane);
    else if (patternId) onAddItem(patternId, cell.bar, cell.lane);
    else if (sampleId) onAddAudioItem(sampleId, cell.bar, cell.lane);
  };

  return (
    <div className="pattern-playlist">
      <aside className="pattern-browser">
        <div className="pattern-browser-heading">
          <span>PATTERNS</span>
          <Button minimal small icon="add" aria-label="New pattern" onClick={onCreatePattern} />
        </div>
        {project.patterns.map((pattern, index) => (
          <button
            type="button"
            draggable
            key={pattern.id}
            className={selectedPatternId === pattern.id ? "is-selected" : ""}
            aria-pressed={selectedPatternId === pattern.id}
            onClick={() => onSelectPattern(pattern.id)}
            onDoubleClick={(event) => {
              event.stopPropagation();
              onOpenChannelRack(pattern.id);
            }}
            onContextMenu={(event) => onPatternContextMenu(event, pattern)}
            onDragStart={(event) =>
              event.dataTransfer.setData("application/x-gridline-pattern", pattern.id)
            }
          >
            <span style={{ background: pattern.color }} />
            <strong
              className="pattern-browser-pattern-name"
              style={{ fontSize: `${patternBrowserFontSize(pattern.name)}px` }}
              title={pattern.name}
            >
              {pattern.name}
            </strong>
            <small>{index + 1}</small>
          </button>
        ))}
        <div className="pattern-browser-heading pattern-browser-section-heading">
          <span>SAMPLES</span>
          <small>{playlistSamples.length}</small>
        </div>
        {playlistSamples.map((sample) => (
          <button
            type="button"
            draggable
            key={sample.id}
            className="pattern-browser-sample"
            title={`Drag ${sample.name} into the playlist`}
            onDragStart={(event) => {
              event.dataTransfer.setData("application/x-gridline-sample", sample.id);
              event.dataTransfer.setData("text/plain", sample.name);
              event.dataTransfer.effectAllowed = "copy";
            }}
          >
            <span aria-hidden="true" />
            <strong>{sample.name}</strong>
            <small>{sample.type || "audio"}</small>
          </button>
        ))}
        <div className="pattern-browser-heading pattern-browser-section-heading">
          <span>AUTOMATION</span>
          <small>{project.playlistAutomationItems.length}</small>
        </div>
        {project.playlistAutomationItems.map((item) => (
          <button
            type="button"
            draggable
            key={item.id}
            className={`pattern-browser-automation${selected.includes(item.id) ? " is-selected" : ""}`}
            aria-pressed={selected.includes(item.id)}
            title={`${automationTargetLabel(project, item)} — drag to duplicate`}
            onClick={() => onSelectItem(item.id)}
            onDoubleClick={() => onOpenAutomation(item.id)}
            onDragStart={(event) => {
              event.dataTransfer.setData("application/x-gridline-playlist-item", item.id);
              event.dataTransfer.setData("application/x-gridline-playlist-copy", "true");
              event.dataTransfer.effectAllowed = "copy";
            }}
          >
            <span aria-hidden="true" />
            <strong>{item.name}</strong>
            <small>AUTO</small>
          </button>
        ))}
      </aside>
      <div className="playlist-canvas-host">
        <SmoothPlaylist
          playheadStep={playheadStep}
          clips={clips}
          tracks={tracks}
          visibleTrackCount={VISIBLE_TRACK_COUNT}
          barCount={MAX_BARS}
          activeClipSource={
            activePattern
              ? {
                  kind: "pattern",
                  sourceId: activePattern.id,
                  name: activePattern.name,
                  color: activePattern.color,
                  lengthBars: activePattern.lengthBars,
                  sourceLengthBars: activePattern.lengthBars,
                  midiNotes: midiNotesByPattern.get(activePattern.id) ?? [],
                }
              : undefined
          }
          selectedClipIds={selected}
          editModeShortcutsEnabled={editModeShortcutsEnabled}
          onSelectedClipIdsChange={selectClips}
          onClipsChange={(next, change) => onChangeClips?.(next, change)}
          onBeginAutomationEdit={onBeginAutomationEdit}
          onAutomationEdit={(clipId, points: readonly PlaylistAutomationPoint[]) => {
            const item = project.playlistAutomationItems.find(
              (candidate) => candidate.id === clipId,
            );
            if (!item) return;
            const range = item.parameter.maxValue - item.parameter.minValue;
            onAutomationPointsChange?.(
              clipId,
              points.map((point) => ({
                offsetBars: point.offsetBars,
                value: item.parameter.minValue + point.value * range,
                curve: point.curve,
              })),
            );
          }}
          onTracksChange={(next) => onChangeTracks?.(next)}
          loop={{
            enabled: project.loopEnabled,
            startBar: project.loopStart,
            endBar: project.loopEnd,
          }}
          onSeekBar={(bar) => onSeek(bar * STEPS_PER_BAR)}
          onLoopChange={(next) => {
            if (!next.enabled) onDisableLoop();
            else onSetLoop(next.startBar * STEPS_PER_BAR, next.endBar * STEPS_PER_BAR);
          }}
          onOpenClip={(clip) => {
            if (clip.kind === "pattern" && clip.sourceId) onOpenChannelRack(clip.sourceId);
            else if (clip.kind === "automation") onOpenAutomation(clip.id);
          }}
          onClipContextMenu={(event, clip) => {
            const item = modelItemForClip(project, clip);
            if (item) onItemContextMenu(event, item);
          }}
          onEmptyDoubleClick={(_, cell) => onAddItem(selectedPatternId, cell.bar, cell.lane)}
          onDropClip={handleDrop}
          initialBarWidth={58}
          initialLaneHeight={38}
          className="playlist-production-canvas"
        />
      </div>
    </div>
  );
}
