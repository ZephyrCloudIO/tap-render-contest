import { ParameterContextMenu, subscribeParameterValueSync } from "@tap-daw/vst-ui-kit";
import { useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BusCompressorEditor } from "../BusCompressorEditor";
import {
  type BusCompressorParameterId,
  type BusCompressorParameterValues,
  DEFAULT_BUS_COMPRESSOR_PARAMETERS,
} from "../parameters";
import type BusCompressorWebAudioModule from "./BusCompressorWebAudioModule";
import { BUS_COMPRESSOR_GUI_PARAMETER_EVENT, type BusCompressorGuiParameterDetail } from "./events";

const roots = new WeakMap<Element, Root>();
function Gui({
  plugin,
  element,
}: {
  plugin: BusCompressorWebAudioModule;
  element: HTMLElement;
}): React.JSX.Element {
  const [values, setValues] = useState<BusCompressorParameterValues>({
    ...DEFAULT_BUS_COMPRESSOR_PARAMETERS,
  });
  useEffect(
    () =>
      subscribeParameterValueSync<BusCompressorParameterId>(element, (next) =>
        setValues((current) => ({ ...current, ...next })),
      ),
    [element],
  );
  useEffect(() => {
    let active = true;
    void plugin.audioNode
      .getParameterValues(false, ...Object.keys(DEFAULT_BUS_COMPRESSOR_PARAMETERS))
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
    <ParameterContextMenu pluginId="audio.gridline.bus-compressor">
      <BusCompressorEditor
        values={values}
        onChange={(id, value) => {
          setValues((current) => ({ ...current, [id]: value }));
          void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
          element.dispatchEvent(
            new CustomEvent<BusCompressorGuiParameterDetail>(BUS_COMPRESSOR_GUI_PARAMETER_EVENT, {
              detail: { id, value },
            }),
          );
        }}
      />
    </ParameterContextMenu>
  );
}
export async function createElement(plugin: BusCompressorWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "bus-compressor-wam-gui";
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
