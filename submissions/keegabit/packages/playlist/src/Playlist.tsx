import { Menu, MenuDivider, MenuItem } from "@blueprintjs/core";
import { PipMinimap } from "@tap-daw/minimap";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { PlaylistClipIndex } from "./ClipIndex";
import {
  clipsInRange,
  createPlaylistClip,
  deletePlaylistClips,
  duplicatePlaylistClipsInPlace,
  movePlaylistClips,
  type PlaylistEditBounds,
  resizePlaylistClip,
  slicePlaylistClip,
  slipPlaylistClips,
  togglePlaylistClipMute,
} from "./editing";
import {
  clamp,
  clipRectangle,
  contentSize,
  contentTrackHeight,
  DEFAULT_PLAYLIST_BAR_WIDTH,
  DEFAULT_PLAYLIST_HEADER_WIDTH,
  DEFAULT_PLAYLIST_LANE_HEIGHT,
  DEFAULT_PLAYLIST_RULER_HEIGHT,
  laneAtContentY,
  laneHeightFor,
  laneTop,
  loopRange,
  MAX_PLAYLIST_BAR_WIDTH,
  MIN_PLAYLIST_BAR_WIDTH,
  minimumPlaylistBarWidth,
  type PlaylistCell,
  type PlaylistPoint,
  type PlaylistRectangle,
  type PlaylistView,
  playlistTimelineEndForClips,
  pointToCell,
  pointToRulerBar,
  resizeAnchorScrollOffset,
  rulerBarFromX,
  snap,
} from "./geometry";
import { minimapViewportForView, renderPlaylistMinimap } from "./minimap";
import { PlaylistScrollbar } from "./PlaylistScrollbar";
import { renderPlaylistCanvas, renderPlaylistOverlayCanvas } from "./renderCanvas";
import { buildPlaylistScene } from "./scene";
import {
  DEFAULT_PLAYLIST_THEME,
  DEFAULT_PLAYLIST_VISUAL_OPTIONS,
  type PlaylistAutomationPoint,
  type PlaylistChange,
  type PlaylistClip,
  type PlaylistLoop,
  type PlaylistMarker,
  type PlaylistRenderStats,
  type PlaylistTheme,
  type PlaylistTool,
  type PlaylistTrack,
  type PlaylistVisualOptions,
} from "./types";

const SNAP_OPTIONS = [
  { id: "none", label: "None", bars: 0 },
  { id: "sixteenth", label: "1/16 bar", bars: 1 / 16 },
  { id: "eighth", label: "1/8 bar", bars: 1 / 8 },
  { id: "quarter", label: "1/4 bar", bars: 1 / 4 },
  { id: "half", label: "1/2 bar", bars: 1 / 2 },
  { id: "bar", label: "Bar", bars: 1 },
  { id: "two-bars", label: "2 bars", bars: 2 },
] as const;

const PLAYLIST_STEP_BARS = 1 / 16;
const PLAYLIST_TRAILING_EMPTY_BARS = 3;
// A bar contains 16 steps; the ruler playhead can move in quarter-step increments.
const PLAYHEAD_STEP_BARS = 1 / 64;
// Alt+Ctrl provides a fine 1/16-step selection grid: 16 steps × 16 subdivisions.
const FINE_SELECTION_STEP_BARS = 1 / 256;

type Gesture =
  | {
      kind: "automation-point" | "automation-curve";
      pointerId: number;
      clipId: string;
      index: number;
      source: readonly PlaylistAutomationPoint[];
    }
  | {
      kind: "move" | "resize" | "slip";
      pointerId: number;
      origin: PlaylistPoint;
      originScrollLeft: number;
      edge?: "left" | "right";
      source: readonly PlaylistClip[];
      ids: ReadonlySet<string>;
    }
  | {
      kind: "marquee";
      pointerId: number;
      origin: PlaylistPoint;
      current: PlaylistPoint;
      additive: boolean;
      original: readonly string[];
      clickToggleId?: string;
      moved?: boolean;
    }
  | { kind: "erase" | "paint"; pointerId: number; ids: Set<string> }
  | { kind: "preview"; pointerId: number; bar: number; clipIds: readonly string[] }
  | { kind: "seek"; pointerId: number }
  | {
      kind: "row-resize";
      pointerId: number;
      lane: number;
      originY: number;
      startHeight: number;
    }
  | {
      kind: "pan";
      pointerId: number;
      origin: PlaylistPoint;
      startScrollLeft: number;
      startScrollTop: number;
    }
  | {
      kind: "loop";
      pointerId: number;
      anchorBar: number;
      currentBar: number;
      quantum: number;
    };

interface TrackContextMenu {
  x: number;
  y: number;
  lane: number;
}

type PlaylistCursor = "default" | "pointer" | "ew-resize" | "ns-resize" | "col-resize" | "grabbing";

export interface PlaylistClipSource {
  kind: "pattern" | "audio" | "automation";
  name: string;
  color?: string;
  sourceId?: string;
  lengthBars?: number;
  sourceLengthBars?: number;
  preview?: readonly number[];
  midiNotes?: PlaylistClip["midiNotes"];
}

export interface PlaylistProps {
  clips: readonly PlaylistClip[];
  tracks: readonly PlaylistTrack[];
  /** Number of visible lanes; lanes without a track object remain virtual and neutral. */
  visibleTrackCount?: number;
  barCount: number;
  activeClipSource?: PlaylistClipSource;
  selectedClipIds?: readonly string[];
  onClipsChange?: (clips: readonly PlaylistClip[], change: PlaylistChange) => void;
  onBeginAutomationEdit?: (clipId: string) => void;
  onAutomationEdit?: (clipId: string, points: readonly PlaylistAutomationPoint[]) => void;
  onSelectedClipIdsChange?: (ids: readonly string[]) => void;
  onTracksChange?: (tracks: readonly PlaylistTrack[]) => void;
  onTrackSelect?: (trackId: string) => void;
  playheadBar?: number;
  loop?: PlaylistLoop;
  markers?: readonly PlaylistMarker[];
  timelineSelection?: { startBar: number; endBar: number };
  onSeekBar?: (bar: number) => void;
  onLoopChange?: (loop: PlaylistLoop) => void;
  onOpenClip?: (clip: PlaylistClip) => void;
  onDropClip?: (event: React.DragEvent<HTMLCanvasElement>, cell: PlaylistCell) => void;
  onClipContextMenu?: (
    event: React.MouseEvent<HTMLCanvasElement> | React.PointerEvent<HTMLCanvasElement>,
    clip: PlaylistClip,
  ) => void;
  onEmptyDoubleClick?: (event: React.MouseEvent<HTMLCanvasElement>, cell: PlaylistCell) => void;
  onPreviewBar?: (bar: number, clips: readonly PlaylistClip[]) => void;
  onPreviewBarEnd?: () => void;
  onRenderStats?: (stats: PlaylistRenderStats) => void;
  showToolbar?: boolean;
  showMinimap?: boolean;
  editModeShortcutsEnabled?: boolean;
  initialTool?: PlaylistTool;
  initialSnapBars?: number;
  initialBarWidth?: number;
  initialLaneHeight?: number;
  visualOptions?: Partial<PlaylistVisualOptions>;
  theme?: Partial<PlaylistTheme>;
  className?: string;
  idFactory?: () => string;
}

function selectionRectangle(origin: PlaylistPoint, current: PlaylistPoint): PlaylistRectangle {
  return {
    x: Math.min(origin.x, current.x),
    y: Math.min(origin.y, current.y),
    width: Math.abs(current.x - origin.x),
    height: Math.abs(current.y - origin.y),
  };
}

export function Playlist({
  clips,
  tracks,
  visibleTrackCount,
  barCount,
  activeClipSource,
  selectedClipIds,
  onClipsChange,
  onBeginAutomationEdit,
  onAutomationEdit,
  onSelectedClipIdsChange,
  onTrackSelect,
  onTracksChange,
  playheadBar,
  loop,
  markers,
  timelineSelection,
  onSeekBar,
  onLoopChange,
  onOpenClip,
  onDropClip,
  onClipContextMenu,
  onEmptyDoubleClick,
  onPreviewBar,
  onPreviewBarEnd,
  onRenderStats,
  showToolbar = true,
  showMinimap = false,
  editModeShortcutsEnabled = true,
  initialTool = "draw",
  initialSnapBars = 1 / 4,
  initialBarWidth = DEFAULT_PLAYLIST_BAR_WIDTH,
  initialLaneHeight = DEFAULT_PLAYLIST_LANE_HEIGHT,
  visualOptions,
  theme,
  className = "",
  idFactory = () => crypto.randomUUID(),
}: PlaylistProps): React.JSX.Element {
  const [tool, setTool] = useState<PlaylistTool>(initialTool);
  const [snapBars, setSnapBars] = useState(initialSnapBars);
  const [barWidth, setBarWidth] = useState(initialBarWidth);
  const laneHeight = initialLaneHeight;
  const trackCount = Math.max(1, visibleTrackCount ?? 0, tracks.length);
  const [trackHeights, setTrackHeights] = useState<readonly number[]>(() =>
    Array.from({ length: trackCount }, (_, lane) => tracks[lane]?.height ?? initialLaneHeight),
  );
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scroll, setScroll] = useState({ left: 0, top: 0 });
  const [canvasCursor, setCanvasCursor] = useState<PlaylistCursor>("default");
  const [previewClips, setPreviewClips] = useState<readonly PlaylistClip[] | null>(null);
  const [slicePreview, setSlicePreview] = useState<{
    clipId: string;
    bar: number;
  } | null>(null);
  const [previewedClipIds, setPreviewedClipIds] = useState<readonly string[]>([]);
  const [previewPlayheadBar, setPreviewPlayheadBar] = useState<number>();
  const [manualTimelineEnd, setManualTimelineEnd] = useState(0);
  const [extendedZoomOut, setExtendedZoomOut] = useState(false);
  const [loopPreviewSelection, setLoopPreviewSelection] = useState<{
    startBar: number;
    endBar: number;
  } | null>(null);
  const [marquee, setMarquee] = useState<PlaylistRectangle | null>(null);
  const [fitViewActive, setFitViewActive] = useState(false);
  const [trackContextMenu, setTrackContextMenu] = useState<TrackContextMenu | null>(null);
  useEffect(() => {
    if (tool !== "slice") setSlicePreview(null);
  }, [tool]);
  const previousViewRef = useRef<{
    barWidth: number;
    trackHeights: readonly number[];
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [internalSelection, setInternalSelection] = useState<readonly string[]>(
    selectedClipIds ?? [],
  );
  const rootRef = useRef<HTMLElement>(null);
  const scrollportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const interactionCanvasRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const workingRef = useRef<readonly PlaylistClip[]>(clips);
  const selected = selectedClipIds ?? internalSelection;
  const displayedClips = previewClips ?? clips;
  const automaticTimelineEnd = playlistTimelineEndForClips(
    clips,
    Math.max(1, barCount),
    7,
    PLAYLIST_TRAILING_EMPTY_BARS,
  );
  const maximumBarWidth = Math.max(
    MAX_PLAYLIST_BAR_WIDTH,
    Math.max(0, size.width - DEFAULT_PLAYLIST_HEADER_WIDTH),
  );
  const timelineBarCount = Math.min(
    Math.max(automaticTimelineEnd, manualTimelineEnd),
    Math.max(1, barCount),
  );
  const timelineMinimumBars = Math.max(1, timelineBarCount);
  const initialMinimumBars = Math.min(7, timelineMinimumBars);
  const minimumBarWidth = extendedZoomOut
    ? minimumPlaylistBarWidth(size.width, DEFAULT_PLAYLIST_HEADER_WIDTH, timelineMinimumBars)
    : minimumPlaylistBarWidth(size.width, DEFAULT_PLAYLIST_HEADER_WIDTH, initialMinimumBars);
  const resolvedBarWidth = fitViewActive ? barWidth : Math.max(barWidth, minimumBarWidth);
  const view = useMemo<PlaylistView>(
    () => ({
      width: size.width,
      height: size.height,
      scrollLeft: scroll.left,
      scrollTop: scroll.top,
      barWidth: resolvedBarWidth,
      laneHeight,
      headerWidth: DEFAULT_PLAYLIST_HEADER_WIDTH,
      rulerHeight: DEFAULT_PLAYLIST_RULER_HEIGHT,
      barCount: timelineBarCount,
      trackCount,
      laneHeights: trackHeights,
    }),
    [
      laneHeight,
      resolvedBarWidth,
      scroll,
      size.height,
      size.width,
      trackCount,
      trackHeights,
      timelineBarCount,
    ],
  );
  const bounds = useMemo<PlaylistEditBounds>(
    () => ({ barCount: view.barCount, trackCount, minLengthBars: 1 / 16 }),
    [trackCount, view.barCount],
  );
  const index = useMemo(() => new PlaylistClipIndex(clips), [clips]);
  const displayedIndex = useMemo(() => new PlaylistClipIndex(displayedClips), [displayedClips]);
  const visual = useMemo(
    () => ({ ...DEFAULT_PLAYLIST_VISUAL_OPTIONS, ...visualOptions }),
    [visualOptions],
  );
  const effectiveTheme = useMemo(() => ({ ...DEFAULT_PLAYLIST_THEME, ...theme }), [theme]);
  const snapLabel =
    SNAP_OPTIONS.find((option) => option.bars === snapBars)?.label ?? `${snapBars} bars`;

  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    const measure = () =>
      setSize({
        width: element.clientWidth,
        height: element.clientHeight - (showToolbar ? 38 : 0),
      });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [showToolbar]);

  useEffect(() => {
    workingRef.current = clips;
  }, [clips]);

  useEffect(() => {
    setTrackHeights((current) =>
      Array.from(
        { length: Math.max(1, visibleTrackCount ?? 0, tracks.length) },
        (_, lane) => tracks[lane]?.height ?? current[lane] ?? initialLaneHeight,
      ),
    );
  }, [initialLaneHeight, tracks, visibleTrackCount]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || view.width <= 0 || view.height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(view.width * dpr));
    const pixelHeight = Math.max(1, Math.round(view.height * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const cssWidth = `${view.width}px`;
    const cssHeight = `${view.height}px`;
    if (canvas.style.width !== cssWidth) canvas.style.width = cssWidth;
    if (canvas.style.height !== cssHeight) canvas.style.height = cssHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const scene = buildPlaylistScene(displayedIndex, view);
    const stats = renderPlaylistCanvas(context, {
      scene,
      totalClips: displayedClips.length,
      view,
      tracks,
      stepsPerBar: 16,
      selectedClipIds: new Set(selected),
      previewedClipIds: new Set(previewedClipIds),
      loop: loopPreviewSelection ? { enabled: true, ...loopPreviewSelection } : loop,
      markers,
      timelineSelection: loopPreviewSelection ?? timelineSelection,
      hover: null,
      selectionRectangle: marquee,
      slicePreview,
      activeClipSource,
      visualOptions: visual,
      theme: effectiveTheme,
    });
    canvas.dataset.drawCalls = String(stats.drawCalls);
    canvas.dataset.frameMs = stats.frameMs.toFixed(3);
    canvas.dataset.totalClips = String(stats.totalClips);
    canvas.dataset.visibleClips = String(stats.visibleClips);
    canvas.dataset.maxDrawCalls = String(
      Math.max(Number(canvas.dataset.maxDrawCalls ?? 0), stats.drawCalls),
    );
    canvas.dataset.maxFrameMs = Math.max(
      Number(canvas.dataset.maxFrameMs ?? 0),
      stats.frameMs,
    ).toFixed(3);
    canvas.dataset.maxVisibleClips = String(
      Math.max(Number(canvas.dataset.maxVisibleClips ?? 0), stats.visibleClips),
    );
    onRenderStats?.(stats);
  }, [
    activeClipSource,
    displayedClips,
    displayedIndex,
    effectiveTheme,
    loop,
    marquee,
    markers,
    onRenderStats,
    previewedClipIds,
    selected,
    slicePreview,
    loopPreviewSelection,
    timelineSelection,
    tracks,
    view,
    visual,
  ]);

  useEffect(() => {
    const canvas = interactionCanvasRef.current;
    if (!canvas || view.width <= 0 || view.height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.max(1, Math.round(view.width * dpr));
    const pixelHeight = Math.max(1, Math.round(view.height * dpr));
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    const cssWidth = `${view.width}px`;
    const cssHeight = `${view.height}px`;
    if (canvas.style.width !== cssWidth) canvas.style.width = cssWidth;
    if (canvas.style.height !== cssHeight) canvas.style.height = cssHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    const resolvedPlayheadBar = previewPlayheadBar ?? playheadBar;
    const stats = renderPlaylistOverlayCanvas(context, {
      view,
      playheadBar: resolvedPlayheadBar,
      visualOptions: visual,
      theme: effectiveTheme,
    });
    canvas.dataset.drawCalls = String(stats.drawCalls);
    canvas.dataset.frameMs = stats.frameMs.toFixed(3);
    if (resolvedPlayheadBar === undefined) delete canvas.dataset.playheadBar;
    else canvas.dataset.playheadBar = String(resolvedPlayheadBar);
  }, [effectiveTheme, playheadBar, previewPlayheadBar, view, visual]);

  const setSelection = useCallback(
    (ids: readonly string[]) => {
      setInternalSelection(ids);
      onSelectedClipIdsChange?.(ids);
    },
    [onSelectedClipIdsChange],
  );
  const emit = useCallback(
    (next: readonly PlaylistClip[], reason: PlaylistChange["reason"], ids: readonly string[]) => {
      workingRef.current = next;
      setPreviewClips(null);
      if (reason === "move" || reason === "delete" || reason === "slice") {
        const nextAutomaticEnd = playlistTimelineEndForClips(
          next,
          Math.max(1, barCount),
          7,
          PLAYLIST_TRAILING_EMPTY_BARS,
        );
        setManualTimelineEnd((current) => Math.min(current, nextAutomaticEnd));
      }
      onClipsChange?.(next, { reason, affectedClipIds: ids });
    },
    [barCount, onClipsChange],
  );
  const pointFromEvent = (
    event: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>,
  ): PlaylistPoint => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const previewAtBar = (bar: number) => {
    const next = displayedIndex.query(0, trackCount - 1, bar, bar + 1e-9);
    setPreviewedClipIds(next.map((clip) => clip.id));
    setPreviewPlayheadBar(bar);
    onPreviewBar?.(bar, next);
  };
  const loopBarAt = (bar: number, quantum: number): number =>
    clamp(snap(bar, quantum, "round"), 0, Math.max(0, view.barCount - quantum));
  const hitAt = (point: PlaylistPoint): PlaylistClip | null => {
    const cell = pointToCell(point, view);
    return cell ? index.hit(cell.lane, cell.bar) : null;
  };
  const sliceTargetAt = (
    point: PlaylistPoint,
    quantum = PLAYHEAD_STEP_BARS,
  ): { clipId: string; bar: number } | null => {
    const cell = pointToCell(point, view);
    const hit = cell ? index.hit(cell.lane, cell.bar) : null;
    if (!cell || !hit) return null;
    const bar = snap(cell.bar, quantum, "round");
    const localBar = bar - hit.startBar;
    return localBar > 0.001 && localBar < hit.lengthBars - 0.001 ? { clipId: hit.id, bar } : null;
  };
  const updateSlicePreview = (point: PlaylistPoint, quantum = PLAYHEAD_STEP_BARS) => {
    const next = sliceTargetAt(point, quantum);
    setSlicePreview((current) =>
      current?.clipId === next?.clipId && current?.bar === next?.bar ? current : next,
    );
    return next;
  };
  const sliceAtPoint = (point: PlaylistPoint, quantum = PLAYHEAD_STEP_BARS): boolean => {
    const target = updateSlicePreview(point, quantum);
    if (!target) return false;
    const next = slicePlaylistClip(clips, target.clipId, target.bar, idFactory);
    const createdIds = next
      .filter((clip) => !clips.some((current) => current.id === clip.id))
      .map((clip) => clip.id);
    if (!createdIds.length) return false;
    emit(next, "slice", [target.clipId, ...createdIds]);
    setSelection([target.clipId, ...createdIds]);
    setSlicePreview(null);
    return true;
  };
  const rowResizeLaneAt = (point: PlaylistPoint): number | null => {
    if (point.x >= view.headerWidth || point.y < view.rulerHeight) return null;
    const contentY = point.y - view.rulerHeight + view.scrollTop;
    const lane = laneAtContentY(contentY, view);
    const top = laneTop(lane, view);
    if (lane > 0 && Math.abs(contentY - top) <= 6) return lane - 1;
    if (Math.abs(contentY - (top + laneHeightFor(lane, view))) <= 6) return lane;
    return null;
  };
  const trackMuteIndicatorAt = (point: PlaylistPoint): number | null => {
    if (point.x >= view.headerWidth || point.y < view.rulerHeight) return null;
    const contentY = point.y - view.rulerHeight + view.scrollTop;
    const lane = laneAtContentY(contentY, view);
    if (!tracks[lane]) return null;
    const indicatorX = view.headerWidth - 14;
    const indicatorY =
      view.rulerHeight + laneTop(lane, view) - view.scrollTop + laneHeightFor(lane, view) / 2;
    return Math.hypot(point.x - indicatorX, point.y - indicatorY) <= 10 ? lane : null;
  };
  const updateTrackHeight = (lane: number, height: number) => {
    if (tracks[lane]?.locked) return;
    const nextHeights = trackHeights.map((current, index) => (index === lane ? height : current));
    setTrackHeights(nextHeights);
    onTracksChange?.(tracks.map((track, index) => ({ ...track, height: nextHeights[index] })));
  };
  const commitTracks = (nextTracks: readonly PlaylistTrack[], nextClips = clips) => {
    setTrackHeights(
      nextTracks.map((track, lane) => track.height ?? trackHeights[lane] ?? laneHeight),
    );
    onTracksChange?.(nextTracks);
    if (nextClips !== clips) {
      onClipsChange?.(nextClips, {
        reason: "move",
        affectedClipIds: nextClips
          .filter((clip, index) => clip !== clips[index])
          .map((clip) => clip.id),
      });
    }
    setTrackContextMenu(null);
  };
  const insertTrack = (lane: number) => {
    const palette = ["#4c565c"];
    const track: PlaylistTrack = {
      id: idFactory(),
      name: `Track ${tracks.length + 1}`,
      color: palette[lane % palette.length],
      height: initialLaneHeight,
    };
    const nextTracks = [...tracks.slice(0, lane), track, ...tracks.slice(lane)];
    const nextClips = clips.map((clip) =>
      clip.lane >= lane ? { ...clip, lane: clip.lane + 1 } : clip,
    );
    commitTracks(nextTracks, nextClips);
  };
  const cloneTrack = (lane: number) => {
    const source = tracks[lane];
    if (!source) return;
    const clone: PlaylistTrack = { ...source, id: idFactory(), name: `${source.name} copy` };
    const nextTracks = [...tracks.slice(0, lane + 1), clone, ...tracks.slice(lane + 1)];
    const nextClips = [
      ...clips,
      ...clips
        .filter((clip) => clip.lane === lane)
        .map((clip) => ({ ...clip, id: idFactory(), lane: lane + 1 })),
    ];
    commitTracks(nextTracks, nextClips);
  };
  const deleteTrack = (lane: number) => {
    if (tracks.length <= 1) return;
    const nextTracks = tracks.filter((_, index) => index !== lane);
    const nextClips = clips
      .filter((clip) => clip.lane !== lane)
      .map((clip) => (clip.lane > lane ? { ...clip, lane: clip.lane - 1 } : clip));
    commitTracks(nextTracks, nextClips);
  };
  const moveTrack = (lane: number, direction: -1 | 1) => {
    const target = lane + direction;
    if (target < 0 || target >= tracks.length) return;
    const nextTracks = [...tracks];
    [nextTracks[lane], nextTracks[target]] = [nextTracks[target], nextTracks[lane]];
    const nextClips = clips.map((clip) =>
      clip.lane === lane
        ? { ...clip, lane: target }
        : clip.lane === target
          ? { ...clip, lane }
          : clip,
    );
    commitTracks(nextTracks, nextClips);
  };
  const toggleTrackLock = (lane: number) => {
    const nextTracks = tracks.map((track, index) =>
      index === lane ? { ...track, locked: !track.locked } : track,
    );
    commitTracks(nextTracks);
  };
  const toggleTrackMute = (lane: number) => {
    const nextTracks = tracks.map((track, index) =>
      index === lane ? { ...track, muted: !track.muted } : track,
    );
    commitTracks(nextTracks);
  };
  const changeTrackColor = (lane: number, color: string) => {
    onTracksChange?.(tracks.map((track, index) => (index === lane ? { ...track, color } : track)));
  };
  const resizeEdgeAt = (point: PlaylistPoint): "left" | "right" | null => {
    const hit = hitAt(point);
    if (!hit) return null;
    const rect = clipRectangle(hit, view);
    if (Math.abs(point.x - (rect.x + rect.width)) <= 8) return "right";
    if (Math.abs(point.x - rect.x) <= 8) return "left";
    return null;
  };
  const automationHandleAt = (
    point: PlaylistPoint,
  ): {
    kind: "automation-point" | "automation-curve";
    clip: PlaylistClip;
    index: number;
  } | null => {
    const clip = hitAt(point);
    if (
      !clip ||
      clip.kind !== "automation" ||
      !selected.includes(clip.id) ||
      !clip.automationPoints?.length
    )
      return null;
    const rect = clipRectangle(clip, view);
    const headerHeight = Math.min(Math.max(6, Math.round(rect.height * 0.2)), rect.height);
    const bodyY = rect.y + headerHeight;
    const bodyHeight = Math.max(1, rect.height - headerHeight);
    const position = (automationPoint: PlaylistAutomationPoint) => ({
      x:
        rect.x +
        (automationPoint.offsetBars / Math.max(Number.EPSILON, clip.lengthBars)) * rect.width,
      y: bodyY + (1 - clamp(automationPoint.value, 0, 1)) * bodyHeight,
    });
    for (let index = 0; index < clip.automationPoints.length; index += 1) {
      const handle = position(clip.automationPoints[index]);
      if (Math.hypot(point.x - handle.x, point.y - handle.y) <= 8)
        return { kind: "automation-point", clip, index };
    }
    for (let index = 0; index < clip.automationPoints.length - 1; index += 1) {
      const left = clip.automationPoints[index];
      const right = clip.automationPoints[index + 1];
      const linear = (left.value + right.value) / 2;
      const value = clamp(linear + (left.curve ?? 0) * 0.5, 0, 1);
      const handle = {
        x: rect.x + ((left.offsetBars + right.offsetBars) / 2 / clip.lengthBars) * rect.width,
        y: bodyY + (1 - value) * bodyHeight,
      };
      if (Math.hypot(point.x - handle.x, point.y - handle.y) <= 8)
        return { kind: "automation-curve", clip, index };
    }
    return null;
  };
  const cursorAt = (point: PlaylistPoint): PlaylistCursor => {
    if (trackMuteIndicatorAt(point) !== null) return "pointer";
    if (rowResizeLaneAt(point) !== null) return "ns-resize";
    if (tool === "slice" && sliceTargetAt(point)) return "col-resize";
    if (automationHandleAt(point)) return "ns-resize";
    const hit = hitAt(point);
    if (!hit) return "default";
    if ((tool === "draw" || tool === "paint") && resizeEdgeAt(point)) return "ew-resize";
    return "pointer";
  };
  const clipMenuAt = (point: PlaylistPoint): PlaylistClip | null => {
    const hit = hitAt(point);
    if (!hit) return null;
    const rect = clipRectangle(hit, view);
    const headerHeight = Math.min(Math.max(6, Math.round(rect.height * 0.2)), rect.height);
    const menuWidth = Math.min(18, rect.width);
    return point.x >= rect.x &&
      point.x <= rect.x + menuWidth &&
      point.y >= rect.y &&
      point.y <= rect.y + headerHeight
      ? hit
      : null;
  };
  const clipIds = new Set(selected);
  const beginPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    event.preventDefault();
    rootRef.current?.focus({ preventScroll: true });
    const point = pointFromEvent(event);
    if (event.button === 1) {
      const scrollport = scrollportRef.current;
      gestureRef.current = {
        kind: "pan",
        pointerId: event.pointerId,
        origin: point,
        startScrollLeft: scrollport?.scrollLeft ?? scroll.left,
        startScrollTop: scrollport?.scrollTop ?? scroll.top,
      };
      setCanvasCursor("grabbing");
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    setCanvasCursor(cursorAt(point));
    const rowResizeLane = rowResizeLaneAt(point);
    if (event.button === 0 && rowResizeLane !== null) {
      gestureRef.current = {
        kind: "row-resize",
        pointerId: event.pointerId,
        lane: rowResizeLane,
        originY: point.y,
        startHeight: laneHeightFor(rowResizeLane, view),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button === 0) {
      const muteLane = trackMuteIndicatorAt(point);
      if (muteLane !== null) {
        toggleTrackMute(muteLane);
        return;
      }
    }
    const rulerBar = pointToRulerBar(point, view);
    if (rulerBar !== null) {
      const quantum =
        event.altKey && (event.ctrlKey || event.metaKey)
          ? FINE_SELECTION_STEP_BARS
          : PLAYHEAD_STEP_BARS;
      const bar = clamp(snap(rulerBar, quantum, "round"), 0, view.barCount);
      if (event.button === 2 && event.altKey) {
        previewAtBar(bar);
        gestureRef.current = { kind: "preview", pointerId: event.pointerId, bar, clipIds: [] };
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey) {
        const anchorBar = loopBarAt(rulerBar, quantum);
        const currentLoop = loop?.enabled ? loop : null;
        if (currentLoop?.enabled && bar >= currentLoop.startBar && bar < currentLoop.endBar) {
          setLoopPreviewSelection(null);
          onLoopChange?.({ ...currentLoop, enabled: false });
          return;
        }
        gestureRef.current = {
          kind: "loop",
          pointerId: event.pointerId,
          anchorBar,
          currentBar: anchorBar,
          quantum,
        };
        setLoopPreviewSelection(loopRange(anchorBar, anchorBar, quantum, view.barCount));
      } else {
        onSeekBar?.(bar);
        gestureRef.current = { kind: "seek", pointerId: event.pointerId };
      }
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    const cell = pointToCell(point, view);
    if (!cell && point.x < view.headerWidth && point.y >= view.rulerHeight) {
      const lane = laneAtContentY(point.y - view.rulerHeight + view.scrollTop, view);
      const track = tracks[lane];
      if (track) onTrackSelect?.(track.id);
      return;
    }
    const hit = hitAt(point);
    const automationHandle = event.button === 0 ? automationHandleAt(point) : null;
    if (automationHandle) {
      gestureRef.current = {
        kind: automationHandle.kind,
        pointerId: event.pointerId,
        clipId: automationHandle.clip.id,
        index: automationHandle.index,
        source: automationHandle.clip.automationPoints ?? [],
      };
      onBeginAutomationEdit?.(automationHandle.clip.id);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button === 0 && tool === "slice") {
      const quantum = event.altKey ? FINE_SELECTION_STEP_BARS : PLAYHEAD_STEP_BARS;
      event.stopPropagation();
      sliceAtPoint(point, quantum);
      return;
    }
    const clipMenu = event.button === 0 && tool !== "slice" ? clipMenuAt(point) : null;
    if (clipMenu) {
      onClipContextMenu?.(event, clipMenu);
      return;
    }
    if (event.button === 2 && event.altKey && cell) {
      const bar = snap(cell.bar, PLAYLIST_STEP_BARS, "round");
      previewAtBar(bar);
      gestureRef.current = { kind: "preview", pointerId: event.pointerId, bar, clipIds: [] };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button === 2 || tool === "erase") {
      const ids = new Set(hit ? [hit.id] : []);
      workingRef.current = deletePlaylistClips(clips, ids);
      gestureRef.current = { kind: "erase", pointerId: event.pointerId, ids };
      setSelection([]);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "mute" && hit) {
      emit(togglePlaylistClipMute(clips, hit.id), "mute", [hit.id]);
      return;
    }
    if (tool === "slip" && hit) {
      const ids = new Set(selected.includes(hit.id) ? selected : [hit.id]);
      gestureRef.current = {
        kind: "slip",
        pointerId: event.pointerId,
        origin: point,
        originScrollLeft: scroll.left,
        source: clips,
        ids,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (hit) {
      const ctrlToggle = event.ctrlKey || event.metaKey;
      if (event.shiftKey && clipIds.has(hit.id) && !ctrlToggle) {
        const duplicated = duplicatePlaylistClipsInPlace(clips, clipIds, idFactory);
        setSelection(duplicated.duplicatedIds);
        gestureRef.current = {
          kind: "move",
          pointerId: event.pointerId,
          origin: point,
          originScrollLeft: scroll.left,
          source: duplicated.clips,
          ids: new Set(duplicated.duplicatedIds),
        };
        setPreviewClips(duplicated.clips);
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      if (ctrlToggle) {
        gestureRef.current = {
          kind: "marquee",
          pointerId: event.pointerId,
          origin: point,
          current: point,
          additive: true,
          original: selected,
          clickToggleId: hit.id,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
        return;
      }
      const targetIds = ctrlToggle
        ? clipIds.has(hit.id)
          ? selected.filter((id) => id !== hit.id)
          : [...selected, hit.id]
        : event.shiftKey
          ? clipIds.has(hit.id)
            ? selected.filter((id) => id !== hit.id)
            : [...selected, hit.id]
          : clipIds.has(hit.id)
            ? selected
            : [hit.id];
      setSelection(targetIds);
      if (event.shiftKey || ctrlToggle || tool === "select") return;
      const edge = resizeEdgeAt(point) ?? undefined;
      gestureRef.current = {
        kind: edge ? "resize" : "move",
        pointerId: event.pointerId,
        origin: point,
        originScrollLeft: scroll.left,
        edge,
        source: clips,
        ids: new Set(targetIds),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (cell && (tool === "select" || event.shiftKey || event.ctrlKey || event.metaKey)) {
      gestureRef.current = {
        kind: "marquee",
        pointerId: event.pointerId,
        origin: point,
        current: point,
        additive: event.shiftKey || event.ctrlKey || event.metaKey,
        original: selected,
      };
      if (!event.shiftKey && !event.ctrlKey && !event.metaKey) setSelection([]);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (cell && (tool === "draw" || tool === "paint") && activeClipSource) {
      const created = createPlaylistClip(
        { ...activeClipSource, lengthBars: activeClipSource.lengthBars ?? 1 },
        snap(cell.bar, snapBars, "round"),
        cell.lane,
        bounds,
        idFactory,
      );
      const next = [...clips, created];
      workingRef.current = next;
      setSelection([created.id]);
      gestureRef.current =
        tool === "paint"
          ? { kind: "paint", pointerId: event.pointerId, ids: new Set([created.id]) }
          : {
              kind: "move",
              pointerId: event.pointerId,
              origin: point,
              originScrollLeft: scroll.left,
              source: next,
              ids: new Set([created.id]),
            };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
  };
  const movePointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointFromEvent(event);
    const cell = pointToCell(point, view);
    const gesture = gestureRef.current;
    if (!gesture) {
      setCanvasCursor(cursorAt(point));
      if (tool === "slice")
        updateSlicePreview(point, event.altKey ? FINE_SELECTION_STEP_BARS : PLAYHEAD_STEP_BARS);
    } else if (gesture.kind === "resize") setCanvasCursor("ew-resize");
    else if (gesture.kind === "row-resize") setCanvasCursor("ns-resize");
    else if (gesture.kind === "automation-point" || gesture.kind === "automation-curve")
      setCanvasCursor("ns-resize");
    else if (gesture.kind === "loop") setCanvasCursor("ew-resize");
    else if (gesture.kind === "seek") setCanvasCursor("ew-resize");
    else if (gesture.kind === "move" || gesture.kind === "slip") setCanvasCursor("grabbing");
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.kind === "pan") {
      const scrollport = scrollportRef.current;
      if (!scrollport) return;
      scrollport.scrollLeft = gesture.startScrollLeft - (point.x - gesture.origin.x);
      scrollport.scrollTop = gesture.startScrollTop - (point.y - gesture.origin.y);
      return;
    }
    if (gesture.kind === "automation-point" || gesture.kind === "automation-curve") {
      const clip = clips.find((candidate) => candidate.id === gesture.clipId);
      if (!clip) return;
      const rect = clipRectangle(clip, view);
      const headerHeight = Math.min(Math.max(6, Math.round(rect.height * 0.2)), rect.height);
      const bodyY = rect.y + headerHeight;
      const bodyHeight = Math.max(1, rect.height - headerHeight);
      const normalizedValue = clamp(1 - (point.y - bodyY) / bodyHeight, 0, 1);
      const next = gesture.source.map((automationPoint) => ({ ...automationPoint }));
      if (gesture.kind === "automation-curve") {
        const left = next[gesture.index];
        const right = next[gesture.index + 1];
        if (!left || !right) return;
        left.curve = clamp((normalizedValue - (left.value + right.value) / 2) / 0.5, -1, 1);
      } else {
        const target = next[gesture.index];
        if (!target) return;
        const previous = next[gesture.index - 1];
        const following = next[gesture.index + 1];
        const requestedOffset = ((point.x - rect.x) / Math.max(1, rect.width)) * clip.lengthBars;
        target.offsetBars =
          gesture.index === 0
            ? 0
            : gesture.index === next.length - 1
              ? clip.lengthBars
              : clamp(
                  requestedOffset,
                  (previous?.offsetBars ?? 0) + 1e-4,
                  (following?.offsetBars ?? clip.lengthBars) - 1e-4,
                );
        target.value = normalizedValue;
      }
      onAutomationEdit?.(gesture.clipId, next);
      return;
    }
    if (gesture.kind === "row-resize") {
      updateTrackHeight(
        gesture.lane,
        clamp(gesture.startHeight + point.y - gesture.originY, 24, 128),
      );
      return;
    }
    if (gesture.kind === "loop") {
      const bar = loopBarAt(rulerBarFromX(point.x, view), gesture.quantum);
      gesture.currentBar = bar;
      setLoopPreviewSelection(loopRange(gesture.anchorBar, bar, gesture.quantum, view.barCount));
      return;
    }
    if (gesture.kind === "seek") {
      const rulerBar = pointToRulerBar({ x: point.x, y: 0 }, view);
      if (rulerBar !== null) {
        onSeekBar?.(clamp(snap(rulerBar, PLAYHEAD_STEP_BARS, "round"), 0, view.barCount));
      }
      return;
    }
    if (gesture.kind === "preview") {
      const cell = pointToCell(point, view);
      const rulerBar = pointToRulerBar(point, view);
      const nextBar = cell
        ? snap(cell.bar, PLAYLIST_STEP_BARS, "round")
        : rulerBar === null
          ? gesture.bar
          : snap(rulerBar, PLAYLIST_STEP_BARS, "round");
      if (nextBar !== gesture.bar) {
        gesture.bar = nextBar;
        previewAtBar(nextBar);
      }
      return;
    }
    if (gesture.kind === "marquee") {
      gesture.current = point;
      gesture.moved =
        gesture.moved ||
        Math.abs(point.x - gesture.origin.x) > 2 ||
        Math.abs(point.y - gesture.origin.y) > 2;
      if (!gesture.moved) return;
      setMarquee(selectionRectangle(gesture.origin, point));
      const originBar = (gesture.origin.x - view.headerWidth + view.scrollLeft) / view.barWidth;
      const currentBar = (point.x - view.headerWidth + view.scrollLeft) / view.barWidth;
      const originLane = laneAtContentY(gesture.origin.y - view.rulerHeight + view.scrollTop, view);
      const currentLane = laneAtContentY(point.y - view.rulerHeight + view.scrollTop, view);
      setSelection([
        ...new Set([
          ...(gesture.additive ? gesture.original : []),
          ...clipsInRange(
            clips,
            Math.min(originBar, currentBar),
            Math.max(originBar, currentBar),
            Math.floor(Math.min(originLane, currentLane)),
            Math.floor(Math.max(originLane, currentLane)),
          ),
        ]),
      ]);
      return;
    }
    if (gesture.kind === "erase") {
      const nextHit = hitAt(point);
      if (nextHit && !gesture.ids.has(nextHit.id)) {
        gesture.ids.add(nextHit.id);
        workingRef.current = deletePlaylistClips(workingRef.current, new Set([nextHit.id]));
      }
      return;
    }
    if (gesture.kind === "paint") {
      if (!cell || !activeClipSource) return;
      const bar = snap(cell.bar, snapBars, "round");
      const duplicate = workingRef.current.some(
        (candidate) => candidate.lane === cell.lane && Math.abs(candidate.startBar - bar) < 1e-6,
      );
      if (!duplicate) {
        const created = createPlaylistClip(
          { ...activeClipSource, lengthBars: activeClipSource.lengthBars ?? 1 },
          bar,
          cell.lane,
          bounds,
          idFactory,
        );
        workingRef.current = [...workingRef.current, created];
        gesture.ids.add(created.id);
        setSelection([...gesture.ids]);
      }
      return;
    }
    if (gesture.kind === "move" || gesture.kind === "resize" || gesture.kind === "slip") {
      if (gesture.kind === "move" || gesture.kind === "resize") scrollTimelineAtDragEdge(point);
      const deltaBar =
        (point.x - gesture.origin.x + view.scrollLeft - gesture.originScrollLeft) / view.barWidth;
      const originLane = laneAtContentY(gesture.origin.y - view.rulerHeight + view.scrollTop, view);
      const currentLane = laneAtContentY(point.y - view.rulerHeight + view.scrollTop, view);
      const deltaLane = currentLane - originLane;
      const next =
        gesture.kind === "move"
          ? movePlaylistClips(
              gesture.source,
              gesture.ids,
              deltaBar,
              deltaLane,
              bounds,
              event.altKey ? 0 : snapBars,
            )
          : gesture.kind === "resize"
            ? resizePlaylistClip(
                gesture.source,
                gesture.ids,
                gesture.edge ?? "right",
                deltaBar,
                bounds,
                event.altKey ? 0 : snapBars,
              )
            : slipPlaylistClips(
                gesture.source,
                gesture.ids,
                event.altKey ? deltaBar : snap(deltaBar, snapBars),
              );
      if (gesture.kind === "slip") workingRef.current = next;
      else if (gesture.kind === "move" || gesture.kind === "resize") setPreviewClips(next);
    }
  };
  const finishPointer = (event: React.PointerEvent<HTMLCanvasElement>, cancelled = false) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
    setMarquee(null);
    setCanvasCursor("default");
    if (cancelled) {
      workingRef.current = clips;
      setPreviewClips(null);
      setLoopPreviewSelection(null);
      return;
    }
    if (gesture.kind === "row-resize") return;
    if (gesture.kind === "automation-point" || gesture.kind === "automation-curve") return;
    if (gesture.kind === "loop") {
      const selection = loopRange(
        gesture.anchorBar,
        gesture.currentBar,
        gesture.quantum,
        view.barCount,
      );
      setLoopPreviewSelection(null);
      onLoopChange?.({ enabled: true, ...selection });
      return;
    }
    if (gesture.kind === "preview") {
      setPreviewedClipIds([]);
      setPreviewPlayheadBar(undefined);
      onPreviewBarEnd?.();
      return;
    }
    if (gesture.kind === "erase") {
      emit(workingRef.current, "delete", [...gesture.ids]);
      setSelection([]);
      return;
    }
    if (gesture.kind === "paint") {
      emit(workingRef.current, "create", [...gesture.ids]);
      return;
    }
    if (gesture.kind === "marquee") {
      if (gesture.clickToggleId && !gesture.moved) {
        const nextSelection = gesture.original.includes(gesture.clickToggleId)
          ? gesture.original.filter((id) => id !== gesture.clickToggleId)
          : [...gesture.original, gesture.clickToggleId];
        setSelection(nextSelection);
      }
      return;
    }
    const point = pointFromEvent(event);
    let next = workingRef.current;
    if (gesture.kind === "move" || gesture.kind === "resize") {
      const deltaBar =
        (point.x - gesture.origin.x + view.scrollLeft - gesture.originScrollLeft) / view.barWidth;
      const originLane = laneAtContentY(gesture.origin.y - view.rulerHeight + view.scrollTop, view);
      const currentLane = laneAtContentY(point.y - view.rulerHeight + view.scrollTop, view);
      const deltaLane = currentLane - originLane;
      next =
        gesture.kind === "move"
          ? movePlaylistClips(
              gesture.source,
              gesture.ids,
              deltaBar,
              deltaLane,
              bounds,
              event.altKey ? 0 : snapBars,
            )
          : resizePlaylistClip(
              gesture.source,
              gesture.ids,
              gesture.edge ?? "right",
              deltaBar,
              bounds,
              event.altKey ? 0 : snapBars,
            );
    }
    if (gesture.kind === "move" || gesture.kind === "slip" || gesture.kind === "resize")
      emit(next, gesture.kind === "move" ? "move" : gesture.kind, [...gesture.ids]);
  };
  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.altKey && !event.shiftKey) {
      if (event.deltaX) event.currentTarget.scrollLeft += event.deltaX;
      return;
    }
    event.preventDefault();
    const container = scrollportRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    if (event.altKey && !event.ctrlKey && !event.shiftKey) {
      const pointer = event.clientY - rect.top;
      const currentTrackHeight = contentTrackHeight(view);
      const pointerTrackY = container.scrollTop + pointer - DEFAULT_PLAYLIST_RULER_HEIGHT;
      const trackPosition = clamp(pointerTrackY / Math.max(1, currentTrackHeight), 0, 1);
      const scale = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextHeights = trackHeights.map((height) => clamp(height * scale, 24, 128));
      setTrackHeights(nextHeights);
      onTracksChange?.(tracks.map((track, index) => ({ ...track, height: nextHeights[index] })));
      requestAnimationFrame(() => {
        const nextView = { ...view, laneHeights: nextHeights };
        container.scrollTop =
          DEFAULT_PLAYLIST_RULER_HEIGHT + trackPosition * contentTrackHeight(nextView) - pointer;
      });
    } else {
      const zoomingOut = event.deltaY > 0;
      if (zoomingOut) setExtendedZoomOut(true);
      const next = clamp(
        view.barWidth * (event.deltaY < 0 ? 1.12 : 1 / 1.12),
        zoomingOut ? MIN_PLAYLIST_BAR_WIDTH : minimumBarWidth,
        maximumBarWidth,
      );
      const pointer = event.clientX - rect.left;
      const left = resizeAnchorScrollOffset(pointer, view.barWidth, next, container.scrollLeft);
      setBarWidth(next);
      requestAnimationFrame(() => {
        container.scrollLeft = left;
      });
    }
  };
  const setHorizontalScroll = (nextScrollLeft: number) => {
    const container = scrollportRef.current;
    if (!container) return;
    container.scrollLeft = clamp(
      nextScrollLeft,
      0,
      Math.max(0, container.scrollWidth - container.clientWidth),
    );
  };
  const extendTimelineAtEnd = (pointerDelta: number) => {
    if (pointerDelta <= 0 || view.barCount >= Math.max(1, barCount)) return;
    const growth = pointerDelta / 96;
    setManualTimelineEnd((current) => {
      const next = Math.min(
        Math.max(1, barCount),
        Math.max(current, automaticTimelineEnd, view.barCount) + growth,
      );
      requestAnimationFrame(() => {
        const gridWidth = Math.max(0, view.width - view.headerWidth);
        setHorizontalScroll(next * view.barWidth - gridWidth);
      });
      return next;
    });
  };
  const scrollTimelineAtDragEdge = (point: PlaylistPoint) => {
    const edgeZone = 72;
    if (point.x <= view.headerWidth + edgeZone && view.scrollLeft > 0) {
      setHorizontalScroll(view.scrollLeft - 48);
      return;
    }
    if (point.x >= view.width - edgeZone) extendTimelineAtEnd(48);
  };
  const retractTimelineFromEnd = (pointerDelta: number) => {
    const minimumTimelineEnd = automaticTimelineEnd;
    if (pointerDelta <= 0 || manualTimelineEnd <= minimumTimelineEnd) return;
    const shrink = pointerDelta / 96;
    setManualTimelineEnd((current) => {
      const next = Math.max(minimumTimelineEnd, current - shrink);
      requestAnimationFrame(() => {
        const gridWidth = Math.max(0, view.width - view.headerWidth);
        setHorizontalScroll(next * view.barWidth - gridWidth);
      });
      return next;
    });
  };
  const resizeTimelineViewport = (
    thumbWidth: number,
    trackWidth: number,
    edge: "left" | "right",
  ) => {
    const gridWidth = Math.max(0, view.width - view.headerWidth);
    if (trackWidth <= 0 || gridWidth <= 0) return;
    const visibleBars = Math.max(1, view.barCount * (thumbWidth / trackWidth));
    setExtendedZoomOut(true);
    const nextBarWidth = clamp(gridWidth / visibleBars, MIN_PLAYLIST_BAR_WIDTH, maximumBarWidth);
    const anchorBar =
      edge === "left" ? (scroll.left + gridWidth) / view.barWidth : scroll.left / view.barWidth;
    setFitViewActive(false);
    setBarWidth(nextBarWidth);
    requestAnimationFrame(() => {
      setHorizontalScroll(
        edge === "left" ? anchorBar * nextBarWidth - gridWidth : anchorBar * nextBarWidth,
      );
    });
  };
  const content = contentSize(view);
  useLayoutEffect(() => {
    const container = scrollportRef.current;
    if (!container) return;
    const maximumScrollLeft = Math.max(
      0,
      Math.max(container.scrollWidth, content.width) - Math.max(container.clientWidth, size.width),
    );
    const nextScrollLeft = clamp(container.scrollLeft, 0, maximumScrollLeft);
    if (container.scrollLeft !== nextScrollLeft) container.scrollLeft = nextScrollLeft;
    setScroll((current) =>
      current.left === nextScrollLeft ? current : { ...current, left: nextScrollLeft },
    );
  }, [content.width, size.width]);

  const applyMinimapViewport = (next: { x: number; y: number; width: number; height: number }) => {
    const container = scrollportRef.current;
    const gridWidth = Math.max(0, view.width - view.headerWidth);
    const gridHeight = Math.max(0, view.height - view.rulerHeight);
    if (!container || gridWidth <= 0 || gridHeight <= 0) return;
    const width = clamp(next.width, 0.025, 1);
    const height = clamp(next.height, 0.025, 1);
    const x = clamp(next.x, 0, 1 - width);
    const y = clamp(next.y, 0, 1 - height);
    setExtendedZoomOut(true);
    const nextBarWidth = clamp(
      gridWidth / (view.barCount * width),
      MIN_PLAYLIST_BAR_WIDTH,
      maximumBarWidth,
    );
    const nextLaneHeight = gridHeight / (contentTrackHeight(view) * height);
    setFitViewActive(false);
    setBarWidth(nextBarWidth);
    const nextHeights = trackHeights.map(() => nextLaneHeight);
    setTrackHeights(nextHeights);
    onTracksChange?.(tracks.map((track) => ({ ...track, height: nextLaneHeight })));
    requestAnimationFrame(() => {
      const nextView = { ...view, barWidth: nextBarWidth, laneHeights: nextHeights };
      container.scrollLeft = clamp(
        x * view.barCount * nextBarWidth,
        0,
        Math.max(0, view.barCount * nextBarWidth - gridWidth),
      );
      container.scrollTop = clamp(
        y * contentTrackHeight(nextView),
        0,
        Math.max(0, contentTrackHeight(nextView) - gridHeight),
      );
    });
  };

  const toggleFitView = () => {
    const container = scrollportRef.current;
    if (!container) return;
    if (fitViewActive && previousViewRef.current) {
      const previous = previousViewRef.current;
      setFitViewActive(false);
      setBarWidth(previous.barWidth);
      setTrackHeights(previous.trackHeights);
      onTracksChange?.(
        tracks.map((track, index) => ({ ...track, height: previous.trackHeights[index] })),
      );
      requestAnimationFrame(() => {
        container.scrollLeft = previous.scrollLeft;
        container.scrollTop = previous.scrollTop;
      });
      return;
    }
    previousViewRef.current = {
      barWidth,
      trackHeights,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
    };
    setBarWidth((view.width - view.headerWidth) / view.barCount);
    const nextLaneHeight = (view.height - view.rulerHeight) / view.trackCount;
    const nextHeights = trackHeights.map(() => nextLaneHeight);
    setTrackHeights(nextHeights);
    onTracksChange?.(tracks.map((track) => ({ ...track, height: nextLaneHeight })));
    setFitViewActive(true);
    requestAnimationFrame(() => {
      container.scrollLeft = 0;
      container.scrollTop = 0;
    });
  };

  const renderMinimap = useCallback(
    (context: CanvasRenderingContext2D, minimapSize: { width: number; height: number }) => {
      renderPlaylistMinimap(context, minimapSize, displayedClips, tracks, view, new Set(selected));
    },
    [displayedClips, selected, tracks, view],
  );
  const keyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)
      return;
    const shortcuts: Record<string, PlaylistTool> = {
      p: "paint",
      b: "paint",
      e: "select",
      d: "erase",
      t: "mute",
      s: "slip",
      c: "slice",
    };
    const nextTool = shortcuts[event.key.toLowerCase()];
    if (nextTool && editModeShortcutsEnabled) {
      event.preventDefault();
      setTool(nextTool);
      return;
    }
    if (event.key === "Enter" && selected.length) {
      const clip = clips.find((candidate) => candidate.id === selected.at(-1));
      if (clip) {
        event.preventDefault();
        onOpenClip?.(clip);
      }
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && selected.length) {
      emit(deletePlaylistClips(clips, new Set(selected)), "delete", selected);
      setSelection([]);
      return;
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      selected.length &&
      (event.key === "ArrowUp" || event.key === "ArrowDown")
    ) {
      event.preventDefault();
      const deltaLane = event.key === "ArrowUp" ? -1 : 1;
      const next = movePlaylistClips(clips, new Set(selected), 0, deltaLane, bounds, 0);
      emit(next, "move", selected);
    }
  };

  return (
    <section
      ref={rootRef}
      tabIndex={-1}
      role="application"
      aria-label="Playlist arrangement"
      className={`gridline-playlist ${className}`}
      onKeyDown={keyDown}
      onPointerDownCapture={(event) => {
        if (!(event.target as HTMLElement).closest(".gridline-playlist__track-menu"))
          setTrackContextMenu(null);
      }}
    >
      {showToolbar && (
        <header className="gridline-playlist__toolbar">
          <div className="gridline-playlist__tool-group">
            {(["draw", "paint", "select", "erase", "mute", "slice", "slip"] as PlaylistTool[]).map(
              (candidate) => (
                <button
                  type="button"
                  key={candidate}
                  className={tool === candidate ? "is-active" : ""}
                  onClick={() => setTool(candidate)}
                >
                  {candidate}
                </button>
              ),
            )}
          </div>
          <label>
            Snap{" "}
            <select value={snapBars} onChange={(event) => setSnapBars(Number(event.target.value))}>
              {SNAP_OPTIONS.map((option) => (
                <option key={option.id} value={option.bars}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <span className="gridline-playlist__readout">
            {clips.length.toLocaleString()} clips · {Math.round(barWidth)} px/bar ·{" "}
            {Math.round(laneHeight)} px/track
          </span>
          <span className="gridline-playlist__hint">
            Alt/Ctrl-drag ruler loop · Alt-wheel track zoom · Ctrl/Shift-wheel time zoom
          </span>
          <span className="gridline-playlist__snap-label">{snapLabel}</span>
        </header>
      )}
      <div
        ref={scrollportRef}
        className="gridline-playlist__scrollport"
        onScroll={(event) =>
          setScroll({ left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop })
        }
        onWheel={handleWheel}
      >
        <div
          className="gridline-playlist__sizer"
          style={{ width: content.width, height: content.height }}
        >
          <div
            className="gridline-playlist__canvas-stack"
            style={{ width: view.width, height: view.height }}
          >
            <canvas ref={canvasRef} className="gridline-playlist__canvas" />
            <canvas
              ref={interactionCanvasRef}
              className="gridline-playlist__interaction-canvas"
              style={{ cursor: canvasCursor }}
              onContextMenu={(event) => {
                event.preventDefault();
                const point = pointFromEvent(event);
                const hit = hitAt(point);
                if (hit) {
                  onClipContextMenu?.(event, hit);
                  return;
                }
                if (point.x >= view.headerWidth || point.y < view.rulerHeight) return;
                const lane = laneAtContentY(point.y - view.rulerHeight + view.scrollTop, view);
                setTrackContextMenu({
                  x: event.clientX,
                  y: event.clientY,
                  lane,
                });
              }}
              onPointerDown={beginPointer}
              onPointerMove={movePointer}
              onPointerUp={finishPointer}
              onPointerCancel={(event) => finishPointer(event, true)}
              onAuxClick={(event) => event.preventDefault()}
              onPointerLeave={() => {
                if (!gestureRef.current) {
                  setCanvasCursor("default");
                  setSlicePreview(null);
                }
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const cell = pointToCell(pointFromEvent(event), view);
                if (cell) onDropClip?.(event, cell);
              }}
              onDoubleClick={(event) => {
                if (tool === "slice") {
                  event.preventDefault();
                  event.stopPropagation();
                  sliceAtPoint(
                    pointFromEvent(event),
                    event.altKey ? FINE_SELECTION_STEP_BARS : PLAYHEAD_STEP_BARS,
                  );
                  return;
                }
                const point = pointFromEvent(event);
                const hit = hitAt(point);
                if (hit) onOpenClip?.(hit);
                else {
                  const cell = pointToCell(point, view);
                  if (cell) onEmptyDoubleClick?.(event, cell);
                }
              }}
            />
          </div>
        </div>
      </div>
      <PlaylistScrollbar
        scrollLeft={scroll.left}
        viewportWidth={size.width}
        contentWidth={content.width}
        canExtend={view.barCount < Math.max(1, barCount)}
        canRetract={manualTimelineEnd > automaticTimelineEnd}
        onScrollLeft={setHorizontalScroll}
        onExtendAtEnd={extendTimelineAtEnd}
        onRetractFromEnd={retractTimelineFromEnd}
        onResizeViewport={resizeTimelineViewport}
      />
      {showMinimap && size.width > 0 && (
        <PipMinimap
          viewport={minimapViewportForView(view)}
          fitActive={fitViewActive}
          onViewportChange={applyMinimapViewport}
          onToggleFit={toggleFitView}
          className="gridline-playlist__minimap"
          ariaLabel="Playlist overview"
          renderCanvas={renderMinimap}
        />
      )}
      {trackContextMenu && tracks[trackContextMenu.lane] && (
        <div
          className="gridline-playlist__track-menu"
          role="menu"
          style={{ left: trackContextMenu.x, top: trackContextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <Menu>
            <MenuItem text={tracks[trackContextMenu.lane].name} disabled />
            <MenuItem text="Rename, color and icon…" disabled />
            <MenuItem text="Random color" disabled />
            <MenuItem
              text="Change color…"
              shouldDismissPopover={false}
              labelElement={
                <input
                  type="color"
                  aria-label={`Change ${tracks[trackContextMenu.lane].name} color`}
                  value={tracks[trackContextMenu.lane].color}
                  onClick={(event) => event.stopPropagation()}
                  onChange={(event) => changeTrackColor(trackContextMenu.lane, event.target.value)}
                />
              }
            />
            <MenuItem text="Track mode ›" disabled />
            <MenuItem text="Performance settings ›" disabled />
            <MenuItem
              text={
                tracks[trackContextMenu.lane].locked ? "Unlock track size" : "Lock to this size"
              }
              onClick={() => toggleTrackLock(trackContextMenu.lane)}
            />
            <MenuItem text="Group with above track" disabled />
            <MenuItem text="Merge clips" disabled />
            <MenuItem
              text={tracks[trackContextMenu.lane].muted ? "Unmute track" : "Mute track"}
              onClick={() => toggleTrackMute(trackContextMenu.lane)}
            />
            <MenuItem text="Show ghost notes" disabled />
            <MenuDivider />
            <MenuItem text="Insert one" onClick={() => insertTrack(trackContextMenu.lane)} />
            <MenuItem text="Clone…" onClick={() => cloneTrack(trackContextMenu.lane)} />
            <MenuItem
              text="Delete"
              disabled={tracks.length <= 1}
              onClick={() => deleteTrack(trackContextMenu.lane)}
            />
            <MenuItem
              text="Move up"
              disabled={trackContextMenu.lane === 0}
              onClick={() => moveTrack(trackContextMenu.lane, -1)}
            />
            <MenuItem
              text="Move down"
              disabled={trackContextMenu.lane === tracks.length - 1}
              onClick={() => moveTrack(trackContextMenu.lane, 1)}
            />
          </Menu>
        </div>
      )}
    </section>
  );
}
