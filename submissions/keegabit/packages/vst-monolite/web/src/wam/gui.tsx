import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MonoLiteEditor } from "../MonoLiteEditor";
import {
  DEFAULT_MONOLITE_PARAMETERS,
  type MonoLiteParameterId,
  type MonoLiteParameterValues,
} from "../parameters";
import { MONOLITE_GUI_PARAMETER_EVENT, type MonoLiteGuiParameterDetail } from "./events";
import type MonoLiteWebAudioModule from "./MonoLiteWebAudioModule";

const roots = new WeakMap<Element, Root>();
function Gui({
  plugin,
  element,
}: {
  plugin: MonoLiteWebAudioModule;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState<MonoLiteParameterValues>({ ...DEFAULT_MONOLITE_PARAMETERS });
  useEffect(
    () =>
      subscribeParameterValueSync<MonoLiteParameterId>(element, (nextValues) => {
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
    <ParameterContextMenu pluginId="audio.gridline.monolite">
      <MonoLiteEditor
        values={values}
        onChange={(id, value) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<MonoLiteGuiParameterDetail>(MONOLITE_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}
export async function createElement(plugin: MonoLiteWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "monolite-wam-gui";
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
