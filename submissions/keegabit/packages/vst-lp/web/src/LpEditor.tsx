import { Knob, PluginPresetSelector } from "@tap-daw/vst-ui-kit";
import {
  DEFAULT_LP_PARAMETERS,
  LP_PARAMETERS,
  LP_STATE_SCHEMA_VERSION,
  type LpParameterId,
  type LpParameterValues,
} from "./parameters";
import { LP_PRESETS } from "./presets";

export interface LpEditorProps {
  values: LpParameterValues;
  onChange: (id: LpParameterId, value: number) => void;
}

export const LP_EDITOR_SIZE = { width: 286, height: 155 } as const;

function formatFrequency(value: number): string {
  return value >= 1000
    ? `${(value / 1000).toFixed(value >= 10_000 ? 1 : 2)} kHz`
    : `${Math.round(value)} Hz`;
}

export function LpEditor({ values, onChange }: LpEditorProps): React.JSX.Element {
  return (
    <section className="gridline-lp" aria-label="Gridline LP filter">
      <header>
        <span>GRIDLINE</span>
        <strong>LP</strong>
        <PluginPresetSelector
          pluginId="audio.gridline.lp"
          schemaVersion={LP_STATE_SCHEMA_VERSION}
          values={values}
          defaults={DEFAULT_LP_PARAMETERS}
          factoryPresets={LP_PRESETS}
          ariaLabel="Choose LP preset"
          onApply={(parameters) => {
            for (const [id, value] of Object.entries(parameters)) {
              onChange(id as LpParameterId, value);
            }
          }}
        />
      </header>
      <div className="gridline-lp__controls">
        <Knob
          parameterId="cutoff"
          label="CUTOFF"
          value={values.cutoff}
          min={LP_PARAMETERS.cutoff.min}
          max={LP_PARAMETERS.cutoff.max}
          step={LP_PARAMETERS.cutoff.step}
          curve={LP_PARAMETERS.cutoff.curve}
          formatValue={formatFrequency}
          onChange={(value) => onChange("cutoff", value)}
        />
        <Knob
          parameterId="resonance"
          label="RESONANCE"
          value={values.resonance}
          min={LP_PARAMETERS.resonance.min}
          max={LP_PARAMETERS.resonance.max}
          step={LP_PARAMETERS.resonance.step}
          curve={LP_PARAMETERS.resonance.curve}
          formatValue={(value) => value.toFixed(2)}
          onChange={(value) => onChange("resonance", value)}
        />
      </div>
    </section>
  );
}
