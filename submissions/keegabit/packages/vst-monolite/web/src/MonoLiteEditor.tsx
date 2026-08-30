import { Knob, PluginPresetSelector, Selector } from "@tap-daw/vst-ui-kit";
import { MONOLITE_EDITOR_SIZE } from "./metadata";
import {
  DEFAULT_MONOLITE_PARAMETERS,
  MONOLITE_PARAMETERS,
  MONOLITE_STATE_SCHEMA_VERSION,
  type MonoLiteParameterId,
  type MonoLiteParameterValues,
} from "./parameters";
import { MONOLITE_PRESETS } from "./presets";

export { MONOLITE_EDITOR_SIZE };
export interface MonoLiteEditorProps {
  values: MonoLiteParameterValues;
  onChange: (id: MonoLiteParameterId, value: number) => void;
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
export function MonoLiteEditor({ values, onChange }: MonoLiteEditorProps): React.JSX.Element {
  return (
    <section className="monolite" aria-label="MonoLite">
      <header>
        <div>
          <span>GRIDLINE</span>
          <strong>MONOLITE</strong>
        </div>
        <PluginPresetSelector
          pluginId="audio.gridline.monolite"
          schemaVersion={MONOLITE_STATE_SCHEMA_VERSION}
          values={values}
          defaults={DEFAULT_MONOLITE_PARAMETERS}
          factoryPresets={MONOLITE_PRESETS}
          ariaLabel="Choose MonoLite preset"
          onApply={(parameters) => {
            for (const [id, value] of Object.entries(parameters)) {
              onChange(id as MonoLiteParameterId, value);
            }
          }}
        />
        <em>MONO · WAM2</em>
      </header>
      <div className="monolite__controls">
        <Selector
          parameterId="waveform"
          label="WAVEFORM"
          value={values.waveform}
          options={waveforms}
          onChange={(value) => onChange("waveform", value)}
        />
        {knobIds.map((id) => {
          const definition = MONOLITE_PARAMETERS[id];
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
