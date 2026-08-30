import { Knob, PluginPresetSelector } from "@tap-daw/vst-ui-kit";
import {
  REVERB_DEFAULTS,
  REVERB_STATE_VERSION,
  type ReverbParameterId,
  reverbParameter,
} from "./parameters";
import { REVERB_PRESETS } from "./presets";

export interface ReverbEditorProps {
  values?: Partial<Record<ReverbParameterId, number>>;
  onParameterChange?: (id: ReverbParameterId, value: number) => void;
}

const HELP: Partial<Record<ReverbParameterId, string>> = {
  mode: "Process the summed Mid signal or the stereo Side signal. Mono input produces no Side reverb.",
  high_cut: "Removes high frequencies before they enter the reverb.",
  low_cut: "Removes low-frequency rumble before it enters the reverb.",
  predelay_ms: "Time between the direct signal and the first reflection.",
  tempo_sync: "Quantizes predelay to musical divisions at the host tempo.",
  room_size: "Scales the virtual room and its reflection spacing.",
  diffusion: "Controls reflection density, from distinct echoes to a smooth tail.",
  mod_depth: "Modulates delay lengths to reduce metallic ringing.",
  mod_rate: "Sets the reverb-time modulation speed.",
  bass_multiplier: "Scales decay time below the crossover frequency.",
  bass_crossover: "Sets the boundary for the bass decay multiplier.",
  decay_s: "RT60: the time for the reverb tail to fall by 60 dB.",
  high_damping: "Sets high-frequency decay. Maximum bypasses damping.",
  dry_level: "Level of the unprocessed input signal.",
  early_level: "Level of the first room reflections.",
  wet_level: "Level of the late reverberant signal.",
  stereo_separation: "Narrows or widens the wet reverb field without changing the dry signal.",
};

const REVERB_PRESET_PARAMETER_IDS = Object.keys(REVERB_DEFAULTS).filter(
  (id): id is ReverbParameterId => id !== "tempo_bpm",
);

function formatValue(id: ReverbParameterId, value: number, tempoSync: boolean): string {
  if (id === "mode") return value >= 0.5 ? "SIDE" : "MID";
  if (id === "tempo_sync") return value >= 0.5 ? "SYNC" : "FREE";
  if (id === "mod_rate") return `${value.toFixed(2)} Hz`;
  if (id === "high_damping" && value >= 0.995) return "OFF";
  if (id === "predelay_ms" && tempoSync) {
    const divisions = ["OFF", "1/16", "1/8", "3/16", "1/4", "3/8", "1/2", "1 BAR"];
    return divisions[Math.max(0, Math.min(7, Math.round((value / 500) * 7)))];
  }
  const spec = reverbParameter(id);
  if (spec.units === "%") {
    const percent = spec.minimum < 0 ? value * 100 : value * 100;
    return `${Math.round(percent)}%`;
  }
  if (spec.units === "Hz")
    return value >= 1000 ? `${(value / 1000).toFixed(1)} kHz` : `${Math.round(value)} Hz`;
  if (spec.units === "ms") return `${Math.round(value)} ms`;
  if (spec.units === "s") return `${value.toFixed(value < 10 ? 2 : 1)} s`;
  if (spec.units === "x") return `${value.toFixed(2)}x`;
  return value.toFixed(2);
}

interface ControlProps {
  id: ReverbParameterId;
  label: string;
  value: number;
  tempoSync: boolean;
  onChange: (id: ReverbParameterId, value: number) => void;
}

function ReverbKnob({ id, label, value, tempoSync, onChange }: ControlProps): React.JSX.Element {
  const spec = reverbParameter(id);
  return (
    <Knob
      label={label}
      parameterId={id}
      value={value}
      min={spec.minimum}
      max={spec.maximum}
      step={spec.step}
      curve={spec.curve}
      formatValue={(next) => formatValue(id, next, tempoSync)}
      title={`${HELP[id] ?? label}\n${formatValue(id, value, tempoSync)}`}
      onChange={(next) => onChange(id, next)}
    />
  );
}

function ReverbFader({ id, label, value, onChange, tempoSync }: ControlProps): React.JSX.Element {
  const spec = reverbParameter(id);
  return (
    <label
      className="gridline-reverb-fader"
      data-parameter-id={id}
      data-parameter-label={label}
      title={`${HELP[id] ?? label}\n${formatValue(id, value, tempoSync)}`}
    >
      <span className="gridline-reverb-fader__track">
        <input
          aria-label={label}
          type="range"
          min={spec.minimum}
          max={spec.maximum}
          step={spec.step}
          value={value}
          onChange={(event) => onChange(id, Number(event.target.value))}
          onPointerUp={(event) => event.currentTarget.blur()}
          onKeyUp={(event) => event.currentTarget.blur()}
          onDoubleClick={() => onChange(id, spec.defaultValue)}
        />
      </span>
      <span className="gridline-reverb-fader__label">{label}</span>
      <output>{formatValue(id, value, tempoSync)}</output>
    </label>
  );
}

export function ReverbEditor({
  values = {},
  onParameterChange,
}: ReverbEditorProps): React.JSX.Element {
  const value = (id: ReverbParameterId) => values[id] ?? REVERB_DEFAULTS[id];
  const change = (id: ReverbParameterId, next: number) => onParameterChange?.(id, next);
  const tempoSync = value("tempo_sync") >= 0.5;
  const sideMode = value("mode") >= 0.5;
  const visualStyle = {
    "--room-size": value("room_size"),
    "--room-diffusion": value("diffusion"),
    "--room-decay": Math.min(1, value("decay_s") / 10),
  } as React.CSSProperties;

  return (
    <section className="gridline-reverb" aria-label="Gridline Reverb effect" style={visualStyle}>
      <div className="gridline-reverb-room">
        <PluginPresetSelector
          pluginId="audio.gridline.reverb"
          schemaVersion={REVERB_STATE_VERSION}
          values={values}
          defaults={{ ...REVERB_DEFAULTS }}
          factoryPresets={REVERB_PRESETS}
          parameterIds={REVERB_PRESET_PARAMETER_IDS}
          className="gridline-reverb-preset"
          ariaLabel="Choose Reverb preset"
          onApply={(parameters) => {
            for (const [id, next] of Object.entries(parameters)) {
              if (id !== "tempo_bpm") change(id as ReverbParameterId, next);
            }
          }}
        />
        <svg viewBox="0 0 240 244" role="img" aria-label="Wireframe reflection chamber">
          <defs>
            <linearGradient id="roomGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f1c6b7" stopOpacity=".95" />
              <stop offset="1" stopColor="#9ae5dd" stopOpacity=".48" />
            </linearGradient>
          </defs>
          <g className="gridline-reverb-room__rings">
            <ellipse cx="120" cy="58" rx="69" ry="28" />
            <ellipse cx="120" cy="79" rx="64" ry="26" />
            <ellipse cx="120" cy="104" rx="56" ry="23" />
            <ellipse cx="120" cy="131" rx="45" ry="19" />
            <ellipse cx="120" cy="157" rx="31" ry="13" />
          </g>
          <g className="gridline-reverb-room__rays">
            {[-66, -48, -30, -12, 6, 24, 42, 60].map((offset) => (
              <path
                key={offset}
                d={`M ${120 + offset} 54 Q ${120 + offset * 0.7} 112 ${120 + offset * 0.34} 166`}
              />
            ))}
          </g>
          <path
            className="gridline-reverb-room__floor"
            d="M52 59 Q120 26 188 59 L150 171 Q120 187 90 171 Z"
          />
        </svg>
        <div className="gridline-reverb-room__caption">
          <span>GRIDLINE SPACE</span>
          <strong>{sideMode ? "SIDE FIELD" : "MID CHAMBER"}</strong>
        </div>
      </div>

      <div className="gridline-reverb-mode">
        <button
          type="button"
          className={sideMode ? "is-side" : "is-mid"}
          data-parameter-id="mode"
          data-parameter-label="Processing mode"
          aria-label={`Processing mode: ${sideMode ? "Side" : "Mid"}`}
          aria-pressed={sideMode}
          title={HELP.mode}
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            change("mode", sideMode ? 0 : 1);
            event.currentTarget.blur();
          }}
        >
          <i className="gridline-reverb-mode__switch" />
          <span className="gridline-reverb-mode__label gridline-reverb-mode__label--mid">MID</span>
          <span className="gridline-reverb-mode__label gridline-reverb-mode__label--side">
            SIDE
          </span>
        </button>
        <ReverbKnob
          id="high_cut"
          label="H.CUT"
          value={value("high_cut")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <ReverbKnob
          id="low_cut"
          label="L.CUT"
          value={value("low_cut")}
          tempoSync={tempoSync}
          onChange={change}
        />
      </div>

      <div className="gridline-reverb-bank gridline-reverb-bank--space">
        <ReverbKnob
          id="predelay_ms"
          label="DELAY"
          value={value("predelay_ms")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <button
          type="button"
          className={`gridline-reverb-tempo${tempoSync ? " is-active" : ""}`}
          data-parameter-id="tempo_sync"
          data-parameter-label="Tempo Sync"
          aria-pressed={tempoSync}
          title={HELP.tempo_sync}
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            change("tempo_sync", tempoSync ? 0 : 1);
            event.currentTarget.blur();
          }}
        >
          <i className="gridline-reverb-tempo__led" />
          TEMPO
        </button>
        <ReverbKnob
          id="room_size"
          label="SIZE"
          value={value("room_size")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <ReverbKnob
          id="mod_depth"
          label="MOD"
          value={value("mod_depth")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <ReverbKnob
          id="diffusion"
          label="DIFF"
          value={value("diffusion")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <ReverbKnob
          id="mod_rate"
          label="SPEED"
          value={value("mod_rate")}
          tempoSync={tempoSync}
          onChange={change}
        />
      </div>

      <div className="gridline-reverb-bank gridline-reverb-bank--tail">
        <ReverbKnob
          id="bass_multiplier"
          label="BASS"
          value={value("bass_multiplier")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <ReverbKnob
          id="decay_s"
          label="DEC"
          value={value("decay_s")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <ReverbKnob
          id="bass_crossover"
          label="CROSS"
          value={value("bass_crossover")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <ReverbKnob
          id="high_damping"
          label="DAMP"
          value={value("high_damping")}
          tempoSync={tempoSync}
          onChange={change}
        />
        <div className="gridline-reverb-brand" aria-hidden="true">
          <span className="gridline-reverb-brand__eyebrow">GRIDLINE</span>
          <strong>REVERB</strong>
        </div>
      </div>

      <div className="gridline-reverb-output">
        <div className="gridline-reverb-faders">
          <ReverbFader
            id="dry_level"
            label="DRY"
            value={value("dry_level")}
            tempoSync={tempoSync}
            onChange={change}
          />
          <ReverbFader
            id="early_level"
            label="ER"
            value={value("early_level")}
            tempoSync={tempoSync}
            onChange={change}
          />
          <ReverbFader
            id="wet_level"
            label="WET"
            value={value("wet_level")}
            tempoSync={tempoSync}
            onChange={change}
          />
        </div>
        <div className="gridline-reverb-separation">
          <span aria-hidden="true">◀</span>
          <ReverbKnob
            id="stereo_separation"
            label="SEP"
            value={value("stereo_separation")}
            tempoSync={tempoSync}
            onChange={change}
          />
          <span aria-hidden="true">▶</span>
        </div>
      </div>
    </section>
  );
}
