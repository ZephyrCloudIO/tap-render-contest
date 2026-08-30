import { layoutMidiNotes } from "@tap-daw/midi-layout-preview";
import { barToX, laneHeightFor, laneToY, type PlaylistView } from "./geometry";
import type { PlaylistScene } from "./scene";
import {
  DEFAULT_PLAYLIST_THEME,
  DEFAULT_PLAYLIST_VISUAL_OPTIONS,
  type PlaylistLoop,
  type PlaylistMarker,
  type PlaylistRenderStats,
  type PlaylistTheme,
  type PlaylistTrack,
  type PlaylistVisualOptions,
} from "./types";

const DEFAULT_TRACK_COLOR = "#4c565c";

export interface PlaylistCanvasRenderOptions {
  scene: PlaylistScene;
  totalClips?: number;
  view: PlaylistView;
  tracks: readonly PlaylistTrack[];
  stepsPerBar: number;
  selectedClipIds: ReadonlySet<string>;
  previewedClipIds?: ReadonlySet<string>;
  playheadBar?: number;
  loop?: PlaylistLoop;
  markers?: readonly PlaylistMarker[];
  timelineSelection?: { startBar: number; endBar: number };
  hover?: { bar: number; lane: number } | null;
  selectionRectangle?: { x: number; y: number; width: number; height: number } | null;
  slicePreview?: { clipId: string; bar: number } | null;
  activeClipSource?: { kind: "pattern" | "audio" | "automation"; color?: string };
  visualOptions?: Partial<PlaylistVisualOptions>;
  theme?: Partial<PlaylistTheme>;
}

export interface PlaylistOverlayOptions {
  view: PlaylistView;
  playheadBar?: number;
  visualOptions?: Partial<PlaylistVisualOptions>;
  theme?: Partial<PlaylistTheme>;
}

export interface PlaylistOverlayStats {
  readonly drawCalls: number;
  readonly frameMs: number;
}

function rectangle(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
): void {
  context.fillStyle = color;
  context.fillRect(x, y, width, height);
}

function colorWithAlpha(color: string, alpha: number): string {
  const match = color.trim().match(/^#([\da-f]{6})$/i);
  if (!match) return color;
  const value = Number.parseInt(match[1], 16);
  return `rgba(${value >> 16}, ${(value >> 8) & 0xff}, ${value & 0xff}, ${alpha})`;
}

/** Paints frame-driven transport state without redrawing the arrangement scene. */
export function renderPlaylistOverlayCanvas(
  context: CanvasRenderingContext2D,
  options: PlaylistOverlayOptions,
): PlaylistOverlayStats {
  const startedAt = performance.now();
  const visual = { ...DEFAULT_PLAYLIST_VISUAL_OPTIONS, ...options.visualOptions };
  const theme = { ...DEFAULT_PLAYLIST_THEME, ...options.theme };
  let drawCalls = 0;
  context.clearRect(0, 0, options.view.width, options.view.height);

  if (visual.playhead && options.playheadBar !== undefined) {
    const x = Math.round(barToX(options.playheadBar, options.view)) + 0.5;
    context.strokeStyle = theme.playhead;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, options.view.height);
    context.stroke();
    context.fillStyle = theme.playhead;
    context.beginPath();
    context.moveTo(x - 5, 0);
    context.lineTo(x + 5, 0);
    context.lineTo(x, 8);
    context.closePath();
    context.fill();
    drawCalls = 2;
  }

  return { drawCalls, frameMs: performance.now() - startedAt };
}

function fitCanvasLabel(
  context: CanvasRenderingContext2D,
  label: string,
  maxWidth: number,
): string {
  if (maxWidth <= 0) return "";
  const measure = (value: string) => context.measureText(value)?.width ?? value.length * 6;
  if (measure(label) <= maxWidth) return label;
  const ellipsis = "…";
  let end = label.length;
  while (end > 0 && measure(`${label.slice(0, end)}${ellipsis}`) > maxWidth) end -= 1;
  return end > 0 ? `${label.slice(0, end)}${ellipsis}` : ellipsis;
}

function drawMidiPreview(
  context: CanvasRenderingContext2D,
  notes: NonNullable<PlaylistScene["clips"][number]["clip"]["midiNotes"]>,
  x: number,
  y: number,
  width: number,
  height: number,
  totalSteps: number,
  offsetSteps: number,
  color: string,
): number {
  if (!notes.length || width < 8 || height < 5) return 0;
  const visibleNotes = notes.flatMap((note) => {
    const start = Math.max(0, note.step - offsetSteps);
    const end = Math.min(totalSteps, note.step + note.lengthSteps - offsetSteps);
    return end > start ? [{ ...note, step: start, lengthSteps: end - start }] : [];
  });
  if (!visibleNotes.length) return 0;
  const layout = layoutMidiNotes(visibleNotes, {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    totalSteps: Math.max(1, Math.round(totalSteps)),
  });
  context.save();
  context.globalAlpha = 0.2;
  context.strokeStyle = color;
  context.lineWidth = 1;
  for (const position of [0.25, 0.5, 0.75]) {
    const gridX = Math.round(x + width * position) + 0.5;
    context.beginPath();
    context.moveTo(gridX, y);
    context.lineTo(gridX, y + height);
    context.stroke();
  }
  context.globalAlpha = 0.86;
  context.fillStyle = color;
  for (const note of layout.noteRectangles) {
    context.fillRect(x + note.x, y + note.y, note.width, note.height);
  }
  context.restore();
  return 1 + layout.noteRectangles.length;
}

function drawWaveform(
  context: CanvasRenderingContext2D,
  values: readonly number[],
  x: number,
  y: number,
  width: number,
  height: number,
  sourceLengthBars: number,
  offsetBars: number,
  lengthBars: number,
  stretch: boolean,
  color: string,
): number {
  if (values.length < 2 || width < 8) return 0;
  const startRatio = stretch
    ? 0
    : Math.max(0, Math.min(1, offsetBars / Math.max(0.001, sourceLengthBars)));
  const endRatio = stretch
    ? 1
    : Math.max(
        startRatio,
        Math.min(1, (offsetBars + lengthBars) / Math.max(0.001, sourceLengthBars)),
      );
  const startIndex = Math.floor(startRatio * (values.length - 1));
  const endIndex = Math.ceil(endRatio * (values.length - 1));
  const visibleValues = values.slice(startIndex, endIndex + 1);
  if (visibleValues.length < 2) return 0;
  context.save();
  context.globalAlpha = 0.78;
  context.strokeStyle = color;
  context.lineWidth = 1;
  context.beginPath();
  for (let index = 0; index < visibleValues.length; index += 1) {
    const px = x + (index / (visibleValues.length - 1)) * width;
    const amplitude = Math.max(0, Math.min(1, Math.abs(visibleValues[index])));
    const py = y + height / 2 - amplitude * (height * 0.42);
    if (index === 0) context.moveTo(px, py);
    else context.lineTo(px, py);
  }
  for (let index = visibleValues.length - 1; index >= 0; index -= 1) {
    const px = x + (index / (visibleValues.length - 1)) * width;
    const amplitude = Math.max(0, Math.min(1, Math.abs(visibleValues[index])));
    context.lineTo(px, y + height / 2 + amplitude * (height * 0.42));
  }
  context.closePath();
  context.stroke();
  context.globalAlpha = 0.18;
  context.fillStyle = color;
  context.fill();
  context.restore();
  return 1;
}

function drawClip(
  context: CanvasRenderingContext2D,
  item: PlaylistScene["clips"][number],
  options: PlaylistCanvasRenderOptions,
  theme: PlaylistTheme,
  visual: PlaylistVisualOptions,
  detailedPreviews: boolean,
): number {
  const { clip, rectangle: rect } = item;
  const automationPoints = clip.automationPoints ?? [];
  const selected = options.selectedClipIds.has(clip.id);
  const previewed = options.previewedClipIds?.has(clip.id) ?? false;
  const color = clip.color ?? options.activeClipSource?.color ?? "#5bc0be";
  const headerHeight = Math.min(Math.max(6, Math.round(rect.height * 0.2)), rect.height);
  const bodyY = rect.y + headerHeight;
  const bodyHeight = Math.max(0, rect.height - headerHeight);
  context.save();
  context.globalAlpha = clip.muted ? 0.48 : 0.96;
  context.fillStyle = colorWithAlpha(color, 0.12);
  context.fillRect(rect.x, bodyY, rect.width, bodyHeight);
  context.fillStyle = color;
  context.fillRect(rect.x, rect.y, rect.width, headerHeight);
  context.strokeStyle = color;
  context.lineWidth = 1;
  context.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1);
  if (selected || previewed) {
    context.strokeStyle = previewed ? theme.preview : theme.selection;
    context.lineWidth = previewed ? 2.4 : 1.8;
    context.strokeRect(rect.x + 1, rect.y + 1, rect.width - 2, rect.height - 2);
  }
  context.restore();
  let calls = 2;
  if (clip.muted) {
    rectangle(context, rect.x, rect.y, rect.width, rect.height, theme.muted);
    calls += 1;
  }
  if (previewed) {
    rectangle(context, rect.x, bodyY, rect.width, bodyHeight, "rgba(120, 219, 202, 0.12)");
    calls += 1;
  }
  if (rect.width >= 12 && headerHeight >= 6) {
    context.save();
    context.fillStyle = "rgba(8, 14, 17, 0.88)";
    context.beginPath();
    context.moveTo(rect.x + 5, rect.y + 3);
    context.lineTo(rect.x + 11, rect.y + 3);
    context.lineTo(rect.x + 8, rect.y + Math.min(headerHeight - 2, 8));
    context.closePath();
    context.fill();
    context.restore();
    calls += 1;
  }
  if (detailedPreviews && clip.kind === "pattern")
    calls += drawMidiPreview(
      context,
      clip.midiNotes ?? [],
      rect.x + 3,
      bodyY + 2,
      rect.width - 6,
      Math.max(0, bodyHeight - 4),
      Math.max(1, clip.lengthBars * options.stepsPerBar),
      Math.max(0, (clip.offsetBars ?? 0) * options.stepsPerBar),
      color,
    );
  if (detailedPreviews && visual.waveforms && clip.kind === "audio")
    calls += drawWaveform(
      context,
      clip.preview ?? [],
      rect.x + 3,
      bodyY + 3,
      rect.width - 6,
      Math.max(0, bodyHeight - 6),
      clip.sourceLengthBars ?? clip.lengthBars,
      clip.offsetBars ?? 0,
      clip.lengthBars,
      clip.stretch ?? false,
      color,
    );
  if (visual.automationCurves && clip.kind === "automation" && automationPoints.length > 1) {
    context.save();
    context.strokeStyle = theme.automation;
    context.lineWidth = 1.5;
    context.beginPath();
    let started = false;
    for (let index = 0; index < automationPoints.length - 1; index += 1) {
      const left = automationPoints[index];
      const right = automationPoints[index + 1];
      if (!left || !right) continue;
      for (let sample = index === 0 ? 0 : 1; sample <= 16; sample += 1) {
        const progress = sample / 16;
        const offsetBars = left.offsetBars + (right.offsetBars - left.offsetBars) * progress;
        const linear = left.value + (right.value - left.value) * progress;
        const value = Math.max(
          0,
          Math.min(1, linear + 4 * progress * (1 - progress) * (left.curve ?? 0) * 0.5),
        );
        const px = rect.x + (offsetBars / Math.max(Number.EPSILON, clip.lengthBars)) * rect.width;
        const py = bodyY + bodyHeight - value * bodyHeight;
        if (!started) context.moveTo(px, py);
        else context.lineTo(px, py);
        started = true;
      }
    }
    context.stroke();
    if (selected) {
      for (let index = 0; index < automationPoints.length; index += 1) {
        const point = automationPoints[index];
        const px =
          rect.x + (point.offsetBars / Math.max(Number.EPSILON, clip.lengthBars)) * rect.width;
        const py = bodyY + bodyHeight - Math.max(0, Math.min(1, point.value)) * bodyHeight;
        context.fillStyle = index === 0 ? theme.selection : "#253642";
        context.beginPath();
        context.arc(px, py, 3.5, 0, Math.PI * 2);
        context.fill();
        context.stroke();
      }
      for (let index = 0; index < automationPoints.length - 1; index += 1) {
        const left = automationPoints[index];
        const right = automationPoints[index + 1];
        const px =
          rect.x + ((left.offsetBars + right.offsetBars) / 2 / clip.lengthBars) * rect.width;
        const value = Math.max(
          0,
          Math.min(1, (left.value + right.value) / 2 + (left.curve ?? 0) * 0.5),
        );
        const py = bodyY + bodyHeight - value * bodyHeight;
        context.save();
        context.translate(px, py);
        context.rotate(Math.PI / 4);
        context.fillStyle = "#253642";
        context.fillRect(-3, -3, 6, 6);
        context.strokeRect(-3, -3, 6, 6);
        context.restore();
      }
    }
    context.restore();
    calls += selected ? 3 : 1;
  } else if (
    visual.automationCurves &&
    clip.kind === "automation" &&
    (clip.preview?.length ?? 0) > 1
  ) {
    context.save();
    context.strokeStyle = theme.automation;
    context.lineWidth = 1.5;
    context.beginPath();
    for (const [index, value] of (clip.preview ?? []).entries()) {
      const px = rect.x + (index / ((clip.preview?.length ?? 2) - 1)) * rect.width;
      const py = bodyY + bodyHeight - Math.max(0, Math.min(1, value)) * bodyHeight;
      if (index === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.stroke();
    context.restore();
    calls += 1;
  }
  if (visual.clipLabels && rect.width >= 42) {
    context.save();
    const fontSize = Math.max(7, Math.min(10, headerHeight - 1));
    context.font = `${fontSize}px ui-monospace, SFMono-Regular, Consolas, monospace`;
    context.textBaseline = "middle";
    context.fillStyle = "rgba(8, 14, 17, 0.92)";
    const labelX = rect.width >= 12 ? rect.x + 16 : rect.x + 5;
    const labelWidth = Math.max(0, rect.width - (labelX - rect.x) - 5);
    const label = fitCanvasLabel(context, clip.name, labelWidth);
    context.fillText(label, labelX, rect.y + headerHeight / 2, labelWidth);
    context.restore();
    calls += 1;
  }
  return calls;
}

/** Draws only visible lanes and clips. Canvas cost is independent of total arrangement length. */
export function renderPlaylistCanvas(
  context: CanvasRenderingContext2D,
  options: PlaylistCanvasRenderOptions,
): PlaylistRenderStats {
  const startedAt = performance.now();
  const theme = { ...DEFAULT_PLAYLIST_THEME, ...options.theme };
  const visual = {
    ...DEFAULT_PLAYLIST_VISUAL_OPTIONS,
    ...options.visualOptions,
  } as PlaylistVisualOptions;
  // Dense overlap makes per-note/waveform detail illegible before it becomes expensive.
  // Preserve clip geometry and selection chrome while degrading only decorative detail.
  const detailedPreviews = options.scene.clips.length <= 256;
  if (options.scene.clips.length > 512) visual.clipLabels = false;
  let drawCalls = 0;
  context.clearRect(0, 0, options.view.width, options.view.height);
  rectangle(context, 0, 0, options.view.width, options.view.height, theme.background);
  drawCalls += 2;

  for (let lane = options.scene.firstLane; lane <= options.scene.lastLane; lane += 1) {
    const y = laneToY(lane, options.view);
    const laneHeight = laneHeightFor(lane, options.view);
    const track = options.tracks[lane];
    const color = lane % 2 === 0 ? theme.background : theme.alternateLane;
    rectangle(
      context,
      options.view.headerWidth,
      y,
      options.view.width - options.view.headerWidth,
      laneHeight,
      color,
    );
    if (track?.color) {
      context.save();
      context.globalAlpha = track.muted ? 0.05 : 0.13;
      context.fillStyle = track.color;
      context.fillRect(
        options.view.headerWidth,
        y,
        options.view.width - options.view.headerWidth,
        laneHeight,
      );
      context.restore();
    }
    context.fillStyle = theme.laneDivider;
    context.fillRect(
      options.view.headerWidth,
      Math.round(y + laneHeight) - 1,
      options.view.width,
      1,
    );
    drawCalls += 2;
  }

  const firstBarGroup = Math.floor(options.scene.startBar / 4) * 4;
  for (let groupBar = firstBarGroup; groupBar <= options.scene.endBar + 4; groupBar += 4) {
    const x = barToX(groupBar, options.view);
    const end = barToX(groupBar + 4, options.view);
    context.fillStyle =
      Math.floor(groupBar / 4) % 2 === 0 ? theme.barGroup : theme.barGroupAlternate;
    context.fillRect(
      x,
      options.view.rulerHeight,
      end - x,
      options.view.height - options.view.rulerHeight,
    );
    drawCalls += 1;
  }

  let division = 1 / Math.max(1, options.stepsPerBar);
  while (division * options.view.barWidth < 8) division *= 2;
  const firstDivision = Math.floor(options.scene.startBar / division) * division;
  for (let bar = firstDivision; bar <= options.scene.endBar + division * 0.5; bar += division) {
    const x = Math.round(barToX(Number(bar.toFixed(9)), options.view));
    if (x < options.view.headerWidth || x > options.view.width) continue;
    const isBar = Math.abs(bar - Math.round(bar)) < 1e-7;
    const isBeat = Math.abs(bar * 4 - Math.round(bar * 4)) < 1e-7;
    context.fillStyle = isBar ? theme.gridBar : isBeat ? theme.gridBeat : theme.gridMinor;
    context.fillRect(
      x,
      options.view.rulerHeight,
      isBar ? 1 : 0.5,
      options.view.height - options.view.rulerHeight,
    );
    drawCalls += 1;
  }

  if (options.timelineSelection) {
    const x = barToX(options.timelineSelection.startBar, options.view);
    const end = barToX(options.timelineSelection.endBar, options.view);
    rectangle(
      context,
      x,
      options.view.rulerHeight,
      end - x,
      options.view.height - options.view.rulerHeight,
      "rgba(221, 139, 78, 0.12)",
    );
    drawCalls += 1;
  }
  for (const item of options.scene.clips)
    drawCalls += drawClip(context, item, options, theme, visual, detailedPreviews);
  if (options.slicePreview) {
    const target = options.scene.clips.find(({ clip }) => clip.id === options.slicePreview?.clipId);
    if (target) {
      const x = Math.round(barToX(options.slicePreview.bar, options.view)) + 0.5;
      context.save();
      context.strokeStyle = theme.slicePreview;
      context.lineWidth = 2;
      context.setLineDash([4, 3]);
      context.beginPath();
      context.moveTo(x, target.rectangle.y);
      context.lineTo(x, target.rectangle.y + target.rectangle.height);
      context.stroke();
      context.restore();
      drawCalls += 1;
    }
  }

  rectangle(context, 0, 0, options.view.width, options.view.rulerHeight, theme.ruler);
  rectangle(
    context,
    0,
    options.view.rulerHeight,
    options.view.headerWidth,
    options.view.height - options.view.rulerHeight,
    theme.header,
  );
  drawCalls += 2;
  context.font = "10px ui-monospace, SFMono-Regular, Consolas, monospace";
  context.textBaseline = "middle";
  for (
    let bar = Math.max(0, Math.floor(options.scene.startBar));
    bar <= Math.ceil(options.scene.endBar);
    bar += 1
  ) {
    const x = barToX(bar, options.view);
    if (x < options.view.headerWidth - 25 || x > options.view.width) continue;
    context.fillStyle = theme.rulerText;
    context.fillText(String(bar + 1), x + 5, options.view.rulerHeight / 2);
    drawCalls += 1;
  }
  if (visual.laneLabels) {
    context.textAlign = "left";
    for (let lane = options.scene.firstLane; lane <= options.scene.lastLane; lane += 1) {
      const track = options.tracks[lane];
      const trackName = track?.name ?? `Track ${lane + 1}`;
      const trackColor = track?.color ?? DEFAULT_TRACK_COLOR;
      const muted = track?.muted ?? false;
      const y = laneToY(lane, options.view);
      const laneHeight = laneHeightFor(lane, options.view);
      context.fillStyle = colorWithAlpha(trackColor, muted ? 0.42 : 0.78);
      context.fillRect(0, y, options.view.headerWidth, laneHeight);
      context.fillStyle = muted ? "#68777d" : theme.headerText;
      context.font = "11px ui-sans-serif, system-ui, sans-serif";
      context.textBaseline = "middle";
      context.fillText(
        fitCanvasLabel(context, trackName, Math.max(0, options.view.headerWidth - 38)),
        10,
        y + laneHeight / 2,
      );
      const indicatorX = options.view.headerWidth - 14;
      const indicatorY = y + laneHeight / 2;
      context.beginPath();
      context.fillStyle = muted ? "#747d82" : "#a7e634";
      context.strokeStyle = "rgba(8, 14, 17, 0.84)";
      context.lineWidth = 1.5;
      context.arc(
        indicatorX,
        indicatorY,
        Math.min(6, Math.max(4, laneHeight * 0.16)),
        0,
        Math.PI * 2,
      );
      context.fill();
      context.stroke();
      drawCalls += 2;
    }
  }
  context.fillStyle = theme.gridBar;
  context.fillRect(options.view.headerWidth - 1, 0, 1, options.view.height);
  context.fillRect(0, options.view.rulerHeight - 1, options.view.width, 1);
  drawCalls += 2;

  if (options.hover) {
    rectangle(
      context,
      barToX(options.hover.bar, options.view),
      laneToY(options.hover.lane, options.view),
      options.view.barWidth,
      laneHeightFor(options.hover.lane, options.view),
      theme.hover,
    );
    drawCalls += 1;
  }
  if (options.selectionRectangle) {
    const selection = options.selectionRectangle;
    context.fillStyle = "rgba(255,255,255,0.08)";
    context.strokeStyle = theme.selection;
    context.setLineDash([4, 3]);
    context.fillRect(selection.x, selection.y, selection.width, selection.height);
    context.strokeRect(selection.x + 0.5, selection.y + 0.5, selection.width, selection.height);
    context.setLineDash([]);
    drawCalls += 2;
  }
  if (visual.loopRegion && options.loop?.enabled) {
    const x = barToX(options.loop.startBar, options.view);
    const end = barToX(options.loop.endBar, options.view);
    context.globalAlpha = 0.22;
    rectangle(context, x, 0, end - x, options.view.rulerHeight, theme.loop);
    context.globalAlpha = 1;
    rectangle(context, x, options.view.rulerHeight - 3, end - x, 3, theme.loop);
    drawCalls += 2;
  }
  if (visual.markers)
    for (const marker of options.markers ?? []) {
      const x = Math.round(barToX(marker.bar, options.view)) + 0.5;
      context.strokeStyle = marker.color ?? theme.marker;
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x, options.view.height);
      context.stroke();
      context.fillStyle = marker.color ?? theme.marker;
      context.fillText(marker.label, x + 4, 9);
      drawCalls += 2;
    }
  if (visual.playhead && options.playheadBar !== undefined) {
    const x = Math.round(barToX(options.playheadBar, options.view)) + 0.5;
    context.strokeStyle = theme.playhead;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, options.view.height);
    context.stroke();
    context.fillStyle = theme.playhead;
    context.beginPath();
    context.moveTo(x - 5, 0);
    context.lineTo(x + 5, 0);
    context.lineTo(x, 8);
    context.closePath();
    context.fill();
    drawCalls += 2;
  }
  return {
    frameMs: performance.now() - startedAt,
    visibleClips: options.scene.clips.length,
    totalClips: options.totalClips ?? options.scene.clips.length,
    drawCalls,
  };
}
