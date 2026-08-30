import { describe, expect, it, vi } from "vitest";
import {
  type MidiAccessLike,
  type MidiInputCallbacks,
  MidiInputController,
  type MidiInputLike,
} from "../src";

function input(id: string, name = id): MidiInputLike {
  return { id, name, state: "connected", onmidimessage: null };
}

function send(target: MidiInputLike, ...data: number[]): void {
  target.onmidimessage?.({ data: Uint8Array.from(data) });
}

function setup(inputs: MidiInputLike[]) {
  const access: MidiAccessLike = {
    inputs: new Map(inputs.map((candidate) => [candidate.id, candidate])),
    onstatechange: null,
  };
  const callbacks: MidiInputCallbacks = {
    onActivePitchesChange: vi.fn(),
    onNoteOff: vi.fn(),
    onNoteOn: vi.fn(),
    onSnapshot: vi.fn(),
  };
  const controller = new MidiInputController(async () => access, callbacks);
  return { access, callbacks, controller };
}

describe("MidiInputController", () => {
  it("routes note-on velocity and both forms of note-off", async () => {
    const keyboard = input("keys", "Launchkey");
    const { callbacks, controller } = setup([keyboard]);
    await controller.enable();

    send(keyboard, 0x92, 60, 100);
    send(keyboard, 0x82, 60, 45);
    send(keyboard, 0x90, 64, 127);
    send(keyboard, 0x90, 64, 0);

    expect(callbacks.onNoteOn).toHaveBeenNthCalledWith(1, 60, 100 / 127);
    expect(callbacks.onNoteOn).toHaveBeenNthCalledWith(2, 64, 1);
    expect(callbacks.onNoteOff).toHaveBeenCalledTimes(2);
    expect(callbacks.onNoteOff).toHaveBeenNthCalledWith(1, 60);
    expect(callbacks.onNoteOff).toHaveBeenNthCalledWith(2, 64);
    expect(controller.getSnapshot()).toEqual({ status: "enabled", inputNames: ["Launchkey"] });
  });

  it("holds released notes under sustain and releases them when the pedal lifts", async () => {
    const keyboard = input("keys");
    const { callbacks, controller } = setup([keyboard]);
    await controller.enable();

    send(keyboard, 0xb0, 64, 127);
    send(keyboard, 0x90, 60, 90);
    send(keyboard, 0x80, 60, 0);
    expect(callbacks.onNoteOff).not.toHaveBeenCalled();

    send(keyboard, 0xb0, 64, 0);
    expect(callbacks.onNoteOff).toHaveBeenCalledWith(60);
    expect(callbacks.onActivePitchesChange).toHaveBeenLastCalledWith([]);
  });

  it("does not stop a pitch until every controller holding it releases", async () => {
    const first = input("first");
    const second = input("second");
    const { callbacks, controller } = setup([first, second]);
    await controller.enable();

    send(first, 0x90, 67, 80);
    send(second, 0x91, 67, 100);
    send(first, 0x80, 67, 0);
    expect(callbacks.onNoteOn).toHaveBeenCalledOnce();
    expect(callbacks.onNoteOff).not.toHaveBeenCalled();

    send(second, 0x81, 67, 0);
    expect(callbacks.onNoteOff).toHaveBeenCalledWith(67);
  });

  it("releases device notes on disconnect and all-notes-off", async () => {
    const keyboard = input("keys");
    const { access, callbacks, controller } = setup([keyboard]);
    await controller.enable();
    send(keyboard, 0x90, 48, 100);
    send(keyboard, 0x90, 52, 100);
    send(keyboard, 0xb0, 123, 0);
    expect(callbacks.onNoteOff).toHaveBeenCalledTimes(2);

    send(keyboard, 0x90, 55, 100);
    keyboard.state = "disconnected";
    access.onstatechange?.();
    expect(callbacks.onNoteOff).toHaveBeenLastCalledWith(55);
    expect(keyboard.onmidimessage).toBeNull();
    expect(controller.getSnapshot().inputNames).toEqual([]);
  });

  it("cancels pending permission requests when disabled", async () => {
    let resolveAccess: ((access: MidiAccessLike) => void) | undefined;
    const pending = new Promise<MidiAccessLike>((resolve) => {
      resolveAccess = resolve;
    });
    const callbacks: MidiInputCallbacks = {
      onNoteOff: vi.fn(),
      onNoteOn: vi.fn(),
      onSnapshot: vi.fn(),
    };
    const controller = new MidiInputController(() => pending, callbacks);
    const enabling = controller.enable();
    controller.disable();
    resolveAccess?.({ inputs: new Map(), onstatechange: null });
    await enabling;

    expect(controller.getSnapshot()).toEqual({ status: "disabled", inputNames: [] });
  });
});
