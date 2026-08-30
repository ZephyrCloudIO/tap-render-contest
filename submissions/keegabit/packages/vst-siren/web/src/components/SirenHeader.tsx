import { Button, SegmentedTabs } from "@tap-daw/ui";
import { type PluginPresetDefinition, PluginPresetSelector } from "@tap-daw/vst-ui-kit";
import type { SirenLfoShapes, SirenModulationRoute } from "../modulation/modulationTypes";
import {
  SIREN_STATE_SCHEMA_VERSION,
  SIREN_WAM_PARAMETER_IDS,
  SIREN_WAM_PARAMETERS,
} from "../parameters";
import { getSirenPreset, SIREN_PRESETS } from "../presets/presetCatalog";
import type { SirenPreset, SirenPresetValue } from "../presets/presetTypes";
import { useSirenControls } from "../state/SirenControls";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

export const SIREN_PAGES = ["Sound", "Matrix", "FX", "Global"] as const;
export type SirenPage = (typeof SIREN_PAGES)[number];

interface SirenHeaderProps {
  page: SirenPage;
  onPageChange: (page: SirenPage) => void;
}

interface SirenUserPresetExtension {
  routes?: readonly SirenModulationRoute[];
  lfoShapes?: SirenLfoShapes;
}

const SIREN_DEFAULT_PARAMETERS = Object.fromEntries(
  SIREN_WAM_PARAMETERS.map((parameter) => [parameter.id, parameter.defaultValue]),
) as Record<string, number>;

function toWamParameterValue(id: string, value: SirenPresetValue | undefined): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && id.endsWith("_mode")) {
    return value === "trigger" ? 0 : value === "envelope" ? 1 : 2;
  }
  return undefined;
}

function presetLfoShapes(preset: SirenPreset): SirenLfoShapes {
  return Array.from({ length: 4 }, (_, index) => {
    const value = preset.values[`lfo_${index + 1}_points`];
    return Array.isArray(value)
      ? value.map((point) => ({ x: point.x, y: point.y, curve: point.curve ?? 0 }))
      : [];
  });
}

const SIREN_FACTORY_PRESETS: readonly PluginPresetDefinition<string, SirenUserPresetExtension>[] =
  SIREN_PRESETS.map((preset) => ({
    id: preset.id,
    name: preset.name,
    group: preset.bank,
    parameters: Object.fromEntries(
      SIREN_WAM_PARAMETERS.map((parameter) => [
        parameter.id,
        toWamParameterValue(parameter.id, preset.values[parameter.id]) ?? parameter.defaultValue,
      ]),
    ),
    extension: { routes: preset.routes, lfoShapes: presetLfoShapes(preset) },
  }));

export function SirenHeader({ page, onPageChange }: SirenHeaderProps): React.JSX.Element {
  const { values, number, setValue, loadPreset } = useSirenControls();
  const initPreset = getSirenPreset("init");
  const currentParameters = Object.fromEntries(
    SIREN_WAM_PARAMETERS.map((parameter) => [
      parameter.id,
      toWamParameterValue(parameter.id, values[parameter.id]) ?? parameter.defaultValue,
    ]),
  ) as Record<string, number>;
  const applyPreset = (
    parameters: Record<string, number>,
    presetDefinition: PluginPresetDefinition<string, SirenUserPresetExtension>,
  ) => {
    const factoryPreset = SIREN_PRESETS.find((preset) => preset.id === presetDefinition.id);
    if (factoryPreset) {
      loadPreset(factoryPreset);
      return;
    }
    const presetValues: Record<string, SirenPresetValue> = { ...parameters };
    presetDefinition.extension?.lfoShapes?.slice(0, 4).forEach((points, index) => {
      presetValues[`lfo_${index + 1}_points`] = points.map((point, pointIndex) => ({
        id: `${presetDefinition.id}-lfo-${index + 1}-${pointIndex}`,
        ...point,
      }));
    });
    loadPreset({
      schemaVersion: SIREN_STATE_SCHEMA_VERSION,
      id: presetDefinition.id,
      name: presetDefinition.name,
      bank: "User presets",
      description: "Custom Gridline preset",
      values: presetValues,
      routes: presetDefinition.extension?.routes ?? [],
    });
  };
  return (
    <header className="siren-header">
      <div className="siren-brand">
        <svg viewBox="0 0 52 52" aria-hidden="true">
          <path d="M8 34C16 34 16 18 26 18s10 16 18 16M8 26c8 0 8-10 18-10s10 10 18 10M8 42c8 0 8-18 18-18s10 18 18 18" />
        </svg>
        <div>
          <strong>SIREN</strong>
          <span>WAVETABLE INSTRUMENT</span>
        </div>
      </div>
      <SegmentedTabs value={page} items={SIREN_PAGES} onChange={onPageChange} />
      <div className="siren-preset">
        <Button
          variant="minimal"
          className="siren-preset__init"
          aria-label="Reset Siren to Init"
          title="Reset Siren to Init"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => loadPreset(initPreset)}
        >
          INIT
        </Button>
        <PluginPresetSelector
          pluginId="audio.gridline.siren"
          schemaVersion={SIREN_STATE_SCHEMA_VERSION}
          values={currentParameters}
          defaults={SIREN_DEFAULT_PARAMETERS}
          factoryPresets={SIREN_FACTORY_PRESETS}
          parameterIds={SIREN_WAM_PARAMETER_IDS}
          ariaLabel="Choose Siren preset"
          className="siren-preset__browser"
          onApply={applyPreset}
        />
      </div>
      <Knob
        label="Porto"
        parameterId="portamento_time"
        value={number("portamento_time")}
        min={0}
        max={2}
        step={0.001}
        unit="s"
        onChange={(value) => setValue("portamento_time", value)}
      />
      <Knob
        label="Master"
        parameterId="output_gain"
        value={number("output_gain")}
        min={-48}
        max={6}
        step={0.1}
        unit="dB"
        onChange={(value) => setValue("output_gain", value)}
      />
    </header>
  );
}
