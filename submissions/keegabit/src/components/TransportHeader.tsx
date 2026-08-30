import {
  Button,
  ButtonGroup,
  HTMLSelect,
  Icon,
  InputGroup,
  NumericInput,
  Tooltip,
} from "@blueprintjs/core";
import type { MidiInputSnapshot } from "@tap-daw/midi-input";
import { type ReactNode, useEffect, useRef } from "react";
import type { DawProject, PatternGroup } from "../model";

export type DawWindowId =
  | "browser"
  | "channel-rack"
  | "piano-roll"
  | "playlist"
  | "mixer"
  | "audio-graph";

interface TransportHeaderProps {
  project: DawProject;
  displayBpm?: number;
  pattern: PatternGroup;
  playing: boolean;
  recording: boolean;
  playbackMode: "pattern" | "song";
  position: string;
  readMasterWaveform?: (target: Float32Array<ArrayBuffer>) => boolean;
  visibleWindows: Record<DawWindowId, boolean>;
  onTogglePlayback: () => void;
  onSetPlaybackMode: (mode: "pattern" | "song") => void;
  onStop: () => void;
  onToggleMetronome?: () => void;
  onToggleRecording: () => void;
  midiInput: MidiInputSnapshot;
  onDisableMidiInput: () => void;
  onEnableMidiInput: () => void;
  onBeginParameterEdit: (intent: string, summary: string) => void;
  onCommitParameterEdit: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSetBpm: (value: number) => void;
  onBpmContextMenu: (event: React.MouseEvent<HTMLFieldSetElement>) => void;
  onRenameProject: (name: string) => void;
  onSelectPattern: (id: string) => void;
  onCreatePattern: () => void;
  onToggleWindow: (id: DawWindowId) => void;
  persistenceStatus: string;
  persistenceWarning: { detail: string; reason: string } | null;
  onSaveProject: () => void;
  onLoadProject: () => void;
  onExportAudio: () => void;
  onExportDiagnostics: () => void | Promise<void>;
  releaseFeedOpen: boolean;
  hasReleaseUpdates: boolean;
  onToggleReleaseFeed: () => void;
  feedbackOpen: boolean;
  onToggleFeedback: () => void;
  authControls?: ReactNode;
}

const WINDOW_BUTTONS: Array<{
  id: DawWindowId;
  label: string;
  icon: React.ComponentProps<typeof Button>["icon"];
}> = [
  { id: "playlist", label: "Playlist", icon: "timeline-events" },
  { id: "channel-rack", label: "Channel Rack", icon: "grid-view" },
  { id: "piano-roll", label: "Piano Roll", icon: "music" },
  { id: "mixer", label: "Mixer", icon: "horizontal-bar-chart" },
  { id: "audio-graph", label: "Audio Graph", icon: "graph" },
];

const OSCILLOSCOPE_SAMPLES = 64;

function TransportOscilloscope({
  readWaveform,
}: {
  readWaveform?: (target: Float32Array<ArrayBuffer>) => boolean;
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const samples = new Float32Array(OSCILLOSCOPE_SAMPLES);
    let animationFrame = 0;
    let lastDrawnAt = 0;
    const draw = (now: number) => {
      animationFrame = window.requestAnimationFrame(draw);
      if (now - lastDrawnAt < 32) return;
      lastDrawnAt = now;
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;
      const scale = Math.max(1, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.round(canvas.clientWidth * scale));
      const height = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const hasSignalPath = readWaveform?.(samples) ?? false;
      if (!hasSignalPath) samples.fill(0);
      context.clearRect(0, 0, width, height);
      context.strokeStyle = "rgba(122, 157, 169, 0.22)";
      context.lineWidth = scale;
      context.beginPath();
      context.moveTo(0, height / 2);
      context.lineTo(width, height / 2);
      context.stroke();
      context.strokeStyle = "#86cfe2";
      context.lineWidth = Math.max(1, 1.15 * scale);
      context.shadowBlur = 3 * scale;
      context.shadowColor = "rgba(134, 207, 226, 0.48)";
      context.beginPath();
      for (let index = 0; index < samples.length; index += 1) {
        const x = (index / (samples.length - 1)) * width;
        const y = height / 2 - Math.max(-1, Math.min(1, samples[index])) * height * 0.42;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.stroke();
      context.shadowBlur = 0;
    };
    animationFrame = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(animationFrame);
  }, [readWaveform]);

  return (
    <canvas
      ref={canvasRef}
      className="transport-oscilloscope"
      width={48}
      height={28}
      role="img"
      aria-label="Master output oscilloscope"
    />
  );
}

export function TransportHeader({
  project,
  displayBpm,
  pattern,
  playing,
  recording,
  playbackMode,
  position,
  readMasterWaveform,
  visibleWindows,
  onTogglePlayback,
  onSetPlaybackMode,
  onStop,
  onToggleMetronome,
  onToggleRecording,
  midiInput,
  onDisableMidiInput,
  onEnableMidiInput,
  onBeginParameterEdit,
  onCommitParameterEdit,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSetBpm,
  onBpmContextMenu,
  onRenameProject,
  onSelectPattern,
  onCreatePattern,
  onToggleWindow,
  persistenceStatus,
  persistenceWarning,
  onSaveProject,
  onLoadProject,
  onExportAudio,
  onExportDiagnostics,
  releaseFeedOpen,
  hasReleaseUpdates,
  onToggleReleaseFeed,
  feedbackOpen,
  onToggleFeedback,
  authControls,
}: TransportHeaderProps): React.JSX.Element {
  const tempoDrag = useRef<{
    pointerId: number;
    startValue: number;
    startY: number;
    started: boolean;
  } | null>(null);
  const midiEnabled = midiInput.status === "enabled";
  const midiConnected = midiEnabled && midiInput.inputNames.length > 0;
  const midiTooltip = (() => {
    if (midiInput.status === "unsupported") {
      return "Web MIDI is unavailable in this browser or security context";
    }
    if (midiInput.status === "requesting") return "Requesting MIDI controller access…";
    if (midiInput.status === "error") {
      return `${midiInput.error || "MIDI access was denied"} Click to retry.`;
    }
    if (!midiEnabled) return "Enable MIDI controller input";
    if (!midiConnected) return "MIDI enabled — connect a controller";
    return `MIDI input: ${midiInput.inputNames.join(", ")}`;
  })();
  return (
    <header className="fl-header">
      <div className="fl-transport-row">
        <ButtonGroup className="mode-toggle">
          <Button
            small
            active={playbackMode === "pattern"}
            text="PAT"
            aria-label="Pattern mode"
            onClick={() => onSetPlaybackMode("pattern")}
          />
          <Button
            small
            active={playbackMode === "song"}
            text="SONG"
            aria-label="Song mode"
            onClick={() => onSetPlaybackMode("song")}
          />
        </ButtonGroup>
        <ButtonGroup minimal>
          <Button
            icon={playing ? "pause" : "play"}
            intent={playing ? "warning" : "success"}
            aria-label={playing ? "Pause" : "Play"}
            onClick={onTogglePlayback}
          />
          <Button icon="stop" aria-label="Stop" onClick={onStop} />
          <Tooltip content="Toggle metronome (Ctrl/Cmd+M)">
            <Button
              active={Boolean(project.metronomeEnabled)}
              icon="volume-up"
              aria-label="Metronome"
              onClick={onToggleMetronome}
            />
          </Tooltip>
          <Tooltip content={recording ? "Stop recording" : "Arm transport recording"}>
            <Button
              active={recording}
              intent={recording ? "danger" : "none"}
              icon="record"
              aria-label={recording ? "Stop recording" : "Start recording"}
              onClick={onToggleRecording}
            />
          </Tooltip>
        </ButtonGroup>
        <fieldset
          className="fl-tempo"
          aria-label="Tempo controls"
          onContextMenu={onBpmContextMenu}
          onPointerDown={(event) => {
            if (event.button !== 0 || !(event.target as HTMLElement).closest("input")) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            tempoDrag.current = {
              pointerId: event.pointerId,
              startValue: project.bpm,
              startY: event.clientY,
              started: false,
            };
            onBeginParameterEdit("transport.tempo.change", "Changed tempo");
          }}
          onPointerMove={(event) => {
            const drag = tempoDrag.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            const delta = Math.trunc((drag.startY - event.clientY) / 4);
            if (delta === 0) return;
            drag.started = true;
            event.preventDefault();
            onSetBpm(Math.max(60, Math.min(200, drag.startValue + delta)));
          }}
          onPointerUp={(event) => {
            const drag = tempoDrag.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            if (drag.started) onCommitParameterEdit();
            tempoDrag.current = null;
          }}
          onPointerCancel={(event) => {
            const drag = tempoDrag.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            if (drag.started) onCommitParameterEdit();
            tempoDrag.current = null;
          }}
          title="Drag the BPM up or down. Right-click for parameter actions."
        >
          <span>BPM</span>
          <div className="fl-tempo-input">
            <NumericInput
              small
              buttonPosition="none"
              min={60}
              max={200}
              value={displayBpm ?? project.bpm}
              onFocus={() => {
                if (!tempoDrag.current)
                  onBeginParameterEdit("transport.tempo.change", "Changed tempo");
              }}
              onBlur={onCommitParameterEdit}
              onValueChange={onSetBpm}
            />
            <div className="fl-tempo-stepper">
              {([
                ["increment", "caret-up", 1],
                ["decrement", "caret-down", -1],
              ] as const).map(([label, icon, amount]) => (
                <button
                  key={label}
                  type="button"
                  aria-label={label}
                  title={`${label === "increment" ? "Increase" : "Decrease"} BPM`}
                  onClick={() => {
                    onBeginParameterEdit("transport.tempo.change", "Changed tempo");
                    onSetBpm(Math.max(60, Math.min(200, project.bpm + amount)));
                    onCommitParameterEdit();
                  }}
                >
                  <Icon icon={icon} size={8} />
                </button>
              ))}
            </div>
          </div>
        </fieldset>
        <div className="fl-position-cluster">
          <output className="fl-position" aria-label="Song position" title="bar:step:tick">
            {position}
          </output>
          <TransportOscilloscope readWaveform={readMasterWaveform} />
        </div>
        <div className="fl-toolbar-spacer" />
        <InputGroup
          className="fl-project-name"
          aria-label="Project name"
          value={project.name}
          onFocus={() => onBeginParameterEdit("project.rename", "Renamed project")}
          onBlur={onCommitParameterEdit}
          onChange={(event) => onRenameProject(event.target.value)}
        />
        <ButtonGroup className="project-save-controls" minimal>
          <Tooltip content="Save the project to browser storage (Ctrl/Cmd+S)">
            <Button small icon="floppy-disk" text="Save" onClick={onSaveProject} />
          </Tooltip>
          <Tooltip content="Load a Gridline project file (Ctrl/Cmd+O)">
            <Button small icon="folder-open" text="Load" onClick={onLoadProject} />
          </Tooltip>
          <Tooltip content="Export the song to an audio file (Ctrl/Cmd+Shift+S)">
            <Button small icon="export" text="Export" onClick={onExportAudio} />
          </Tooltip>
        </ButtonGroup>
        <Tooltip content={persistenceWarning?.detail ?? persistenceStatus}>
          <span
            className={`autosave-status${persistenceWarning ? " has-warning" : ""}`}
            aria-label={
              persistenceWarning
                ? `Autosave disabled: ${persistenceWarning.reason}`
                : persistenceStatus
            }
            role="status"
            title={persistenceWarning?.detail ?? persistenceStatus}
          >
            {persistenceWarning ? (
              <Icon className="autosave-warning-icon" icon="warning-sign" size={12} />
            ) : (
              <span className="status-dot" />
            )}
            {persistenceWarning
              ? `Autosave disabled (${persistenceWarning.reason})`
              : persistenceStatus}
          </span>
        </Tooltip>
        {authControls}
      </div>
      <div className="fl-tools-row">
        <ButtonGroup minimal>
          <Tooltip content={`${visibleWindows.browser ? "Hide" : "Show"} sound browser`}>
            <Button
              active={visibleWindows.browser}
              icon="folder-open"
              aria-label="VSTs, plugins, and audio browser"
              onClick={() => onToggleWindow("browser")}
            />
          </Tooltip>
          <Tooltip content={canUndo ? "Undo last action" : "Nothing to undo"}>
            <Button disabled={!canUndo} icon="undo" aria-label="Undo" onClick={onUndo} />
          </Tooltip>
          <Tooltip content={canRedo ? "Redo last action" : "Nothing to redo"}>
            <Button disabled={!canRedo} icon="redo" aria-label="Redo" onClick={onRedo} />
          </Tooltip>
          <Tooltip content="Recording tools are not implemented yet">
            <Button disabled icon="microphone" aria-label="Recording tools unavailable" />
          </Tooltip>
          <Tooltip content={midiTooltip}>
            <Button
              small
              icon="music"
              text={midiConnected ? `MIDI ${midiInput.inputNames.length}` : "MIDI"}
              aria-label={midiEnabled ? "Disable MIDI input" : "Enable MIDI input"}
              active={midiEnabled}
              disabled={midiInput.status === "unsupported" || midiInput.status === "requesting"}
              intent={midiConnected ? "success" : midiInput.status === "error" ? "warning" : "none"}
              className={`midi-input-button${midiConnected ? " is-connected" : ""}`}
              onClick={midiEnabled ? onDisableMidiInput : onEnableMidiInput}
            />
          </Tooltip>
        </ButtonGroup>
        <div className="fl-window-buttons">
          {WINDOW_BUTTONS.map((window) => (
            <Tooltip
              key={window.id}
              content={`${visibleWindows[window.id] ? "Hide" : "Show"} ${window.label}`}
            >
              <Button
                small
                minimal
                active={visibleWindows[window.id]}
                icon={window.icon}
                text={window.label}
                onClick={() => onToggleWindow(window.id)}
              />
            </Tooltip>
          ))}
        </div>
        <div className="fl-toolbar-spacer" />
        <span className="pattern-label">PATTERN</span>
        <HTMLSelect
          value={pattern.id}
          aria-label="Current pattern"
          onChange={(event) => onSelectPattern(event.target.value)}
          options={project.patterns.map((candidate, index) => ({
            value: candidate.id,
            label: `${index + 1}. ${candidate.name}`,
          }))}
        />
        <Button small icon="add" aria-label="New pattern" onClick={onCreatePattern} />
        <Tooltip content="Export a diagnostic snapshot for support">
          <Button
            small
            icon="export"
            aria-label="Export diagnostic snapshot"
            onClick={onExportDiagnostics}
          />
        </Tooltip>
        <Tooltip content="Release history">
          <Button
            small
            icon="notifications"
            aria-label="Show release history"
            aria-expanded={releaseFeedOpen}
            className={`release-notifications-button ${hasReleaseUpdates ? "has-updates" : ""}`}
            onClick={onToggleReleaseFeed}
          />
        </Tooltip>
        <Tooltip content="Send feedback">
          <Button
            small
            icon="chat"
            text="Feedback"
            aria-label="Send feedback"
            aria-expanded={feedbackOpen}
            active={feedbackOpen}
            className="feedback-button"
            onClick={onToggleFeedback}
          />
        </Tooltip>
      </div>
    </header>
  );
}
