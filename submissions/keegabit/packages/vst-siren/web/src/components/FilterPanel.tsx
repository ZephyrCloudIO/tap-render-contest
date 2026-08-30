import { FilterResponsePreview, HierarchicalMenu, Panel, ToggleSwitch } from "@tap-daw/ui";
import { getSirenFilter, SIREN_FILTER_GROUPS } from "../filters/filterCatalog";
import { useSirenControls } from "../state/SirenControls";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

export function FilterPanel(): React.JSX.Element {
  const { number, boolean, setValue } = useSirenControls();
  const enabled = boolean("filter_enabled");
  const filter = getSirenFilter(number("filter_type"));
  return (
    <Panel
      title="FILTER"
      eyebrow="Dual-state contour"
      enabled={enabled}
      accent="#f6bd60"
      className="siren-filter"
      actions={
        <ToggleSwitch
          compact
          label="On"
          parameterId="filter_enabled"
          checked={enabled}
          onChange={(value) => setValue("filter_enabled", value)}
        />
      }
    >
      <HierarchicalMenu
        label="Choose filter type"
        parameterId="filter_type"
        groups={SIREN_FILTER_GROUPS}
        value={filter.id}
        detail="Siren filter shape"
        className="siren-filter__selector"
        onChange={(value) => setValue("filter_type", Number(value))}
      />
      <FilterResponsePreview
        cutoff={number("filter_cutoff")}
        resonance={number("filter_resonance")}
        shape={filter.shape}
        label={filter.label}
        accent="#f6bd60"
      />
      <div className="siren-filter__routing">
        {[
          ["A", "filter_route_a"],
          ["B", "filter_route_b"],
          ["N", "filter_route_noise"],
          ["S", "filter_route_sub"],
        ].map(([label, id]) => (
          <ToggleSwitch
            key={id}
            compact
            label={label}
            parameterId={id}
            checked={boolean(id)}
            onChange={(value) => setValue(id, value)}
          />
        ))}
      </div>
      <div className="siren-control-grid siren-control-grid--three">
        <Knob
          size="small"
          label="Cutoff"
          parameterId="filter_cutoff"
          value={number("filter_cutoff")}
          min={20}
          max={20000}
          step={1}
          unit="Hz"
          onChange={(value) => setValue("filter_cutoff", value)}
        />
        <Knob
          size="small"
          label="Res"
          parameterId="filter_resonance"
          value={number("filter_resonance")}
          onChange={(value) => setValue("filter_resonance", value)}
        />
        <Knob
          size="small"
          label="Pan"
          parameterId="filter_pan"
          value={number("filter_pan")}
          min={-1}
          max={1}
          onChange={(value) => setValue("filter_pan", value)}
        />
        <Knob
          size="small"
          label="Drive"
          parameterId="filter_drive"
          value={number("filter_drive")}
          onChange={(value) => setValue("filter_drive", value)}
        />
        <Knob
          size="small"
          label="Body"
          parameterId="filter_fat"
          value={number("filter_fat")}
          onChange={(value) => setValue("filter_fat", value)}
        />
        <Knob
          size="small"
          label="Mix"
          parameterId="filter_mix"
          value={number("filter_mix")}
          onChange={(value) => setValue("filter_mix", value)}
        />
      </div>
    </Panel>
  );
}
