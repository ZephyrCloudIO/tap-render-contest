import type { TapFederatedSurfaceMountContext } from '@theaiplatform/miniapp-sdk/surface';
import { describe, expect, it } from '@rstest/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { SnakeGame } from '../../src/game/SnakeGame';

/**
 * A minimal stand-in for the host mount context. Only the fields the surface
 * actually reads are populated, which keeps the fake honest about how little
 * authority this miniapp needs.
 */
function fakeContext(
  randomUUID: () => string = () => '00000000-0000-4000-8000-000000000000',
): TapFederatedSurfaceMountContext {
  return {
    packageId: 'tap_pkg_test',
    contributionId: 'oscarmendozacode-surface',
    releaseId: 'release_test',
    entropy: { randomUUID },
  } as unknown as TapFederatedSurfaceMountContext;
}

function countOf(html: string, testId: string): number {
  return html.split(`data-testid="${testId}"`).length - 1;
}

describe('SnakeGame', () => {
  it('renders the board, controls, and an idle status', () => {
    const html = renderToStaticMarkup(<SnakeGame context={fakeContext()} />);

    expect(countOf(html, 'snake-board')).toBe(1);
    expect(countOf(html, 'snake-status')).toBe(1);
    expect(html).toContain('Ready');
    expect(countOf(html, 'snake-start')).toBe(1);
    expect(countOf(html, 'snake-pause')).toBe(1);
    expect(countOf(html, 'snake-reset')).toBe(1);
  });

  it('draws one head, two body cells, and food on first paint', () => {
    const html = renderToStaticMarkup(<SnakeGame context={fakeContext()} />);

    expect(countOf(html, 'snake-head')).toBe(1);
    expect(countOf(html, 'snake-body')).toBe(2);
    expect(countOf(html, 'snake-food')).toBe(1);
  });

  it('offers a full direction pad for pointer play', () => {
    const html = renderToStaticMarkup(<SnakeGame context={fakeContext()} />);

    for (const direction of ['up', 'down', 'left', 'right']) {
      expect(countOf(html, `snake-turn-${direction}`)).toBe(1);
    }
  });

  it('shows no game-over overlay before the first run', () => {
    const html = renderToStaticMarkup(<SnakeGame context={fakeContext()} />);

    expect(countOf(html, 'snake-overlay')).toBe(0);
  });

  it('draws food from host entropy rather than Math.random', () => {
    let calls = 0;
    const html = renderToStaticMarkup(
      <SnakeGame
        context={fakeContext(() => {
          calls += 1;
          return '00000000-0000-4000-8000-000000000000';
        })}
      />,
    );

    expect(calls).toBeGreaterThan(0);
    expect(countOf(html, 'snake-food')).toBe(1);
  });

  it('falls back to Math.random when the host projects no entropy', () => {
    const context = { packageId: 'p' } as unknown as TapFederatedSurfaceMountContext;

    expect(() => renderToStaticMarkup(<SnakeGame context={context} />)).not.toThrow();
  });
});
