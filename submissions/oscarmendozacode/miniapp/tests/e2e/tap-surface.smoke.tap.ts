import { expect, test } from '@theaiplatform/miniapp-sdk/testing/rstest';

const PACKAGE_ID = "tap_pkg_3cb992a0b5cc4a2791d9a3b9f694ae83";
const SURFACE_TARGET_CELLS = new Set(["tic-tac-toe-surface\u0000desktop"]);
const PROFILE_IDS = new Set(["tic-tac-toe-surface-desktop-55e509dd30d92e7f1beda776"]);
const MATRIX_ENTRY_IDS = new Set(["tic-tac-toe-surface-desktop-55e509dd30d92e7f1beda776"]);
const SHA256 = /^[a-f0-9]{64}$/u;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

test('mounts visible content for the exact declared TAP cell with reproducible provenance', async ({ surface, tap }) => {
  expect(tap.packageId).toBe(PACKAGE_ID);
  expect(SURFACE_TARGET_CELLS.has(`${tap.surfaceId}\0${tap.target}`)).toBe(true);
  expect(PROFILE_IDS.has(tap.profileId)).toBe(true);
  expect(MATRIX_ENTRY_IDS.has(tap.matrixEntryId)).toBe(true);
  expect(tap.seed).toBe(tap.environment.seed);
  expect(tap.adapterVersion).toMatch(SEMVER);
  expect(tap.hostVersion).toMatch(SEMVER);
  expect(tap.hostContractVersion).toMatch(/^\d+$/u);
  expect(tap.runnerName).toBe('rstest');
  expect(tap.runnerVersion).toMatch(SEMVER);
  expect(tap.sourceDigest).toMatch(SHA256);
  expect(tap.testBundleDigest).toMatch(SHA256);
  expect(tap.descriptorDigest).toMatch(SHA256);
  expect(tap.policyDigest).toMatch(SHA256);
  if (tap.mode === 'surface') expect(tap.fixtureDigest).toMatch(SHA256);
  else expect(tap.fixtureDigest).toBeUndefined();

  // Surface reset restores one-shot descriptor fixtures before remounting.
  if (tap.mode === 'surface') await tap.control.reset();
  else await tap.control.remountSurface();
  const root = surface.locator('#tap-root');
  await expect(root).toBeVisible();
  await expect(root.locator(':scope > *').first()).toBeAttached();
  await expect(surface.locator('#tap-error')).toBeHidden();
  // App-specific loaded-state assertion: a rendered board with nine reachable
  // squares, so an app-owned error shell cannot pass this structural check or
  // produce a misleading screenshot.
  await expect(surface.getByTestId('tic-tac-toe-surface')).toBeVisible();
  await expect(surface.getByTestId('board').locator(':scope > *')).toHaveCount(9);
});
