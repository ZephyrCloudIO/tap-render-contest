import { HierarchicalMenu, Panel, ToggleSwitch, WaveformPreview } from "@tap-daw/ui";
import { SIREN_NOISE_GROUPS, sampleNoisePreview } from "../noise/noiseCatalog";
import { useSirenControls } from "../state/SirenControls";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

export function NoisePanel(): React.JSX.Element {
  const { number, boolean, setValue } = useSirenControls();
  const enabled = boolean("noise_enabled");
  const noiseType = Math.max(0, Math.min(7, Math.round(number("noise_type"))));
  return (
    <Panel
      title="NOISE"
      eyebrow="Texture"
      enabled={enabled}
      accent="#f3a6c8"
      className="siren-noise"
      actions={
        <ToggleSwitch
          compact
          label="On"
          parameterId="noise_enabled"
          checked={enabled}
          onChange={(value) => setValue("noise_enabled", value)}
        />
      }
    >
      <HierarchicalMenu
        label="Choose noise texture"
        parameterId="noise_type"
        groups={SIREN_NOISE_GROUPS}
        value={String(noiseType)}
        detail="Siren factory noise"
        className="siren-noise__selector"
        onChange={(value) => setValue("noise_type", Number(value))}
      />
      <WaveformPreview
        shape="noise"
        position={noiseType}
        sample={sampleNoisePreview}
        label="Selected noise texture"
        accent="#f3a6c8"
      />
      <div className="siren-control-grid siren-control-grid--three">
        <Knob
          size="small"
          label="Phase"
          parameterId="noise_phase"
          value={number("noise_phase")}
          onChange={(value) => setValue("noise_phase", value)}
        />
        <Knob
          size="small"
          label="Random"
          parameterId="noise_random"
          value={number("noise_random")}
          onChange={(value) => setValue("noise_random", value)}
        />
        <Knob
          size="small"
          label="Pitch"
          parameterId="noise_pitch"
          value={number("noise_pitch")}
          min={-24}
          max={24}
          step={1}
          unit="st"
          onChange={(value) => setValue("noise_pitch", value)}
        />
        <Knob
          size="small"
          label="Pan"
          parameterId="noise_pan"
          value={number("noise_pan")}
          min={-1}
          max={1}
          onChange={(value) => setValue("noise_pan", value)}
        />
        <Knob
          size="small"
          label="Level"
          parameterId="noise_level"
          value={number("noise_level")}
          onChange={(value) => setValue("noise_level", value)}
        />
      </div>
    </Panel>
  );
}
