import type {
  TapFederatedSurfaceMount,
  TapFederatedSurfaceMountContext,
} from '@theaiplatform/miniapp-sdk/surface';
import '@theaiplatform/miniapp-sdk/ui/styles.css';
import { installMiniAppAppearanceSync } from '@theaiplatform/miniapp-sdk/web';
import { createRoot } from 'react-dom/client';
import { SnakeGame } from './game/SnakeGame';

export function mount(
  container: HTMLElement,
  context: TapFederatedSurfaceMountContext,
): TapFederatedSurfaceMount {
  // Keeps the miniapp following the host's light/dark appearance.
  const stopAppearanceSync = installMiniAppAppearanceSync();
  const root = createRoot(container);
  root.render(<SnakeGame context={context} />);

  let mounted = true;
  return {
    unmount() {
      if (!mounted) return;
      mounted = false;
      stopAppearanceSync();
      root.unmount();
    },
  };
}

export default Object.freeze({ mount, surfaceTarget: 'desktop' as const });
