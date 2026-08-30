import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FractureEditor } from "../FractureEditor";
import {
  DEFAULT_FRACTURE_PARAMETERS,
  FRACTURE_PARAMETER_IDS,
  type FractureParameterId,
  type FractureParameterValues,
} from "../parameters";
import { FRACTURE_GUI_PARAMETER_EVENT, type FractureGuiParameterDetail } from "./events";
import type FractureWebAudioModule from "./FractureWebAudioModule";

const roots = new WeakMap<Element, Root>();

function Gui({
  plugin,
  element,
}: {
  plugin: FractureWebAudioModule;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState<FractureParameterValues>({ ...DEFAULT_FRACTURE_PARAMETERS });

  useEffect(
    () =>
      subscribeParameterValueSync<FractureParameterId>(element, (next) =>
        setValues((current) => ({ ...current, ...next })),
      ),
    [element],
  );

  useEffect(() => {
    let active = true;
    void plugin.audioNode
      .getParameterValues(false, ...FRACTURE_PARAMETER_IDS)
      .then((parameterValues) => {
        if (!active) return;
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
    <ParameterContextMenu pluginId="audio.gridline.fracture">
      <FractureEditor
        values={values}
        onChange={(id, value) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<FractureGuiParameterDetail>(FRACTURE_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}

export async function createElement(plugin: FractureWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "fracture-wam-gui";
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
