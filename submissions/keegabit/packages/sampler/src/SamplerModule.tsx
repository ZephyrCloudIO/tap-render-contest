import { useEffect, useId, useMemo, useRef, useState } from "react";
import { trimThresholdAmplitude } from "./processing";
import {
  DEFAULT_SAMPLER_SETTINGS,
  SAMPLER_PARAMETER_DEFINITIONS,
  type SamplerNumberParameterDefinition,
  type SamplerSettings,
  type SamplerStretchMode,
} from "./types";
import "./sampler.css";

const WAVEFORM_BINS = 180;
const WAVEFORM_CHANNEL_IDS = ["left", "right"] as const;

interface WaveformBin {
  min: number;
  max: number;
}

interface WaveformSource {
  channels: WaveformBin[][];
  dcOffsets: number[];
  duration: number;
}

const STRETCH_MODES: Array<{ value: SamplerStretchMode; label: string; description: string }> = [
  { value: "resample", label: "Resample", description: "Changes duration and pitch together." },
  { value: "stretch", label: "Stretch", description: "General-purpose time stretch." },
  {
    value: "stretch-pro",
    label: "Stretch Pro",
    description: "Higher-quality stretch for sustained material.",
  },
  { value: "slice-stretch", label: "Slice stretch", description: "Stretches transient slices." },
  { value: "slice-map", label: "Slice map", description: "Maps slices across the keyboard." },
];

export interface SamplerModuleProps {
  sampleId?: string;
  sampleName?: string;
  settings?: SamplerSettings;
  loadSample?: (sampleId: string) => Promise<Blob | null>;
  onSampleDrop?: (sampleId: string) => void;
  onSettingsChange?: (settings: SamplerSettings) => void;
  onPreview?: () => void;
  onImport?: () => void;
  className?: string;
}

export function SamplerModule({
  sampleId,
  sampleName,
  settings = DEFAULT_SAMPLER_SETTINGS,
  loadSample,
  onSampleDrop,
  onSettingsChange,
  onPreview,
  onImport,
  className,
}: SamplerModuleProps): React.JSX.Element {
  const [waveform, setWaveform] = useState<WaveformSource | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSampleDropTarget, setIsSampleDropTarget] = useState(false);
  const titleId = useId();
  const samplerSettings = { ...DEFAULT_SAMPLER_SETTINGS, ...settings };

  useEffect(() => {
    let disposed = false;
    if (!sampleId || !loadSample) {
      setWaveform(null);
      setIsLoading(false);
      return () => {
        disposed = true;
      };
    }
    setIsLoading(true);
    void loadSample(sampleId)
      .then(async (blob) => {
        if (!blob || disposed) return null;
        const context = new OfflineAudioContext(1, 1, 44100);
        return context.decodeAudioData(await blob.arrayBuffer());
      })
      .then((buffer) => {
        if (!disposed) setWaveform(buffer ? collectWaveform(buffer) : null);
      })
      .catch(() => {
        if (!disposed) setWaveform(null);
      })
      .finally(() => {
        if (!disposed) setIsLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [loadSample, sampleId]);

  const update = (partial: Partial<SamplerSettings>) =>
    onSettingsChange?.({ ...samplerSettings, ...partial });

  const acceptsSampleDrop = (event: React.DragEvent<HTMLDivElement>) =>
    Boolean(onSampleDrop) && event.dataTransfer.types.includes("application/x-gridline-sample");

  return (
    <section className={`tap-sampler ${className ?? ""}`.trim()} aria-labelledby={titleId}>
      <div
        className={`tap-sampler__waveform ${isSampleDropTarget ? "is-sample-drop-target" : ""}`}
        draggable={Boolean(sampleId)}
        aria-label={
          isSampleDropTarget
            ? "Drop sample to load it into this sampler"
            : sampleId
              ? `Drag ${sampleName ?? "sample"} to the playlist`
              : "Drop a sample here to load it into this sampler"
        }
        role="img"
        title={
          isSampleDropTarget
            ? "Drop to load sample"
            : sampleId
              ? "Drag this waveform into the playlist, or drop a sample here to replace it"
              : "Drop a sample here to load it"
        }
        onDragStart={(event) => {
          if (!sampleId) return;
          event.dataTransfer.effectAllowed = "copy";
          event.dataTransfer.setData("application/x-gridline-sample", sampleId);
          event.dataTransfer.setData("text/plain", sampleName ?? sampleId);
        }}
        onDragEnter={(event) => {
          if (!acceptsSampleDrop(event)) return;
          event.preventDefault();
          setIsSampleDropTarget(true);
        }}
        onDragOver={(event) => {
          if (!acceptsSampleDrop(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
          setIsSampleDropTarget(false);
        }}
        onDrop={(event) => {
          if (!acceptsSampleDrop(event)) return;
          event.preventDefault();
          event.stopPropagation();
          setIsSampleDropTarget(false);
          const droppedSampleId = event.dataTransfer.getData("application/x-gridline-sample");
          if (droppedSampleId) onSampleDrop?.(droppedSampleId);
        }}
      >
        {waveform ? (
          <Waveform waveform={waveform} settings={samplerSettings} />
        ) : (
          <WaveformPlaceholder loading={isLoading} />
        )}
        <span className="tap-sampler__drag-hint">
          {isSampleDropTarget ? "Drop to load" : sampleId ? "Drag to playlist" : "Drop sample here"}
        </span>
      </div>
      <div className="tap-sampler__source">
        <span className="tap-sampler__eyebrow">Sampler source</span>
        <strong id={titleId}>{sampleName ?? "No sample assigned"}</strong>
        <small>
          {sampleId
            ? `Asset ${sampleId.slice(-8)}${waveform ? ` · ${waveform.duration.toFixed(2)}s · ${waveform.channels.length > 1 ? "stereo" : "mono"}` : ""}`
            : "Load an audio file to begin"}
        </small>
      </div>
      <fieldset className="tap-sampler__processing">
        <legend>Sample processing</legend>
        <div className="tap-sampler__effects">
          <EffectToggle
            label="Remove DC offset"
            checked={samplerSettings.removeDcOffset}
            onChange={(removeDcOffset) => update({ removeDcOffset })}
          />
          <EffectToggle
            label="Reverse polarity"
            checked={samplerSettings.reversePolarity}
            onChange={(reversePolarity) => update({ reversePolarity })}
          />
          <EffectToggle
            label="Normalize"
            checked={samplerSettings.normalize}
            onChange={(normalize) => update({ normalize })}
          />
          <EffectToggle
            label="Fade stereo"
            checked={samplerSettings.fadeStereo}
            disabled={(waveform?.channels.length ?? 0) < 2}
            onChange={(fadeStereo) => update({ fadeStereo })}
          />
          <EffectToggle
            label="Reverse"
            checked={samplerSettings.reverse}
            onChange={(reverse) => update({ reverse })}
          />
          <EffectToggle
            label="Swap stereo"
            checked={samplerSettings.swapStereo}
            disabled={(waveform?.channels.length ?? 0) < 2}
            onChange={(swapStereo) => update({ swapStereo })}
          />
        </div>
        <div className="tap-sampler__process-knobs">
          <ParameterKnob
            label="Start"
            value={samplerSettings.sampleStart}
            definition={SAMPLER_PARAMETER_DEFINITIONS.sampleStart}
            onChange={(sampleStart) => update({ sampleStart })}
          />
          <ParameterKnob
            label="Length"
            value={samplerSettings.sampleLength}
            definition={SAMPLER_PARAMETER_DEFINITIONS.sampleLength}
            onChange={(sampleLength) => update({ sampleLength })}
          />
          <ParameterKnob
            label="Fade in"
            value={samplerSettings.fadeIn}
            definition={SAMPLER_PARAMETER_DEFINITIONS.fadeIn}
            onChange={(fadeIn) => update({ fadeIn })}
          />
          <ParameterKnob
            label="Fade out"
            value={samplerSettings.fadeOut}
            definition={SAMPLER_PARAMETER_DEFINITIONS.fadeOut}
            onChange={(fadeOut) => update({ fadeOut })}
          />
          <ParameterKnob
            label="Xfade"
            value={samplerSettings.crossfade}
            definition={SAMPLER_PARAMETER_DEFINITIONS.crossfade}
            onChange={(crossfade) => update({ crossfade })}
          />
          <ParameterKnob
            label="Trim"
            value={samplerSettings.trimThreshold}
            definition={SAMPLER_PARAMETER_DEFINITIONS.trimThreshold}
            onChange={(trimThreshold) => update({ trimThreshold })}
          />
        </div>
      </fieldset>
      <fieldset className="tap-sampler__stretch">
        <legend>Time stretching</legend>
        <div className="tap-sampler__knobs">
          <Knob
            label="Pitch"
            value={samplerSettings.pitch}
            min={-24}
            max={24}
            step={1}
            defaultValue={DEFAULT_SAMPLER_SETTINGS.pitch}
            display={`${samplerSettings.pitch > 0 ? "+" : ""}${samplerSettings.pitch} st`}
            onChange={(pitch) => update({ pitch })}
          />
          <Knob
            label="Mul"
            value={samplerSettings.multiplier}
            min={0.25}
            max={4}
            step={0.01}
            defaultValue={DEFAULT_SAMPLER_SETTINGS.multiplier}
            display={`${samplerSettings.multiplier.toFixed(2)}×`}
            onChange={(multiplier) => update({ multiplier })}
          />
          <Knob
            label="Time"
            value={samplerSettings.time}
            min={0.25}
            max={4}
            step={0.01}
            defaultValue={DEFAULT_SAMPLER_SETTINGS.time}
            display={`${samplerSettings.time.toFixed(2)}×`}
            onChange={(time) => update({ time })}
          />
        </div>
        <label className="tap-sampler__mode">
          <span>Mode</span>
          <select
            value={samplerSettings.stretchMode}
            onChange={(event) => update({ stretchMode: event.target.value as SamplerStretchMode })}
          >
            {STRETCH_MODES.map((mode) => (
              <option key={mode.value} value={mode.value} title={mode.description}>
                {mode.label}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <div className="tap-sampler__actions">
        <button type="button" onClick={onPreview} disabled={!sampleId}>
          Preview C4
        </button>
        <button type="button" onClick={onImport}>
          {sampleId ? "Replace sample" : "Load sample"}
        </button>
      </div>
    </section>
  );
}

function EffectToggle({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={`tap-sampler__effect ${checked ? "is-enabled" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span aria-hidden="true" />
      {label}
    </button>
  );
}

function ParameterKnob({
  label,
  value,
  definition,
  onChange,
}: {
  label: string;
  value: number;
  definition: SamplerNumberParameterDefinition;
  onChange: (value: number) => void;
}): React.JSX.Element {
  const display =
    definition.unit === "dB"
      ? value <= 0
        ? "Off"
        : `${Math.round(-96 + value * 90)} dB`
      : `${(value * 100).toFixed(value < 0.1 && value > 0 ? 1 : 0)}%`;
  return (
    <Knob
      label={label}
      value={value}
      min={definition.min}
      max={definition.max}
      step={definition.step}
      defaultValue={definition.defaultValue}
      display={display}
      onChange={onChange}
    />
  );
}

function Knob({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  display: string;
  onChange: (value: number) => void;
}): React.JSX.Element {
  const drag = useRef<{ pointerId: number; startY: number; startValue: number } | null>(null);
  const rotation = -135 + ((value - min) / (max - min)) * 270;
  const setBoundedValue = (nextValue: number) => {
    const clamped = Math.max(min, Math.min(max, nextValue));
    const stepped = min + Math.round((clamped - min) / step) * step;
    const precision = step.toString().split(".")[1]?.length ?? 0;
    onChange(Number(stepped.toFixed(precision)));
  };
  return (
    <div
      className="tap-sampler__knob"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={display}
      title={`${label}: ${display}. Drag up or down to adjust. Right-click to reset.`}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        drag.current = { pointerId: event.pointerId, startY: event.clientY, startValue: value };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const activeDrag = drag.current;
        if (!activeDrag || activeDrag.pointerId !== event.pointerId) return;
        const deltaY = activeDrag.startY - event.clientY;
        if (Math.abs(deltaY) < 3) return;
        const dragDistance = event.shiftKey ? 600 : 150;
        setBoundedValue(activeDrag.startValue + (deltaY / dragDistance) * (max - min));
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointerId !== event.pointerId) return;
        drag.current = null;
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onChange(defaultValue);
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowUp" || event.key === "ArrowRight") {
          event.preventDefault();
          setBoundedValue(value + step);
        } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
          event.preventDefault();
          setBoundedValue(value - step);
        } else if (event.key === "Home") {
          event.preventDefault();
          onChange(min);
        } else if (event.key === "End") {
          event.preventDefault();
          onChange(max);
        }
      }}
    >
      <span
        className="tap-sampler__knob-dial"
        style={{ "--rotation": `${rotation}deg` } as React.CSSProperties}
      >
        <i />
      </span>
      <b>{label}</b>
      <small>{display}</small>
    </div>
  );
}

function Waveform({
  waveform,
  settings,
}: {
  waveform: WaveformSource;
  settings: SamplerSettings;
}): React.JSX.Element {
  const preview = useMemo(() => processWaveformPreview(waveform, settings), [waveform, settings]);
  return (
    <svg
      className="tap-sampler__waveform-svg"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {WAVEFORM_CHANNEL_IDS.slice(0, Math.min(2, waveform.channels.length)).map(
        (channelId, channelIndex) => (
          <polygon
            className="tap-sampler__waveform-source"
            key={`source-${channelId}`}
            points={waveformPolygon(
              waveform.channels[channelIndex],
              channelIndex,
              waveform.channels.length,
              0,
              100,
            )}
          />
        ),
      )}
      <rect
        className="tap-sampler__waveform-muted"
        x="0"
        y="0"
        width={preview.startX}
        height="100"
      />
      <rect
        className="tap-sampler__waveform-muted"
        x={preview.endX}
        y="0"
        width={100 - preview.endX}
        height="100"
      />
      {WAVEFORM_CHANNEL_IDS.slice(0, preview.channels.length).map((channelId, channelIndex) => (
        <polygon
          className="tap-sampler__waveform-active"
          key={`active-${channelId}`}
          points={waveformPolygon(
            preview.channels[channelIndex],
            channelIndex,
            preview.channels.length,
            preview.startX,
            preview.endX,
          )}
        />
      ))}
      {settings.crossfade > 0 && (
        <rect
          className="tap-sampler__waveform-crossfade"
          x={preview.endX - (preview.endX - preview.startX) * settings.crossfade}
          y="0"
          width={(preview.endX - preview.startX) * settings.crossfade}
          height="100"
        />
      )}
      <line
        className="tap-sampler__waveform-marker"
        x1={preview.startX}
        x2={preview.startX}
        y1="0"
        y2="100"
      />
      <line
        className="tap-sampler__waveform-marker"
        x1={preview.endX}
        x2={preview.endX}
        y1="0"
        y2="100"
      />
      <text className="tap-sampler__waveform-label" x={Math.min(92, preview.startX + 1.5)} y="9">
        START
      </text>
      <text
        className="tap-sampler__waveform-label"
        textAnchor="end"
        x={Math.max(8, preview.endX - 1.5)}
        y="96"
      >
        END
      </text>
    </svg>
  );
}

function WaveformPlaceholder({ loading }: { loading: boolean }): React.JSX.Element {
  return (
    <div className="tap-sampler__empty-wave">
      {loading ? "Reading waveform…" : "Load a sample to view its waveform"}
    </div>
  );
}

function collectWaveform(buffer: AudioBuffer): WaveformSource {
  const channels: WaveformBin[][] = [];
  const dcOffsets: number[] = [];
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    const bins: WaveformBin[] = [];
    const blockSize = Math.max(1, Math.floor(data.length / WAVEFORM_BINS));
    let total = 0;
    for (const sample of data) total += sample;
    dcOffsets.push(total / Math.max(1, data.length));
    for (let bin = 0; bin < WAVEFORM_BINS; bin += 1) {
      const start = bin * blockSize;
      const end =
        bin === WAVEFORM_BINS - 1 ? data.length : Math.min(data.length, start + blockSize);
      let min = 0;
      let max = 0;
      for (let index = start; index < end; index += 1) {
        min = Math.min(min, data[index]);
        max = Math.max(max, data[index]);
      }
      bins.push({ min, max });
    }
    channels.push(bins);
  }
  return { channels, dcOffsets, duration: buffer.duration };
}

function processWaveformPreview(waveform: WaveformSource, settings: SamplerSettings) {
  const binCount = waveform.channels[0]?.length ?? WAVEFORM_BINS;
  const startBin = Math.min(binCount - 1, Math.floor(settings.sampleStart * binCount));
  const availableBins = binCount - startBin;
  let endBin = Math.min(
    binCount,
    startBin + Math.max(1, Math.round(availableBins * settings.sampleLength)),
  );
  const threshold = trimThresholdAmplitude(settings.trimThreshold);
  if (threshold > 0) {
    while (endBin > startBin + 1) {
      const bin = endBin - 1;
      const audible = waveform.channels.some((channel, channelIndex) => {
        const offset = settings.removeDcOffset ? waveform.dcOffsets[channelIndex] : 0;
        return (
          Math.max(Math.abs(channel[bin].min - offset), Math.abs(channel[bin].max - offset)) >=
          threshold
        );
      });
      if (audible) break;
      endBin -= 1;
    }
  }

  let normalizePeak = 0;
  for (const [channelIndex, channel] of waveform.channels.entries()) {
    const offset = settings.removeDcOffset ? waveform.dcOffsets[channelIndex] : 0;
    for (let bin = startBin; bin < endBin; bin += 1) {
      normalizePeak = Math.max(
        normalizePeak,
        Math.abs(channel[bin].min - offset),
        Math.abs(channel[bin].max - offset),
      );
    }
  }
  const normalizeGain = settings.normalize && normalizePeak > 0 ? 1 / normalizePeak : 1;
  const outputLength = Math.max(1, endBin - startBin);
  const channels = waveform.channels.slice(0, 2).map((_, outputChannel) => {
    const sourceChannel =
      settings.swapStereo && waveform.channels.length >= 2 ? 1 - outputChannel : outputChannel;
    const source = waveform.channels[sourceChannel];
    const offset = settings.removeDcOffset ? waveform.dcOffsets[sourceChannel] : 0;
    return Array.from({ length: outputLength }, (_, outputBin) => {
      const sourceBin = settings.reverse ? endBin - 1 - outputBin : startBin + outputBin;
      const progress = outputBin / Math.max(1, outputLength - 1);
      let min = (source[sourceBin].min - offset) * normalizeGain;
      let max = (source[sourceBin].max - offset) * normalizeGain;
      if (settings.reversePolarity) [min, max] = [-max, -min];
      let gain = 1;
      if (settings.fadeIn > 0) gain *= Math.min(1, progress / settings.fadeIn);
      if (settings.fadeOut > 0) gain *= Math.min(1, (1 - progress) / settings.fadeOut);
      if (settings.fadeStereo && waveform.channels.length >= 2) {
        gain *=
          outputChannel === 0
            ? Math.cos((progress * Math.PI) / 2)
            : Math.sin((progress * Math.PI) / 2);
      }
      return { min: min * gain, max: max * gain };
    });
  });

  const crossfadeBins = Math.min(
    Math.floor(outputLength / 2),
    Math.round(outputLength * settings.crossfade),
  );
  if (crossfadeBins > 0) {
    for (const channel of channels) {
      for (let bin = 0; bin < crossfadeBins; bin += 1) {
        const endIndex = outputLength - crossfadeBins + bin;
        const mix = (bin + 1) / (crossfadeBins + 1);
        channel[endIndex] = {
          min: channel[endIndex].min * (1 - mix) + channel[bin].min * mix,
          max: channel[endIndex].max * (1 - mix) + channel[bin].max * mix,
        };
      }
    }
  }

  return {
    channels,
    startX: (startBin / binCount) * 100,
    endX: (endBin / binCount) * 100,
  };
}

function waveformPolygon(
  bins: WaveformBin[],
  channelIndex: number,
  channelCount: number,
  startX: number,
  endX: number,
): string {
  const visibleChannels = Math.min(2, channelCount);
  const laneHeight = 100 / visibleChannels;
  const center = laneHeight * (channelIndex + 0.5);
  const amplitude = laneHeight * 0.43;
  const upper = bins.map((bin, index) => {
    const x = startX + (index / Math.max(1, bins.length - 1)) * (endX - startX);
    return `${x.toFixed(2)},${(center - bin.max * amplitude).toFixed(2)}`;
  });
  const lower = [...bins].reverse().map((bin, reverseIndex) => {
    const index = bins.length - 1 - reverseIndex;
    const x = startX + (index / Math.max(1, bins.length - 1)) * (endX - startX);
    return `${x.toFixed(2)},${(center - bin.min * amplitude).toFixed(2)}`;
  });
  return [...upper, ...lower].join(" ");
}
