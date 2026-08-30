import type { LfoCurvePoint } from "@tap-daw/ui";

const serumShapeByteLength = 2056;
const serumMaximumSegmentCount = 63;
const serumEditorWidth = 388;
const serumEditorHeight = 240;

function clamp(value: number, minimum = 0, maximum = 1): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function parseSerumLfoShape(
  buffer: ArrayBuffer,
  shapeName: string,
): readonly LfoCurvePoint[] {
  if (buffer.byteLength !== serumShapeByteLength) {
    throw new Error(`${shapeName} is not a supported 2056-byte Serum LFO shape.`);
  }

  const view = new DataView(buffer);
  const segmentCount = view.getInt32(2048, true);
  if (segmentCount < 1 || segmentCount > serumMaximumSegmentCount) {
    throw new Error(`${shapeName} contains an invalid LFO segment count.`);
  }

  const points = Array.from({ length: segmentCount + 1 }, (_, index) => {
    const fileCurve = view.getFloat64(index * 8, true);
    const fileX = view.getFloat64((64 + index) * 8, true);
    const fileY = view.getFloat64((128 + index) * 8, true);
    if (![fileCurve, fileX, fileY].every(Number.isFinite)) {
      throw new Error(`${shapeName} contains invalid LFO point data.`);
    }
    return {
      id: `imported-${shapeName}-${index}`,
      x: clamp(fileX / serumEditorWidth),
      y: clamp(1 - fileY / serumEditorHeight),
      curve: clamp((0.5 - fileCurve) * 2, -1, 1),
    };
  });

  const lastPoint = points.at(-1);
  if (!lastPoint) throw new Error(`${shapeName} does not contain any LFO points.`);
  points[0] = { ...points[0], x: 0 };
  points[points.length - 1] = { ...lastPoint, x: 1 };
  return points;
}
