import { Button, Tag, Tooltip } from "@blueprintjs/core";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { channelRackMode } from "../channelRackNotes";
import {
  CHANNEL_RACK_INITIAL_VIEWPORT_HEIGHT,
  CHANNEL_RACK_ROW_HEIGHT,
  type ChannelRackVirtualWindow,
  channelRackVirtualWindow,
} from "../channelRackVirtualization";
import type { MixerChannelOption } from "../hooks/useMixerChannelOptions";
import {
  type Clip,
  type PatternGroup,
  STEPS_PER_BAR,
  type SynthInstrumentType,
  type Track,
} from "../model";
import { recordComponentRender } from "../performanceInstrumentation";
import { ChannelNotePreview } from "./ChannelNotePreview";

const CHANNEL_STEPS = Array.from({ length: 16 }, (_, step) => step);

interface ChannelRackProps {
  project: {
    mixerChannels: readonly MixerChannelOption[];
    tracks: Track[];
  };
  pattern: PatternGroup;
  selectedTrackId: string;
  playheadStep: number;
  onSelectTrack: (track: Track, clip: Clip, lane?: number) => void;
  onToggleDrumStep: (
    trackId: string,
    clipId: string,
    lane: number,
    step: number,
    enabled: boolean,
  ) => void;
  onToggleSamplerStep: (trackId: string, clipId: string, step: number, enabled: boolean) => void;
  onBeginStepPaint?: () => void;
  onEndStepPaint?: () => void;
  onCommitStepPaint?: (
    changes: Array<{
      trackId: string;
      clipId: string;
      lane?: number;
      step: number;
      enabled: boolean;
    }>,
  ) => void;
  onPreviewPad: (track: Track, lane: number) => void;
  isDeviceWindowOpen: (track: Track, lane?: number) => boolean;
  onToggleDeviceWindow: (track: Track, lane?: number) => void;
  onOpenPianoRoll: (track: Track, clip: Clip, lane?: number) => void;
  onOpenBrowser: () => void;
  onAddInstrument: (instrument: SynthInstrumentType) => void;
  onAddDrumChannel: () => void;
  onRouteTrack: (trackId: string, mixerChannelId: string) => void;
  onMoveTrack: (trackId: string, targetIndex: number, duplicate: boolean) => void;
  onAddSampler: (sampleId: string) => void;
  onTrackContextMenu: (event: React.MouseEvent, track: Track) => void;
}

interface ChannelRackRow {
  key: string;
  track: Track;
  trackIndex: number;
  clip: Clip;
  lane?: number;
}

const MIXER_ROUTE_DRAG_PIXELS = 7;

export function mixerRouteIndexFromDrag(
  startIndex: number,
  deltaY: number,
  channelCount: number,
): number {
  return Math.max(
    0,
    Math.min(channelCount, startIndex + Math.trunc(-deltaY / MIXER_ROUTE_DRAG_PIXELS)),
  );
}

function MixerRouteControl({
  channels,
  label,
  routeId,
  onRoute,
}: {
  channels: readonly MixerChannelOption[];
  label: string;
  routeId: string;
  onRoute: (routeId: string) => void;
}): React.JSX.Element {
  const routeIndex = Math.max(0, channels.findIndex((channel) => channel.id === routeId) + 1);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const drag = useRef<{
    currentIndex: number;
    pointerId: number;
    startIndex: number;
    startY: number;
  } | null>(null);
  const shownIndex = previewIndex ?? routeIndex;

  const routeAtIndex = (index: number) => {
    const nextRouteId = index === 0 ? "master" : channels[index - 1]?.id;
    if (nextRouteId && nextRouteId !== routeId) onRoute(nextRouteId);
  };

  const finishDrag = (event: React.PointerEvent<HTMLButtonElement>, commit: boolean) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (commit) routeAtIndex(current.currentIndex);
    drag.current = null;
    setPreviewIndex(null);
  };

  return (
    <button
      type="button"
      className="channel-route-control"
      role="spinbutton"
      aria-label={`${label} mixer route`}
      aria-valuemin={0}
      aria-valuemax={channels.length}
      aria-valuenow={shownIndex}
      aria-valuetext={shownIndex === 0 ? "Master" : `Mixer ${shownIndex}`}
      title="Mixer routing — drag up or down"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          currentIndex: routeIndex,
          pointerId: event.pointerId,
          startIndex: routeIndex,
          startY: event.clientY,
        };
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current || current.pointerId !== event.pointerId) return;
        const next = mixerRouteIndexFromDrag(
          current.startIndex,
          event.clientY - current.startY,
          channels.length,
        );
        current.currentIndex = next;
        if (next !== current.startIndex) event.preventDefault();
        setPreviewIndex(next);
      }}
      onPointerUp={(event) => finishDrag(event, true)}
      onPointerCancel={(event) => finishDrag(event, false)}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp") {
          event.preventDefault();
          routeAtIndex(Math.min(channels.length, routeIndex + 1));
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          routeAtIndex(Math.max(0, routeIndex - 1));
        } else if (event.key === "Home") {
          event.preventDefault();
          routeAtIndex(0);
        } else if (event.key === "End") {
          event.preventDefault();
          routeAtIndex(channels.length);
        }
      }}
    >
      {shownIndex === 0 ? "--" : shownIndex}
    </button>
  );
}

function ChannelRackView({
  project,
  pattern,
  selectedTrackId,
  playheadStep,
  onSelectTrack,
  onToggleDrumStep,
  onToggleSamplerStep,
  onBeginStepPaint,
  onEndStepPaint,
  onCommitStepPaint,
  onPreviewPad,
  isDeviceWindowOpen,
  onToggleDeviceWindow,
  onOpenPianoRoll,
  onOpenBrowser,
  onAddInstrument,
  onAddDrumChannel,
  onRouteTrack,
  onMoveTrack,
  onAddSampler,
  onTrackContextMenu,
}: ChannelRackProps): React.JSX.Element {
  recordComponentRender("ChannelRack");
  const localStep = playheadStep % 16;
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [stepPreview, setStepPreview] = useState<Map<string, boolean>>(() => new Map());
  const stepPaint = useRef<{
    trackId: string;
    clipId: string;
    lane?: number;
    enabled: boolean;
    painted: Set<number>;
    changes: Array<{
      trackId: string;
      clipId: string;
      lane?: number;
      step: number;
      enabled: boolean;
    }>;
  } | null>(null);
  const rows = useMemo<ChannelRackRow[]>(() => {
    const nextRows: ChannelRackRow[] = [];
    project.tracks.forEach((track, trackIndex) => {
      const clipId = pattern.clipIds[track.id];
      const clip = track.clips.find((candidate) => candidate.id === clipId);
      if (!clip) return;
      if (track.kind === "drum") {
        track.pads.forEach((pad, lane) => {
          nextRows.push({
            key: `${track.id}-${pad.id}`,
            track,
            trackIndex,
            clip,
            lane,
          });
        });
        return;
      }
      nextRows.push({ key: track.id, track, trackIndex, clip });
    });
    return nextRows;
  }, [pattern.clipIds, project.tracks]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [virtualWindow, setVirtualWindow] = useState<ChannelRackVirtualWindow>(() =>
    channelRackVirtualWindow(rows.length, 0, CHANNEL_RACK_INITIAL_VIEWPORT_HEIGHT),
  );
  const updateVirtualWindow = useCallback(
    (element: HTMLDivElement) => {
      const next = channelRackVirtualWindow(rows.length, element.scrollTop, element.clientHeight);
      setVirtualWindow((current) =>
        current.start === next.start && current.end === next.end ? current : next,
      );
    },
    [rows.length],
  );

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    updateVirtualWindow(element);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => updateVirtualWindow(element));
    observer.observe(element);
    return () => observer.disconnect();
  }, [updateVirtualWindow]);
  const renderedWindow =
    virtualWindow.end <= rows.length
      ? virtualWindow
      : {
          start: Math.max(0, rows.length - (virtualWindow.end - virtualWindow.start)),
          end: rows.length,
        };

  const paintStep = (
    trackId: string,
    clipId: string,
    step: number,
    enabled: boolean,
    lane?: number,
  ) => {
    const gesture = stepPaint.current;
    if (
      !gesture ||
      gesture.trackId !== trackId ||
      gesture.clipId !== clipId ||
      gesture.lane !== lane
    )
      return;
    if (gesture.painted.has(step)) return;
    gesture.painted.add(step);
    const change = { trackId, clipId, lane, step, enabled };
    gesture.changes.push(change);
    setStepPreview((current) => {
      const next = new Map(current);
      next.set(`${trackId}:${clipId}:${lane ?? "sampler"}:${step}`, enabled);
      return next;
    });
  };

  const beginStepPaint = (
    event: React.PointerEvent<HTMLButtonElement>,
    trackId: string,
    clipId: string,
    step: number,
    enabled: boolean,
    lane?: number,
  ) => {
    if (event.button !== 0 && event.button !== 2) return;
    event.preventDefault();
    onBeginStepPaint?.();
    stepPaint.current = {
      trackId,
      clipId,
      lane,
      enabled,
      painted: new Set(),
      changes: [],
    };
    paintStep(trackId, clipId, step, enabled, lane);
  };

  const stopStepPaint = () => {
    const gesture = stepPaint.current;
    if (gesture) {
      if (onCommitStepPaint) onCommitStepPaint(gesture.changes);
      else {
        for (const change of gesture.changes) {
          if (change.lane === undefined)
            onToggleSamplerStep(
              change.trackId,
              change.clipId,
              change.step,
              change.enabled,
            );
          else
            onToggleDrumStep(
              change.trackId,
              change.clipId,
              change.lane,
              change.step,
              change.enabled,
            );
        }
      }
      onEndStepPaint?.();
    }
    stepPaint.current = null;
    setStepPreview(new Map());
  };

  const previewedStep = (
    trackId: string,
    clipId: string,
    step: number,
    enabled: boolean,
    lane?: number,
  ): boolean =>
    stepPreview.get(`${trackId}:${clipId}:${lane ?? "sampler"}:${step}`) ?? enabled;

  const addChannel = (action: () => void) => {
    action();
    setAddMenuOpen(false);
  };

  return (
    <div className="channel-rack-component">
      <div className="window-toolbar">
        <Tag minimal>{pattern.name}</Tag>
        <span>{pattern.lengthBars} bar</span>
      </div>
      {/* biome-ignore lint/a11y: The channel rack is an intentionally pointer-driven DAW drop surface. */}
      <div
        ref={scrollRef}
        className="channel-rack-scroll"
        data-total-rows={rows.length}
        data-visible-start={renderedWindow.start}
        data-visible-end={renderedWindow.end}
        onScroll={(event) => updateVirtualWindow(event.currentTarget)}
        onPointerLeave={stopStepPaint}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("application/x-gridline-sample")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }
          if (event.dataTransfer.types.includes("application/x-gridline-instrument")) {
            event.preventDefault();
            event.dataTransfer.dropEffect = "copy";
          }
        }}
        onDrop={(event) => {
          const sampleId = event.dataTransfer.getData("application/x-gridline-sample");
          const instrument = event.dataTransfer.getData(
            "application/x-gridline-instrument",
          ) as SynthInstrumentType;
          if (!sampleId && !instrument) return;
          event.preventDefault();
          event.stopPropagation();
          if (sampleId) onAddSampler(sampleId);
          else onAddInstrument(instrument);
        }}
      >
        <div
          className="channel-rack-spacer"
          style={{ height: renderedWindow.start * CHANNEL_RACK_ROW_HEIGHT }}
          aria-hidden="true"
        />
        {rows.slice(renderedWindow.start, renderedWindow.end).map((row, visibleIndex) => {
          const rowIndex = renderedWindow.start + visibleIndex;
          const { track, trackIndex, clip, lane } = row;
          const rowClassName = `channel-row ${rowIndex % 2 === 1 ? "is-alternate" : ""} ${selectedTrackId === track.id ? "is-selected" : ""}`;

          if (track.kind === "drum" && lane !== undefined) {
            const pad = track.pads[lane];
            if (!pad) return null;
            return (
              <div key={row.key} className={rowClassName}>
                <button
                  type="button"
                  className={`channel-name ${isDeviceWindowOpen(track, lane) ? "is-device-open" : ""}`}
                  aria-pressed={isDeviceWindowOpen(track, lane)}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData("application/x-gridline-track", track.id);
                    event.dataTransfer.setData(
                      "application/x-gridline-track-copy",
                      event.altKey ? "true" : "false",
                    );
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const trackId = event.dataTransfer.getData("application/x-gridline-track");
                    if (trackId) {
                      onMoveTrack(
                        trackId,
                        trackIndex,
                        event.altKey ||
                          event.dataTransfer.getData("application/x-gridline-track-copy") ===
                            "true",
                      );
                    }
                  }}
                  onContextMenu={(event) => onTrackContextMenu(event, track)}
                  onClick={() => {
                    onSelectTrack(track, clip, lane);
                    onPreviewPad(track, lane);
                    onToggleDeviceWindow(track, lane);
                  }}
                >
                  <span className="channel-led" />
                  <strong>{pad.name}</strong>
                  <small>{track.name}</small>
                </button>
                <div className="channel-step-strip">
                  {CHANNEL_STEPS.map((step) => {
                    const enabled = previewedStep(
                      track.id,
                      clip.id,
                      step,
                      clip.drumSteps[lane][step],
                      lane,
                    );
                    return <button
                      type="button"
                      key={`${pad.id}-step-${step + 1}`}
                      className={`${enabled ? "is-on" : ""} ${localStep === step ? "is-playing" : ""}`}
                      aria-label={`${pad.name}, step ${step + 1}`}
                      aria-pressed={enabled}
                      onPointerDown={(event) =>
                        beginStepPaint(event, track.id, clip.id, step, event.button === 0, lane)
                      }
                      onPointerEnter={() => {
                        const gesture = stepPaint.current;
                        if (gesture) paintStep(track.id, clip.id, step, gesture.enabled, lane);
                      }}
                      onPointerUp={stopStepPaint}
                      onContextMenu={(event) => event.preventDefault()}
                    />;
                  })}
                </div>
                {lane === 0 ? (
                  <MixerRouteControl
                    channels={project.mixerChannels}
                    label={track.name}
                    routeId={track.mixerChannelId}
                    onRoute={(routeId) => onRouteTrack(track.id, routeId)}
                  />
                ) : (
                  <span className="channel-route-placeholder" />
                )}
                <Tooltip content={`Open ${pad.name} in Piano Roll`}>
                  <Button
                    minimal
                    small
                    icon="music"
                    aria-label={`Open ${pad.name} Piano Roll`}
                    onClick={() => onOpenPianoRoll(track, clip, lane)}
                  />
                </Tooltip>
              </div>
            );
          }

          const enabledSteps = new Set(clip.notes.map((note) => note.step));
          return (
            <div key={row.key} className={rowClassName}>
              <button
                type="button"
                className={`channel-name ${isDeviceWindowOpen(track) ? "is-device-open" : ""}`}
                aria-pressed={isDeviceWindowOpen(track)}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("application/x-gridline-track", track.id);
                  event.dataTransfer.setData(
                    "application/x-gridline-track-copy",
                    event.altKey ? "true" : "false",
                  );
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const trackId = event.dataTransfer.getData("application/x-gridline-track");
                  if (trackId) {
                    onMoveTrack(
                      trackId,
                      trackIndex,
                      event.altKey ||
                        event.dataTransfer.getData("application/x-gridline-track-copy") === "true",
                    );
                  }
                }}
                onContextMenu={(event) => onTrackContextMenu(event, track)}
                onClick={() => {
                  onSelectTrack(track, clip);
                  onToggleDeviceWindow(track);
                }}
              >
                <span className="channel-led" style={{ background: track.color }} />
                <strong>{track.name}</strong>
                <small>
                  {track.synth.instrument === "sampler"
                    ? "SAMPLER"
                    : track.synth.instrument === "webler"
                      ? "WEBLER"
                      : track.synth.instrument === "siren"
                        ? "SIREN"
                        : track.synth.instrument === "gridline-simple-synth"
                          ? "GRIDLINE"
                          : "MONOLITE"}
                </small>
              </button>
              {channelRackMode(track, clip) === "steps" ? (
                <div className="channel-step-strip sampler-steps">
                  {CHANNEL_STEPS.map((step) => {
                    const enabled = previewedStep(
                      track.id,
                      clip.id,
                      step,
                      enabledSteps.has(step),
                    );
                    return (
                      <button
                        type="button"
                        key={`${track.id}-step-${step + 1}`}
                        className={`${enabled ? "is-on" : ""} ${localStep === step ? "is-playing" : ""}`}
                        aria-label={`${track.name}, step ${step + 1}`}
                        aria-pressed={enabled}
                        onPointerDown={(event) =>
                          beginStepPaint(event, track.id, clip.id, step, event.button === 0)
                        }
                        onPointerEnter={() => {
                          const gesture = stepPaint.current;
                          if (gesture) paintStep(track.id, clip.id, step, gesture.enabled);
                        }}
                        onPointerUp={stopStepPaint}
                        onContextMenu={(event) => event.preventDefault()}
                      />
                    );
                  })}
                </div>
              ) : (
                <ChannelNotePreview
                  notes={clip.notes}
                  totalSteps={Math.max(STEPS_PER_BAR, clip.lengthBars * STEPS_PER_BAR)}
                  playheadStep={playheadStep - clip.startBar * STEPS_PER_BAR}
                  trackColor={track.color}
                  label={track.name}
                  renderMode="image"
                  onOpen={() => onOpenPianoRoll(track, clip)}
                />
              )}
              <MixerRouteControl
                channels={project.mixerChannels}
                label={track.name}
                routeId={track.mixerChannelId}
                onRoute={(routeId) => onRouteTrack(track.id, routeId)}
              />
              <Tooltip content="Open Piano Roll">
                <Button
                  minimal
                  small
                  icon="music"
                  aria-label={`Open ${track.name} Piano Roll`}
                  onClick={() => onOpenPianoRoll(track, clip)}
                />
              </Tooltip>
            </div>
          );
        })}
        <div
          className="channel-rack-spacer"
          style={{ height: (rows.length - renderedWindow.end) * CHANNEL_RACK_ROW_HEIGHT }}
          aria-hidden="true"
        />
      </div>
      <div className="channel-rack-add">
        <Button
          small
          icon="plus"
          text="Add"
          aria-expanded={addMenuOpen}
          onClick={() => setAddMenuOpen((open) => !open)}
        />
        {addMenuOpen && (
          <div className="channel-add-menu" role="menu" aria-label="Add channel">
            <button type="button" role="menuitem" onClick={() => addChannel(onOpenBrowser)}>
              More plugins…
            </button>
            <span>Drum</span>
            <button type="button" role="menuitem" onClick={() => addChannel(onAddDrumChannel)}>
              Drum machine
            </button>
            <span>Sampler</span>
            <button
              type="button"
              role="menuitem"
              onClick={() => addChannel(() => onAddInstrument("sampler"))}
            >
              Sampler
            </button>
            <span>Synth</span>
            <button
              type="button"
              role="menuitem"
              onClick={() => addChannel(() => onAddInstrument("siren"))}
            >
              Siren
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => addChannel(() => onAddInstrument("gridline-simple-synth"))}
            >
              Gridline Simple Synth
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => addChannel(() => onAddInstrument("webler"))}
            >
              Webler
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => addChannel(() => onAddInstrument("monolite"))}
            >
              MonoLite
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export const ChannelRack = memo(ChannelRackView);
