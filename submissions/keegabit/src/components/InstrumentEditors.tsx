import { SamplerModule } from "@tap-daw/sampler";
import { MONOLITE_PARAMETERS } from "@tap-daw/vst-monolite/parameters";
import { SIMPLE_SYNTH_PARAMETERS } from "@tap-daw/vst-simple-synth/parameters";
import { SIREN_EDITOR_SIZE } from "@tap-daw/vst-siren/metadata";
import { SIREN_WAM_PARAMETERS } from "@tap-daw/vst-siren/parameters";
import {
  PARAMETER_CONTEXT_REQUEST_EVENT,
  type ParameterContextTarget,
  type WamParameterActionDefinition,
} from "@tap-daw/vst-ui-kit";
import { WEBLER_PARAMETERS, WeblerEditor, type WeblerParameterId } from "@tap-daw/vst-webler";
import { useEffect, useRef, useState } from "react";
import type { AudioEngine } from "../audioEngine";
import { automationValueAtStep } from "../automation";
import type { DawProject, Track } from "../model";
import { usePlayheadStep } from "../playheadStore";
import { getSample } from "../storage";

interface TrackEditorProps {
  track: Track;
  updateTrack: (trackId: string, recipe: (draft: Track) => void) => void;
}

export type OpenParameterMenu = (
  target: ParameterContextTarget,
  parameter: WamParameterActionDefinition,
  currentValue: number,
  setValue: (value: number) => void,
) => void;

const BASIC_SYNTH_WAVEFORMS: readonly OscillatorType[] = ["sine", "sawtooth", "square", "triangle"];
const BASIC_SYNTH_NUMERIC_PARAMETERS = new Set([
  "attack",
  "decay",
  "sustain",
  "release",
  "cutoff",
  "resonance",
  "gain",
  "portamento_time",
]);

function applyBasicSynthParameter(track: Track, id: string, value: number): void {
  if (id === "waveform") {
    track.synth.waveform =
      BASIC_SYNTH_WAVEFORMS[Math.max(0, Math.min(3, Math.round(value)))] ?? "sawtooth";
    return;
  }
  if (BASIC_SYNTH_NUMERIC_PARAMETERS.has(id)) {
    if (id === "portamento_time") {
      track.synth.portamentoTime = value;
      return;
    }
    track.synth[
      id as "attack" | "decay" | "sustain" | "release" | "cutoff" | "resonance" | "gain"
    ] = value;
  }
}

export function SirenTrackControls({
  project,
  track,
  audioEngine,
  editorScale,
  updateTrack,
  onOpenParameterMenu,
}: {
  project: DawProject;
  track: Track;
  audioEngine: AudioEngine;
  editorScale: number;
  updateTrack: TrackEditorProps["updateTrack"];
  onOpenParameterMenu: OpenParameterMenu;
}): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef({ project, track });
  const updateTrackRef = useRef(updateTrack);
  const openParameterMenuRef = useRef(onOpenParameterMenu);
  const viewport = useRef<HTMLDivElement>(null);
  instance.current = { project, track };
  updateTrackRef.current = updateTrack;
  openParameterMenuRef.current = onOpenParameterMenu;
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const { project: currentProject, track: currentTrack } = instance.current;
    let active = true;
    let gui: HTMLElement | null = null;
    const onContextRequest = (event: Event) => {
      event.preventDefault();
      const target = (event as CustomEvent<ParameterContextTarget>).detail;
      const definition = SIREN_WAM_PARAMETERS.find(
        (parameter) => parameter.id === target.parameterId,
      );
      if (!definition) return;
      const setValue = (value: number) => {
        const state = instance.current.track.synth.siren;
        if (!state) return;
        const nextState = {
          ...state,
          parameters: { ...state.parameters, [definition.id]: value },
        };
        updateTrackRef.current(currentTrack.id, (draft) => {
          draft.synth.siren = nextState;
        });
        void audioEngine.setSirenState(instance.current.project, instance.current.track, nextState);
      };
      openParameterMenuRef.current(
        target,
        {
          id: definition.id,
          label: definition.label,
          defaultValue: definition.defaultValue,
          minValue: definition.minValue,
          maxValue: definition.maxValue,
          automatable: true,
        },
        instance.current.track.synth.siren?.parameters[definition.id] ?? definition.defaultValue,
        setValue,
      );
    };
    void audioEngine
      .createSirenGui(currentProject, currentTrack, (state) => {
        updateTrackRef.current(currentTrack.id, (draft) => {
          draft.synth.siren = state;
        });
      })
      .then((element) => {
        gui = element;
        if (!active) return;
        element.addEventListener(PARAMETER_CONTEXT_REQUEST_EVENT, onContextRequest);
        host.current?.replaceChildren(element);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        console.error("Unable to initialize the Siren channel", error);
        if (active) setStatus("error");
      });
    return () => {
      active = false;
      gui?.removeEventListener(PARAMETER_CONTEXT_REQUEST_EVENT, onContextRequest);
      gui?.remove();
    };
  }, [audioEngine]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const fitEditor = () => {
      const scale = Math.max(
        0.1,
        Math.min(
          element.clientWidth / SIREN_EDITOR_SIZE.width,
          element.clientHeight / SIREN_EDITOR_SIZE.height,
        ),
      );
      element.style.setProperty("--siren-ui-scale", scale.toFixed(5));
    };
    const resizeObserver = new ResizeObserver(fitEditor);
    resizeObserver.observe(element);
    fitEditor();
    return () => resizeObserver.disconnect();
  }, []);

  return (
    <div
      ref={viewport}
      className="siren-channel-editor"
      style={{ "--siren-ui-scale": editorScale } as React.CSSProperties}
    >
      {status === "loading" && <div className="siren-channel-status">Loading Siren WAM2…</div>}
      {status === "error" && (
        <div className="siren-channel-status is-error">
          Siren could not start. Click the channel again to retry.
        </div>
      )}
      <div ref={host} className="siren-channel-gui" />
    </div>
  );
}

export function SamplerTrackControls({
  track,
  onPreview,
  onSampleDrop,
  onImport,
  updateTrack,
}: TrackEditorProps & {
  onPreview: () => void;
  onSampleDrop: (sampleId: string) => void;
  onImport: () => void;
}): React.JSX.Element {
  return (
    <SamplerModule
      sampleId={track.sampleId}
      sampleName={track.sampleName}
      settings={track.synth.sampler}
      loadSample={getSample}
      onSampleDrop={onSampleDrop}
      onPreview={onPreview}
      onImport={onImport}
      onSettingsChange={(settings) =>
        updateTrack(track.id, (draft) => {
          draft.synth.sampler = settings;
        })
      }
    />
  );
}

export function WeblerTrackControls({
  project,
  track,
  audioEngine,
  editorScale,
  playing,
  updateTrack,
  onOpenParameterMenu,
}: TrackEditorProps & {
  project: DawProject;
  audioEngine: AudioEngine;
  editorScale: number;
  playing: boolean;
  onOpenParameterMenu: OpenParameterMenu;
}): React.JSX.Element {
  const parameters = track.synth.webler?.parameters ?? {};
  const playheadStep = usePlayheadStep();
  const displayParameters = { ...parameters };
  if (playing) {
    const playlistTracks = project.playlistTracks ?? [];
    const soloActive = playlistTracks.some((lane) => lane.solo);
    for (const item of project.playlistAutomationItems ?? []) {
      if (
        item.target.kind !== "instrument" ||
        item.target.trackId !== track.id ||
        item.target.pluginId !== "audio.gridline.webler"
      )
        continue;
      const lane = playlistTracks[item.lane];
      if (lane?.muted || (soloActive && !lane?.solo)) continue;
      const value = automationValueAtStep(item, playheadStep);
      if (value !== undefined)
        displayParameters[item.target.parameterId as WeblerParameterId] = value;
    }
  }
  const setParameter = (id: WeblerParameterId, nextValue: number): void => {
    updateTrack(track.id, (draft) => {
      draft.synth.webler ??= { parameters: {}, presetId: "init" };
      draft.synth.webler.presetId = "custom";
      draft.synth.webler.parameters[id] = nextValue;
    });
    void audioEngine.setWeblerParameter(project, track, id, nextValue);
  };
  return (
    <div className="webler-channel-editor" style={{ transform: `scale(${editorScale})` }}>
      <WeblerEditor
        values={displayParameters}
        presetId={track.synth.webler?.presetId ?? "custom"}
        onParameterChange={setParameter}
        onParameterContextMenu={(target) => {
          const definition = WEBLER_PARAMETERS.find(
            (parameter) => parameter.id === target.parameterId,
          );
          if (!definition) return;
          onOpenParameterMenu(
            target,
            {
              id: definition.id,
              label: definition.name,
              defaultValue: definition.default,
              minValue: definition.min,
              maxValue: definition.max,
              automatable: true,
            },
            parameters[definition.id] ?? definition.default,
            (value) => setParameter(definition.id, value),
          );
        }}
        onPresetChange={(id, nextValues) => {
          updateTrack(track.id, (draft) => {
            draft.synth.webler = { presetId: id, parameters: { ...nextValues } };
          });
          for (const [parameterId, value] of Object.entries(nextValues)) {
            void audioEngine.setWeblerParameter(
              project,
              track,
              parameterId as WeblerParameterId,
              value,
            );
          }
        }}
      />
    </div>
  );
}

export function BasicSynthTrackControls({
  project,
  track,
  audioEngine,
  editorScale,
  updateTrack,
  onOpenParameterMenu,
}: TrackEditorProps & {
  project: DawProject;
  audioEngine: AudioEngine;
  editorScale: number;
  onOpenParameterMenu: OpenParameterMenu;
}): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const updateTrackRef = useRef(updateTrack);
  const openParameterMenuRef = useRef(onOpenParameterMenu);
  const instance = useRef({ project, track });
  instance.current = { project, track };
  updateTrackRef.current = updateTrack;
  openParameterMenuRef.current = onOpenParameterMenu;
  const instrumentType = track.synth.instrument;
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const { project: currentProject, track: currentTrack } = instance.current;
    let active = true;
    let gui: HTMLElement | null = null;
    const onContextRequest = (event: Event) => {
      event.preventDefault();
      const target = (event as CustomEvent<ParameterContextTarget>).detail;
      const { project: activeProject, track: activeTrack } = instance.current;
      const definitions =
        activeTrack.synth.instrument === "monolite" ? MONOLITE_PARAMETERS : SIMPLE_SYNTH_PARAMETERS;
      const definition = definitions[target.parameterId as keyof typeof definitions];
      if (!definition) return;
      const setValue = (value: number) => {
        updateTrackRef.current(activeTrack.id, (draft) =>
          applyBasicSynthParameter(draft, target.parameterId, value),
        );
        void audioEngine.setBasicSynthParameter(
          activeProject,
          activeTrack,
          target.parameterId,
          value,
        );
      };
      const currentValue =
        target.parameterId === "waveform"
          ? Math.max(0, BASIC_SYNTH_WAVEFORMS.indexOf(activeTrack.synth.waveform))
          : target.parameterId === "portamento_time"
            ? (activeTrack.synth.portamentoTime ?? definition.defaultValue)
            : (activeTrack.synth[
                target.parameterId as
                  | "attack"
                  | "decay"
                  | "sustain"
                  | "release"
                  | "cutoff"
                  | "resonance"
                  | "gain"
              ] ?? definition.defaultValue);
      openParameterMenuRef.current(
        target,
        {
          id: definition.id,
          label: definition.name,
          defaultValue: definition.defaultValue,
          minValue: definition.min,
          maxValue: definition.max,
          automatable: true,
        },
        currentValue,
        setValue,
      );
    };
    void audioEngine
      .createBasicSynthGui(currentProject, currentTrack, (id, value) => {
        updateTrackRef.current(currentTrack.id, (draft) =>
          applyBasicSynthParameter(draft, id, value),
        );
      })
      .then((element) => {
        gui = element;
        if (!active) return;
        element.addEventListener(PARAMETER_CONTEXT_REQUEST_EVENT, onContextRequest);
        host.current?.replaceChildren(element);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        console.error(`Unable to initialize ${instrumentType}`, error);
        if (active) setStatus("error");
      });
    return () => {
      active = false;
      gui?.removeEventListener(PARAMETER_CONTEXT_REQUEST_EVENT, onContextRequest);
      gui?.remove();
    };
  }, [audioEngine, instrumentType]);

  return (
    <div
      className="basic-synth-gui-viewport"
      style={{ "--plugin-ui-scale": editorScale } as React.CSSProperties}
    >
      {status !== "ready" && (
        <div className={`plugin-gui-status${status === "error" ? " is-error" : ""}`}>
          {status === "loading" ? "Loading instrument…" : "Instrument GUI unavailable"}
        </div>
      )}
      <div ref={host} className="basic-synth-gui-host" />
    </div>
  );
}
