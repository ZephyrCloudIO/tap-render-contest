import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type CanvasBounds,
  type CanvasPoint,
  type CanvasTransform,
  canvasBoundaryPoint,
  clampCanvasTransform,
  drawCanvasArrow,
  drawCanvasLabel,
  panCanvasTransformBy,
  prepareCanvas,
  roundedCanvasRect,
  setCanvasWorldTransform,
  zoomCanvasTransformAtPoint,
} from "./canvas";
import type {
  AudioGraphPluginDefinition,
  PluginTopologyEdge,
  PluginTopologyNode,
  PluginTopologyNodeKind,
} from "./types";

const NODE_WIDTH = 144;
const NODE_HEIGHT = 46;
const COLUMN_STEP = 162;
const ROW_STEP = 64;
const PADDING = 16;
const DEFAULT_ZOOM = 0.72;
const MAX_ZOOM = 2.5;

interface PositionedTopologyNode extends PluginTopologyNode, CanvasBounds {}

interface TopologyCanvasLayout {
  width: number;
  height: number;
  nodes: PositionedTopologyNode[];
  nodeById: ReadonlyMap<string, PositionedTopologyNode>;
}

function createTopologyCanvasLayout(plugin: AudioGraphPluginDefinition): TopologyCanvasLayout {
  const nodes = plugin.topology.nodes.map((node) => ({
    ...node,
    x: PADDING + node.column * COLUMN_STEP,
    y: PADDING + node.row * ROW_STEP,
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
  }));
  const maximumColumn = Math.max(0, ...plugin.topology.nodes.map((node) => node.column));
  const maximumRow = Math.max(0, ...plugin.topology.nodes.map((node) => node.row));
  return {
    width: PADDING * 2 + maximumColumn * COLUMN_STEP + NODE_WIDTH,
    height: PADDING * 2 + maximumRow * ROW_STEP + NODE_HEIGHT,
    nodes,
    nodeById: new Map(nodes.map((node) => [node.id, node])),
  };
}

function topologyNodeColors(kind: PluginTopologyNodeKind): { fill: string; border: string } {
  if (kind === "input" || kind === "output") return { fill: "#23343b", border: "#73aabd" };
  if (kind === "mixer") return { fill: "#333326", border: "#d2b45e" };
  if (kind === "modulator") return { fill: "#322944", border: "#b394df" };
  return { fill: "#26323a", border: "#55717f" };
}

function topologyNodeCenter(node: PositionedTopologyNode): CanvasPoint {
  return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
}

function drawTopologyNode(context: CanvasRenderingContext2D, node: PositionedTopologyNode): void {
  const colors = topologyNodeColors(node.kind);
  roundedCanvasRect(context, node.x, node.y, node.width, node.height, 5);
  context.fillStyle = colors.fill;
  context.fill();
  context.strokeStyle = colors.border;
  context.lineWidth = 1.3;
  context.stroke();
  context.fillStyle = "#e3eaed";
  context.font = "9px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  const words = node.label.split(" ");
  const middle = words.length > 3 ? Math.ceil(words.length / 2) : words.length;
  const lines =
    words.length > 3
      ? [words.slice(0, middle).join(" "), words.slice(middle).join(" ")]
      : [node.label];
  const center = topologyNodeCenter(node);
  lines.forEach((line, index) => {
    context.fillText(line, center.x, center.y + (index - (lines.length - 1) / 2) * 12);
  });
}

function drawTopologyEdge(
  context: CanvasRenderingContext2D,
  edge: PluginTopologyEdge,
  edgeIndex: number,
  layout: TopologyCanvasLayout,
): void {
  const from = layout.nodeById.get(edge.from);
  const to = layout.nodeById.get(edge.to);
  if (!from || !to) return;
  const fromCenter = topologyNodeCenter(from);
  const toCenter = topologyNodeCenter(to);
  const color = edge.kind === "control" ? "#b394df" : "#70c8b3";
  const isSelfLoop = from.id === to.id;
  const isLongOrReverse = to.column <= from.column || to.column - from.column > 2;
  let arrowFrom: CanvasPoint;
  let arrowTo: CanvasPoint;
  let labelPoint: CanvasPoint;

  context.save();
  context.beginPath();
  if (isSelfLoop) {
    const start = { x: from.x + from.width * 0.68, y: from.y };
    const end = { x: from.x + from.width * 0.32, y: from.y };
    const loopY = from.y - 30 - (edgeIndex % 3) * 8;
    context.moveTo(start.x, start.y);
    context.bezierCurveTo(start.x + 28, loopY, end.x - 28, loopY, end.x, end.y);
    arrowFrom = { x: end.x - 28, y: loopY };
    arrowTo = end;
    labelPoint = { x: fromCenter.x, y: loopY };
  } else if (isLongOrReverse) {
    const laneY = Math.min(from.y, to.y) - 18 - (edgeIndex % 5) * 9;
    const start = canvasBoundaryPoint(from, { x: fromCenter.x, y: laneY });
    const end = canvasBoundaryPoint(to, { x: toCenter.x, y: laneY });
    context.moveTo(start.x, start.y);
    context.lineTo(start.x, laneY);
    context.lineTo(end.x, laneY);
    context.lineTo(end.x, end.y);
    arrowFrom = { x: end.x, y: laneY };
    arrowTo = end;
    labelPoint = { x: (start.x + end.x) / 2, y: laneY - 7 };
  } else {
    const start = canvasBoundaryPoint(from, toCenter);
    const end = canvasBoundaryPoint(to, fromCenter);
    const controlX = (start.x + end.x) / 2;
    context.moveTo(start.x, start.y);
    context.bezierCurveTo(controlX, start.y, controlX, end.y, end.x, end.y);
    arrowFrom = { x: controlX, y: end.y };
    arrowTo = end;
    labelPoint = { x: controlX, y: (start.y + end.y) / 2 - 8 };
  }
  context.strokeStyle = color;
  context.lineWidth = 1.8;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.setLineDash(edge.kind === "control" ? [6, 5] : []);
  context.stroke();
  context.restore();
  drawCanvasArrow(context, arrowFrom, arrowTo, color, 6);
  if (edge.label) drawCanvasLabel(context, edge.label, labelPoint, "#d4c1ee");
}

function renderTopologyCanvas(
  canvas: HTMLCanvasElement,
  plugin: AudioGraphPluginDefinition,
  layout: TopologyCanvasLayout,
  transform: CanvasTransform,
): void {
  const surface = prepareCanvas(canvas);
  if (!surface) return;
  setCanvasWorldTransform(surface, transform);
  plugin.topology.edges.forEach((edge, index) => {
    drawTopologyEdge(surface.context, edge, index, layout);
  });
  for (const node of layout.nodes) drawTopologyNode(surface.context, node);
}

export function PluginTopologyGraph({
  plugin,
}: {
  plugin: AudioGraphPluginDefinition | undefined;
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const transformRef = useRef<CanvasTransform>({ zoom: DEFAULT_ZOOM, pan: { x: 12, y: 12 } });
  const [isPanning, setIsPanning] = useState(false);
  const layout = useMemo(() => (plugin ? createTopologyCanvasLayout(plugin) : null), [plugin]);

  const render = useCallback((): void => {
    const canvas = canvasRef.current;
    if (!canvas || !plugin || !layout) return;
    renderTopologyCanvas(canvas, plugin, layout, transformRef.current);
  }, [layout, plugin]);

  const commitTransform = useCallback(
    (next: CanvasTransform): void => {
      const canvas = canvasRef.current;
      if (!canvas || !layout) return;
      transformRef.current = clampCanvasTransform(
        next,
        canvas.clientWidth,
        canvas.clientHeight,
        layout.width,
        layout.height,
      );
      render();
    },
    [layout, render],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !layout) return;
    let resizeFrame = 0;
    const resize = (): void => {
      const fitZoom = Math.min(
        1,
        Math.max(
          0.1,
          Math.min(
            (canvas.clientWidth - 24) / layout.width,
            (canvas.clientHeight - 24) / layout.height,
          ),
        ),
      );
      const previous = transformRef.current;
      commitTransform({
        zoom: Math.max(fitZoom, previous.zoom),
        pan: previous.pan,
      });
    };
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = requestAnimationFrame(resize);
    });
    observer.observe(canvas);
    transformRef.current = { zoom: DEFAULT_ZOOM, pan: { x: 12, y: 12 } };
    resize();
    return () => {
      cancelAnimationFrame(resizeFrame);
      observer.disconnect();
    };
  }, [commitTransform, layout]);

  const beginPan = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    if (event.button !== 1) return;
    event.preventDefault();
    setIsPanning(true);
    let previousX = event.clientX;
    let previousY = event.clientY;
    const move = (pointerEvent: PointerEvent): void => {
      const previous = transformRef.current;
      commitTransform({
        ...previous,
        pan: {
          x: previous.pan.x + pointerEvent.clientX - previousX,
          y: previous.pan.y + pointerEvent.clientY - previousY,
        },
      });
      previousX = pointerEvent.clientX;
      previousY = pointerEvent.clientY;
    };
    const stop = (): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setIsPanning(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current;
    if (!canvas || !layout) return;
    if (!event.shiftKey) {
      if (event.deltaX === 0 && event.deltaY === 0) return;
      event.preventDefault();
      const previous = transformRef.current;
      commitTransform(panCanvasTransformBy(previous, { x: -event.deltaX, y: -event.deltaY }));
      return;
    }

    event.preventDefault();
    const fitZoom = Math.max(
      0.1,
      Math.min(canvas.clientWidth / layout.width, canvas.clientHeight / layout.height),
    );
    const previous = transformRef.current;
    const nextZoom = Math.max(
      fitZoom,
      Math.min(MAX_ZOOM, previous.zoom * ((event.deltaY || event.deltaX) < 0 ? 1.12 : 1 / 1.12)),
    );
    const bounds = canvas.getBoundingClientRect();
    commitTransform(
      zoomCanvasTransformAtPoint(previous, nextZoom, {
        x: event.clientX - bounds.left,
        y: event.clientY - bounds.top,
      }),
    );
  };

  if (!plugin || !layout) {
    return <p className="plugin-topology-contract">No plugin topology is available.</p>;
  }

  return (
    <section className="plugin-topology" aria-label={`${plugin.name} DSP topology`}>
      <div className="plugin-topology-heading">
        <strong>{plugin.name}</strong>
        <span>{plugin.topology.processor}</span>
      </div>
      <canvas
        ref={canvasRef}
        className={`plugin-topology-canvas${isPanning ? " is-panning" : ""}`}
        role="img"
        aria-label={`${plugin.name} internal canvas audio graph`}
        onPointerDown={beginPan}
        onWheel={handleWheel}
      />
      <p className="plugin-topology-contract">
        DSP topology contract v{plugin.topology.version}. Green paths carry audio; dashed purple
        paths carry control or modulation. Wheel pans; Shift-wheel zooms; middle-drag pans.
      </p>
    </section>
  );
}
