import { Knob, PluginPresetSelector } from "@tap-daw/vst-ui-kit";
import { TAPE_MACHINE_EDITOR_SIZE } from "./metadata";
import {
  DEFAULT_TAPE_MACHINE_PARAMETERS,
  TAPE_MACHINE_PARAMETERS,
  TAPE_MACHINE_STATE_SCHEMA_VERSION,
  type TapeMachineParameterId,
  type TapeMachineParameterValues,
} from "./parameters";
import { TAPE_MACHINE_PRESETS } from "./presets";

export { TAPE_MACHINE_EDITOR_SIZE };
export interface TapeMachineEditorProps {
  values: TapeMachineParameterValues;
  onChange: (id: TapeMachineParameterId, value: number) => void;
}
function format(id: TapeMachineParameterId, value: number): string {
  if (id === "drive" || id === "output" || id === "noise")
    return `${value > 0 ? "+" : ""}${value.toFixed(id === "noise" ? 0 : 1)} dB`;
  if (id === "degradeBits") return `${Math.round(value)} bit`;
  if (id === "degradePostFilter")
    return value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`;
  return `${Math.round(value)}%`;
}
function TapeTransport({ values }: { values: TapeMachineParameterValues }): React.JSX.Element {
  const drive = Math.min(1, Math.max(0, (values.drive + 12) / 36));
  const tone = Math.min(1, Math.max(0, values.tone / 100));
  const saturation = values.saturation / 100;
  return (
    <div
      className="tape-machine__transport"
      role="img"
      aria-label="Tape saturation and transport visualization"
    >
      <div className="tape-machine__reel">
        <i />
        <i />
        <i />
      </div>
      <svg className="tape-machine__path" viewBox="0 0 300 112" aria-hidden="true">
        <path className="tape" d="M0 26C68 7 225 7 300 26M0 86C75 104 224 104 300 86" />
        <path
          className="response"
          d={`M8 82C72 ${82 - drive * 45} 140 ${68 - saturation * 36} 214 ${52 - tone * 31}S282 22 292 26`}
        />
      </svg>
      <div className="tape-machine__badge">
        <strong className="tape-machine__badge-title">TAPE</strong>
        <span className="tape-machine__badge-copy">MAGNETIC COLOR</span>
      </div>
      <div className="tape-machine__reel is-right">
        <i />
        <i />
        <i />
      </div>
      <div className="tape-machine__transport-readout">
        <span>WOW {Math.round(values.wow)}%</span>
        <span>FLUTTER {Math.round(values.flutter)}%</span>
        <span>{Math.round(values.degradeBits)} BIT</span>
      </div>
    </div>
  );
}
export function TapeMachineEditor({ values, onChange }: TapeMachineEditorProps): React.JSX.Element {
  return (
    <section className="tape-machine" aria-label="Gridline Tape Machine">
      <header>
        <div>
          <span className="tape-machine__kicker">GRIDLINE</span>
          <strong>TAPE MACHINE</strong>
        </div>
        <PluginPresetSelector
          pluginId="audio.gridline.tape-machine"
          schemaVersion={TAPE_MACHINE_STATE_SCHEMA_VERSION}
          values={values}
          defaults={DEFAULT_TAPE_MACHINE_PARAMETERS}
          factoryPresets={TAPE_MACHINE_PRESETS}
          ariaLabel="Choose Tape Machine preset"
          onApply={(parameters) => {
            for (const [id, value] of Object.entries(parameters)) {
              onChange(id as TapeMachineParameterId, value);
            }
          }}
        />
        <em className="tape-machine__status">STEREO · WAM2</em>
      </header>
      <TapeTransport values={values} />
      <div className="tape-machine__controls">
        {(Object.keys(TAPE_MACHINE_PARAMETERS) as TapeMachineParameterId[]).map((id) => {
          const parameter = TAPE_MACHINE_PARAMETERS[id];
          return (
            <Knob
              key={id}
              size="small"
              parameterId={id}
              label={parameter.name.toUpperCase()}
              value={values[id]}
              min={parameter.min}
              max={parameter.max}
              step={parameter.step}
              curve={"curve" in parameter ? parameter.curve : undefined}
              formatValue={(value) => format(id, value)}
              onChange={(value) => onChange(id, value)}
            />
          );
        })}
      </div>
    </section>
  );
}
