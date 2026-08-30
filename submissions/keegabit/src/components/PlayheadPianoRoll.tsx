import "@tap-daw/piano-roll/styles.css";
import type { ComponentProps } from "react";
import { usePlayheadStep } from "../playheadStore";
import { PianoRoll } from "./PianoRoll";

export default function PlayheadPianoRoll(
  props: Omit<ComponentProps<typeof PianoRoll>, "playheadStep">,
): React.JSX.Element {
  const playheadStep = usePlayheadStep();
  return <PianoRoll {...props} playheadStep={playheadStep} />;
}
