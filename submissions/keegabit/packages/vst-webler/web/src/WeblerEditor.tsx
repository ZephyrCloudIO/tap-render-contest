import {
  DragValue,
  Fader,
  Knob,
  ParameterContextMenu,
  type ParameterContextTarget,
  PluginPresetSelector,
  Selector,
  type SelectorOption,
  ToggleButton,
  VerticalSelector,
} from "@tap-daw/vst-ui-kit";
import { useMemo } from "react";
import {
  PARAMETER_SCHEMA_VERSION,
  WEBLER_PARAMETER_INDEX,
  WEBLER_PARAMETERS,
  type WeblerParameterDefinition,
  type WeblerParameterId,
} from "../../contract/src/generated";
import { WEBLER_PRESETS } from "../../contract/src/presets";
import { WEBLER_EDITOR_SIZE } from "./metadata";

const SECTION_ORDER = [
  "Arpeggiator",
  "LFO",
  "DCO",
  "HPF",
  "VCF",
  "VCA",
  "Envelope",
  "Chorus",
] as const;

const ENVELOPE_SLIDER_LABELS: Partial<Record<WeblerParameterId, string>> = {
  "env.attack": "A",
  "env.decay": "D",
  "env.sustain": "S",
  "env.release": "R",
};

const WEBLER_DEFAULT_PARAMETERS = Object.fromEntries(
  WEBLER_PARAMETERS.filter((parameter) => parameter.persisted).map((parameter) => [
    parameter.id,
    parameter.default,
  ]),
) as Record<WeblerParameterId, number>;

const WEBLER_PRESET_PARAMETER_IDS = WEBLER_PARAMETERS.filter(
  (parameter) => parameter.persisted,
).map((parameter) => parameter.id as WeblerParameterId);

export const WEBLER_CONTROL_PARAMETER_IDS = WEBLER_PARAMETERS.map((parameter) => parameter.id);
export { WEBLER_EDITOR_SIZE };

export interface WeblerEditorProps {
  values?: Readonly<Record<string, number>>;
  presetId?: string;
  onParameterChange?: (id: WeblerParameterId, value: number) => void;
  onPresetChange?: (id: string, values: Readonly<Record<string, number>>) => void;
  onParameterContextMenu?: (target: ParameterContextTarget) => void;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

export function routeWeblerParameterChange(
  id: WeblerParameterId,
  rawValue: number,
  onParameterChange?: (id: WeblerParameterId, value: number) => void,
): number {
  const parameter = WEBLER_PARAMETERS[WEBLER_PARAMETER_INDEX[id]];
  const finite = Number.isFinite(rawValue) ? rawValue : parameter.default;
  const stepped =
    parameter.min + Math.round((finite - parameter.min) / parameter.step) * parameter.step;
  const value = Number(clamp(stepped, parameter.min, parameter.max).toFixed(6));
  onParameterChange?.(id, value);
  return value;
}

function normalizedValue(parameter: WeblerParameterDefinition, value: number): number {
  if (parameter.curve === "log" && parameter.min > 0) {
    return Math.log(value / parameter.min) / Math.log(parameter.max / parameter.min);
  }
  return (value - parameter.min) / (parameter.max - parameter.min || 1);
}

function denormalizedValue(parameter: WeblerParameterDefinition, position: number): number {
  return parameter.curve === "log" && parameter.min > 0
    ? parameter.min * (parameter.max / parameter.min) ** position
    : parameter.min + (parameter.max - parameter.min) * position;
}

function formatValue(parameter: WeblerParameterDefinition, value: number): string {
  if (parameter.type === "enum" && "values" in parameter) {
    const index = Math.round((value - parameter.min) / parameter.step);
    return parameter.values[index] ?? String(value);
  }
  if (parameter.type === "boolean" || parameter.type === "trigger")
    return value >= 0.5 ? "ON" : "OFF";
  if (parameter.unit === "%") return `${Math.round(value * 100)}%`;
  const decimals = parameter.step < 0.01 ? 3 : parameter.step < 1 ? 1 : 0;
  return `${value.toFixed(decimals)}${parameter.unit ? ` ${parameter.unit}` : ""}`;
}

function ParameterControl({
  parameter,
  value,
  onChange,
  header = false,
  label = parameter.name,
  presentation = "default",
  options,
}: {
  parameter: WeblerParameterDefinition;
  value: number;
  onChange: (id: WeblerParameterId, value: number) => void;
  header?: boolean;
  label?: string;
  presentation?: "default" | "drag-value" | "vertical-selector";
  options?: readonly SelectorOption[];
}): React.JSX.Element {
  const id = parameter.id;
  const emit = (next: number) => onChange(id, next);
  if (parameter.type === "boolean" || parameter.type === "trigger") {
    return (
      <ToggleButton
        label={label}
        parameterId={id}
        checked={value >= 0.5}
        momentary={parameter.type === "trigger"}
        onChange={(checked) => emit(checked ? 1 : 0)}
      />
    );
  }
  if (presentation === "drag-value") {
    return (
      <DragValue
        label={label}
        parameterId={id}
        value={value}
        min={parameter.min}
        max={parameter.max}
        step={parameter.step}
        formatValue={(next) => formatValue(parameter, next)}
        onChange={emit}
      />
    );
  }
  if (presentation === "vertical-selector" && parameter.type === "enum" && "values" in parameter) {
    return (
      <VerticalSelector
        label={parameter.name}
        parameterId={id}
        value={value}
        options={
          options ??
          parameter.values.map((optionLabel, index) => ({
            label: optionLabel,
            value: parameter.min + index * parameter.step,
          }))
        }
        onChange={emit}
      />
    );
  }
  if (parameter.type === "enum" && "values" in parameter) {
    return (
      <Selector
        label={label}
        parameterId={id}
        value={value}
        options={
          options ??
          parameter.values.map((optionLabel, index) => ({
            label: optionLabel,
            value: parameter.min + index * parameter.step,
          }))
        }
        onChange={emit}
      />
    );
  }
  const displayValue = formatValue(parameter, value);
  if (header) {
    return (
      <Knob
        label={label}
        parameterId={id}
        value={value}
        min={parameter.min}
        max={parameter.max}
        step={parameter.step}
        size="small"
        formatValue={() => displayValue}
        onChange={emit}
      />
    );
  }
  const position = clamp(normalizedValue(parameter, value), 0, 1);
  return (
    <Fader
      label={label}
      ariaLabel={parameter.name}
      parameterId={id}
      value={position}
      min={0}
      max={1}
      step={0.001}
      displayValue={displayValue}
      onChange={(next) => emit(denormalizedValue(parameter, next))}
    />
  );
}

export function WeblerEditor({
  values = {},
  onParameterChange,
  onPresetChange,
  onParameterContextMenu,
}: WeblerEditorProps): React.JSX.Element {
  const resolvedValues = useMemo(
    () =>
      Object.fromEntries(
        WEBLER_PARAMETERS.map((parameter) => [
          parameter.id,
          values[parameter.id] ?? parameter.default,
        ]),
      ) as Record<WeblerParameterId, number>,
    [values],
  );
  const groups = useMemo(
    () =>
      Object.fromEntries(
        ["Master", ...SECTION_ORDER].map((group) => [
          group,
          WEBLER_PARAMETERS.filter((parameter) => parameter.group === group),
        ]),
      ),
    [],
  );
  const emit = (id: WeblerParameterId, value: number) =>
    routeWeblerParameterChange(id, value, onParameterChange);
  const renderParameter = (
    id: WeblerParameterId,
    options: {
      header?: boolean;
      label?: string;
      options?: readonly SelectorOption[];
      presentation?: "default" | "drag-value" | "vertical-selector";
    } = {},
  ) => {
    const parameter = WEBLER_PARAMETERS[WEBLER_PARAMETER_INDEX[id]];
    return (
      <ParameterControl
        key={id}
        parameter={parameter}
        value={resolvedValues[id]}
        onChange={emit}
        {...options}
      />
    );
  };

  return (
    <ParameterContextMenu pluginId="audio.gridline.webler" onRequest={onParameterContextMenu}>
      <div className="webler-editor" data-testid="webler-editor">
        <header className="webler-header">
          <div className="webler-badge" aria-hidden="true">
            <i />
          </div>
          <PluginPresetSelector
            pluginId="audio.gridline.webler"
            schemaVersion={PARAMETER_SCHEMA_VERSION}
            values={resolvedValues}
            defaults={WEBLER_DEFAULT_PARAMETERS}
            factoryPresets={WEBLER_PRESETS}
            parameterIds={WEBLER_PRESET_PARAMETER_IDS}
            ariaLabel="Choose Webler preset"
            onApply={(nextValues, preset) => {
              if (onPresetChange) onPresetChange(preset.id, nextValues);
              else {
                for (const [parameterId, value] of Object.entries(nextValues)) {
                  emit(parameterId as WeblerParameterId, value);
                }
              }
            }}
          />
          <div className="webler-master-controls">
            {groups.Master.map((parameter) => (
              <ParameterControl
                key={parameter.id}
                parameter={parameter}
                value={resolvedValues[parameter.id]}
                onChange={emit}
                header={parameter.type === "continuous"}
              />
            ))}
          </div>
          <div className="webler-wordmark">
            <strong>WEBLER</strong>
            <small>POLYPHONIC ANALOG SIGNAL LAB</small>
          </div>
        </header>
        <main className="webler-signal-strip">
          {SECTION_ORDER.map((group) => (
            <section
              key={group}
              className={`webler-section webler-section--${group.toLowerCase()}`}
            >
              <h2>{group === "Arpeggiator" ? "ARPEGGIATOR" : group.toUpperCase()}</h2>
              <div className="webler-section__controls">
                {group === "Arpeggiator" ? (
                  <>
                    <div className="webler-control-stack webler-control-stack--arp-main">
                      {renderParameter("arp.enabled")}
                      {renderParameter("arp.mode")}
                      {renderParameter("arp.range", { presentation: "drag-value" })}
                      {renderParameter("arp.sync")}
                    </div>
                    {renderParameter("arp.rate")}
                    <div className="webler-control-stack webler-control-stack--arp-timing">
                      {renderParameter("arp.division")}
                      {renderParameter("arp.quantizeFirstStep")}
                    </div>
                  </>
                ) : group === "DCO" ? (
                  <div className="webler-dco-panel">
                    <div className="webler-dco-bracket webler-dco-bracket--modulation">
                      <span>LFO</span>
                      <span>PWM</span>
                    </div>
                    <div className="webler-dco-bracket webler-dco-bracket--levels">
                      <span>SUB OSC</span>
                      <span>NOISE</span>
                    </div>
                    <div className="webler-dco-faders webler-dco-faders--modulation">
                      {renderParameter("dco.pitchMod", { label: "LFO" })}
                      {renderParameter("dco.pwmAmount", { label: "PWM" })}
                    </div>
                    <div className="webler-dco-center">
                      {renderParameter("dco.pwmSource", {
                        presentation: "vertical-selector",
                        options: [
                          { label: "LFO", value: 1 },
                          { label: "MAN", value: 0 },
                          { label: "ENV", value: 2 },
                        ],
                      })}
                      <div className="webler-dco-waves">
                        <div className="webler-dco-wave-unit webler-dco-wave-unit--pulse">
                          <span className="webler-dco-wave-icon">Π</span>
                          <i
                            className={`webler-dco-led${resolvedValues["dco.pulseEnabled"] >= 0.5 ? " is-on" : ""}`}
                            data-wave-indicator="pulse"
                            aria-hidden="true"
                          />
                          {renderParameter("dco.pulseEnabled", { label: "PULSE" })}
                          <div className="webler-dco-wave-detail">
                            {renderParameter("dco.pulseWidth", {
                              label: "PW",
                              presentation: "drag-value",
                            })}
                          </div>
                        </div>
                        <div className="webler-dco-wave-unit webler-dco-wave-unit--saw">
                          <span className="webler-dco-wave-icon webler-dco-wave-icon--saw">╱</span>
                          <i
                            className={`webler-dco-led${resolvedValues["dco.sawEnabled"] >= 0.5 ? " is-on" : ""}`}
                            data-wave-indicator="saw"
                            aria-hidden="true"
                          />
                          {renderParameter("dco.sawEnabled", { label: "SAW" })}
                        </div>
                        <div className="webler-dco-wave-unit webler-dco-wave-unit--sub">
                          <span className="webler-dco-wave-icon webler-dco-wave-icon--sub">
                            SUB
                          </span>
                          <i
                            className={`webler-dco-led${resolvedValues["dco.subEnabled"] >= 0.5 ? " is-on" : ""}`}
                            data-wave-indicator="sub"
                            aria-hidden="true"
                          />
                          {renderParameter("dco.subEnabled", { label: "SUB" })}
                          <div className="webler-dco-wave-detail">
                            {renderParameter("dco.subPhase", {
                              label: "PH",
                              presentation: "drag-value",
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="webler-dco-faders webler-dco-faders--levels">
                      {renderParameter("dco.subLevel", { label: "SUB OSC" })}
                      {renderParameter("dco.noiseLevel", { label: "NOISE" })}
                    </div>
                  </div>
                ) : (
                  groups[group].map((parameter) =>
                    renderParameter(parameter.id, {
                      label:
                        group === "Envelope" ? ENVELOPE_SLIDER_LABELS[parameter.id] : undefined,
                    }),
                  )
                )}
              </div>
            </section>
          ))}
        </main>
      </div>
    </ParameterContextMenu>
  );
}
