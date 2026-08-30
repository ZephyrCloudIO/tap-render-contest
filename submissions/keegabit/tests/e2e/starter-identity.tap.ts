import { expect, test } from '@theaiplatform/miniapp-sdk/testing/rstest';

test('shows the exact host-provided package identity', async ({ surface }) => {
  await expect(surface.getByTestId('starter-surface')).toBeVisible();
  await expect(surface.getByTestId('starter-identity')).toContainText("tap_pkg_9d285a84ef274e648b47131bc460f157");
  await expect(surface.getByTestId('starter-identity')).toContainText("gridline-daw-surface");
});
