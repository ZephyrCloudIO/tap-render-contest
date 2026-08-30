import { Panel } from "@tap-daw/ui";
import { useSirenControls } from "../state/SirenControls";
import { ModulatedKnob as Knob } from "./ModulatedKnob";

export function GlobalPanel(): React.JSX.Element {
  const { number, setValue } = useSirenControls();
  return (
    <Panel title="MACROS" eyebrow="Performance controls" accent="#74a9ff">
      <div className="siren-control-grid siren-control-grid--four siren-global-macros">
        {[1, 2, 3, 4].map((macro) => {
          const id = `macro_${macro}`;
          return (
            <Knob
              key={id}
              label={`Macro ${macro}`}
              parameterId={id}
              value={number(id)}
              onChange={(value) => setValue(id, value)}
            />
          );
        })}
      </div>
    </Panel>
  );
}
