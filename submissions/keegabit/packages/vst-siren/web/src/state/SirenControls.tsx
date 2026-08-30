import type { LfoCurvePoint } from "@tap-daw/ui";
import {
  createContext,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { SirenLfoShapes, SirenModulationRoute } from "../modulation/modulationTypes";
import type { SirenPreset } from "../presets/presetTypes";

export type { ModulationPolarity, SirenModulationRoute } from "../modulation/modulationTypes";

export type SirenControlValue = number | boolean | string | readonly LfoCurvePoint[];

function normalizeSirenControlValue(id: string, value: SirenControlValue): SirenControlValue {
  if (id.endsWith("_mode") && typeof value === "number") {
    return value < 0.5 ? "trigger" : value < 1.5 ? "envelope" : "free";
  }
  return value;
}

function defaultLfoPoints(prefix: string): readonly LfoCurvePoint[] {
  return [
    { id: `${prefix}-a`, x: 0, y: 0, curve: 0 },
    { id: `${prefix}-b`, x: 0.5, y: 1, curve: 0 },
    { id: `${prefix}-c`, x: 1, y: 0, curve: 0 },
  ];
}

export const SIREN_INITIAL_VALUES: Record<string, SirenControlValue> = {
  osc_a_enabled: true,
  osc_a_wavetable: 2,
  osc_a_position: 1,
  osc_a_level: 0.8,
  osc_a_unison: 1,
  osc_a_detune: 0.18,
  osc_a_blend: 0.74,
  osc_a_phase: 0.5,
  osc_a_random: 0.12,
  osc_a_pan: 0,
  osc_a_octave: 0,
  osc_a_semitone: 0,
  osc_b_enabled: false,
  osc_b_wavetable: 2,
  osc_b_position: 1,
  osc_b_level: 0.48,
  osc_b_unison: 1,
  osc_b_detune: 0.27,
  osc_b_blend: 0.58,
  osc_b_phase: 0.35,
  osc_b_random: 0.34,
  osc_b_pan: 0,
  osc_b_octave: 0,
  osc_b_semitone: 0,
  filter_enabled: false,
  filter_type: 0,
  filter_cutoff: 12400,
  filter_resonance: 0.24,
  filter_pan: 0,
  filter_drive: 0.08,
  filter_fat: 0.12,
  filter_mix: 1,
  filter_route_a: true,
  filter_route_b: true,
  filter_route_noise: false,
  filter_route_sub: true,
  sub_enabled: false,
  sub_waveform: 0,
  sub_octave: -1,
  sub_pan: 0,
  sub_level: 0.2,
  noise_enabled: false,
  noise_type: 0,
  noise_phase: 0.42,
  noise_random: 0.56,
  noise_pitch: 0,
  noise_pan: 0,
  noise_level: 0.08,
  amp_attack: 0.0005,
  amp_hold: 0,
  amp_decay: 1,
  amp_sustain: 1,
  amp_release: 0.015,
  env_2_attack: 0.08,
  env_2_hold: 0,
  env_2_decay: 0.72,
  env_2_sustain: 0.35,
  env_2_release: 0.64,
  env_3_attack: 0.24,
  env_3_hold: 0,
  env_3_decay: 1.1,
  env_3_sustain: 0.16,
  env_3_release: 1.4,
  macro_1: 0,
  macro_2: 0,
  macro_3: 0,
  macro_4: 0,
  portamento_time: 0.08,
  lfo_1_rate: 2,
  lfo_1_mode: "free",
  lfo_1_bpm: true,
  lfo_1_anchor: true,
  lfo_1_triplet: false,
  lfo_1_dotted: false,
  lfo_1_grid: 8,
  lfo_1_points: defaultLfoPoints("lfo-1"),
  lfo_1_rise: 0,
  lfo_1_delay: 0,
  lfo_1_smooth: 0,
  lfo_2_rate: 2,
  lfo_2_mode: "free",
  lfo_2_bpm: true,
  lfo_2_anchor: true,
  lfo_2_triplet: false,
  lfo_2_dotted: false,
  lfo_2_grid: 8,
  lfo_2_points: defaultLfoPoints("lfo-2"),
  lfo_2_rise: 0,
  lfo_2_delay: 0,
  lfo_2_smooth: 0,
  lfo_3_rate: 2,
  lfo_3_mode: "free",
  lfo_3_bpm: true,
  lfo_3_anchor: true,
  lfo_3_triplet: false,
  lfo_3_dotted: false,
  lfo_3_grid: 8,
  lfo_3_points: defaultLfoPoints("lfo-3"),
  lfo_3_rise: 0,
  lfo_3_delay: 0,
  lfo_3_smooth: 0,
  lfo_4_rate: 2,
  lfo_4_mode: "free",
  lfo_4_bpm: true,
  lfo_4_anchor: true,
  lfo_4_triplet: false,
  lfo_4_dotted: false,
  lfo_4_grid: 8,
  lfo_4_points: defaultLfoPoints("lfo-4"),
  lfo_4_rise: 0,
  lfo_4_delay: 0,
  lfo_4_smooth: 0,
  output_gain: -6,
};

let nextModulationRouteId = 1;

function createModulationRoute(sourceId = "none", destinationId = "none"): SirenModulationRoute {
  return {
    id: `mod-route-${nextModulationRouteId++}`,
    sourceId,
    destinationId,
    bypassed: false,
    amount: 0.5,
    sourceCurve: 0,
    polarity: "bipolar",
    auxiliarySourceId: "none",
    auxiliaryAmount: 0,
    outputCurve: 0,
  };
}

interface SirenControlsValue {
  values: Record<string, SirenControlValue>;
  routes: readonly SirenModulationRoute[];
  number: (id: string) => number;
  boolean: (id: string) => boolean;
  string: (id: string) => string;
  points: (id: string) => readonly LfoCurvePoint[];
  setValue: (id: string, value: SirenControlValue) => void;
  resetValue: (id: string) => void;
  addModulationRoute: () => void;
  assignModulation: (sourceId: string, destinationId: string) => void;
  updateModulation: (id: string, next: Partial<SirenModulationRoute>) => void;
  removeModulation: (id: string) => void;
  removeModulationsFor: (destinationId: string) => void;
  removeModulationsFrom: (sourceId: string) => void;
  setModulationsBypassedFrom: (sourceId: string, bypassed: boolean) => void;
  hasModulation: (destinationId: string) => boolean;
  readLfoPhase: (index: number) => number;
  readAudioActive: () => boolean;
  currentPresetId: string;
  loadPreset: (preset: SirenPreset) => void;
}

const SirenControlsContext = createContext<SirenControlsValue | null>(null);

export interface SirenControlsProviderProps extends PropsWithChildren {
  initialValues?: Partial<Record<string, SirenControlValue>>;
  initialRoutes?: readonly SirenModulationRoute[];
  initialLfoShapes?: SirenLfoShapes;
  onParameterChange?: (id: string, value: number) => void;
  onModulationChange?: (routes: readonly SirenModulationRoute[], lfoShapes: SirenLfoShapes) => void;
  getLfoPhases?: () => ArrayLike<number>;
  getAudioActive?: () => boolean;
  stateSyncTarget?: EventTarget;
  stateSyncEvent?: string;
}

export function SirenControlsProvider({
  initialValues,
  initialRoutes,
  initialLfoShapes,
  onParameterChange,
  onModulationChange,
  getLfoPhases,
  getAudioActive,
  stateSyncTarget,
  stateSyncEvent,
  children,
}: SirenControlsProviderProps): React.JSX.Element {
  const [values, setValues] = useState<Record<string, SirenControlValue>>(() => {
    const restored = { ...SIREN_INITIAL_VALUES };
    for (const [id, value] of Object.entries(initialValues ?? {})) {
      if (value !== undefined) restored[id] = normalizeSirenControlValue(id, value);
    }
    initialLfoShapes?.slice(0, 4).forEach((points, index) => {
      restored[`lfo_${index + 1}_points`] = points.map((point, pointIndex) => ({
        id: `restored-lfo-${index + 1}-${pointIndex}`,
        ...point,
      }));
    });
    return restored;
  });
  const [routes, setRoutes] = useState<readonly SirenModulationRoute[]>(() =>
    (initialRoutes ?? []).map((route) => ({ ...route })),
  );
  const [currentPresetId, setCurrentPresetId] = useState("init");
  useEffect(() => {
    if (!stateSyncTarget || !stateSyncEvent) return;
    const synchronize = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          parameters: Record<string, number>;
          routes: readonly SirenModulationRoute[];
          lfoShapes: SirenLfoShapes;
        }>
      ).detail;
      if (!detail) return;
      const nextValues: Record<string, SirenControlValue> = {
        ...SIREN_INITIAL_VALUES,
        ...Object.fromEntries(
          Object.entries(detail.parameters).map(([id, value]) => [
            id,
            normalizeSirenControlValue(id, value),
          ]),
        ),
      };
      detail.lfoShapes.slice(0, 4).forEach((points, index) => {
        nextValues[`lfo_${index + 1}_points`] = points.map((point, pointIndex) => ({
          id: `user-preset-lfo-${index + 1}-${pointIndex}`,
          ...point,
        }));
      });
      setValues(nextValues);
      setRoutes(detail.routes.map((route) => ({ ...route })));
      setCurrentPresetId("user");
    };
    stateSyncTarget.addEventListener(stateSyncEvent, synchronize);
    return () => stateSyncTarget.removeEventListener(stateSyncEvent, synchronize);
  }, [stateSyncEvent, stateSyncTarget]);
  const lfoShapes = useMemo<SirenLfoShapes>(
    () =>
      [values.lfo_1_points, values.lfo_2_points, values.lfo_3_points, values.lfo_4_points].map(
        (value) =>
          Array.isArray(value)
            ? (value as readonly LfoCurvePoint[]).map((point) => ({
                x: point.x,
                y: point.y,
                curve: point.curve ?? 0,
              }))
            : [],
      ),
    [values.lfo_1_points, values.lfo_2_points, values.lfo_3_points, values.lfo_4_points],
  );

  useEffect(() => {
    onModulationChange?.(routes, lfoShapes);
  }, [lfoShapes, onModulationChange, routes]);
  const context = useMemo<SirenControlsValue>(
    () => ({
      values,
      routes,
      number: (id) => Number(values[id] ?? 0),
      boolean: (id) => Boolean(values[id]),
      string: (id) => String(values[id] ?? ""),
      points: (id) => {
        const value = values[id];
        return Array.isArray(value) ? (value as readonly LfoCurvePoint[]) : [];
      },
      setValue: (id, value) => {
        setValues((current) => ({ ...current, [id]: value }));
        if (typeof value === "number") onParameterChange?.(id, value);
        if (typeof value === "boolean") onParameterChange?.(id, value ? 1 : 0);
        if (typeof value === "string" && id.endsWith("_mode")) {
          const modeValue = value === "trigger" ? 0 : value === "envelope" ? 1 : 2;
          onParameterChange?.(id, modeValue);
        }
      },
      resetValue: (id) => {
        const value = SIREN_INITIAL_VALUES[id];
        if (value === undefined) return;
        setValues((current) => ({ ...current, [id]: value }));
        if (typeof value === "number") onParameterChange?.(id, value);
        if (typeof value === "boolean") onParameterChange?.(id, value ? 1 : 0);
      },
      addModulationRoute: () => {
        setRoutes((current) =>
          current.length >= 16 ? current : [...current, createModulationRoute()],
        );
      },
      assignModulation: (sourceId, destinationId) => {
        if (sourceId === "none" || destinationId === "none") return;
        setRoutes((current) => {
          if (
            current.some(
              (route) => route.sourceId === sourceId && route.destinationId === destinationId,
            )
          ) {
            return current;
          }
          if (current.length >= 16) return current;
          return [...current, createModulationRoute(sourceId, destinationId)];
        });
      },
      updateModulation: (id, next) => {
        setRoutes((current) =>
          current.map((route) => (route.id === id ? { ...route, ...next } : route)),
        );
      },
      removeModulation: (id) => {
        setRoutes((current) => current.filter((route) => route.id !== id));
      },
      removeModulationsFor: (destinationId) => {
        setRoutes((current) => current.filter((route) => route.destinationId !== destinationId));
      },
      removeModulationsFrom: (sourceId) => {
        setRoutes((current) => current.filter((route) => route.sourceId !== sourceId));
      },
      setModulationsBypassedFrom: (sourceId, bypassed) => {
        setRoutes((current) =>
          current.map((route) => (route.sourceId === sourceId ? { ...route, bypassed } : route)),
        );
      },
      hasModulation: (destinationId) =>
        routes.some((route) => route.destinationId === destinationId),
      readLfoPhase: (index) => Number(getLfoPhases?.()[index] ?? 0),
      readAudioActive: () => getAudioActive?.() ?? false,
      currentPresetId,
      loadPreset: (preset) => {
        if (preset.schemaVersion !== 9) return;
        const nextValues = Object.fromEntries(
          Object.entries({ ...SIREN_INITIAL_VALUES, ...preset.values }).map(([id, value]) => [
            id,
            Array.isArray(value)
              ? (value as readonly LfoCurvePoint[]).map((point) => ({ ...point }))
              : normalizeSirenControlValue(id, value),
          ]),
        );
        setValues(nextValues);
        setRoutes(preset.routes.map((presetRoute) => ({ ...presetRoute })));
        setCurrentPresetId(preset.id);
        for (const [id, value] of Object.entries(nextValues)) {
          if (typeof value === "number") onParameterChange?.(id, value);
          else if (typeof value === "boolean") onParameterChange?.(id, value ? 1 : 0);
          else if (typeof value === "string" && id.endsWith("_mode")) {
            const modeValue = value === "trigger" ? 0 : value === "envelope" ? 1 : 2;
            onParameterChange?.(id, modeValue);
          }
        }
      },
    }),
    [currentPresetId, getAudioActive, getLfoPhases, onParameterChange, routes, values],
  );

  return <SirenControlsContext.Provider value={context}>{children}</SirenControlsContext.Provider>;
}

export function useSirenControls(): SirenControlsValue {
  const context = useContext(SirenControlsContext);
  if (!context) throw new Error("Siren controls must be used inside SirenControlsProvider.");
  return context;
}
