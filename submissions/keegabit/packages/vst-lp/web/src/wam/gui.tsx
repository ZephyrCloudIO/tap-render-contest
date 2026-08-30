import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LpEditor } from "../LpEditor";
import { DEFAULT_LP_PARAMETERS, type LpParameterId, type LpParameterValues } from "../parameters";
import { LP_GUI_PARAMETER_EVENT, type LpGuiParameterDetail } from "./events";
import type LpWebAudioModule from "./LpWebAudioModule";

const roots = new WeakMap<Element, Root>();

export { LP_GUI_PARAMETER_EVENT, type LpGuiParameterDetail } from "./events";

function LpWamGui({
  plugin,
  element,
}: {
  plugin: LpWebAudioModule;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState<LpParameterValues>({ ...DEFAULT_LP_PARAMETERS });

  useEffect(
    () =>
      subscribeParameterValueSync<LpParameterId>(element, (nextValues) => {
        setValues((current) => ({ ...current, ...nextValues }));
      }),
    [element],
  );

  useEffect(() => {
    let active = true;
    void plugin.audioNode
      .getParameterValues(false, ...Object.keys(DEFAULT_LP_PARAMETERS))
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
    <ParameterContextMenu pluginId="audio.gridline.lp">
      <LpEditor
        values={values}
        onChange={(id, value) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<LpGuiParameterDetail>(LP_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}

export async function createElement(plugin: LpWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "gridline-lp-wam-gui";
  const root = createRoot(element);
  roots.set(element, root);
  root.render(<LpWamGui plugin={plugin} element={element} />);
  return element;
}

export function destroyElement(element: Element): void {
  const root = roots.get(element);
  roots.delete(element);
  if (root) queueMicrotask(() => root.unmount());
}
