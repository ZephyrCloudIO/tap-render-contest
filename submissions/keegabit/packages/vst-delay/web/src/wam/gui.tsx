import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DelayEditor } from "../DelayEditor";
import {
  DEFAULT_DELAY_PARAMETERS,
  type DelayParameterId,
  type DelayParameterValues,
} from "../parameters";
import type DelayWebAudioModule from "./DelayWebAudioModule";
import { DELAY_GUI_PARAMETER_EVENT, type DelayGuiParameterDetail } from "./events";

const roots = new WeakMap<Element, Root>();

export { DELAY_GUI_PARAMETER_EVENT, type DelayGuiParameterDetail } from "./events";

function DelayWamGui({
  plugin,
  element,
}: {
  plugin: DelayWebAudioModule;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState<DelayParameterValues>({ ...DEFAULT_DELAY_PARAMETERS });

  useEffect(
    () =>
      subscribeParameterValueSync<DelayParameterId>(element, (nextValues) => {
        setValues((current) => ({ ...current, ...nextValues }));
      }),
    [element],
  );

  useEffect(() => {
    let active = true;
    void plugin.audioNode
      .getParameterValues(false, ...Object.keys(DEFAULT_DELAY_PARAMETERS))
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
    <ParameterContextMenu pluginId="audio.gridline.delay">
      <DelayEditor
        values={values}
        onChange={(id, value) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<DelayGuiParameterDetail>(DELAY_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}

export async function createElement(plugin: DelayWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "gridline-delay-wam-gui";
  const root = createRoot(element);
  roots.set(element, root);
  root.render(<DelayWamGui plugin={plugin} element={element} />);
  return element;
}

export function destroyElement(element: Element): void {
  const root = roots.get(element);
  roots.delete(element);
  if (root) queueMicrotask(() => root.unmount());
}
