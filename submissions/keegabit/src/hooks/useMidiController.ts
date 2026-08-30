import { useCallback, useEffect, useRef, useState } from "react";
import {
  type MidiAccessLike,
  MidiInputController,
  type MidiInputSnapshot,
  type RequestMidiAccess,
} from "@tap-daw/midi-input";
import type { AudioEngine } from "../audioEngine";
import { drumLaneForPitch } from "../channelRackNotes";
import type { DawProject, Track } from "../model";

type ValueRef<T> = { current: T };

interface MidiControllerOptions {
  activeTrack: Track | null;
  audioEngine: ValueRef<AudioEngine>;
  project: DawProject;
  setActivePitches: (pitches: number[]) => void;
}

export interface MidiControllerBinding {
  disable: () => void;
  enable: () => void;
  snapshot: MidiInputSnapshot;
}

const UNSUPPORTED_SNAPSHOT: MidiInputSnapshot = {
  status: "unsupported",
  inputNames: [],
};

export function useMidiController(options: MidiControllerOptions): MidiControllerBinding {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const controllerRef = useRef<MidiInputController | null>(null);
  const [snapshot, setSnapshot] = useState<MidiInputSnapshot>(UNSUPPORTED_SNAPSHOT);

  useEffect(() => {
    const requestMidiAccess = navigator.requestMIDIAccess;
    const requestAccess: RequestMidiAccess | null =
      typeof requestMidiAccess === "function"
        ? async () =>
            (await requestMidiAccess.call(navigator, { sysex: false })) as unknown as MidiAccessLike
        : null;
    const controller = new MidiInputController(requestAccess, {
      onActivePitchesChange: (pitches) => {
        const current = optionsRef.current;
        current.setActivePitches(current.activeTrack ? [...pitches] : []);
      },
      onNoteOff: (pitch) => {
        optionsRef.current.audioEngine.current.previewNoteOff(pitch);
      },
      onNoteOn: (pitch, velocity) => {
        const current = optionsRef.current;
        const track = current.activeTrack;
        if (!track) return;
        if (track.kind === "drum") {
          const lane = drumLaneForPitch(pitch);
          if (lane !== null) {
            void current.audioEngine.current.previewPad(current.project, track, lane, velocity);
          }
          return;
        }
        void current.audioEngine.current.previewNoteOn(current.project, track, pitch, velocity);
      },
      onSnapshot: setSnapshot,
    });
    controllerRef.current = controller;

    if (requestAccess && navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: "midi" as PermissionName })
        .then((permission) => {
          if (permission.state === "granted" && controllerRef.current === controller) {
            void controller.enable();
          }
        })
        .catch(() => undefined);
    }

    const releaseOnBlur = () => controller.releaseAll();
    window.addEventListener("blur", releaseOnBlur);
    window.addEventListener("pagehide", releaseOnBlur);
    return () => {
      window.removeEventListener("blur", releaseOnBlur);
      window.removeEventListener("pagehide", releaseOnBlur);
      controller.releaseAll();
      controller.setCallbacks({
        onNoteOff: () => undefined,
        onNoteOn: () => undefined,
        onSnapshot: () => undefined,
      });
      controller.disable();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: changing the performance destination must release held hardware notes.
  useEffect(() => {
    controllerRef.current?.releaseAll();
  }, [options.activeTrack?.id, options.project.id]);

  const enable = useCallback(() => {
    void controllerRef.current?.enable();
  }, []);
  const disable = useCallback(() => controllerRef.current?.disable(), []);
  return { disable, enable, snapshot };
}
