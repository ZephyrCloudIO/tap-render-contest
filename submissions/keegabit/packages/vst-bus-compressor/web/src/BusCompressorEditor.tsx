import { Knob, PluginPresetSelector, Selector, ToggleButton } from "@tap-daw/vst-ui-kit";
import { BUS_COMPRESSOR_EDITOR_SIZE } from "./metadata";
import {
  BUS_COMPRESSOR_KNEE_TYPES,
  BUS_COMPRESSOR_PARAMETERS,
  BUS_COMPRESSOR_STATE_SCHEMA_VERSION,
  type BusCompressorParameterId,
  type BusCompressorParameterValues,
  DEFAULT_BUS_COMPRESSOR_PARAMETERS,
} from "./parameters";
import { BUS_COMPRESSOR_PRESETS } from "./presets";

export { BUS_COMPRESSOR_EDITOR_SIZE };

export interface BusCompressorEditorProps {
  values: BusCompressorParameterValues;
  onChange: (id: BusCompressorParameterId, value: number) => void;
}

const KNEE_OPTIONS = BUS_COMPRESSOR_KNEE_TYPES.map((label, value) => ({ label, value }));
const SIDECHAIN_OPTIONS = [
  { label: "Internal", value: 0 },
  { label: "External", value: 1 },
] as const;

function valueLabel(id: BusCompressorParameterId, value: number): string {
  if (id === "ratio") return `${value.toFixed(1)}:1`;
  if (id === "attack" || id === "release")
    return value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`;
  return `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;
}

function staticGainDb(inputDb: number, values: BusCompressorParameterValues): number {
  const kneeKind = Math.round(values.type) % 4;
  const kneeWidth = [0, 6, 7, 15][kneeKind] ?? 0;
  const ratio = Math.max(0.4, values.ratio);
  const slope = 1 / ratio - 1;
  const excess = inputDb - values.threshold;
  if (kneeWidth <= 0) return excess > 0 ? slope * excess : 0;
  if (excess <= -kneeWidth / 2) return 0;
  const boundary = kneeWidth / 2;
  if (excess < boundary) return (slope * (excess + boundary) ** 2) / (2 * kneeWidth);
  const boundaryGain = slope * boundary;
  if (kneeKind !== 2) return slope * excess;
  return boundaryGain + slope * 24 * (1 - Math.exp(-(excess - boundary) / 24));
}

function TransferDisplay({ values }: { values: BusCompressorParameterValues }): React.JSX.Element {
  const points = Array.from({ length: 61 }, (_, index) => {
    const inputDb = -60 + index;
    const outputDb = inputDb + staticGainDb(inputDb, values) + values.makeup;
    const x = 14 + (index / 60) * 236;
    const y = 142 - ((Math.max(-60, Math.min(0, outputDb)) + 60) / 60) * 124;
    return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
  }).join("");
  const thresholdX = 14 + ((values.threshold + 60) / 60) * 236;
  const reductionAtZero = -staticGainDb(0, values);
  const tcr = Math.round(values.type) >= 4;
  return (
    <div
      className="bus-compressor__visuals"
      role="img"
      aria-label="Compression transfer and envelope visualization"
    >
      <div className="bus-compressor__graph-label">
        <span>VARIABLE-KNEE TRANSFER</span>
        <b>{reductionAtZero.toFixed(1)} dB MAX GR</b>
      </div>
      <svg className="bus-compressor__transfer" viewBox="0 0 264 160" aria-hidden="true">
        <path
          className="grid"
          d="M14 18H250M14 49H250M14 80H250M14 111H250M14 142H250M14 18V142M73 18V142M132 18V142M191 18V142M250 18V142"
        />
        <path className="unity" d="M14 142L250 18" />
        <path className="threshold" d={`M${thresholdX} 18V142`} />
        <path className="curve" d={points} />
      </svg>
      <div className="bus-compressor__envelope">
        <span>ENVELOPE</span>
        <b>{tcr ? "TRANSIENT CONTROLLED RELEASE" : "FIXED RELEASE"}</b>
        <svg viewBox="0 0 250 48" aria-hidden="true">
          <path className="grid" d="M6 40H244M6 8V40M125 8V40M244 8V40" />
          <path
            className="envelope"
            d={`M6 40C${Math.min(118, 12 + Math.sqrt(values.attack) * 5.2)} 40 92 8 125 8C${Math.min(236, 132 + Math.sqrt(values.release) * 1.55)} 8 214 40 244 40`}
          />
        </svg>
      </div>
    </div>
  );
}

function CompressorKnob({
  id,
  values,
  onChange,
}: {
  id: "threshold" | "ratio" | "makeup" | "attack" | "release";
  values: BusCompressorParameterValues;
  onChange: BusCompressorEditorProps["onChange"];
}): React.JSX.Element {
  const parameter = BUS_COMPRESSOR_PARAMETERS[id];
  return (
    <Knob
      parameterId={id}
      label={parameter.name.toUpperCase()}
      value={values[id]}
      min={parameter.min}
      max={parameter.max}
      step={parameter.step}
      curve={parameter.curve}
      formatValue={(value) => valueLabel(id, value)}
      onChange={(value) => onChange(id, value)}
    />
  );
}

export function BusCompressorEditor({
  values,
  onChange,
}: BusCompressorEditorProps): React.JSX.Element {
  return (
    <section className="bus-compressor" aria-label="Gridline Bus Compressor">
      <header>
        <div>
          <span className="bus-compressor__kicker">GRIDLINE DYNAMICS</span>
          <strong>BUS COMPRESSOR</strong>
        </div>
        <PluginPresetSelector
          pluginId="audio.gridline.bus-compressor"
          schemaVersion={BUS_COMPRESSOR_STATE_SCHEMA_VERSION}
          values={values}
          defaults={DEFAULT_BUS_COMPRESSOR_PARAMETERS}
          factoryPresets={BUS_COMPRESSOR_PRESETS}
          ariaLabel="Choose Bus Compressor preset"
          onApply={(parameters) => {
            for (const [id, value] of Object.entries(parameters)) {
              onChange(id as BusCompressorParameterId, value);
            }
          }}
        />
        <em className="bus-compressor__status">STEREO LINK · PEAK LIMITER · WAM2</em>
      </header>
      <div className="bus-compressor__body">
        <div className="bus-compressor__controls">
          <div className="bus-compressor__knobs">
            <CompressorKnob id="threshold" values={values} onChange={onChange} />
            <CompressorKnob id="ratio" values={values} onChange={onChange} />
            <CompressorKnob id="makeup" values={values} onChange={onChange} />
            <CompressorKnob id="attack" values={values} onChange={onChange} />
            <CompressorKnob id="release" values={values} onChange={onChange} />
          </div>
          <div className="bus-compressor__switches">
            <Selector
              label="Knee / TCR"
              parameterId="type"
              value={Math.round(values.type)}
              options={KNEE_OPTIONS}
              onChange={(value) => onChange("type", value)}
            />
            <Selector
              label="Sidechain Input"
              parameterId="sidechain"
              value={Math.round(values.sidechain)}
              options={SIDECHAIN_OPTIONS}
              onChange={(value) => onChange("sidechain", value)}
            />
            <ToggleButton
              label="Report Latency"
              ariaLabel="Report processing latency"
              parameterId="report_latency"
              checked={values.report_latency >= 0.5}
              onChange={(checked) => onChange("report_latency", checked ? 1 : 0)}
            />
          </div>
          <p>
            0-sample latency · external detector follows sidechain sends · limiter ceiling 0 dBFS
          </p>
        </div>
        <TransferDisplay values={values} />
      </div>
    </section>
  );
}
