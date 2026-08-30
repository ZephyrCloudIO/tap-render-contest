import {
  notifyUserPluginPresetsChanged,
  USER_PLUGIN_PRESET_STORAGE_KEY,
} from "@tap-daw/vst-ui-kit";

export const USER_PRESET_FORMAT = "gridline-user-preset" as const;
export const USER_PRESET_FORMAT_VERSION = 1 as const;
export const USER_PRESET_STORAGE_KEY = USER_PLUGIN_PRESET_STORAGE_KEY;

export interface UserPresetSyncState {
  cloudId?: string;
  syncedAt?: number;
  revision?: string;
}

export interface UserPluginPreset {
  format: typeof USER_PRESET_FORMAT;
  formatVersion: typeof USER_PRESET_FORMAT_VERSION;
  id: string;
  pluginId: string;
  pluginName: string;
  pluginKind: "effect" | "instrument";
  schemaVersion: number;
  name: string;
  parameters: Record<string, number>;
  extension?: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  sync?: UserPresetSyncState;
}

export interface PluginPresetTarget {
  id: string;
  label: string;
  pluginId: string;
  pluginName: string;
  pluginKind: "effect" | "instrument";
  schemaVersion: number;
  parameters: Record<string, number>;
  extension?: Record<string, unknown>;
}

interface UserPresetLibrary {
  formatVersion: typeof USER_PRESET_FORMAT_VERSION;
  presets: UserPluginPreset[];
}

type PresetStorage = Pick<Storage, "getItem" | "setItem">;

function finiteParameters(parameters: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(parameters).filter((entry): entry is [string, number] => {
      const [id, value] = entry;
      return id.length > 0 && typeof value === "number" && Number.isFinite(value);
    }),
  );
}

function isUserPluginPreset(value: unknown): value is UserPluginPreset {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const preset = value as Partial<UserPluginPreset>;
  return (
    preset.format === USER_PRESET_FORMAT &&
    preset.formatVersion === USER_PRESET_FORMAT_VERSION &&
    typeof preset.id === "string" &&
    typeof preset.pluginId === "string" &&
    typeof preset.pluginName === "string" &&
    (preset.pluginKind === "effect" || preset.pluginKind === "instrument") &&
    typeof preset.schemaVersion === "number" &&
    Number.isInteger(preset.schemaVersion) &&
    preset.schemaVersion > 0 &&
    typeof preset.name === "string" &&
    preset.name.trim().length > 0 &&
    !!preset.parameters &&
    typeof preset.parameters === "object" &&
    !Array.isArray(preset.parameters) &&
    typeof preset.createdAt === "number" &&
    typeof preset.updatedAt === "number"
  );
}

export function loadUserPresets(storage: PresetStorage = localStorage): UserPluginPreset[] {
  try {
    const raw = storage.getItem(USER_PRESET_STORAGE_KEY);
    if (!raw) return [];
    const library = JSON.parse(raw) as Partial<UserPresetLibrary>;
    if (library.formatVersion !== USER_PRESET_FORMAT_VERSION || !Array.isArray(library.presets)) {
      return [];
    }
    return library.presets
      .filter(isUserPluginPreset)
      .map((preset) => ({
        ...preset,
        name: preset.name.trim(),
        parameters: finiteParameters(preset.parameters),
      }))
      .sort((left, right) => right.updatedAt - left.updatedAt);
  } catch {
    return [];
  }
}

export function saveUserPresets(
  presets: readonly UserPluginPreset[],
  storage: PresetStorage = localStorage,
): void {
  const library: UserPresetLibrary = {
    formatVersion: USER_PRESET_FORMAT_VERSION,
    presets: [...presets],
  };
  storage.setItem(USER_PRESET_STORAGE_KEY, JSON.stringify(library));
  if (typeof window !== "undefined" && storage === window.localStorage) {
    notifyUserPluginPresetsChanged();
  }
}

export function createUserPreset(
  target: PluginPresetTarget,
  name: string,
  now = Date.now(),
  id: string = crypto.randomUUID(),
): UserPluginPreset {
  const trimmedName = name.trim();
  if (!trimmedName) throw new Error("Preset name cannot be empty.");
  return {
    format: USER_PRESET_FORMAT,
    formatVersion: USER_PRESET_FORMAT_VERSION,
    id: `preset-${id}`,
    pluginId: target.pluginId,
    pluginName: target.pluginName,
    pluginKind: target.pluginKind,
    schemaVersion: target.schemaVersion,
    name: trimmedName,
    parameters: finiteParameters(target.parameters),
    ...(target.extension ? { extension: structuredClone(target.extension) } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

export function presetCanLoadInto(preset: UserPluginPreset, target: PluginPresetTarget): boolean {
  return preset.pluginId === target.pluginId && preset.schemaVersion === target.schemaVersion;
}
