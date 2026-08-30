import { EnvelopePreview, Panel } from "@tap-daw/ui";
import { useEffect, useRef, useState } from "react";
import { useSirenControls } from "../state/SirenControls";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

interface EnvelopePanelProps {
  title: string;
  prefix: string;
  accent: string;
  hideHeader?: boolean;
}

function formatTime(value: number): string {
  if (value < 1) {
    if (value === 0) return "0.0 ms";
    const milliseconds = value * 1000;
    return `${milliseconds < 1 ? milliseconds.toFixed(1) : Math.round(milliseconds)} ms`;
  }
  return `${value.toFixed(2)} s`;
}

function formatSustain(value: number): string {
  if (value <= 0) return "−∞ dB";
  return `${(20 * Math.log10(value)).toFixed(1)} dB`;
}

export function EnvelopePanel({
  title,
  prefix,
  accent,
  hideHeader = false,
}: EnvelopePanelProps): React.JSX.Element {
  const { number, setValue } = useSirenControls();
  const id = (name: string) => `${prefix}_${name}`;
  const [lastChanged, setLastChanged] = useState<{ label: string; value: string } | null>(null);
  const readoutTimer = useRef<number | undefined>(undefined);
  const envelopeName = title.replace("ENV ", "Env");
  const changeValue = (
    parameter: string,
    readoutLabel: string,
    formatter: (value: number) => string,
    value: number,
  ) => {
    setValue(id(parameter), value);
    window.clearTimeout(readoutTimer.current);
    setLastChanged({ label: readoutLabel, value: formatter(value) });
    readoutTimer.current = window.setTimeout(() => setLastChanged(null), 1500);
  };

  useEffect(() => () => window.clearTimeout(readoutTimer.current), []);

  return (
    <Panel
      title={title}
      eyebrow="Contour"
      accent={accent}
      className="siren-envelope-panel"
      showHeader={!hideHeader}
    >
      <EnvelopePreview
        attack={number(id("attack"))}
        hold={number(id("hold"))}
        decay={number(id("decay"))}
        sustain={number(id("sustain"))}
        release={number(id("release"))}
        name={envelopeName}
        lastChanged={lastChanged}
        accent={accent}
      />
      <div className="siren-control-grid siren-control-grid--five">
        <Knob
          size="small"
          label="Attack"
          parameterId={id("attack")}
          value={number(id("attack"))}
          min={0.0005}
          max={4}
          step={0.001}
          formatValue={formatTime}
          onChange={(value) => changeValue("attack", "Atk", formatTime, value)}
        />
        <Knob
          size="small"
          label="Hold"
          parameterId={id("hold")}
          value={number(id("hold"))}
          min={0}
          max={2}
          step={0.001}
          formatValue={formatTime}
          onChange={(value) => changeValue("hold", "Hold", formatTime, value)}
        />
        <Knob
          size="small"
          label="Decay"
          parameterId={id("decay")}
          value={number(id("decay"))}
          min={0.001}
          max={4}
          step={0.001}
          formatValue={formatTime}
          onChange={(value) => changeValue("decay", "Dec", formatTime, value)}
        />
        <Knob
          size="small"
          label="Sustain"
          parameterId={id("sustain")}
          value={number(id("sustain"))}
          formatValue={formatSustain}
          onChange={(value) => changeValue("sustain", "Sus", formatSustain, value)}
        />
        <Knob
          size="small"
          label="Release"
          parameterId={id("release")}
          value={number(id("release"))}
          min={0.001}
          max={6}
          step={0.001}
          formatValue={formatTime}
          onChange={(value) => changeValue("release", "Rel", formatTime, value)}
        />
      </div>
    </Panel>
  );
}
