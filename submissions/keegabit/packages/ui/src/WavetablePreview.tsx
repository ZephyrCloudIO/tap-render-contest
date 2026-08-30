import { Button } from "@blueprintjs/core";
import { useState } from "react";
import { WaveformPreview } from "./WaveformPreview";
import { WavetableSlicePreview } from "./WavetableSlicePreview";

export type WavetablePreviewMode = "waveform" | "slices";

export interface WavetablePreviewProps {
  sample: (phase: number, position: number) => number;
  position?: number;
  accent?: string;
  label?: string;
  mode?: WavetablePreviewMode;
  onModeChange?: (mode: WavetablePreviewMode) => void;
}

export function WavetablePreview({
  sample,
  position = 0,
  accent = "#67e8f9",
  label = "Wavetable",
  mode,
  onModeChange,
}: WavetablePreviewProps): React.JSX.Element {
  const [internalMode, setInternalMode] = useState<WavetablePreviewMode>("waveform");
  const currentMode = mode ?? internalMode;
  const nextMode = currentMode === "waveform" ? "slices" : "waveform";
  const nextLabel = nextMode === "slices" ? "3D wavetable slices" : "waveform";

  return (
    <Button
      className="ui-wavetable-preview"
      aria-label={`Show ${nextLabel} for ${label}`}
      aria-pressed={currentMode === "slices"}
      data-control-info={`Click to show ${nextLabel}`}
      variant="minimal"
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => {
        setInternalMode(nextMode);
        onModeChange?.(nextMode);
      }}
    >
      <span className="ui-control-info" aria-hidden="true">
        Click to show {nextLabel}
      </span>
      {currentMode === "slices" ? (
        <WavetableSlicePreview sample={sample} position={position} accent={accent} label={label} />
      ) : (
        <WaveformPreview sample={sample} position={position} accent={accent} label={label} />
      )}
      <span className="ui-wavetable-preview__mode" aria-hidden="true">
        {currentMode === "slices" ? "3D" : "2D"}
      </span>
    </Button>
  );
}
