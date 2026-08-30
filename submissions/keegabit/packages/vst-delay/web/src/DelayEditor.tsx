import { Knob, PluginPresetSelector } from "@tap-daw/vst-ui-kit";
import { useId } from "react";
import {
  DEFAULT_DELAY_PARAMETERS,
  DELAY_PARAMETERS,
  DELAY_STATE_SCHEMA_VERSION,
  type DelayParameterId,
  type DelayParameterValues,
  FEEDBACK_MODES,
  formatDelayTime,
  snapDelayTime,
} from "./parameters";
import { DELAY_PRESETS } from "./presets";

export interface DelayEditorProps {
  values: DelayParameterValues;
  onChange: (id: DelayParameterId, value: number) => void;
}

export const DELAY_EDITOR_SIZE = { width: 518, height: 146.5 } as const;

const percent = (value: number) => `${Math.round(value * 100)}%`;
const frequency = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(1)}k` : `${Math.round(value)}`;

export function DelayEditor({ values, onChange }: DelayEditorProps): React.JSX.Element {
  const feedbackGroup = useId();
  return (
    <section className="gridline-delay" aria-label="Gridline Delay effect">
      <div className="gridline-delay__brand">
        <span>GRIDLINE</span>
        <strong>DELAY</strong>
        <PluginPresetSelector
          pluginId="audio.gridline.delay"
          schemaVersion={DELAY_STATE_SCHEMA_VERSION}
          values={values}
          defaults={DEFAULT_DELAY_PARAMETERS}
          factoryPresets={DELAY_PRESETS}
          ariaLabel="Choose Delay preset"
          onApply={(parameters) => {
            for (const [id, value] of Object.entries(parameters)) {
              onChange(id as DelayParameterId, value);
            }
          }}
        />
      </div>
      <div className="gridline-delay__section">
        <h2>INPUT</h2>
        <div className="gridline-delay__row">
          <Knob
            label="PAN"
            parameterId="input_pan"
            value={values.input_pan}
            min={-1}
            max={1}
            step={0.01}
            formatValue={(value) =>
              value === 0 ? "C" : `${Math.round(Math.abs(value) * 100)}${value < 0 ? "L" : "R"}`
            }
            onChange={(value) => onChange("input_pan", value)}
          />
          <Knob
            label="VOL"
            parameterId="input_vol"
            value={values.input_vol}
            min={0}
            max={1}
            step={0.01}
            formatValue={percent}
            onChange={(value) => onChange("input_vol", value)}
          />
        </div>
      </div>
      <div className="gridline-delay__section gridline-delay__feedback">
        <h2>FEEDBACK</h2>
        <div className="gridline-delay__feedback-body">
          <div className="gridline-delay__modes" role="radiogroup" aria-label="Feedback mode">
            {FEEDBACK_MODES.map((mode, index) => (
              <label
                key={mode}
                data-parameter-id="feedback_mode"
                data-parameter-label="Feedback mode"
              >
                <input
                  type="radio"
                  name={feedbackGroup}
                  checked={Math.round(values.feedback_mode) === index}
                  onChange={(event) => {
                    onChange("feedback_mode", index);
                    event.currentTarget.blur();
                  }}
                />
                <i aria-hidden="true" />
                {mode.toUpperCase()}
              </label>
            ))}
          </div>
          <Knob
            label="VOL"
            parameterId="feedback_vol"
            value={values.feedback_vol}
            min={0}
            max={1}
            step={0.01}
            formatValue={percent}
            onChange={(value) => onChange("feedback_vol", value)}
          />
          <Knob
            label="CUT"
            parameterId="feedback_cut"
            value={values.feedback_cut}
            min={DELAY_PARAMETERS.feedback_cut.min}
            max={DELAY_PARAMETERS.feedback_cut.max}
            step={1}
            formatValue={frequency}
            onChange={(value) => onChange("feedback_cut", value)}
          />
        </div>
      </div>
      <div className="gridline-delay__section">
        <h2>TIME</h2>
        <div className="gridline-delay__row">
          <Knob
            label="TIME"
            parameterId="time"
            value={values.time}
            min={DELAY_PARAMETERS.time.min}
            max={DELAY_PARAMETERS.time.max}
            step={DELAY_PARAMETERS.time.step}
            title="Tempo-synced delay in 16th-note steps; hold Ctrl while dragging for finer movement"
            formatValue={formatDelayTime}
            onChange={(value) => onChange("time", snapDelayTime(value))}
          />
          <Knob
            label="OFS"
            parameterId="offset"
            value={values.offset}
            min={-500}
            max={500}
            step={1}
            unit="ms"
            title="Add delay to the left channel by turning left, or to the right channel by turning right"
            formatValue={(value) =>
              value === 0 ? "0ms" : `${Math.abs(Math.round(value))}ms ${value < 0 ? "L" : "R"}`
            }
            onChange={(value) => onChange("offset", value)}
          />
        </div>
      </div>
      <div className="gridline-delay__section">
        <h2>DRY</h2>
        <div className="gridline-delay__row gridline-delay__row--single">
          <Knob
            label="VOL"
            parameterId="dry_vol"
            value={values.dry_vol}
            min={0}
            max={1}
            step={0.01}
            formatValue={percent}
            onChange={(value) => onChange("dry_vol", value)}
          />
        </div>
      </div>
    </section>
  );
}
