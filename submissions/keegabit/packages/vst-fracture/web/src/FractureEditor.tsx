import { Fader, Knob, PluginPresetSelector, Selector, ToggleButton } from "@tap-daw/vst-ui-kit";
import { useState } from "react";
import { FRACTURE_EDITOR_SIZE } from "./metadata";
import {
  DEFAULT_FRACTURE_PARAMETERS,
  FRACTURE_ALGORITHMS,
  FRACTURE_FILTER_TYPES,
  FRACTURE_PARAMETERS,
  FRACTURE_STATE_SCHEMA_VERSION,
  type FractureParameterId,
  type FractureParameterValues,
} from "./parameters";
import { FRACTURE_PRESETS } from "./presets";

export { FRACTURE_EDITOR_SIZE };

export interface FractureEditorProps {
  values: FractureParameterValues;
  onChange: (id: FractureParameterId, value: number) => void;
  initialSelectedBand?: number;
}

const algorithmOptions = FRACTURE_ALGORITHMS.map((algorithm, value) => ({
  label: algorithm.name,
  value,
}));
const filterOptions = FRACTURE_FILTER_TYPES.map((label, value) => ({ label, value }));
const bandId = (band: number, suffix: string) => `band_${band}_${suffix}` as FractureParameterId;
const crossoverId = (index: number) => `crossover_${index}` as FractureParameterId;
const BAND_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const METER_SEGMENTS = Array.from({ length: 14 }, (_, index) => `meter-${index + 1}`);

function formatFrequency(value: number): string {
  return value >= 1000
    ? `${(value / 1000).toFixed(value >= 10000 ? 1 : 2)}k`
    : `${Math.round(value)}`;
}

function db(value: number): string {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)} dB`;
}

function ParameterKnob({
  id,
  values,
  onChange,
  label,
  size = "small",
}: {
  id: FractureParameterId;
  values: FractureParameterValues;
  onChange: FractureEditorProps["onChange"];
  label?: string;
  size?: "small" | "medium";
}): React.JSX.Element {
  const parameter = FRACTURE_PARAMETERS[id];
  return (
    <Knob
      parameterId={id}
      label={(label ?? parameter.name).toUpperCase()}
      value={values[id]}
      min={parameter.min}
      max={parameter.max}
      step={parameter.step}
      curve={parameter.curve}
      size={size}
      formatValue={(value) => {
        if (parameter.unit === "dB") return db(value);
        if (parameter.unit === "Hz") return `${formatFrequency(value)} Hz`;
        if (parameter.unit === "ms")
          return `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`;
        if (parameter.unit === ":1") return `${value.toFixed(1)}:1`;
        if (parameter.unit === "Q") return value.toFixed(2);
        return `${Math.round(value)}${parameter.unit}`;
      }}
      onChange={(value) => onChange(id, value)}
    />
  );
}

function BandCard({
  band,
  active,
  selected,
  values,
  onChange,
  onSelect,
}: {
  band: number;
  active: boolean;
  selected: boolean;
  values: FractureParameterValues;
  onChange: FractureEditorProps["onChange"];
  onSelect: () => void;
}): React.JSX.Element {
  const algorithm = Math.round(values[bandId(band, "algorithm")]);
  const gainId = bandId(band, "gain");
  const muteId = bandId(band, "mute");
  const soloId = bandId(band, "solo");
  return (
    <article
      className={`fracture-band${selected ? " is-selected" : ""}${active ? "" : " is-inactive"}`}
    >
      <button
        type="button"
        className="fracture-band__select"
        onClick={onSelect}
        aria-label={`Select band ${band}`}
      >
        <span>{String(band).padStart(2, "0")}</span>
        <strong>{FRACTURE_ALGORITHMS[algorithm]?.name ?? "Bypass"}</strong>
      </button>
      <div className="fracture-band__switches">
        <ToggleButton
          label="M"
          ariaLabel={`Mute band ${band}`}
          parameterId={muteId}
          checked={values[muteId] >= 0.5}
          onChange={(checked) => onChange(muteId, Number(checked))}
        />
        <ToggleButton
          label="S"
          ariaLabel={`Solo band ${band}`}
          parameterId={soloId}
          checked={values[soloId] >= 0.5}
          onChange={(checked) => onChange(soloId, Number(checked))}
        />
      </div>
      <Fader
        label="GAIN"
        ariaLabel={`Band ${band} gain`}
        parameterId={gainId}
        value={values[gainId]}
        min={-80}
        max={12}
        step={0.1}
        displayValue={db(values[gainId])}
        onChange={(value) => onChange(gainId, value)}
      />
      <div className="fracture-band__meter" aria-hidden="true">
        {METER_SEGMENTS.map((segment) => (
          <i key={segment} />
        ))}
      </div>
    </article>
  );
}

export function FractureEditor({
  values,
  onChange,
  initialSelectedBand = 1,
}: FractureEditorProps): React.JSX.Element {
  const activeBands = Math.round(values.band_count);
  const [selectedBand, setSelectedBand] = useState(initialSelectedBand);
  const selected = Math.min(selectedBand, activeBands);
  const algorithmId = bandId(selected, "algorithm");
  const algorithmIndex = Math.round(values[algorithmId]);
  const algorithm = FRACTURE_ALGORITHMS[algorithmIndex] ?? FRACTURE_ALGORITHMS[0];
  const soloActive = Array.from(
    { length: activeBands },
    (_, index) => values[bandId(index + 1, "solo")] >= 0.5,
  ).some(Boolean);

  const setBandCount = (count: number) => {
    const next = Math.max(1, Math.min(8, count));
    onChange("band_count", next);
    setSelectedBand((current) => Math.min(current, next));
  };

  return (
    <section className="fracture" aria-label="Gridline Fracture">
      <header className="fracture__header">
        <div className="fracture__brand">
          <span>{"GRIDLINE // DSP LAB"}</span>
          <strong>FRACTURE</strong>
        </div>
        <PluginPresetSelector
          pluginId="audio.gridline.fracture"
          schemaVersion={FRACTURE_STATE_SCHEMA_VERSION}
          values={values}
          defaults={DEFAULT_FRACTURE_PARAMETERS}
          factoryPresets={FRACTURE_PRESETS}
          ariaLabel="Choose Fracture preset"
          className="fracture__preset"
          onApply={(parameters) => {
            for (const [id, value] of Object.entries(parameters)) {
              onChange(id as FractureParameterId, value);
            }
          }}
        />
        <div className="fracture__routing">
          <Selector
            label="ENGINE MODE"
            parameterId="mode"
            value={values.mode}
            options={[
              { label: "MULTIBAND", value: 0 },
              { label: "SERIAL", value: 1 },
            ]}
            onChange={(value) => onChange("mode", value)}
          />
          <fieldset
            className="fracture__band-count"
            data-parameter-id="band_count"
            aria-label={`${activeBands} active bands`}
          >
            <button
              type="button"
              aria-label="Remove band"
              disabled={activeBands <= 1}
              onClick={() => setBandCount(activeBands - 1)}
            >
              −
            </button>
            <output>{activeBands} BANDS</output>
            <button
              type="button"
              aria-label="Add band"
              disabled={activeBands >= 8}
              onClick={() => setBandCount(activeBands + 1)}
            >
              +
            </button>
          </fieldset>
          <Selector
            label="QUALITY"
            parameterId="oversampling"
            value={values.oversampling}
            options={[
              { label: "1×", value: 0 },
              { label: "2×", value: 1 },
              { label: "4×", value: 2 },
            ]}
            onChange={(value) => onChange("oversampling", value)}
          />
        </div>
        <div className="fracture__status">
          <span>{values.mode < 0.5 ? "PARALLEL SPLIT" : "CASCADE CHAIN"}</span>
          <b>{soloActive ? "SOLO BUS" : "STEREO WAM2"}</b>
        </div>
      </header>

      <div className="fracture__bands">
        {BAND_NUMBERS.map((band) => (
          <BandCard
            key={`band-${band}`}
            band={band}
            active={band <= activeBands}
            selected={selected === band}
            values={values}
            onChange={onChange}
            onSelect={() => band <= activeBands && setSelectedBand(band)}
          />
        ))}
      </div>

      <fieldset className="fracture__crossovers" aria-label="Crossover frequencies">
        <span className="fracture__section-label">CROSSOVER MATRIX</span>
        {BAND_NUMBERS.slice(0, Math.max(0, activeBands - 1)).map((crossover) => (
          <ParameterKnob
            key={crossoverId(crossover)}
            id={crossoverId(crossover)}
            values={values}
            onChange={onChange}
            label={`${crossover} / ${crossover + 1}`}
          />
        ))}
        {activeBands === 1 && <em>FULL BAND — NO SPLIT</em>}
      </fieldset>

      <main className="fracture__modules">
        <section className="fracture-module fracture-module--input">
          <span className="fracture__section-label">INPUT</span>
          <ParameterKnob id="input_gain" values={values} onChange={onChange} size="medium" />
          <ParameterKnob id="engine_mix" values={values} onChange={onChange} size="medium" />
        </section>

        <section className="fracture-module fracture-module--engine">
          <div className="fracture-module__heading">
            <span className="fracture__section-label">
              ENGINE {String(selected).padStart(2, "0")}
            </span>
            <Selector
              label={`Band ${selected} algorithm`}
              parameterId={algorithmId}
              value={algorithmIndex}
              options={algorithmOptions}
              onChange={(value) => onChange(algorithmId, value)}
            />
          </div>
          <div className="fracture-module__controls">
            {algorithm.controls.map((label, index) => (
              <ParameterKnob
                key={label}
                id={bandId(selected, `control_${["a", "b", "c"][index]}`)}
                values={values}
                onChange={onChange}
                label={label}
                size="medium"
              />
            ))}
            {algorithm.controls.length === 0 && (
              <div className="fracture__bypass-message">ENGINE PATH CLEAN</div>
            )}
          </div>
        </section>

        <section className="fracture-module fracture-module--filter">
          <span className="fracture__section-label">OUTPUT FILTER</span>
          <Selector
            label="TYPE"
            parameterId="filter_type"
            value={values.filter_type}
            options={filterOptions}
            onChange={(value) => onChange("filter_type", value)}
          />
          <div className="fracture-module__controls">
            <ParameterKnob id="filter_cutoff" values={values} onChange={onChange} />
            <ParameterKnob id="filter_resonance" values={values} onChange={onChange} />
          </div>
        </section>

        <section className="fracture-module fracture-module--compressor">
          <div className="fracture-module__heading">
            <span className="fracture__section-label">COMPRESSOR</span>
            <ToggleButton
              label="ON"
              ariaLabel="Enable compressor"
              parameterId="compressor_enabled"
              checked={values.compressor_enabled >= 0.5}
              onChange={(checked) => onChange("compressor_enabled", Number(checked))}
            />
          </div>
          <div className="fracture-module__controls">
            <ParameterKnob id="compressor_threshold" values={values} onChange={onChange} />
            <ParameterKnob id="compressor_ratio" values={values} onChange={onChange} />
            <ParameterKnob id="compressor_attack" values={values} onChange={onChange} />
            <ParameterKnob id="compressor_release" values={values} onChange={onChange} />
            <ParameterKnob id="compressor_makeup" values={values} onChange={onChange} />
            <ParameterKnob id="sidechain_hpf" values={values} onChange={onChange} label="SC HPF" />
          </div>
        </section>

        <section className="fracture-module fracture-module--feedback">
          <span className="fracture__section-label">FEEDBACK</span>
          <div className="fracture-module__controls">
            <ParameterKnob id="feedback_amount" values={values} onChange={onChange} />
            <ParameterKnob id="feedback_attack" values={values} onChange={onChange} />
            <ParameterKnob id="feedback_decay" values={values} onChange={onChange} />
          </div>
        </section>

        <section className="fracture-module fracture-module--output">
          <span className="fracture__section-label">OUTPUT</span>
          <div className="fracture__output-toggles">
            <ToggleButton
              label="AGC"
              ariaLabel="Automatic gain control"
              parameterId="agc_enabled"
              checked={values.agc_enabled >= 0.5}
              onChange={(checked) => onChange("agc_enabled", Number(checked))}
            />
            <ToggleButton
              label="DC"
              ariaLabel="DC blocker"
              parameterId="dc_block"
              checked={values.dc_block >= 0.5}
              onChange={(checked) => onChange("dc_block", Number(checked))}
            />
            <ToggleButton
              label="BYP"
              ariaLabel="Bypass Fracture"
              parameterId="bypass"
              checked={values.bypass >= 0.5}
              onChange={(checked) => onChange("bypass", Number(checked))}
            />
          </div>
          <ParameterKnob id="output_gain" values={values} onChange={onChange} size="medium" />
        </section>
      </main>
    </section>
  );
}
