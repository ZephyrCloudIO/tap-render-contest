import {
  HierarchicalMenu,
  Panel,
  StepNumber,
  ToggleSwitch,
  UnisonPreview,
  WavetablePreview,
} from "@tap-daw/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSirenControls } from "../state/SirenControls";
import {
  getSirenWavetable,
  SIREN_WAVETABLE_GROUPS,
  sampleSirenWavetable,
} from "../wavetables/wavetableCatalog";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

export interface OscillatorPanelProps {
  oscillator: string;
  title: string;
  accent: string;
}

export function OscillatorPanel({
  oscillator,
  title,
  accent,
}: OscillatorPanelProps): React.JSX.Element {
  const { number, boolean, setValue } = useSirenControls();
  const id = (name: string) => `osc_${oscillator}_${name}`;
  const enabled = boolean(id("enabled"));
  const wavetableIndex = number(id("wavetable"));
  const wavetable = getSirenWavetable(wavetableIndex);
  const [showUnisonPreview, setShowUnisonPreview] = useState(false);
  const [showTableSlices, setShowTableSlices] = useState(false);
  const previewTimer = useRef<number | undefined>(undefined);
  const revealUnisonPreview = useCallback(() => {
    window.clearTimeout(previewTimer.current);
    setShowUnisonPreview(true);
    previewTimer.current = window.setTimeout(() => setShowUnisonPreview(false), 1400);
  }, []);

  useEffect(() => () => window.clearTimeout(previewTimer.current), []);

  return (
    <Panel
      title={title}
      eyebrow="Wavetable source"
      enabled={enabled}
      accent={accent}
      className="siren-oscillator"
      actions={
        <ToggleSwitch
          compact
          label="On"
          parameterId={id("enabled")}
          checked={enabled}
          onChange={(value) => setValue(id("enabled"), value)}
        />
      }
    >
      <HierarchicalMenu
        className="siren-oscillator__browser"
        label={`${title} waveform`}
        parameterId={id("wavetable")}
        groups={SIREN_WAVETABLE_GROUPS}
        value={String(Math.round(wavetableIndex))}
        detail="Siren factory wavetable"
        onChange={(value) => setValue(id("wavetable"), Number(value))}
      />
      <fieldset className="siren-oscillator__pitch">
        <legend className="ui-visually-hidden">{title} pitch controls</legend>
        <div>
          <span>OCT</span>
          <StepNumber
            label={`${title} octave`}
            parameterId={id("octave")}
            value={number(id("octave"))}
            min={-4}
            max={4}
            variant="drag"
            onChange={(value) => setValue(id("octave"), value)}
          />
        </div>
        <div>
          <span>SEM</span>
          <StepNumber
            label={`${title} semitone`}
            parameterId={id("semitone")}
            value={number(id("semitone"))}
            min={-12}
            max={12}
            variant="drag"
            onChange={(value) => setValue(id("semitone"), value)}
          />
        </div>
      </fieldset>
      {showUnisonPreview ? (
        <UnisonPreview voices={number(id("unison"))} detune={number(id("detune"))} />
      ) : (
        <WavetablePreview
          position={number(id("position"))}
          accent={accent}
          label={wavetable.label}
          mode={showTableSlices ? "slices" : "waveform"}
          onModeChange={(mode) => setShowTableSlices(mode === "slices")}
          sample={(phase, position) => sampleSirenWavetable(wavetableIndex, phase, position)}
        />
      )}
      <div className="siren-oscillator__tuning">
        <StepNumber
          label={`${title} unison`}
          parameterId={id("unison")}
          value={number(id("unison"))}
          min={1}
          max={16}
          variant="drag"
          onChange={(value) => {
            setValue(id("unison"), value);
            revealUnisonPreview();
          }}
        />
      </div>
      <div className="siren-control-grid siren-control-grid--four">
        <Knob
          size="small"
          label="WT Pos"
          parameterId={id("position")}
          value={number(id("position"))}
          onChange={(value) => setValue(id("position"), value)}
        />
        <Knob
          size="small"
          label="Detune"
          parameterId={id("detune")}
          value={number(id("detune"))}
          onChange={(value) => {
            setValue(id("detune"), value);
            revealUnisonPreview();
          }}
        />
        <Knob
          size="small"
          label="Blend"
          parameterId={id("blend")}
          value={number(id("blend"))}
          onChange={(value) => setValue(id("blend"), value)}
        />
        <Knob
          size="small"
          label="Level"
          parameterId={id("level")}
          value={number(id("level"))}
          onChange={(value) => setValue(id("level"), value)}
        />
        <Knob
          size="small"
          label="Phase"
          parameterId={id("phase")}
          value={number(id("phase"))}
          onChange={(value) => setValue(id("phase"), value)}
        />
        <Knob
          size="small"
          label="Random"
          parameterId={id("random")}
          value={number(id("random"))}
          onChange={(value) => setValue(id("random"), value)}
        />
        <Knob
          size="small"
          label="Pan"
          parameterId={id("pan")}
          value={number(id("pan"))}
          min={-1}
          max={1}
          onChange={(value) => setValue(id("pan"), value)}
        />
      </div>
    </Panel>
  );
}
