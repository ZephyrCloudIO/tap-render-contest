import {
  CompactCheckbox,
  HierarchicalMenu,
  LfoWaveformEditor,
  Panel,
  RadioStack,
  StepNumber,
} from "@tap-daw/ui";
import { useEffect, useState } from "react";
import { lfoShapeMenuGroups, loadLfoShape } from "../lfo/lfoShapeCatalog";
import { useSirenControls } from "../state/SirenControls";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

type LfoMode = "trigger" | "envelope" | "free";

const modeOptions = [
  { value: "trigger", label: "TRIG" },
  { value: "envelope", label: "ENV" },
  { value: "free", label: "OFF" },
] as const;

const syncedRates = [
  { rate: 0.25, label: "2/1" },
  { rate: 0.5, label: "1/1" },
  { rate: 1, label: "1/2" },
  { rate: 2, label: "1/4" },
  { rate: 4, label: "1/8" },
  { rate: 8, label: "1/16" },
  { rate: 16, label: "1/32" },
] as const;

function formatRate(value: number, bpm: boolean): string {
  if (!bpm) return `${value.toFixed(2)} Hz`;
  return syncedRates.reduce((closest, candidate) =>
    Math.abs(candidate.rate - value) < Math.abs(closest.rate - value) ? candidate : closest,
  ).label;
}

function formatOptionalTime(value: number): string {
  return value === 0 ? "Off" : `${value.toFixed(2)} s`;
}

interface LfoPanelProps {
  title: string;
  prefix: string;
  accent: string;
  hideHeader?: boolean;
}

export function LfoPanel({
  title,
  prefix,
  accent,
  hideHeader = false,
}: LfoPanelProps): React.JSX.Element {
  const { number, boolean, string, points, setValue, readLfoPhase, readAudioActive } =
    useSirenControls();
  const id = (name: string) => `${prefix}_${name}`;
  const lfoIndex = Math.max(0, Number(prefix.match(/\d+/)?.[0] ?? 1) - 1);
  const [playhead, setPlayhead] = useState(() => readLfoPhase(lfoIndex));
  const [shapeStatus, setShapeStatus] = useState("Load LFO shape");
  const [selectedShape, setSelectedShape] = useState("");
  const storedMode = string(id("mode"));
  const mode: LfoMode = modeOptions.some((option) => option.value === storedMode)
    ? (storedMode as LfoMode)
    : "free";
  const bpm = boolean(id("bpm"));

  useEffect(() => {
    let frame = 0;
    const updatePlayhead = () => {
      if (mode === "envelope" || readAudioActive()) {
        const next = readLfoPhase(lfoIndex);
        setPlayhead((current) => (Math.abs(current - next) > 0.0001 ? next : current));
      }
      frame = window.requestAnimationFrame(updatePlayhead);
    };
    frame = window.requestAnimationFrame(updatePlayhead);
    return () => window.cancelAnimationFrame(frame);
  }, [lfoIndex, mode, readAudioActive, readLfoPhase]);

  return (
    <Panel
      title={title}
      eyebrow="Modulator"
      accent={accent}
      className="siren-lfo-panel"
      showHeader={!hideHeader}
    >
      <div data-modulation-source-id={prefix}>
        <LfoWaveformEditor
          label={title}
          points={points(id("points"))}
          accent={accent}
          playhead={playhead}
          grid={number(id("grid"))}
          onChange={(value) => setValue(id("points"), value)}
        />
      </div>
      <div className="siren-lfo-panel__controls">
        <div className="siren-lfo-panel__shape-tools">
          <HierarchicalMenu
            label={`Load ${title} shape`}
            groups={lfoShapeMenuGroups}
            value={selectedShape}
            onChange={(value) => {
              setSelectedShape(value);
              setShapeStatus("Loading shape…");
              loadLfoShape(value)
                .then((shapePoints) => {
                  setValue(id("points"), shapePoints);
                  setShapeStatus(
                    value
                      .split("/")
                      .at(-1)
                      ?.replace(/\.shp$/i, "") ?? value,
                  );
                })
                .catch((error: unknown) => {
                  setShapeStatus(error instanceof Error ? error.message : "Unable to load shape");
                });
            }}
            className="siren-lfo-panel__shape-button"
            icon="folder-open"
            iconOnly
            title={shapeStatus}
          />
          <div className="siren-lfo-panel__grid-control">
            <StepNumber
              label={`${title} grid`}
              value={number(id("grid"))}
              min={2}
              max={32}
              variant="drag"
              onChange={(value) => setValue(id("grid"), value)}
            />
            <span>GRID</span>
          </div>
        </div>
        <div className="siren-lfo-panel__mode">
          <RadioStack
            label={`${title} mode`}
            parameterId={id("mode")}
            value={mode}
            options={modeOptions}
            onChange={(value) => setValue(id("mode"), value)}
          />
          <span>MODE</span>
        </div>
        <div className="siren-lfo-panel__switches">
          <CompactCheckbox
            label="BPM"
            parameterId={id("bpm")}
            checked={bpm}
            onChange={(value) => setValue(id("bpm"), value)}
          />
          <CompactCheckbox
            label="ANCH"
            parameterId={id("anchor")}
            checked={boolean(id("anchor"))}
            onChange={(value) => setValue(id("anchor"), value)}
          />
          <CompactCheckbox
            label="TRIP"
            parameterId={id("triplet")}
            checked={boolean(id("triplet"))}
            onChange={(value) => {
              setValue(id("triplet"), value);
              if (value) setValue(id("dotted"), false);
            }}
          />
          <CompactCheckbox
            label="DOT"
            parameterId={id("dotted")}
            checked={boolean(id("dotted"))}
            onChange={(value) => {
              setValue(id("dotted"), value);
              if (value) setValue(id("triplet"), false);
            }}
          />
        </div>
        <div className="siren-control-grid siren-control-grid--four siren-lfo-panel__knobs">
          <Knob
            size="small"
            label="Rate"
            parameterId={id("rate")}
            value={number(id("rate"))}
            min={0.01}
            max={20}
            step={0.01}
            formatValue={(value) => formatRate(value, bpm)}
            onChange={(value) => setValue(id("rate"), value)}
          />
          <Knob
            size="small"
            label="Rise"
            parameterId={id("rise")}
            value={number(id("rise"))}
            min={0}
            max={4}
            step={0.01}
            formatValue={formatOptionalTime}
            onChange={(value) => setValue(id("rise"), value)}
          />
          <Knob
            size="small"
            label="Delay"
            parameterId={id("delay")}
            value={number(id("delay"))}
            min={0}
            max={4}
            step={0.01}
            formatValue={formatOptionalTime}
            onChange={(value) => setValue(id("delay"), value)}
          />
          <Knob
            size="small"
            label="Smooth"
            parameterId={id("smooth")}
            value={number(id("smooth"))}
            onChange={(value) => setValue(id("smooth"), value)}
          />
        </div>
      </div>
    </Panel>
  );
}
