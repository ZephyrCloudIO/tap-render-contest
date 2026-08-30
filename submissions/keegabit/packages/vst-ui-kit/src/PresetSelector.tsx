import { useEffect, useMemo, useState } from "react";

export const USER_PLUGIN_PRESET_STORAGE_KEY = "gridline.user-presets.v1";
export const USER_PLUGIN_PRESETS_CHANGED_EVENT = "gridline-user-presets-changed";
export const PLUGIN_PRESET_APPLY_START_EVENT = "gridline-plugin-preset-apply-start";
export const PLUGIN_PRESET_APPLY_END_EVENT = "gridline-plugin-preset-apply-end";

export interface PluginPresetDefinition<ParameterId extends string = string, Extension = unknown> {
  id: string;
  name: string;
  group?: string;
  parameters: Partial<Record<ParameterId, number>>;
  extension?: Extension;
  source?: "factory" | "user";
}

interface StoredUserPluginPreset {
  format: "gridline-user-preset";
  formatVersion: 1;
  id: string;
  pluginId: string;
  schemaVersion: number;
  name: string;
  parameters: Record<string, number>;
  extension?: Record<string, unknown>;
  updatedAt: number;
}

interface StoredUserPresetLibrary {
  formatVersion: 1;
  presets: StoredUserPluginPreset[];
}

type PresetStorageReader = Pick<Storage, "getItem">;

export interface PresetSelectorProps {
  value?: string;
  presets: readonly Pick<PluginPresetDefinition, "id" | "name" | "group" | "source">[];
  label?: string;
  ariaLabel?: string;
  className?: string;
  onChange: (id: string) => void;
}

function applyPresetSelection(id: string, onChange: (id: string) => void): void {
  if (typeof window === "undefined") {
    onChange(id);
    return;
  }
  window.dispatchEvent(
    new CustomEvent(PLUGIN_PRESET_APPLY_START_EVENT, { detail: { presetId: id } }),
  );
  try {
    onChange(id);
  } finally {
    queueMicrotask(() => {
      window.dispatchEvent(
        new CustomEvent(PLUGIN_PRESET_APPLY_END_EVENT, { detail: { presetId: id } }),
      );
    });
  }
}

export interface PluginPresetSelectorProps<ParameterId extends string, Extension = unknown> {
  pluginId: string;
  schemaVersion: number;
  values: Partial<Record<ParameterId, number>>;
  defaults: Record<ParameterId, number>;
  factoryPresets: readonly PluginPresetDefinition<ParameterId, Extension>[];
  parameterIds?: readonly ParameterId[];
  label?: string;
  ariaLabel?: string;
  className?: string;
  onApply: (
    parameters: Record<ParameterId, number>,
    preset: PluginPresetDefinition<ParameterId, Extension>,
  ) => void;
}

function isStoredPreset(value: unknown): value is StoredUserPluginPreset {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const preset = value as Partial<StoredUserPluginPreset>;
  return (
    preset.format === "gridline-user-preset" &&
    preset.formatVersion === 1 &&
    typeof preset.id === "string" &&
    typeof preset.pluginId === "string" &&
    Number.isInteger(preset.schemaVersion) &&
    typeof preset.name === "string" &&
    !!preset.parameters &&
    typeof preset.parameters === "object" &&
    !Array.isArray(preset.parameters) &&
    typeof preset.updatedAt === "number"
  );
}

export function loadUserPluginPresets<ParameterId extends string, Extension = unknown>(
  pluginId: string,
  schemaVersion: number,
  storage?: PresetStorageReader,
): PluginPresetDefinition<ParameterId, Extension>[] {
  try {
    const source = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    if (!source) return [];
    const raw = source.getItem(USER_PLUGIN_PRESET_STORAGE_KEY);
    if (!raw) return [];
    const library = JSON.parse(raw) as Partial<StoredUserPresetLibrary>;
    if (library.formatVersion !== 1 || !Array.isArray(library.presets)) return [];
    return library.presets
      .filter(isStoredPreset)
      .filter((preset) => preset.pluginId === pluginId && preset.schemaVersion === schemaVersion)
      .sort((left, right) => right.updatedAt - left.updatedAt)
      .map((preset) => ({
        id: preset.id,
        name: preset.name,
        group: "User presets",
        source: "user" as const,
        parameters: Object.fromEntries(
          Object.entries(preset.parameters).filter(
            (entry): entry is [string, number] =>
              typeof entry[1] === "number" && Number.isFinite(entry[1]),
          ),
        ) as Partial<Record<ParameterId, number>>,
        extension: preset.extension as Extension | undefined,
      }));
  } catch {
    return [];
  }
}

export function notifyUserPluginPresetsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(USER_PLUGIN_PRESETS_CHANGED_EVENT));
  }
}

export function useUserPluginPresets<ParameterId extends string, Extension = unknown>(
  pluginId: string,
  schemaVersion: number,
): readonly PluginPresetDefinition<ParameterId, Extension>[] {
  const [presets, setPresets] = useState(() =>
    loadUserPluginPresets<ParameterId, Extension>(pluginId, schemaVersion),
  );

  useEffect(() => {
    const refresh = () =>
      setPresets(loadUserPluginPresets<ParameterId, Extension>(pluginId, schemaVersion));
    const storageChanged = (event: StorageEvent) => {
      if (!event.key || event.key === USER_PLUGIN_PRESET_STORAGE_KEY) refresh();
    };
    refresh();
    window.addEventListener(USER_PLUGIN_PRESETS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", storageChanged);
    return () => {
      window.removeEventListener(USER_PLUGIN_PRESETS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", storageChanged);
    };
  }, [pluginId, schemaVersion]);

  return presets;
}

export function resolvePluginPresetParameters<ParameterId extends string>(
  defaults: Record<ParameterId, number>,
  preset: Pick<PluginPresetDefinition<ParameterId>, "parameters">,
): Record<ParameterId, number> {
  return { ...defaults, ...preset.parameters };
}

export function findMatchingPluginPresetId<ParameterId extends string>(
  values: Partial<Record<ParameterId, number>>,
  defaults: Record<ParameterId, number>,
  presets: readonly PluginPresetDefinition<ParameterId>[],
  parameterIds: readonly ParameterId[] = Object.keys(defaults) as ParameterId[],
): string | undefined {
  for (const preset of presets) {
    const resolved = resolvePluginPresetParameters(defaults, preset);
    if (
      parameterIds.every((id) => {
        const current = values[id] ?? defaults[id];
        const expected = resolved[id];
        return Math.abs(current - expected) <= Math.max(1e-6, Math.abs(expected) * 1e-6);
      })
    ) {
      return preset.id;
    }
  }
  return undefined;
}

export function PresetSelector({
  value,
  presets,
  label = "PROGRAM",
  ariaLabel = "Choose preset",
  className,
  onChange,
}: PresetSelectorProps): React.JSX.Element {
  const selectedValue = presets.some((preset) => preset.id === value) ? value : "custom";
  const currentIndex = presets.findIndex((preset) => preset.id === selectedValue);
  const cycle = (direction: -1 | 1) => {
    if (presets.length === 0) return;
    const start = currentIndex >= 0 ? currentIndex : direction > 0 ? -1 : 0;
    const nextIndex = (start + direction + presets.length) % presets.length;
    applyPresetSelection(presets[nextIndex].id, onChange);
  };
  const groups = useMemo(() => {
    const result = new Map<string, typeof presets>();
    for (const preset of presets) {
      const group = preset.group ?? (preset.source === "user" ? "User presets" : "Factory");
      result.set(group, [...(result.get(group) ?? []), preset]);
    }
    return [...result.entries()];
  }, [presets]);

  return (
    <label className={`vst-preset-selector${className ? ` ${className}` : ""}`}>
      <span>{label}</span>
      <button
        type="button"
        aria-label="Previous preset"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          cycle(-1);
          event.currentTarget.blur();
        }}
      >
        &#9664;
      </button>
      <select
        aria-label={ariaLabel}
        value={selectedValue}
        onChange={(event) => {
          if (event.currentTarget.value !== "custom") {
            applyPresetSelection(event.currentTarget.value, onChange);
          }
          event.currentTarget.blur();
        }}
      >
        {selectedValue === "custom" ? <option value="custom">CUSTOM</option> : null}
        {groups.map(([group, options]) => (
          <optgroup key={group} label={group}>
            {options.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name.toUpperCase()}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <button
        type="button"
        aria-label="Next preset"
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          cycle(1);
          event.currentTarget.blur();
        }}
      >
        &#9654;
      </button>
    </label>
  );
}

export function PluginPresetSelector<ParameterId extends string, Extension = unknown>({
  pluginId,
  schemaVersion,
  values,
  defaults,
  factoryPresets,
  parameterIds,
  label,
  ariaLabel,
  className,
  onApply,
}: PluginPresetSelectorProps<ParameterId, Extension>): React.JSX.Element {
  const userPresets = useUserPluginPresets<ParameterId, Extension>(pluginId, schemaVersion);
  const [preferredPresetId, setPreferredPresetId] = useState<string>();
  const presets = useMemo(
    () => [
      ...factoryPresets.map((preset) => ({
        ...preset,
        group: preset.group ?? "Factory",
        source: "factory" as const,
      })),
      ...userPresets,
    ],
    [factoryPresets, userPresets],
  );
  const matchedPresetId = findMatchingPluginPresetId(values, defaults, presets, parameterIds);
  const preferredPreset = presets.find((preset) => preset.id === preferredPresetId);
  const preferredStillMatches = preferredPreset
    ? findMatchingPluginPresetId(values, defaults, [preferredPreset], parameterIds) ===
      preferredPreset.id
    : false;
  const value = preferredStillMatches ? preferredPresetId : matchedPresetId;

  return (
    <PresetSelector
      value={value}
      presets={presets}
      label={label}
      ariaLabel={ariaLabel}
      className={className}
      onChange={(id) => {
        const preset = presets.find((candidate) => candidate.id === id);
        if (preset) {
          setPreferredPresetId(id);
          onApply(resolvePluginPresetParameters(defaults, preset), preset);
        }
      }}
    />
  );
}
