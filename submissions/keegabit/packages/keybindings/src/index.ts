export * from "./commandBus";
export * from "./defaults";
export * from "./KeybindingManager";
export type * from "./types";

export const PERFORMANCE_KEYBOARD_PITCHES: Record<string, number> = {
  // FL Studio's "Piano" typing-keyboard layout. The lower Z row starts one
  // octave below Q; the intervening home and number rows provide black keys.
  z: 60,
  s: 61,
  x: 62,
  d: 63,
  c: 64,
  v: 65,
  g: 66,
  b: 67,
  h: 68,
  n: 69,
  j: 70,
  m: 71,
  ",": 72,
  l: 73,
  ".": 74,
  q: 72,
  "2": 73,
  w: 74,
  "3": 75,
  e: 76,
  r: 77,
  "5": 78,
  t: 79,
  "6": 80,
  y: 81,
  "7": 82,
  u: 83,
  i: 84,
  "9": 85,
  o: 86,
  "0": 87,
  p: 88,
};

export const PIANO_ROLL_KEYBINDINGS = {
  selectAll: { key: "a", modifier: "primary", label: "Ctrl/Cmd+A" },
  delete: { keys: ["Delete", "Backspace"], label: "Delete/Backspace" },
  nudgeSemitone: {
    keys: ["ArrowUp", "ArrowDown"],
    modifier: "shift",
    amount: 1,
    label: "Shift+Up/Down",
  },
  nudgeOctave: {
    keys: ["ArrowUp", "ArrowDown"],
    modifier: "primary",
    amount: 12,
    label: "Ctrl/Cmd+Up/Down",
  },
} as const;

export function isPrimaryModifier(event: Pick<KeyboardEvent, "ctrlKey" | "metaKey">): boolean {
  return event.ctrlKey || event.metaKey;
}

export function isPianoRollSelectAll(event: KeyboardEvent): boolean {
  return (
    PIANO_ROLL_KEYBINDINGS.selectAll.modifier === "primary" &&
    isPrimaryModifier(event) &&
    event.key.toLowerCase() === PIANO_ROLL_KEYBINDINGS.selectAll.key
  );
}

export function isPianoRollDelete(event: KeyboardEvent): boolean {
  return PIANO_ROLL_KEYBINDINGS.delete.keys.includes(
    event.key as (typeof PIANO_ROLL_KEYBINDINGS.delete.keys)[number],
  );
}

export function pianoRollPitchNudge(event: KeyboardEvent): number | null {
  if (
    !PIANO_ROLL_KEYBINDINGS.nudgeSemitone.keys.includes(
      event.key as (typeof PIANO_ROLL_KEYBINDINGS.nudgeSemitone.keys)[number],
    )
  )
    return null;
  const direction = event.key === "ArrowUp" ? 1 : -1;
  if (
    PIANO_ROLL_KEYBINDINGS.nudgeOctave.modifier === "primary" &&
    isPrimaryModifier(event)
  )
    return direction * PIANO_ROLL_KEYBINDINGS.nudgeOctave.amount;
  return event.shiftKey ? direction * PIANO_ROLL_KEYBINDINGS.nudgeSemitone.amount : null;
}
