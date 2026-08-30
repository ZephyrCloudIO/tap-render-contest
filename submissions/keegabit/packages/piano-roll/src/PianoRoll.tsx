import { PipMinimap } from "@tap-daw/minimap";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  type DragAuditionState,
  finishDragAudition,
  previewNotesAtStep,
  previewPitchesAtStep,
  transitionChordPreview,
  transitionDragAudition,
} from "./audition";
import {
  createNoteAt,
  deleteNotes,
  duplicateNotes,
  type EditBounds,
  moveNotes,
  noteDefaults,
  notesInRange,
  type PianoRollNoteDefaults,
  resizeNotesByDelta,
  updateNotes,
} from "./editing";
import {
  clamp,
  contentSize,
  DEFAULT_KEY_WIDTH,
  DEFAULT_RULER_HEIGHT,
  type GridPoint,
  loopSelectionRange,
  noteRectangle,
  type PianoRollView,
  type Point,
  pitchDeltaForShortcut,
  pitchToY,
  placePopoverNearRectangle,
  pointToGrid,
  pointToPitch,
  pointToRulerStep,
  type Rectangle,
  snap,
  stepToX,
  timelineEndForNotes,
  zoomAxisForModifiers,
  zoomScrollOffset,
} from "./geometry";
import {
  buildPianoRollMinimapScene,
  minimapDomainForNotes,
  type NormalizedViewport,
  normalizedViewportForView,
  type PianoRollMinimapScene,
  renderPianoRollMinimapBase,
  renderPianoRollMinimapSelection,
} from "./minimap";
import { NoteIndex } from "./NoteIndex";
import { PianoRollScrollbar } from "./PianoRollScrollbar";
import { noteName, renderPianoRollCanvas, renderPianoRollOverlayCanvas } from "./renderCanvas";
import { buildPianoRollScene } from "./scene";
import {
  noteDragEdgeVelocity,
  noteDragVerticalEdgeVelocity,
  retractedTimelineEnd,
  timelineGrowthForScrollbarDrag,
} from "./scrollbar";
import type {
  PianoRollChange,
  PianoRollGhostNote,
  PianoRollLoop,
  PianoRollNote,
  PianoRollRenderStats,
  PianoRollTheme,
  PianoRollTool,
  PianoRollVerticalGridMode,
  PianoRollVisualOptions,
} from "./types";
import { DEFAULT_PIANO_ROLL_VISUAL_OPTIONS } from "./types";

const SNAP_OPTIONS = [1 / 6, 1 / 4, 1 / 3, 1 / 2, 1, 2, 4] as const;
const EMPTY_GHOST_NOTES: readonly PianoRollGhostNote[] = [];
const EMPTY_ACTIVE_PITCHES: readonly number[] = [];
const EMPTY_ACTIVE_PITCH_IDS = new Set<number>();
const EMPTY_PREVIEWED_NOTE_IDS = new Set<string>();
const EDGE_DRAG_GROWTH_ZONE = 16;

type Gesture =
  | {
      kind: "move";
      pointerId: number;
      origin: Point;
      originScrollLeft: number;
      originScrollTop: number;
      pointer: Point;
      altKey: boolean;
      sourceNotes: readonly PianoRollNote[];
      noteIds: ReadonlySet<string>;
      anchorNoteId: string;
      audition: DragAuditionState;
      reason: "create" | "duplicate" | "move";
      duplicateIds?: readonly string[];
      originalSelection?: readonly string[];
    }
  | {
      kind: "resize";
      pointerId: number;
      originX: number;
      sourceNotes: readonly PianoRollNote[];
      noteId: string;
      noteIds: ReadonlySet<string>;
    }
  | {
      kind: "marquee";
      pointerId: number;
      anchor: GridPoint;
      current: GridPoint;
      additive: boolean;
      originalSelection: readonly string[];
    }
  | {
      kind: "erase";
      pointerId: number;
      notes: PianoRollNote[];
      erased: Set<string>;
    }
  | {
      kind: "seek";
      pointerId: number;
    }
  | {
      kind: "loop";
      pointerId: number;
      anchorStep: number;
      disableOnClick: PianoRollLoop | null;
      hasMoved: boolean;
      initialEndStep: number;
    }
  | {
      kind: "keyboard";
      pointerId: number;
      pitch: number;
    }
  | {
      kind: "chord-preview";
      pointerId: number;
      activePitches: readonly number[];
    };

export interface PianoRollProps {
  notes: readonly PianoRollNote[];
  onNotesChange?: (notes: readonly PianoRollNote[], change: PianoRollChange) => void;
  totalSteps: number;
  stepsPerBar?: number;
  beatsPerBar?: number;
  verticalGridMode?: PianoRollVerticalGridMode;
  maxVerticalGridLines?: number;
  emphasizedBarInterval?: number;
  trailingEmptyBars?: number;
  patternEndStep?: number;
  minPitch?: number;
  maxPitch?: number;
  ghostNotes?: readonly PianoRollGhostNote[];
  selectedNoteIds?: readonly string[];
  onSelectedNoteIdsChange?: (noteIds: readonly string[]) => void;
  activePitches?: readonly number[];
  playheadStep?: number;
  loop?: PianoRollLoop;
  onSeekStep?: (step: number) => void;
  onLoopChange?: (loop: PianoRollLoop) => void;
  onPreviewPitch?: (pitch: number) => void;
  onPreviewPitchEnd?: (pitch: number) => void;
  pitchLabel?: (pitch: number) => string;
  trackColor?: string;
  defaultNoteLength?: number;
  defaultVelocity?: number;
  initialSnapStep?: number;
  initialTool?: PianoRollTool;
  initialFocusPitch?: number;
  showToolbar?: boolean;
  showMinimap?: boolean;
  theme?: Partial<PianoRollTheme>;
  visualOptions?: Partial<PianoRollVisualOptions>;
  idFactory?: () => string;
  onRenderStats?: (stats: PianoRollRenderStats) => void;
  className?: string;
}

function defaultIdFactory(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `piano-note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function pointerPoint(
  event: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>,
): Point {
  const bounds = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function rectangleFromGrid(anchor: GridPoint, current: GridPoint, view: PianoRollView): Rectangle {
  const startStep = Math.min(anchor.step, current.step);
  const endStep = Math.max(anchor.step, current.step);
  const topPitch = Math.max(anchor.pitch, current.pitch);
  const bottomPitch = Math.min(anchor.pitch, current.pitch);
  return {
    x: stepToX(startStep, view),
    y: pitchToY(topPitch, view),
    width: Math.max(1, (endStep - startStep) * view.stepWidth),
    height: (topPitch - bottomPitch + 1) * view.rowHeight,
  };
}

function propertyNumber(value: number | undefined, fallback: number): number {
  return Number.isFinite(value) ? (value as number) : fallback;
}

export function PianoRoll({
  notes,
  onNotesChange,
  totalSteps,
  stepsPerBar = 16,
  beatsPerBar = 4,
  verticalGridMode = "limited",
  maxVerticalGridLines = 16,
  emphasizedBarInterval = 4,
  trailingEmptyBars = 2,
  patternEndStep,
  minPitch = 0,
  maxPitch = 127,
  ghostNotes = EMPTY_GHOST_NOTES,
  selectedNoteIds,
  onSelectedNoteIdsChange,
  activePitches = EMPTY_ACTIVE_PITCHES,
  playheadStep,
  loop,
  onSeekStep,
  onLoopChange,
  onPreviewPitch,
  onPreviewPitchEnd,
  pitchLabel = noteName,
  trackColor = "#d67d42",
  defaultNoteLength = 1,
  defaultVelocity = 0.8,
  initialSnapStep = 1,
  initialTool = "draw",
  initialFocusPitch = 60,
  showToolbar = true,
  showMinimap = true,
  theme,
  visualOptions,
  idFactory = defaultIdFactory,
  onRenderStats,
  className = "",
}: PianoRollProps): React.JSX.Element {
  const rootRef = useRef<HTMLElement>(null);
  const scrollportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const interactionCanvasRef = useRef<HTMLCanvasElement>(null);
  const minimapBaseCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    height: number;
    pixelRatio: number;
    scene: PianoRollMinimapScene;
    width: number;
  } | null>(null);
  const minimapBaseBuildCountRef = useRef(0);
  const propertiesRef = useRef<HTMLElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const loopPreviewRef = useRef<PianoRollLoop | null>(null);
  const notesRef = useRef(notes);
  const lastPlacedNoteDefaultsRef = useRef<PianoRollNoteDefaults>({
    lengthSteps: defaultNoteLength,
    velocity: defaultVelocity,
  });
  const lastPlacedNoteIdRef = useRef<string | null>(null);
  const initializedScroll = useRef(false);
  const previousViewRef = useRef<{
    stepWidth: number;
    rowHeight: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const pinTimelineEndRef = useRef(false);
  const edgeDragFrameRef = useRef<number | null>(null);
  const edgeDragLastTimeRef = useRef(0);
  const extendTimelineAtEndRef = useRef<(pointerDelta: number) => void>(() => undefined);
  const dragEnvironmentRef = useRef<{
    width: number;
    height: number;
    scrollLeft: number;
    scrollTop: number;
    stepWidth: number;
    rowHeight: number;
    snapStep: number;
    bounds: EditBounds;
    visibleTotalSteps: number;
    maximumTotalSteps: number;
  } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scroll, setScroll] = useState({ left: 0, top: 0 });
  const [stepWidth, setStepWidth] = useState(28);
  const [rowHeight, setRowHeight] = useState(24);
  const [tool, setTool] = useState<PianoRollTool>(initialTool);
  const [snapStep, setSnapStep] = useState(initialSnapStep);
  const [internalSelection, setInternalSelection] = useState<readonly string[]>([]);
  const [previewNotes, setPreviewNotes] = useState<readonly PianoRollNote[] | null>(null);
  const [hoverPoint, setHoverPoint] = useState<GridPoint | null>(null);
  const [marquee, setMarquee] = useState<{ anchor: GridPoint; current: GridPoint } | null>(null);
  const [loopPreview, setLoopPreview] = useState<PianoRollLoop | null>(null);
  const [propertiesNoteId, setPropertiesNoteId] = useState<string | null>(null);
  const [propertiesTargetIds, setPropertiesTargetIds] = useState<readonly string[]>([]);
  const [propertiesPatch, setPropertiesPatch] = useState<Partial<PianoRollNote>>({});
  const [propertiesSize, setPropertiesSize] = useState({ width: 360, height: 230 });
  const [fitViewActive, setFitViewActive] = useState(false);
  const [manualTimelineEnd, setManualTimelineEnd] = useState(0);
  const [previewPlayheadStep, setPreviewPlayheadStep] = useState<number>();
  const [previewedNoteIds, setPreviewedNoteIds] = useState<readonly string[]>([]);
  const [interactionPitches, setInteractionPitches] = useState<readonly number[]>([]);

  const displayedNotes = previewNotes ?? notes;
  notesRef.current = displayedNotes;
  const selection = selectedNoteIds ?? internalSelection;
  const selectionSet = useMemo(() => new Set(selection), [selection]);
  const activePitchSet = useMemo(
    () => new Set([...activePitches, ...interactionPitches]),
    [activePitches, interactionPitches],
  );
  const resolvedVisualOptions = useMemo(
    () => ({ ...DEFAULT_PIANO_ROLL_VISUAL_OPTIONS, ...visualOptions }),
    [visualOptions],
  );
  const previewedNoteIdSet = useMemo(() => new Set(previewedNoteIds), [previewedNoteIds]);
  const noteIndex = useMemo(() => new NoteIndex(displayedNotes), [displayedNotes]);
  const ghostIndex = useMemo(() => new NoteIndex(ghostNotes), [ghostNotes]);
  const automaticTimelineEnd = useMemo(
    () => timelineEndForNotes(notes, totalSteps, stepsPerBar, trailingEmptyBars),
    [notes, stepsPerBar, totalSteps, trailingEmptyBars],
  );
  const visibleTotalSteps = Math.min(totalSteps, Math.max(automaticTimelineEnd, manualTimelineEnd));
  const bounds = useMemo<EditBounds>(
    () => ({ minPitch, maxPitch, totalSteps: visibleTotalSteps, minimumLength: 0.01 }),
    [maxPitch, minPitch, visibleTotalSteps],
  );
  dragEnvironmentRef.current = {
    width: size.width,
    height: size.height,
    scrollLeft: scroll.left,
    scrollTop: scroll.top,
    stepWidth,
    rowHeight,
    snapStep,
    bounds,
    visibleTotalSteps,
    maximumTotalSteps: totalSteps,
  };
  const view = useMemo<PianoRollView>(
    () => ({
      width: size.width,
      height: size.height,
      scrollLeft: scroll.left,
      scrollTop: scroll.top,
      stepWidth,
      rowHeight,
      keyWidth: DEFAULT_KEY_WIDTH,
      rulerHeight: DEFAULT_RULER_HEIGHT,
      minPitch,
      maxPitch,
      totalSteps: visibleTotalSteps,
    }),
    [maxPitch, minPitch, rowHeight, scroll, size, stepWidth, visibleTotalSteps],
  );
  const scene = useMemo(
    () => buildPianoRollScene(noteIndex, ghostIndex, view),
    [ghostIndex, noteIndex, view],
  );
  const virtualContentSize = contentSize(view);
  const minimapDomain = useMemo(
    () => minimapDomainForNotes(notes, { minPitch, maxPitch, totalSteps: visibleTotalSteps }),
    [maxPitch, minPitch, notes, visibleTotalSteps],
  );
  const minimapScene = useMemo(
    () => buildPianoRollMinimapScene(notes, minimapDomain, trackColor),
    [notes, minimapDomain, trackColor],
  );
  const minimapViewport = normalizedViewportForView(view, minimapDomain);
  const propertiesNote = displayedNotes.find((note) => note.id === propertiesNoteId) ?? null;
  const propertiesDraftNote = propertiesNote
    ? ({ ...propertiesNote, ...propertiesPatch } as PianoRollNote)
    : null;
  const displayedNoteIdSet = useMemo(
    () => new Set(displayedNotes.map((note) => note.id)),
    [displayedNotes],
  );
  const validPropertiesTargetIds = useMemo(
    () => propertiesTargetIds.filter((id) => displayedNoteIdSet.has(id)),
    [displayedNoteIdSet, propertiesTargetIds],
  );
  const toolbarHeight = showToolbar ? 38 : 0;
  const propertiesWidth = Math.min(360, Math.max(0, size.width - 16));
  const propertiesAnchor = propertiesNote
    ? (() => {
        const rectangle = noteRectangle(propertiesNote, view);
        return { ...rectangle, y: rectangle.y + toolbarHeight };
      })()
    : null;
  const propertiesPosition = propertiesAnchor
    ? placePopoverNearRectangle(
        propertiesAnchor,
        { width: size.width, height: size.height + toolbarHeight },
        { width: propertiesWidth, height: propertiesSize.height },
      )
    : null;
  const marqueeRectangle = marquee
    ? rectangleFromGrid(marquee.anchor, marquee.current, view)
    : null;

  const setSelection = useCallback(
    (next: readonly string[]) => {
      const unique = [...new Set(next)];
      setInternalSelection(unique);
      onSelectedNoteIdsChange?.(unique);
    },
    [onSelectedNoteIdsChange],
  );

  const closeProperties = () => {
    setPropertiesNoteId(null);
    setPropertiesTargetIds([]);
    setPropertiesPatch({});
  };

  const emitNotes = useCallback(
    (next: readonly PianoRollNote[], change: PianoRollChange) => {
      if (change.reason === "create") {
        lastPlacedNoteIdRef.current =
          change.affectedNoteIds[change.affectedNoteIds.length - 1] ?? null;
      }
      const lastPlacedId = lastPlacedNoteIdRef.current;
      if (
        lastPlacedId &&
        (change.reason === "create" ||
          change.reason === "resize" ||
          change.reason === "property") &&
        change.affectedNoteIds.includes(lastPlacedId)
      ) {
        const placedNote = next.find((note) => note.id === lastPlacedId);
        if (placedNote) lastPlacedNoteDefaultsRef.current = noteDefaults(placedNote);
      }
      notesRef.current = next;
      setPreviewNotes(null);
      onNotesChange?.(next, change);
    },
    [onNotesChange],
  );

  useEffect(() => {
    if (lastPlacedNoteIdRef.current !== null) return;
    lastPlacedNoteDefaultsRef.current = {
      ...lastPlacedNoteDefaultsRef.current,
      lengthSteps: defaultNoteLength,
      velocity: defaultVelocity,
    };
  }, [defaultNoteLength, defaultVelocity]);

  useLayoutEffect(() => {
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    const measure = () =>
      setSize({ width: scrollport.clientWidth, height: scrollport.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scrollport);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (initializedScroll.current || size.height === 0) return;
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    const focusRow = maxPitch - clamp(initialFocusPitch, minPitch, maxPitch) + 0.5;
    scrollport.scrollTop = Math.max(
      0,
      focusRow * rowHeight - (size.height - DEFAULT_RULER_HEIGHT) / 2,
    );
    initializedScroll.current = true;
  }, [initialFocusPitch, maxPitch, minPitch, rowHeight, size.height]);

  useLayoutEffect(() => {
    const properties = propertiesRef.current;
    if (!properties || !propertiesNote) return;
    const measure = () => {
      const next = { width: properties.offsetWidth, height: properties.offsetHeight };
      setPropertiesSize((current) =>
        current.width === next.width && current.height === next.height ? current : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(properties);
    return () => observer.disconnect();
  }, [propertiesNote]);

  useLayoutEffect(() => {
    if (!fitViewActive || size.width <= DEFAULT_KEY_WIDTH || size.height <= DEFAULT_RULER_HEIGHT) {
      return;
    }
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    const stepSpan = minimapDomain.endStep - minimapDomain.startStep;
    const pitchSpan = minimapDomain.maxPitch - minimapDomain.minPitch + 1;
    setStepWidth((size.width - DEFAULT_KEY_WIDTH) / stepSpan);
    setRowHeight((size.height - DEFAULT_RULER_HEIGHT) / pitchSpan);
    requestAnimationFrame(() => {
      scrollport.scrollLeft =
        minimapDomain.startStep * ((size.width - DEFAULT_KEY_WIDTH) / stepSpan);
      scrollport.scrollTop =
        (maxPitch - minimapDomain.maxPitch) * ((size.height - DEFAULT_RULER_HEIGHT) / pitchSpan);
    });
  }, [fitViewActive, maxPitch, minimapDomain, size.height, size.width]);

  useLayoutEffect(() => {
    if (!pinTimelineEndRef.current || visibleTotalSteps <= 0) return;
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    pinTimelineEndRef.current = false;
    scrollport.scrollLeft = Math.max(0, scrollport.scrollWidth - scrollport.clientWidth);
  }, [visibleTotalSteps]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const pixelWidth = Math.max(1, Math.round(size.width * pixelRatio));
    const pixelHeight = Math.max(1, Math.round(size.height * pixelRatio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const stats = renderPianoRollCanvas(context, {
      scene,
      view,
      stepsPerBar,
      beatsPerBar,
      snapStep,
      verticalGridMode,
      maxVerticalGridLines,
      emphasizedBarInterval,
      selectedNoteIds: selectionSet,
      activePitches: EMPTY_ACTIVE_PITCH_IDS,
      previewedNoteIds: EMPTY_PREVIEWED_NOTE_IDS,
      showNotePitchLabels: resolvedVisualOptions.notePitchLabels,
      highlightActiveRows: false,
      highlightActiveKeys: false,
      loop: loopPreview ?? loop,
      patternEndStep,
      trackColor,
      pitchLabel,
      theme,
    });
    onRenderStats?.({ ...stats, totalNotes: displayedNotes.length });
  }, [
    beatsPerBar,
    displayedNotes.length,
    emphasizedBarInterval,
    loop,
    loopPreview,
    maxVerticalGridLines,
    onRenderStats,
    patternEndStep,
    pitchLabel,
    resolvedVisualOptions,
    scene,
    selectionSet,
    size,
    snapStep,
    stepsPerBar,
    theme,
    trackColor,
    verticalGridMode,
    view,
  ]);

  useEffect(() => {
    const canvas = interactionCanvasRef.current;
    if (!canvas || size.width <= 0 || size.height <= 0) return;
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const pixelWidth = Math.max(1, Math.round(size.width * pixelRatio));
    const pixelHeight = Math.max(1, Math.round(size.height * pixelRatio));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    const stats = renderPianoRollOverlayCanvas(context, {
      view,
      scene,
      snapStep,
      activePitches: activePitchSet,
      previewedNoteIds: previewedNoteIdSet,
      highlightActiveRows: resolvedVisualOptions.activeRowHighlights,
      highlightActiveKeys: resolvedVisualOptions.activeKeyHighlights,
      previewNoteGlow: resolvedVisualOptions.previewNoteGlow,
      playheadStep:
        previewPlayheadStep !== undefined && resolvedVisualOptions.previewPlayhead
          ? previewPlayheadStep
          : playheadStep,
      hoverPoint,
      selectionRectangle: marqueeRectangle,
      trackColor,
      theme,
    });
    canvas.dataset.drawCalls = String(stats.drawCalls);
    canvas.dataset.frameMs = stats.frameMs.toFixed(3);
    canvas.dataset.activePitches = [...activePitchSet]
      .sort((left, right) => left - right)
      .join(",");
    const resolvedPlayheadStep =
      previewPlayheadStep !== undefined && resolvedVisualOptions.previewPlayhead
        ? previewPlayheadStep
        : playheadStep;
    if (resolvedPlayheadStep === undefined) delete canvas.dataset.playheadStep;
    else canvas.dataset.playheadStep = String(resolvedPlayheadStep);
  }, [
    activePitchSet,
    hoverPoint,
    marqueeRectangle,
    playheadStep,
    previewPlayheadStep,
    previewedNoteIdSet,
    resolvedVisualOptions.activeKeyHighlights,
    resolvedVisualOptions.activeRowHighlights,
    resolvedVisualOptions.previewNoteGlow,
    resolvedVisualOptions.previewPlayhead,
    size,
    snapStep,
    scene,
    theme,
    trackColor,
    view,
  ]);

  const noteAt = useCallback(
    (point: Point): PianoRollNote | null => {
      const grid = pointToGrid(point, view);
      if (!grid) return null;
      return noteIndex.hit(grid.pitch, grid.step, 3 / stepWidth);
    },
    [noteIndex, stepWidth, view],
  );

  const eraseAt = useCallback(
    (gesture: Extract<Gesture, { kind: "erase" }>, point: Point) => {
      const grid = pointToGrid(point, view);
      if (!grid) return;
      const index = new NoteIndex(gesture.notes);
      const note = index.hit(grid.pitch, grid.step, 3 / stepWidth);
      if (!note || gesture.erased.has(note.id)) return;
      gesture.erased.add(note.id);
      gesture.notes = deleteNotes(gesture.notes, new Set([note.id]));
      notesRef.current = gesture.notes;
      setPreviewNotes(gesture.notes);
      setSelection(selection.filter((id) => id !== note.id));
    },
    [selection, setSelection, stepWidth, view],
  );

  const previewMoveGesture = (
    gesture: Extract<Gesture, { kind: "move" }>,
    environment: NonNullable<typeof dragEnvironmentRef.current>,
  ): PianoRollNote[] => {
    const pitchDelta = Math.round(
      (gesture.origin.y - gesture.pointer.y + gesture.originScrollTop - environment.scrollTop) /
        environment.rowHeight,
    );
    const stepDelta =
      (gesture.pointer.x - gesture.origin.x + environment.scrollLeft - gesture.originScrollLeft) /
      environment.stepWidth;
    const nextNotes = moveNotes(
      gesture.sourceNotes,
      gesture.noteIds,
      pitchDelta,
      stepDelta,
      gesture.altKey ? 0 : environment.snapStep,
      environment.bounds,
    );
    notesRef.current = nextNotes;
    setPreviewNotes(nextNotes);
    return nextNotes;
  };

  const stopEdgeDragScroll = () => {
    if (edgeDragFrameRef.current !== null) cancelAnimationFrame(edgeDragFrameRef.current);
    edgeDragFrameRef.current = null;
    edgeDragLastTimeRef.current = 0;
  };

  const startEdgeDragScroll = () => {
    if (edgeDragFrameRef.current !== null) return;
    edgeDragLastTimeRef.current = performance.now();
    const tick = (now: number) => {
      const gesture = gestureRef.current;
      const environment = dragEnvironmentRef.current;
      const scrollport = scrollportRef.current;
      if (gesture?.kind !== "move" || !environment || !scrollport) {
        stopEdgeDragScroll();
        return;
      }
      const horizontalVelocity = noteDragEdgeVelocity(
        gesture.pointer.x,
        environment.width,
        DEFAULT_KEY_WIDTH,
        EDGE_DRAG_GROWTH_ZONE,
      );
      const verticalVelocity = noteDragVerticalEdgeVelocity(
        gesture.pointer.y,
        environment.height,
        DEFAULT_RULER_HEIGHT,
        EDGE_DRAG_GROWTH_ZONE,
      );
      if (horizontalVelocity === 0 && verticalVelocity === 0) {
        stopEdgeDragScroll();
        return;
      }
      const elapsed = now - edgeDragLastTimeRef.current;
      if (elapsed >= 32) {
        edgeDragLastTimeRef.current = now;
        const requestedScroll = (horizontalVelocity * elapsed) / 1000;
        const requestedVerticalScroll = (verticalVelocity * elapsed) / 1000;
        const previousScrollLeft = scrollport.scrollLeft;
        const previousScrollTop = scrollport.scrollTop;
        pinTimelineEndRef.current = false;
        scrollport.scrollLeft += requestedScroll;
        scrollport.scrollTop += requestedVerticalScroll;
        environment.scrollLeft = scrollport.scrollLeft;
        environment.scrollTop = scrollport.scrollTop;
        previewMoveGesture(gesture, environment);
        const actualScroll = scrollport.scrollLeft - previousScrollLeft;
        if (horizontalVelocity > 0 && actualScroll < requestedScroll - 0.01) {
          if (environment.visibleTotalSteps >= environment.maximumTotalSteps) {
            stopEdgeDragScroll();
            return;
          }
          extendTimelineAtEndRef.current(requestedScroll - actualScroll);
        } else if (horizontalVelocity < 0 && actualScroll === 0 && verticalVelocity === 0) {
          stopEdgeDragScroll();
          return;
        }
        if (
          verticalVelocity !== 0 &&
          scrollport.scrollTop === previousScrollTop &&
          horizontalVelocity === 0
        ) {
          stopEdgeDragScroll();
          return;
        }
      }
      edgeDragFrameRef.current = requestAnimationFrame(tick);
    };
    edgeDragFrameRef.current = requestAnimationFrame(tick);
  };

  useEffect(
    () => () => {
      if (edgeDragFrameRef.current !== null) cancelAnimationFrame(edgeDragFrameRef.current);
    },
    [],
  );

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    rootRef.current?.focus({ preventScroll: true });
    const point = pointerPoint(event);
    const pointerId = event.pointerId;
    const canvas = event.currentTarget;
    canvas.setPointerCapture(pointerId);
    event.preventDefault();

    const rulerStep = pointToRulerStep(point, view);
    if (rulerStep !== null) {
      const snappedStep = clamp(snap(rulerStep, snapStep, "floor"), 0, visibleTotalSteps);
      if (event.ctrlKey || event.metaKey) {
        const loopRange = loopSelectionRange(
          rulerStep,
          rulerStep,
          visibleTotalSteps,
          stepsPerBar,
          beatsPerBar,
        );
        const currentLoop = loopPreviewRef.current ?? loop;
        const disableOnClick =
          currentLoop?.enabled &&
          loopRange.startStep >= currentLoop.startStep &&
          loopRange.startStep < currentLoop.endStep
            ? currentLoop
            : null;
        const preview = {
          enabled: true,
          ...loopRange,
        };
        loopPreviewRef.current = preview;
        setLoopPreview(preview);
        gestureRef.current = {
          kind: "loop",
          pointerId,
          anchorStep: loopRange.startStep,
          disableOnClick,
          hasMoved: false,
          initialEndStep: loopRange.endStep,
        };
      } else {
        onSeekStep?.(snappedStep);
        gestureRef.current = { kind: "seek", pointerId };
      }
      return;
    }

    const keyboardPitch = pointToPitch(point, view);
    if (keyboardPitch !== null) {
      onPreviewPitch?.(keyboardPitch);
      setInteractionPitches([keyboardPitch]);
      gestureRef.current = { kind: "keyboard", pointerId, pitch: keyboardPitch };
      return;
    }

    const grid = pointToGrid(point, view);
    if (!grid) return;
    if (event.button === 2 && event.altKey) {
      const indexedNotes = noteIndex.query(minPitch, maxPitch, grid.step, grid.step + 1e-9);
      const previewNotes = previewNotesAtStep(indexedNotes, grid.step);
      const previewPitches = previewPitchesAtStep(previewNotes, grid.step);
      for (const pitch of previewPitches) onPreviewPitch?.(pitch);
      setInteractionPitches(previewPitches);
      setPreviewPlayheadStep(grid.step);
      setPreviewedNoteIds(previewNotes.map((note) => note.id));
      gestureRef.current = {
        kind: "chord-preview",
        pointerId,
        activePitches: previewPitches,
      };
      return;
    }
    const hit = noteAt(point);
    if (event.button === 2 || tool === "erase") {
      if (!hit) setSelection([]);
      const gesture: Extract<Gesture, { kind: "erase" }> = {
        kind: "erase",
        pointerId,
        notes: [...displayedNotes],
        erased: new Set<string>(),
      };
      gestureRef.current = gesture;
      eraseAt(gesture, point);
      return;
    }

    const wantsMarquee = tool === "select" || event.shiftKey || event.ctrlKey || event.metaKey;
    if (!hit && wantsMarquee) {
      const anchor = { pitch: grid.pitch, step: snap(grid.step, snapStep, "floor") };
      gestureRef.current = {
        kind: "marquee",
        pointerId,
        anchor,
        current: anchor,
        additive: event.shiftKey,
        originalSelection: selection,
      };
      setMarquee({ anchor, current: anchor });
      if (!event.shiftKey) setSelection([]);
      return;
    }

    if (hit) {
      const nextSelection = selectionSet.has(hit.id) ? selection : [hit.id];
      setSelection(nextSelection);
      const rectangle = noteRectangle(hit, view);
      if (event.shiftKey && onNotesChange) {
        const duplicated = duplicateNotes(displayedNotes, new Set(nextSelection), idFactory);
        const duplicatedAnchorIndex = displayedNotes
          .filter((note) => nextSelection.includes(note.id))
          .findIndex((note) => note.id === hit.id);
        const duplicateAnchorId = duplicated.duplicateIds[duplicatedAnchorIndex];
        if (duplicateAnchorId) {
          const duplicateIds = duplicated.duplicateIds;
          const duplicateSelection = new Set(duplicateIds);
          notesRef.current = duplicated.notes;
          setPreviewNotes(duplicated.notes);
          setSelection(duplicateIds);
          gestureRef.current = {
            kind: "move",
            pointerId,
            origin: point,
            originScrollLeft: scrollportRef.current?.scrollLeft ?? scroll.left,
            originScrollTop: scrollportRef.current?.scrollTop ?? scroll.top,
            pointer: point,
            altKey: event.altKey,
            sourceNotes: duplicated.notes,
            noteIds: duplicateSelection,
            anchorNoteId: duplicateAnchorId,
            audition: { activePitch: null },
            reason: "duplicate",
            duplicateIds,
            originalSelection: selection,
          };
          return;
        }
      }
      if (hit.durationMode !== "infinite" && point.x >= rectangle.x + rectangle.width - 8) {
        const resizeIds = new Set(nextSelection);
        gestureRef.current = {
          kind: "resize",
          pointerId,
          originX: point.x,
          sourceNotes: displayedNotes,
          noteId: hit.id,
          noteIds: resizeIds,
        };
      } else {
        gestureRef.current = {
          kind: "move",
          pointerId,
          origin: point,
          originScrollLeft: scrollportRef.current?.scrollLeft ?? scroll.left,
          originScrollTop: scrollportRef.current?.scrollTop ?? scroll.top,
          pointer: point,
          altKey: event.altKey,
          sourceNotes: displayedNotes,
          noteIds: new Set(nextSelection),
          anchorNoteId: hit.id,
          audition: { activePitch: null },
          reason: "move",
        };
      }
      return;
    }

    if (tool === "draw" && onNotesChange) {
      const remembered = lastPlacedNoteDefaultsRef.current;
      const created = createNoteAt(
        idFactory(),
        grid.pitch,
        grid.step,
        remembered.lengthSteps,
        snapStep,
        bounds,
        remembered,
      );
      const next = [...displayedNotes, created];
      notesRef.current = next;
      setPreviewNotes(next);
      setSelection([created.id]);
      gestureRef.current = {
        kind: "move",
        pointerId,
        origin: point,
        originScrollLeft: scrollportRef.current?.scrollLeft ?? scroll.left,
        originScrollTop: scrollportRef.current?.scrollTop ?? scroll.top,
        pointer: point,
        altKey: event.altKey,
        sourceNotes: next,
        noteIds: new Set([created.id]),
        anchorNoteId: created.id,
        audition: { activePitch: null },
        reason: "create",
      };
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointerPoint(event);
    const gesture = gestureRef.current;
    if (!gesture) {
      const grid = pointToGrid(point, view);
      const hoveredNote = noteAt(point);
      const hoveredRectangle = hoveredNote ? noteRectangle(hoveredNote, view) : null;
      const canResizeHovered =
        hoveredNote !== null &&
        hoveredNote.durationMode !== "infinite" &&
        hoveredRectangle !== null &&
        point.x >= hoveredRectangle.x + hoveredRectangle.width - 8;
      event.currentTarget.style.cursor = canResizeHovered ? "ew-resize" : "crosshair";
      if (tool === "draw" && grid && !hoveredNote) {
        setHoverPoint({ pitch: grid.pitch, step: snap(grid.step, snapStep, "floor") });
      } else setHoverPoint(null);
      return;
    }
    if (gesture.pointerId !== event.pointerId) return;
    if (gesture.kind === "chord-preview") {
      const grid = pointToGrid(point, view);
      const indexedNotes = grid
        ? noteIndex.query(minPitch, maxPitch, grid.step, grid.step + 1e-9)
        : [];
      const previewNotes = grid ? previewNotesAtStep(indexedNotes, grid.step) : [];
      const nextPitches = grid ? previewPitchesAtStep(previewNotes, grid.step) : [];
      const transition = transitionChordPreview(gesture.activePitches, nextPitches);
      for (const pitch of transition.stopPitches) onPreviewPitchEnd?.(pitch);
      for (const pitch of transition.startPitches) onPreviewPitch?.(pitch);
      gesture.activePitches = transition.activePitches;
      setInteractionPitches(transition.activePitches);
      setPreviewPlayheadStep(grid?.step);
      setPreviewedNoteIds(previewNotes.map((note) => note.id));
      return;
    }
    if (gesture.kind === "move") {
      gesture.pointer = point;
      gesture.altKey = event.altKey;
      const environment = dragEnvironmentRef.current;
      if (!environment) return;
      const nextNotes = previewMoveGesture(gesture, environment);
      const edgeVelocity = noteDragEdgeVelocity(
        point.x,
        environment.width,
        DEFAULT_KEY_WIDTH,
        EDGE_DRAG_GROWTH_ZONE,
      );
      const verticalEdgeVelocity = noteDragVerticalEdgeVelocity(
        point.y,
        environment.height,
        DEFAULT_RULER_HEIGHT,
        EDGE_DRAG_GROWTH_ZONE,
      );
      if (edgeVelocity !== 0 || verticalEdgeVelocity !== 0) startEdgeDragScroll();
      else stopEdgeDragScroll();
      const auditionPitch = nextNotes.find((note) => note.id === gesture.anchorNoteId)?.pitch;
      if (auditionPitch !== undefined) {
        const transition = transitionDragAudition(
          gesture.audition,
          Math.hypot(point.x - gesture.origin.x, point.y - gesture.origin.y),
          auditionPitch,
        );
        if (transition.stopPitch !== undefined) onPreviewPitchEnd?.(transition.stopPitch);
        if (transition.startPitch !== undefined) onPreviewPitch?.(transition.startPitch);
        gesture.audition = transition.state;
        setInteractionPitches(
          transition.state.activePitch === null ? [] : [transition.state.activePitch],
        );
      }
      return;
    }
    if (gesture.kind === "resize") {
      const delta = (point.x - gesture.originX) / stepWidth;
      const nextNotes = resizeNotesByDelta(
        gesture.sourceNotes,
        gesture.noteIds,
        gesture.noteId,
        delta,
        event.altKey ? 0 : snapStep,
        bounds,
      );
      notesRef.current = nextNotes;
      setPreviewNotes(nextNotes);
      return;
    }
    if (gesture.kind === "marquee") {
      const grid = pointToGrid(point, view);
      if (!grid) return;
      const current = { pitch: grid.pitch, step: snap(grid.step, snapStep, "round") };
      gesture.current = current;
      setMarquee({ anchor: gesture.anchor, current });
      const inRange = notesInRange(
        displayedNotes,
        gesture.anchor.pitch,
        current.pitch,
        gesture.anchor.step,
        current.step,
      );
      setSelection(gesture.additive ? [...gesture.originalSelection, ...inRange] : inRange);
      return;
    }
    if (gesture.kind === "erase") {
      eraseAt(gesture, point);
      return;
    }
    if (gesture.kind === "seek") {
      const rulerStep = pointToRulerStep({ x: point.x, y: 0 }, view);
      if (rulerStep !== null)
        onSeekStep?.(clamp(snap(rulerStep, snapStep, "floor"), 0, visibleTotalSteps));
      return;
    }
    if (gesture.kind === "loop") {
      const rulerStep = pointToRulerStep({ x: point.x, y: 0 }, view);
      if (rulerStep === null) return;
      const loopRange = loopSelectionRange(
        gesture.anchorStep,
        rulerStep,
        visibleTotalSteps,
        stepsPerBar,
        beatsPerBar,
      );
      const preview = {
        enabled: true,
        ...loopRange,
      };
      if (
        loopRange.startStep !== gesture.anchorStep ||
        loopRange.endStep !== gesture.initialEndStep
      ) {
        gesture.hasMoved = true;
      }
      loopPreviewRef.current = preview;
      setLoopPreview(preview);
      return;
    }
    if (gesture.kind === "keyboard") {
      const pitch = pointToPitch({ x: 0, y: point.y }, view);
      if (pitch !== null && pitch !== gesture.pitch) {
        onPreviewPitchEnd?.(gesture.pitch);
        gesture.pitch = pitch;
        onPreviewPitch?.(pitch);
        setInteractionPitches([pitch]);
      }
    }
  };

  const finishPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    stopEdgeDragScroll();
    gestureRef.current = null;
    setInteractionPitches([]);
    event.currentTarget.releasePointerCapture(event.pointerId);
    if (gesture.kind === "move") {
      const auditionPitch = finishDragAudition(gesture.audition);
      if (auditionPitch !== null) onPreviewPitchEnd?.(auditionPitch);
      const next = notesRef.current;
      const duplicateWasMoved = gesture.duplicateIds?.some((id) => {
        const source = gesture.sourceNotes.find((note) => note.id === id);
        const duplicate = next.find((note) => note.id === id);
        return (
          source !== undefined &&
          duplicate !== undefined &&
          (source.pitch !== duplicate.pitch || source.step !== duplicate.step)
        );
      });
      if (gesture.duplicateIds && !duplicateWasMoved) {
        notesRef.current = notes;
        setPreviewNotes(null);
        setSelection(gesture.originalSelection ?? []);
      } else {
        emitNotes(next, { reason: gesture.reason, affectedNoteIds: [...gesture.noteIds] });
      }
    } else if (gesture.kind === "resize") {
      const next = notesRef.current;
      emitNotes(next, { reason: "resize", affectedNoteIds: [...gesture.noteIds] });
    } else if (gesture.kind === "erase") {
      emitNotes(gesture.notes, { reason: "delete", affectedNoteIds: [...gesture.erased] });
    } else if (gesture.kind === "loop") {
      const preview = loopPreviewRef.current;
      if (!gesture.hasMoved && gesture.disableOnClick) {
        onLoopChange?.({ ...gesture.disableOnClick, enabled: false });
      } else if (preview) {
        onLoopChange?.(preview);
      }
      loopPreviewRef.current = null;
      setLoopPreview(null);
    } else if (gesture.kind === "keyboard") {
      onPreviewPitchEnd?.(gesture.pitch);
    } else if (gesture.kind === "chord-preview") {
      for (const pitch of gesture.activePitches) onPreviewPitchEnd?.(pitch);
      setPreviewPlayheadStep(undefined);
      setPreviewedNoteIds([]);
    }
    setMarquee(null);
    setHoverPoint(null);
  };

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const zoomAxis = zoomAxisForModifiers(event);
    if (!zoomAxis) {
      if (event.deltaX !== 0) {
        event.preventDefault();
        const scrollport = scrollportRef.current;
        if (scrollport) scrollport.scrollLeft += event.deltaX;
      }
      return;
    }
    event.preventDefault();
    setFitViewActive(false);
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    const bounds = scrollport.getBoundingClientRect();
    const wheelDelta = event.deltaY || event.deltaX;
    if (zoomAxis === "pitch") {
      const next = clamp(rowHeight * (wheelDelta < 0 ? 1.12 : 1 / 1.12), 12, 52);
      const pointer = event.clientY - bounds.top;
      const nextTop = zoomScrollOffset(
        pointer,
        DEFAULT_RULER_HEIGHT,
        rowHeight,
        next,
        scrollport.scrollTop,
      );
      setRowHeight(next);
      requestAnimationFrame(() => {
        scrollport.scrollTop = nextTop;
      });
      return;
    }
    const next = clamp(stepWidth * (wheelDelta < 0 ? 1.12 : 1 / 1.12), 4, 160);
    const pointer = event.clientX - bounds.left;
    const nextLeft = zoomScrollOffset(
      pointer,
      DEFAULT_KEY_WIDTH,
      stepWidth,
      next,
      scrollport.scrollLeft,
    );
    setStepWidth(next);
    requestAnimationFrame(() => {
      scrollport.scrollLeft = nextLeft;
    });
  };

  const setHorizontalScroll = (nextScrollLeft: number) => {
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    pinTimelineEndRef.current = false;
    scrollport.scrollLeft = clamp(
      nextScrollLeft,
      0,
      Math.max(0, scrollport.scrollWidth - scrollport.clientWidth),
    );
  };

  const extendTimelineAtEnd = (pointerDelta: number) => {
    if (pointerDelta <= 0 || visibleTotalSteps >= totalSteps) return;
    setFitViewActive(false);
    pinTimelineEndRef.current = true;
    const stepGrowth = timelineGrowthForScrollbarDrag(pointerDelta, stepsPerBar);
    setManualTimelineEnd((current) =>
      Math.min(totalSteps, Math.max(current, automaticTimelineEnd) + stepGrowth),
    );
  };
  extendTimelineAtEndRef.current = extendTimelineAtEnd;

  const retractTimelineFromEnd = (pointerDelta: number) => {
    if (pointerDelta <= 0 || manualTimelineEnd <= automaticTimelineEnd) return;
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    pinTimelineEndRef.current = false;
    const visibleRightStep =
      (scrollport.scrollLeft + Math.max(0, scrollport.clientWidth - DEFAULT_KEY_WIDTH)) / stepWidth;
    setManualTimelineEnd((current) =>
      retractedTimelineEnd(
        current,
        automaticTimelineEnd,
        visibleRightStep,
        pointerDelta,
        stepsPerBar,
      ),
    );
  };

  const applyProperties = () => {
    if (validPropertiesTargetIds.length === 0) return;
    const targetIds = new Set(validPropertiesTargetIds);
    const next = updateNotes(displayedNotes, targetIds, propertiesPatch, bounds);
    emitNotes(next, { reason: "property", affectedNoteIds: validPropertiesTargetIds });
    closeProperties();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented) return;
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLButtonElement
    ) {
      return;
    }
    const pitchDelta = pitchDeltaForShortcut(event);
    if (pitchDelta === null || selection.length === 0) return;
    event.preventDefault();
    const noteIds = new Set(selection);
    const next = moveNotes(displayedNotes, noteIds, pitchDelta, 0, 0, bounds);
    emitNotes(next, { reason: "move", affectedNoteIds: selection });
  };

  const applyMinimapViewport = (next: NormalizedViewport) => {
    const scrollport = scrollportRef.current;
    const gridWidth = size.width - DEFAULT_KEY_WIDTH;
    const gridHeight = size.height - DEFAULT_RULER_HEIGHT;
    if (!scrollport || gridWidth <= 0 || gridHeight <= 0) return;
    const stepSpan = minimapDomain.endStep - minimapDomain.startStep;
    const pitchCount = minimapDomain.maxPitch - minimapDomain.minPitch + 1;
    const nextStepWidth = gridWidth / (stepSpan * Math.max(Number.EPSILON, next.width));
    const nextRowHeight = gridHeight / (pitchCount * Math.max(Number.EPSILON, next.height));
    setFitViewActive(false);
    setStepWidth(nextStepWidth);
    setRowHeight(nextRowHeight);
    requestAnimationFrame(() => {
      scrollport.scrollLeft = (minimapDomain.startStep + next.x * stepSpan) * nextStepWidth;
      scrollport.scrollTop =
        (maxPitch - minimapDomain.maxPitch + next.y * pitchCount) * nextRowHeight;
    });
  };

  const toggleFitView = () => {
    const scrollport = scrollportRef.current;
    if (!scrollport) return;
    if (fitViewActive && previousViewRef.current) {
      const previous = previousViewRef.current;
      setFitViewActive(false);
      setStepWidth(previous.stepWidth);
      setRowHeight(previous.rowHeight);
      requestAnimationFrame(() => {
        scrollport.scrollLeft = previous.scrollLeft;
        scrollport.scrollTop = previous.scrollTop;
      });
      return;
    }
    previousViewRef.current = {
      stepWidth,
      rowHeight,
      scrollLeft: scrollport.scrollLeft,
      scrollTop: scrollport.scrollTop,
    };
    setFitViewActive(true);
  };

  const renderMinimap = useCallback(
    (context: CanvasRenderingContext2D, minimapSize: { width: number; height: number }) => {
      const pixelRatio = Math.max(1, context.getTransform().a || 1);
      const cached = minimapBaseCacheRef.current;
      if (
        !cached ||
        cached.scene !== minimapScene ||
        cached.width !== minimapSize.width ||
        cached.height !== minimapSize.height ||
        cached.pixelRatio !== pixelRatio
      ) {
        const canvas = cached?.canvas ?? document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(minimapSize.width * pixelRatio));
        canvas.height = Math.max(1, Math.round(minimapSize.height * pixelRatio));
        const cacheContext = canvas.getContext("2d");
        if (!cacheContext) return;
        cacheContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        renderPianoRollMinimapBase(cacheContext, minimapSize, minimapScene);
        minimapBaseCacheRef.current = {
          canvas,
          height: minimapSize.height,
          pixelRatio,
          scene: minimapScene,
          width: minimapSize.width,
        };
        minimapBaseBuildCountRef.current += 1;
      }
      const base = minimapBaseCacheRef.current;
      if (!base) return;
      context.drawImage(base.canvas, 0, 0, minimapSize.width, minimapSize.height);
      const selectionDraws = renderPianoRollMinimapSelection(
        context,
        minimapSize,
        minimapScene,
        selectionSet,
      );
      context.canvas.dataset.baseBuilds = String(minimapBaseBuildCountRef.current);
      context.canvas.dataset.selectionDraws = String(selectionDraws);
    },
    [minimapScene, selectionSet],
  );

  return (
    <section
      ref={rootRef}
      role="application"
      tabIndex={-1}
      className={`gridline-piano-roll ${className}`}
      onKeyDown={handleKeyDown}
      onPointerDownCapture={(event) => {
        if (
          propertiesNote &&
          propertiesRef.current &&
          !propertiesRef.current.contains(event.target as Node)
        ) {
          closeProperties();
        }
      }}
    >
      {showToolbar && (
        <header className="gridline-piano-roll__toolbar">
          <div className="gridline-piano-roll__tool-group">
            {(["draw", "select", "erase"] as const).map((candidate) => (
              <button
                type="button"
                key={candidate}
                className={tool === candidate ? "is-active" : ""}
                onClick={() => setTool(candidate)}
              >
                {candidate}
              </button>
            ))}
          </div>
          <label>
            Snap
            <select value={snapStep} onChange={(event) => setSnapStep(Number(event.target.value))}>
              {SNAP_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {value < 1
                    ? `1/${Math.round(1 / value)}`
                    : `${value} step${value === 1 ? "" : "s"}`}
                </option>
              ))}
            </select>
          </label>
          <span className="gridline-piano-roll__readout">
            {displayedNotes.length.toLocaleString()} notes · {Math.round(stepWidth)} px/step ·{" "}
            {Math.round(rowHeight)} px/key
          </span>
          <span className="gridline-piano-roll__hint">
            Shift-wheel time zoom · Alt-wheel pitch zoom · Shift/Ctrl ↑↓ transpose
          </span>
        </header>
      )}
      <div
        ref={scrollportRef}
        className="gridline-piano-roll__scrollport"
        onScroll={(event) =>
          setScroll({ left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop })
        }
        onWheel={handleWheel}
      >
        <div
          className="gridline-piano-roll__sizer"
          style={{ width: virtualContentSize.width, height: virtualContentSize.height }}
        >
          <div
            className="gridline-piano-roll__canvas-stack"
            style={{ width: size.width, height: size.height }}
          >
            <canvas ref={canvasRef} className="gridline-piano-roll__canvas" />
            <canvas
              ref={interactionCanvasRef}
              className="gridline-piano-roll__interaction-canvas"
              onContextMenu={(event) => event.preventDefault()}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishPointer}
              onPointerCancel={finishPointer}
              onPointerLeave={(event) => {
                event.currentTarget.style.cursor = "crosshair";
                if (!gestureRef.current) setHoverPoint(null);
              }}
              onDoubleClick={(event) => {
                const hit = noteAt(pointerPoint(event));
                if (hit) {
                  const targetIds = selectionSet.has(hit.id) ? selection : [hit.id];
                  if (!selectionSet.has(hit.id)) setSelection([hit.id]);
                  setPropertiesNoteId(hit.id);
                  setPropertiesTargetIds(targetIds);
                  setPropertiesPatch({});
                }
              }}
            />
          </div>
        </div>
      </div>
      <PianoRollScrollbar
        scrollLeft={scroll.left}
        viewportWidth={size.width}
        contentWidth={virtualContentSize.width}
        canExtend={visibleTotalSteps < totalSteps}
        canRetract={manualTimelineEnd > automaticTimelineEnd}
        onScrollLeft={setHorizontalScroll}
        onExtendAtEnd={extendTimelineAtEnd}
        onRetractFromEnd={retractTimelineFromEnd}
      />
      {showMinimap && size.width > 0 && size.height > 0 && (
        <PipMinimap
          viewport={minimapViewport}
          fitActive={fitViewActive}
          top={toolbarHeight + 9}
          onViewportChange={applyMinimapViewport}
          onToggleFit={toggleFitView}
          className="gridline-piano-roll__minimap"
          ariaLabel="Piano roll overview"
          renderCanvas={renderMinimap}
        />
      )}
      {propertiesNote && propertiesDraftNote && propertiesPosition && (
        <section
          ref={propertiesRef}
          className="gridline-piano-roll__properties"
          style={{
            left: propertiesPosition.x,
            top: propertiesPosition.y,
            width: propertiesWidth,
            maxHeight: Math.max(120, size.height + toolbarHeight - 16),
          }}
        >
          <header>
            <strong>
              {validPropertiesTargetIds.length > 1
                ? `${validPropertiesTargetIds.length.toLocaleString()} notes properties`
                : `${pitchLabel(propertiesNote.pitch)} properties`}
            </strong>
            <button type="button" onClick={closeProperties}>
              ×
            </button>
          </header>
          <label>
            Velocity
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={propertiesDraftNote.velocity}
              onChange={(event) =>
                setPropertiesPatch((current) => ({
                  ...current,
                  velocity: Number(event.target.value),
                }))
              }
            />
            <output>{Math.round(propertiesDraftNote.velocity * 100)}%</output>
          </label>
          <label>
            Duration
            <input
              type="number"
              min="0.01"
              max={totalSteps - propertiesNote.step}
              step="0.01"
              value={propertiesDraftNote.lengthSteps}
              onChange={(event) =>
                setPropertiesPatch((current) => ({
                  ...current,
                  lengthSteps: Number(event.target.value),
                  durationMode: "finite",
                }))
              }
            />
          </label>
          <label>
            Pan
            <input
              type="range"
              min="-1"
              max="1"
              step="0.01"
              value={propertyNumber(propertiesDraftNote.pan, 0)}
              onChange={(event) =>
                setPropertiesPatch((current) => ({
                  ...current,
                  pan: Number(event.target.value),
                }))
              }
            />
          </label>
          <div className="gridline-piano-roll__property-buttons">
            <button
              type="button"
              className={propertiesDraftNote.transition === "slide" ? "is-active" : ""}
              onClick={() =>
                setPropertiesPatch((current) => ({
                  ...current,
                  transition: propertiesDraftNote.transition === "slide" ? undefined : "slide",
                }))
              }
            >
              Slide
            </button>
            <button
              type="button"
              className={propertiesDraftNote.transition === "portamento" ? "is-active" : ""}
              onClick={() =>
                setPropertiesPatch((current) => ({
                  ...current,
                  transition:
                    propertiesDraftNote.transition === "portamento" ? undefined : "portamento",
                }))
              }
            >
              Portamento
            </button>
            <button
              type="button"
              className={propertiesDraftNote.durationMode === "infinite" ? "is-active" : ""}
              onClick={() =>
                setPropertiesPatch((current) => ({
                  ...current,
                  durationMode:
                    propertiesDraftNote.durationMode === "infinite" ? "finite" : "infinite",
                }))
              }
            >
              Infinite
            </button>
            <button
              type="button"
              className={propertiesDraftNote.muted ? "is-active" : ""}
              onClick={() =>
                setPropertiesPatch((current) => ({
                  ...current,
                  muted: !propertiesDraftNote.muted,
                }))
              }
            >
              Muted
            </button>
          </div>
          <footer className="gridline-piano-roll__properties-actions">
            <button type="button" onClick={closeProperties}>
              Cancel
            </button>
            <button type="button" className="is-primary" onClick={applyProperties}>
              Apply
            </button>
          </footer>
        </section>
      )}
    </section>
  );
}
