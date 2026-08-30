import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  DEFAULT_TAPE_MACHINE_PARAMETERS,
  type TapeMachineParameterId,
  type TapeMachineParameterValues,
} from "../parameters";
import { TapeMachineEditor } from "../TapeMachineEditor";
import { TAPE_MACHINE_GUI_PARAMETER_EVENT, type TapeMachineGuiParameterDetail } from "./events";
import type TapeMachineWebAudioModule from "./TapeMachineWebAudioModule";

const roots = new WeakMap<Element, Root>();
function Gui({
  plugin,
  element,
}: {
  plugin: TapeMachineWebAudioModule;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState<TapeMachineParameterValues>({
    ...DEFAULT_TAPE_MACHINE_PARAMETERS,
  });
  useEffect(
    () =>
      subscribeParameterValueSync<TapeMachineParameterId>(element, (next) =>
        setValues((current) => ({ ...current, ...next })),
      ),
    [element],
  );
  useEffect(() => {
    let active = true;
    void plugin.audioNode
      .getParameterValues(false, ...Object.keys(DEFAULT_TAPE_MACHINE_PARAMETERS))
      .then((parameterValues) => {
        if (active)
          setValues((current) => ({
            ...current,
            ...Object.fromEntries(
              Object.entries(parameterValues).map(([id, data]) => [id, data.value]),
            ),
          }));
      });
    return () => {
      active = false;
    };
  }, [plugin]);
  return (
    <ParameterContextMenu pluginId="audio.gridline.tape-machine">
      <TapeMachineEditor
        values={values}
        onChange={(id, value) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<TapeMachineGuiParameterDetail>(TAPE_MACHINE_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}
export async function createElement(plugin: TapeMachineWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "tape-machine-wam-gui";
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
