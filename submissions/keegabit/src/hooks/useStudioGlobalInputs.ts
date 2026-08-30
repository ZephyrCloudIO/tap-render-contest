import {
  type CommandIntent,
  type KeybindingContext,
  type KeybindingManager,
  PERFORMANCE_KEYBOARD_PITCHES,
} from "@tap-daw/keybindings";
import { useEffect, useRef } from "react";
import type { AudioEngine } from "../audioEngine";
import { CLEAR_PIANO_ROLL_SELECTION_ON_BLUR } from "../featureFlags";
import { isMidiFile } from "../midiImport";
import {
  type DawProject,
  type MidiClipboardPayload,
  type MidiNote,
  parseMidiClipboard,
  serializeMidiClipboard,
  type Track,
} from "../model";

type ValueRef<T> = { current: T };
type SelectionScope = "track" | "clip" | "note" | "playlist-item";

interface StudioGlobalInputOptions {
  activeTrack: Track | null;
  audioEngine: ValueRef<AudioEngine>;
  importMidiFile: (file: File) => Promise<void>;
  keybindings: ValueRef<KeybindingManager>;
  midiClipboard: ValueRef<string | null>;
  pasteMidiPayload: (payload: MidiClipboardPayload) => void;
  pressedPerformanceKeys: ValueRef<Set<string>>;
  project: DawProject;
  selectedNotes: readonly MidiNote[];
  selectionScope: SelectionScope;
  clearPianoSelection: () => void;
  clearPlaylistSelection: () => void;
  setMidiImportError: (value: boolean) => void;
  setMidiImportMessage: (value: string) => void;
  setPressedPerformancePitches: (pitches: number[]) => void;
  togglePlayback: () => Promise<void>;
}

export function useKeybindingCommands(
  keybindings: ValueRef<KeybindingManager>,
  executeCommand: (intent: CommandIntent) => void,
): void {
  const executeRef = useRef(executeCommand);
  executeRef.current = executeCommand;
  useEffect(
    () => keybindings.current.bus.subscribe((intent) => executeRef.current(intent)),
    [keybindings],
  );
}

export function useStudioGlobalInputs(options: StudioGlobalInputOptions): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const { audioEngine, keybindings, midiClipboard, pressedPerformanceKeys } = options;

  useEffect(() => {
    const syncPressedPerformancePitches = () => {
      const current = optionsRef.current;
      current.setPressedPerformancePitches(
        [...pressedPerformanceKeys.current]
          .map((key) => PERFORMANCE_KEYBOARD_PITCHES[key])
          .filter((pitch): pitch is number => pitch !== undefined),
      );
    };
    const clearPressedPerformanceKeys = () => {
      if (!pressedPerformanceKeys.current.size) return;
      pressedPerformanceKeys.current.clear();
      optionsRef.current.setPressedPerformancePitches([]);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      const current = optionsRef.current;
      const target = event.target as HTMLElement | null;
      const isTextEntry = target?.matches("input, textarea, [contenteditable='true']");
      const isFormControl = target?.matches("input, textarea, select, [contenteditable='true']");
      if (event.key === "Tab") {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const contexts: KeybindingContext[] = ["transport"];
      if (target?.closest(".gridline-piano-roll")) contexts.push("piano-roll", "note");
      else if (target?.closest(".gridline-playlist")) contexts.push("playlist");
      else if (target?.closest(".channel-rack-component")) contexts.push("track");
      if (keybindings.current.handle(event, contexts)) return;
      if (event.code === "Space" && !isTextEntry) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) void current.togglePlayback();
        return;
      }
      if (isFormControl || event.ctrlKey || event.metaKey || event.altKey) return;
      const performanceKey = event.key.toLowerCase();
      const pitch = PERFORMANCE_KEYBOARD_PITCHES[performanceKey];
      if (pitch === undefined || current.activeTrack?.kind !== "synth") return;
      event.preventDefault();
      if (event.repeat || pressedPerformanceKeys.current.has(performanceKey)) return;
      pressedPerformanceKeys.current.add(performanceKey);
      syncPressedPerformancePitches();
      void audioEngine.current.previewNoteOn(current.project, current.activeTrack, pitch);
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      const pitch = PERFORMANCE_KEYBOARD_PITCHES[event.key.toLowerCase()];
      if (pitch !== undefined && audioEngine.current.previewNoteOff(pitch)) event.preventDefault();
      const target = event.target as HTMLElement | null;
      const isTextEntry = target?.matches("input, textarea, [contenteditable='true']");
      if (event.code === "Space" && !isTextEntry) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      if (pressedPerformanceKeys.current.delete(event.key.toLowerCase())) {
        event.preventDefault();
        syncPressedPerformancePitches();
      }
    };
    const handleBlur = () => {
      clearPressedPerformanceKeys();
      audioEngine.current.releasePreviewNotes();
    };
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      const current = optionsRef.current;
      if (
        CLEAR_PIANO_ROLL_SELECTION_ON_BLUR &&
        !target?.closest(".gridline-piano-roll") &&
        current.selectionScope === "note"
      ) {
        current.clearPianoSelection();
      }
      if (!target?.closest(".gridline-playlist") && current.selectionScope === "playlist-item") {
        current.clearPlaylistSelection();
      }
      if (
        event.button === 0 &&
        target?.closest("button, a[href], [role='button'], [role='menuitem'], summary")
      ) {
        event.preventDefault();
      }
    };
    const handleCopy = (event: ClipboardEvent) => {
      const current = optionsRef.current;
      const target = event.target as HTMLElement | null;
      if (
        target?.matches("input, textarea, select, [contenteditable='true']") ||
        !current.selectedNotes.length
      ) {
        return;
      }
      const serialized = serializeMidiClipboard([...current.selectedNotes]);
      midiClipboard.current = serialized;
      event.clipboardData?.setData("text/plain", serialized);
      event.preventDefault();
    };
    const handlePaste = (event: ClipboardEvent) => {
      const current = optionsRef.current;
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, [contenteditable='true']")) return;
      const midiFile = Array.from(event.clipboardData?.files ?? []).find(isMidiFile);
      if (midiFile) {
        event.preventDefault();
        void current.importMidiFile(midiFile);
        return;
      }
      if (current.activeTrack?.kind !== "synth") return;
      const serialized = event.clipboardData?.getData("text/plain") ?? midiClipboard.current ?? "";
      const payload = parseMidiClipboard(serialized);
      if (!payload) {
        current.setMidiImportError(true);
        current.setMidiImportMessage(
          "FL Studio's native MIDI clipboard is not exposed to web apps. Export a .mid file, then drop or import it here.",
        );
        return;
      }
      event.preventDefault();
      current.pasteMidiPayload(payload);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("pagehide", handleBlur);
    window.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("copy", handleCopy, true);
    window.addEventListener("paste", handlePaste, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("pagehide", handleBlur);
      window.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("copy", handleCopy, true);
      window.removeEventListener("paste", handlePaste, true);
    };
  }, [audioEngine, keybindings, midiClipboard, pressedPerformanceKeys]);
}
