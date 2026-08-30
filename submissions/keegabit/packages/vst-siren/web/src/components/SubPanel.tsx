import {
  Panel,
  StepNumber,
  ToggleSwitch,
  WaveformSelector,
  type WaveformSelectorOption,
  type WaveformSelectorShape,
} from "@tap-daw/ui";
import { useSirenControls } from "../state/SirenControls";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

export function SubPanel(): React.JSX.Element {
  const { number, boolean, setValue } = useSirenControls();
  const enabled = boolean("sub_enabled");
  const waveform = SUB_WAVEFORMS[Math.max(0, Math.min(5, Math.round(number("sub_waveform"))))];
  return (
    <Panel
      title="SUB"
      eyebrow="Foundation"
      enabled={enabled}
      accent="#a7f3d0"
      className="siren-sub"
      actions={
        <ToggleSwitch
          compact
          label="On"
          parameterId="sub_enabled"
          checked={enabled}
          onChange={(value) => setValue("sub_enabled", value)}
        />
      }
    >
      <WaveformSelector
        label="Sub oscillator waveform"
        parameterId="sub_waveform"
        options={SUB_WAVEFORMS}
        value={waveform.value}
        accent="#a7f3d0"
        onChange={(value) =>
          setValue(
            "sub_waveform",
            SUB_WAVEFORMS.findIndex((item) => item.value === value),
          )
        }
      />
      <div className="siren-sub__controls">
        <StepNumber
          label="Sub octave"
          parameterId="sub_octave"
          value={number("sub_octave")}
          min={-4}
          max={2}
          variant="drag"
          onChange={(value) => setValue("sub_octave", value)}
        />
        <Knob
          size="small"
          label="Pan"
          parameterId="sub_pan"
          value={number("sub_pan")}
          min={-1}
          max={1}
          onChange={(value) => setValue("sub_pan", value)}
        />
        <Knob
          size="small"
          label="Level"
          parameterId="sub_level"
          value={number("sub_level")}
          onChange={(value) => setValue("sub_level", value)}
        />
      </div>
    </Panel>
  );
}

const SUB_WAVEFORMS = [
  { value: "sine", label: "Sine" },
  { value: "rounded", label: "Rounded triangle" },
  { value: "triangle", label: "Triangle" },
  { value: "saw", label: "Saw" },
  { value: "square", label: "Square" },
  { value: "pulse", label: "Pulse" },
] as const satisfies readonly (WaveformSelectorOption & { value: WaveformSelectorShape })[];
