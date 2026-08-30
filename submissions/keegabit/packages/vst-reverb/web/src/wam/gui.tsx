import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ReverbParameterId } from "../parameters";
import { ReverbEditor } from "../ReverbEditor";
import { REVERB_GUI_PARAMETER_EVENT, type ReverbGuiParameterDetail } from "./events";
import type ReverbWebAudioModule from "./ReverbWebAudioModule";

const roots = new WeakMap<Element, Root>();

export { REVERB_GUI_PARAMETER_EVENT, type ReverbGuiParameterDetail } from "./events";

function WamReverbEditor({
  plugin,
  initialValues,
  element,
}: {
  plugin: ReverbWebAudioModule;
  initialValues: Record<string, number>;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState(initialValues);
  useEffect(
    () =>
      subscribeParameterValueSync<ReverbParameterId>(element, (nextValues) => {
        setValues((current) => ({ ...current, ...nextValues }));
      }),
    [element],
  );
  return (
    <ParameterContextMenu pluginId="audio.gridline.reverb">
      <ReverbEditor
        values={values}
        onParameterChange={(id: ReverbParameterId, value: number) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<ReverbGuiParameterDetail>(REVERB_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}

export async function createElement(plugin: ReverbWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "gridline-reverb-wam-gui";
  const current = await plugin.audioNode.getParameterValues(false);
  const values = Object.fromEntries(
    Object.entries(current).map(([id, update]) => [id, update.value]),
  );
  const root = createRoot(element);
  roots.set(element, root);
  root.render(<WamReverbEditor plugin={plugin} initialValues={values} element={element} />);
  return element;
}

export function destroyElement(element: Element): void {
  const root = roots.get(element);
  roots.delete(element);
  if (root) queueMicrotask(() => root.unmount());
}
