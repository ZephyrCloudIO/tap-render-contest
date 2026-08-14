import { expect, test } from '@theaiplatform/miniapp-sdk/testing/rstest';

test('shows the exact host-provided package identity', async ({ surface }) => {
  await expect(surface.getByTestId('starter-surface')).toBeVisible();
  await expect(surface.getByTestId('starter-identity')).toContainText("tap_pkg_61164116f00d4ebc9ff9ed0ae5f536a4");
  await expect(surface.getByTestId('starter-identity')).toContainText("model-court-surface");
});
