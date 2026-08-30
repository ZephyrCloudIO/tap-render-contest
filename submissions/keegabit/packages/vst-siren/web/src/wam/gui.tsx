import { createRoot, type Root } from "react-dom/client";
import { SirenEditor } from "../SirenEditor";
import {
  SIREN_GUI_MODULATION_EVENT,
  SIREN_GUI_PARAMETER_EVENT,
  SIREN_GUI_STATE_SYNC_EVENT,
  type SirenGuiModulationDetail,
  type SirenGuiParameterDetail,
} from "./events";
import type SirenWebAudioModule from "./SirenWebAudioModule";

const roots = new WeakMap<Element, Root>();

export {
  SIREN_GUI_MODULATION_EVENT,
  SIREN_GUI_PARAMETER_EVENT,
  SIREN_GUI_STATE_SYNC_EVENT,
  type SirenGuiModulationDetail,
  type SirenGuiParameterDetail,
} from "./events";

export async function createElement(plugin: SirenWebAudioModule): Promise<HTMLElement> {
  const element = document.createElement("div");
  element.className = "siren-wam-gui";
  const current = await plugin.audioNode.getParameterValues(false);
  const initialValues = Object.fromEntries(
    Object.entries(current).map(([id, update]) => [id, update.value]),
  );
  const initialModulation = plugin.audioNode.getModulationState();
  const root = createRoot(element);
  roots.set(element, root);
  root.render(
    <SirenEditor
      initialValues={initialValues}
      initialRoutes={initialModulation.routes}
      initialLfoShapes={initialModulation.lfoShapes}
      getLfoPhases={() => plugin.audioNode.readLfoPhases()}
      getAudioActive={() => plugin.audioNode.readAudioActive()}
      stateSyncTarget={element}
      stateSyncEvent={SIREN_GUI_STATE_SYNC_EVENT}
      onModulationChange={(routes, lfoShapes) => {
        plugin.audioNode.setModulationState(routes, lfoShapes);
        element.dispatchEvent(
          new CustomEvent<SirenGuiModulationDetail>(SIREN_GUI_MODULATION_EVENT, {
            detail: { routes, lfoShapes },
          }),
        );
      }}
      onParameterChange={(id, value) => {
        void plugin.audioNode.setParameterValues({ [id]: { id, value, normalized: false } });
        element.dispatchEvent(
          new CustomEvent<SirenGuiParameterDetail>(SIREN_GUI_PARAMETER_EVENT, {
            detail: { id, value },
          }),
        );
      }}
    />,
  );
  return element;
}

export function destroyElement(element: Element): void {
  const root = roots.get(element);
  roots.delete(element);
  if (root) queueMicrotask(() => root.unmount());
}
