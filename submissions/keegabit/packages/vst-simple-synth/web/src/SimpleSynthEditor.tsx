import { Knob, PluginPresetSelector, Selector } from "@tap-daw/vst-ui-kit";
import { SIMPLE_SYNTH_EDITOR_SIZE } from "./metadata";
import {
  DEFAULT_SIMPLE_SYNTH_PARAMETERS,
  SIMPLE_SYNTH_PARAMETERS,
  SIMPLE_SYNTH_STATE_SCHEMA_VERSION,
  type SimpleSynthParameterId,
  type SimpleSynthParameterValues,
} from "./parameters";
import { SIMPLE_SYNTH_PRESETS } from "./presets";

export { SIMPLE_SYNTH_EDITOR_SIZE };
export interface SimpleSynthEditorProps {
  values: SimpleSynthParameterValues;
  onChange: (id: SimpleSynthParameterId, value: number) => void;
}
const waveforms = [
  { label: "Sine", value: 0 },
  { label: "Saw", value: 1 },
  { label: "Square", value: 2 },
  { label: "Triangle", value: 3 },
] as const;
const knobIds = [
  "attack",
  "decay",
  "sustain",
  "release",
  "portamento_time",
  "cutoff",
  "resonance",
  "gain",
] as const;

function formatValue(id: (typeof knobIds)[number], value: number): string {
  if (id === "cutoff")
    return value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`;
  if (id === "gain") return `${value.toFixed(1)} dB`;
  if (id === "sustain" || id === "resonance") return value.toFixed(2);
  return value < 1 ? `${Math.round(value * 1000)} ms` : `${value.toFixed(2)} s`;
}

export function SimpleSynthEditor({ values, onChange }: SimpleSynthEditorProps): React.JSX.Element {
  return (
    <section className="simple-synth" aria-label="Gridline Simple Synth">
      <header>
        <div>
          <span>GRIDLINE</span>
          <strong>SIMPLE SYNTH</strong>
        </div>
        <PluginPresetSelector
          pluginId="audio.gridline.simple-synth"
          schemaVersion={SIMPLE_SYNTH_STATE_SCHEMA_VERSION}
          values={values}
          defaults={DEFAULT_SIMPLE_SYNTH_PARAMETERS}
          factoryPresets={SIMPLE_SYNTH_PRESETS}
          ariaLabel="Choose Simple Synth preset"
          onApply={(parameters) => {
            for (const [id, value] of Object.entries(parameters)) {
              onChange(id as SimpleSynthParameterId, value);
            }
          }}
        />
        <em>8 VOICES · WAM2</em>
      </header>
      <div className="simple-synth__controls">
        <Selector
          parameterId="waveform"
          label="WAVEFORM"
          value={values.waveform}
          options={waveforms}
          onChange={(value) => onChange("waveform", value)}
        />
        {knobIds.map((id) => {
          const definition = SIMPLE_SYNTH_PARAMETERS[id];
          return (
            <Knob
              key={id}
              parameterId={id}
              label={definition.name}
              value={values[id]}
              min={definition.min}
              max={definition.max}
              step={definition.step}
              curve={definition.curve}
              formatValue={(value) => formatValue(id, value)}
              onChange={(value) => onChange(id, value)}
            />
          );
        })}
      </div>
    </section>
  );
}
