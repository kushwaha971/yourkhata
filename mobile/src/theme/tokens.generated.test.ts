/// <reference types="node" />
import { execFileSync } from 'child_process';
import { resolve } from 'path';

import { TOKENS } from './tokens.generated';

/**
 * The app's colours are generated from the web's CSS. A web token change
 * without `npm run tokens` would leave the app a shade off for ever, silently;
 * this fails instead.
 */
describe('tokens.generated.ts', () => {
  it('is what the web CSS generates today', () => {
    expect(() =>
      execFileSync('node', [resolve(__dirname, '../../scripts/gen-tokens.mjs'), '--check'], { stdio: 'pipe' })
    ).not.toThrow();
  });

  it('resolves the colours the app depends on, in both themes', () => {
    for (const theme of [TOKENS.light, TOKENS.dark]) {
      for (const name of ['canvas', 'surfaceCard', 'textPrimary', 'amountGet', 'amountGive', 'cta', 'formError'] as const) {
        expect(theme[name]).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
    // The brand teal, as the web's --primary-500.
    expect(TOKENS.light.primary500).toBe('#0e7c86');
  });
});
