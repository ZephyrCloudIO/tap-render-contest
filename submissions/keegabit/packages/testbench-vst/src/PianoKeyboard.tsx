import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const KEYBOARD_MAP = [
  ["a", 60],
  ["w", 61],
  ["s", 62],
  ["e", 63],
  ["d", 64],
  ["f", 65],
  ["t", 66],
  ["g", 67],
  ["y", 68],
  ["h", 69],
  ["u", 70],
  ["j", 71],
  ["k", 72],
  ["o", 73],
  ["l", 74],
  ["p", 75],
  [";", 76],
] as const;

function isBlack(note: number): boolean {
  return [1, 3, 6, 8, 10].includes(note % 12);
}

function isTextEditingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return (
    target instanceof HTMLInputElement &&
    ["text", "search", "email", "password", "url"].includes(target.type)
  );
}

export interface PianoKeyboardProps {
  onNoteOn: (note: number, velocity: number) => void;
  onNoteOff: (note: number) => void;
}

export function PianoKeyboard({ onNoteOn, onNoteOff }: PianoKeyboardProps): React.JSX.Element {
  const [activeNotes, setActiveNotes] = useState<Set<number>>(() => new Set());
  const activeNotesRef = useRef<Set<number>>(new Set());
  const bindings = useMemo(() => new Map<string, number>(KEYBOARD_MAP), []);
  const press = useCallback(
    (note: number) => {
      if (activeNotesRef.current.has(note)) return;
      onNoteOn(note, 0.86);
      activeNotesRef.current = new Set(activeNotesRef.current).add(note);
      setActiveNotes(activeNotesRef.current);
    },
    [onNoteOn],
  );
  const release = useCallback(
    (note: number) => {
      if (!activeNotesRef.current.has(note)) return;
      onNoteOff(note);
      const next = new Set(activeNotesRef.current);
      next.delete(note);
      activeNotesRef.current = next;
      setActiveNotes(next);
    },
    [onNoteOff],
  );

  useEffect(() => {
    const keyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTextEditingTarget(event.target)) return;
      const note = bindings.get(event.key.toLowerCase());
      if (note !== undefined) {
        event.preventDefault();
        press(note);
      }
    };
    const keyUp = (event: KeyboardEvent) => {
      const note = bindings.get(event.key.toLowerCase());
      if (note !== undefined) release(note);
    };
    const releaseAll = () => {
      for (const note of activeNotesRef.current) onNoteOff(note);
      activeNotesRef.current = new Set();
      setActiveNotes(new Set());
    };
    const visibilityChange = () => {
      if (document.hidden) releaseAll();
    };
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", visibilityChange);
    return () => {
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      window.removeEventListener("blur", releaseAll);
      document.removeEventListener("visibilitychange", visibilityChange);
      releaseAll();
    };
  }, [bindings, onNoteOff, press, release]);

  return (
    <fieldset className="vst-keyboard">
      <legend className="ui-visually-hidden">Playable piano keyboard</legend>
      {KEYBOARD_MAP.map(([key, note]) => (
        <button
          key={note}
          type="button"
          className={`${isBlack(note) ? "is-black" : "is-white"} ${activeNotes.has(note) ? "is-active" : ""}`}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            press(note);
          }}
          onPointerUp={() => release(note)}
          onPointerCancel={() => release(note)}
          aria-label={`Note ${note}, keyboard ${key.toUpperCase()}`}
        >
          <span>{key.toUpperCase()}</span>
        </button>
      ))}
    </fieldset>
  );
}
