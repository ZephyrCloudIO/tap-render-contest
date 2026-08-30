export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasTransform {
  zoom: number;
  pan: CanvasPoint;
}

export interface CanvasBounds extends CanvasPoint {
  width: number;
  height: number;
}

export interface CanvasSurface {
  context: CanvasRenderingContext2D;
  width: number;
  height: number;
  pixelRatio: number;
}

const MAX_PIXEL_RATIO = 2;

export function clampCanvasTransform(
  transform: CanvasTransform,
  viewportWidth: number,
  viewportHeight: number,
  graphWidth: number,
  graphHeight: number,
): CanvasTransform {
  const zoom = Math.max(0.0001, transform.zoom);
  const minimumX = Math.min(0, viewportWidth - graphWidth * zoom);
  const minimumY = Math.min(0, viewportHeight - graphHeight * zoom);
  return {
    zoom,
    pan: {
      x: Math.min(0, Math.max(minimumX, transform.pan.x)),
      y: Math.min(0, Math.max(minimumY, transform.pan.y)),
    },
  };
}

export function zoomCanvasTransformAtPoint(
  transform: CanvasTransform,
  nextZoom: number,
  renderedPoint: CanvasPoint,
): CanvasTransform {
  const worldX = (renderedPoint.x - transform.pan.x) / transform.zoom;
  const worldY = (renderedPoint.y - transform.pan.y) / transform.zoom;
  return {
    zoom: nextZoom,
    pan: {
      x: renderedPoint.x - worldX * nextZoom,
      y: renderedPoint.y - worldY * nextZoom,
    },
  };
}

export function panCanvasTransformBy(
  transform: CanvasTransform,
  renderedDelta: CanvasPoint,
): CanvasTransform {
  return {
    ...transform,
    pan: {
      x: transform.pan.x + renderedDelta.x,
      y: transform.pan.y + renderedDelta.y,
    },
  };
}

export function canvasWorldPoint(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  transform: CanvasTransform,
): CanvasPoint {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: (clientX - bounds.left - transform.pan.x) / transform.zoom,
    y: (clientY - bounds.top - transform.pan.y) / transform.zoom,
  };
}

export function pointInCanvasBounds(point: CanvasPoint, bounds: CanvasBounds): boolean {
  return (
    point.x >= bounds.x &&
    point.x <= bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y <= bounds.y + bounds.height
  );
}

export function canvasBoundaryPoint(bounds: CanvasBounds, toward: CanvasPoint): CanvasPoint {
  const center = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
  const deltaX = toward.x - center.x;
  const deltaY = toward.y - center.y;
  if (deltaX === 0 && deltaY === 0) return center;
  const scale =
    1 / Math.max(Math.abs(deltaX) / (bounds.width / 2), Math.abs(deltaY) / (bounds.height / 2));
  return {
    x: center.x + deltaX * scale,
    y: center.y + deltaY * scale,
  };
}

export function prepareCanvas(canvas: HTMLCanvasElement): CanvasSurface | null {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width <= 0 || height <= 0) return null;
  const pixelRatio = Math.max(1, Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1));
  const pixelWidth = Math.max(1, Math.round(width * pixelRatio));
  const pixelHeight = Math.max(1, Math.round(height * pixelRatio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  return { context, width, height, pixelRatio };
}

export function setCanvasWorldTransform(surface: CanvasSurface, transform: CanvasTransform): void {
  const scale = surface.pixelRatio * transform.zoom;
  surface.context.setTransform(
    scale,
    0,
    0,
    scale,
    surface.pixelRatio * transform.pan.x,
    surface.pixelRatio * transform.pan.y,
  );
}

export function roundedCanvasRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const safeRadius = Math.max(0, Math.min(radius, width / 2, height / 2));
  context.beginPath();
  context.moveTo(x + safeRadius, y);
  context.lineTo(x + width - safeRadius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  context.lineTo(x + width, y + height - safeRadius);
  context.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  context.lineTo(x + safeRadius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  context.lineTo(x, y + safeRadius);
  context.quadraticCurveTo(x, y, x + safeRadius, y);
  context.closePath();
}

export function drawCanvasArrow(
  context: CanvasRenderingContext2D,
  from: CanvasPoint,
  to: CanvasPoint,
  color: string,
  size: number,
): void {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  context.save();
  context.translate(to.x, to.y);
  context.rotate(angle);
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(-size, -size * 0.52);
  context.lineTo(-size, size * 0.52);
  context.closePath();
  context.fillStyle = color;
  context.fill();
  context.restore();
}

export function drawCanvasLabel(
  context: CanvasRenderingContext2D,
  label: string,
  point: CanvasPoint,
  color: string,
): void {
  if (!label) return;
  context.save();
  context.font = "9px monospace";
  context.textAlign = "center";
  context.textBaseline = "middle";
  const width = context.measureText(label).width + 8;
  context.fillStyle = "rgba(17, 23, 27, 0.92)";
  context.fillRect(point.x - width / 2, point.y - 7, width, 14);
  context.fillStyle = color;
  context.fillText(label, point.x, point.y);
  context.restore();
}
