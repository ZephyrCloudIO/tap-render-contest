import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  DEFAULT_SIMPLE_SYNTH_PARAMETERS,
  type SimpleSynthParameterId,
  type SimpleSynthParameterValues,
} from "../parameters";
import { SimpleSynthEditor } from "../SimpleSynthEditor";
import { SIMPLE_SYNTH_GUI_PARAMETER_EVENT, type SimpleSynthGuiParameterDetail } from "./events";
import type SimpleSynthWebAudioModule from "./SimpleSynthWebAudioModule";

const roots = new WeakMap<Element, Root>();
function Gui({
  plugin,
  element,
}: {
  plugin: SimpleSynthWebAudioModule;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState<SimpleSynthParameterValues>({
    ...DEFAULT_SIMPLE_SYNTH_PARAMETERS,
  });
  useEffect(
    () =>
      subscribeParameterValueSync<SimpleSynthParameterId>(element, (nextValues) => {
        setValues((current) => ({ ...current, ...nextValues }));
      }),
    [element],
  );
  useEffect(() => {
    let active = true;
    void plugin.audioNode.getParameterValues(false).then((current) => {
      if (active)
        setValues((previous) => ({
          ...previous,
          ...Object.fromEntries(Object.entries(current).map(([id, data]) => [id, data.value])),
        }));
    });
    return () => {
      active = false;
    };
  }, [plugin]);
  return (
    <ParameterContextMenu pluginId="audio.gridline.simple-synth">
      <SimpleSynthEditor
        values={values}
        onChange={(id, value) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<SimpleSynthGuiParameterDetail>(SIMPLE_SYNTH_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}
export async function createElement(plugin: SimpleSynthWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "simple-synth-wam-gui";
  const root = createRoot(element);
  roots.set(element, root);
  root.render(<Gui plugin={plugin} element={element} />);
  return element;
}
export function destroyElement(element: Element): void {
  const root = roots.get(element);
  roots.delete(element);
  if (root) queueMicrotask(() => root.unmount());
}
