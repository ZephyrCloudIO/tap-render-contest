import "@blueprintjs/icons/lib/css/blueprint-icons.css";
import "@blueprintjs/core/lib/css/blueprint.css";
import type {
  TapFederatedSurfaceMount,
  TapFederatedSurfaceMountContext,
} from "@theaiplatform/miniapp-sdk/surface";
import { installMiniAppAppearanceSync } from "@theaiplatform/miniapp-sdk/web";
import { createRoot } from "react-dom/client";
import "@tap-daw/audio-graph/styles.css";
import "@tap-daw/piano-roll/styles.css";
import "@tap-daw/playlist/styles.css";
import "@tap-daw/ui/styles.css";
import "@tap-daw/vst-bus-compressor/styles.css";
import "@tap-daw/vst-delay/styles.css";
import "@tap-daw/vst-fracture/styles.css";
import "@tap-daw/vst-lp/styles.css";
import "@tap-daw/vst-monolite/styles.css";
import "@tap-daw/vst-reverb/styles.css";
import "@tap-daw/vst-ui-kit/styles.css";
import "@tap-daw/vst-siren/styles.css";
import "@tap-daw/vst-simple-synth/styles.css";
import "@tap-daw/vst-tape-machine/styles.css";
import "@tap-daw/vst-webler/styles.css";
import "./wamStaticRuntime";
import { App } from "./App";
import "./styles.css";

export function mount(
  container: HTMLElement,
  context: TapFederatedSurfaceMountContext,
): TapFederatedSurfaceMount {
  const rootElement = document.createElement("div");
  rootElement.id = "tap-root";
  rootElement.dataset.contributionId = context.contributionId;
  container.replaceChildren(rootElement);

  const reactRoot = createRoot(rootElement);
  const uninstallAppearanceSync = installMiniAppAppearanceSync();
  reactRoot.render(
    <App
      hosted
      getChannelId={() => context.owner.getSnapshot()?.channelId ?? context.channelId ?? null}
    />,
  );

  let mounted = true;
  return {
    unmount() {
      if (!mounted) return;
      mounted = false;
      uninstallAppearanceSync();
      reactRoot.unmount();
      container.replaceChildren();
    },
  };
}

export default Object.freeze({ mount, surfaceTarget: "desktop" as const });
