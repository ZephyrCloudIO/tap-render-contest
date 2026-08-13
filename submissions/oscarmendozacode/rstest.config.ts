import { pluginReact } from '@rsbuild/plugin-react';
import { defineConfig } from '@rstest/core';

/**
 * Unit and render tests that run in a plain shell — unlike the `tests/e2e/**`
 * Test Lab suites, which need a live host session and use
 * `rstest.tap.config.ts`.
 */
export default defineConfig({
  plugins: [pluginReact()],
  include: ['tests/unit/**/*.test.ts', 'tests/unit/**/*.test.tsx'],
});
