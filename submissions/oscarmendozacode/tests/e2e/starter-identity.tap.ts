import { expect, test } from '@theaiplatform/miniapp-sdk/testing/rstest';

test('shows the exact host-provided package identity', async ({ surface }) => {
  await expect(surface.getByTestId('starter-surface')).toBeVisible();
  await expect(surface.getByTestId('starter-identity')).toContainText("tap_pkg_fc0a0488b8d74f14b4df71640b5e5829");
  await expect(surface.getByTestId('starter-identity')).toContainText("oscarmendozacode-surface");
});
