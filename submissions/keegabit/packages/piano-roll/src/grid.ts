import type { PianoRollVerticalGridMode } from "./types";

export interface VerticalGridLine {
  step: number;
  isBar: boolean;
  isBeat: boolean;
  emphasized: boolean;
  width: number;
}

export interface VerticalGridOptions {
  startStep: number;
  endStep: number;
  minimumStepInterval: number;
  stepsPerBar: number;
  beatsPerBar: number;
  mode: PianoRollVerticalGridMode;
  maxLines: number;
  emphasizedBarInterval: number;
}

function isMultiple(value: number, interval: number): boolean {
  if (interval <= 0) return false;
  return Math.abs(value / interval - Math.round(value / interval)) < 1e-7;
}

function limitedGridLines(options: VerticalGridOptions): VerticalGridLine[] {
  const maximum = Math.max(1, Math.floor(options.maxLines));
  let interval = Math.max(Number.EPSILON, options.minimumStepInterval);
  const countLines = () => {
    const first = Math.ceil((options.startStep - 1e-7) / interval);
    const last = Math.floor((options.endStep + 1e-7) / interval);
    return Math.max(0, last - first + 1);
  };
  while (countLines() > maximum) interval *= 2;

  const beatSteps = options.stepsPerBar / options.beatsPerBar;
  const first = Math.ceil((options.startStep - 1e-7) / interval);
  const last = Math.floor((options.endStep + 1e-7) / interval);
  const lines: VerticalGridLine[] = [];
  for (let index = first; index <= last; index += 1) {
    const step = Number((index * interval).toFixed(9));
    const isBar = isMultiple(step, options.stepsPerBar);
    lines.push({
      step,
      isBar,
      isBeat: isMultiple(step, beatSteps),
      emphasized: isBar,
      width: isBar ? 2 : 1,
    });
  }
  return lines;
}

export function verticalGridLines(options: VerticalGridOptions): VerticalGridLine[] {
  if (options.mode === "limited") return limitedGridLines(options);

  const firstBar = Math.ceil((options.startStep - 1e-7) / options.stepsPerBar);
  const lastBar = Math.floor((options.endStep + 1e-7) / options.stepsPerBar);
  const emphasis = Math.max(1, Math.floor(options.emphasizedBarInterval));
  const lines: VerticalGridLine[] = [];
  for (let bar = firstBar; bar <= lastBar; bar += 1) {
    const emphasized = bar % emphasis === 0;
    lines.push({
      step: bar * options.stepsPerBar,
      isBar: true,
      isBeat: true,
      emphasized,
      width: emphasized ? 2 : 0.5,
    });
  }
  return lines;
}
