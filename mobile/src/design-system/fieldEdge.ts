import type { Palette } from '../theme';

/**
 * How every field's box is painted (owner, 8 Dec 2026: "the inputs look grey,
 * like disabled fields"). White with an outline at rest, a teal ring while
 * typing, a red one when refused; only a field that cannot be used is grey.
 * The ring is always 2 pt wide so nothing moves when it changes colour. The
 * resting outline is `chev`, which keeps 3:1 against the white (WCAG 1.4.11)
 * — the canvas's `line` grey is 1.3:1 and disappears on a phone in daylight.
 *
 * This supersedes components v2 item 18 (grey pill at rest); see
 * docs/web-parity.md §4 conflict 2.
 */
export const fieldEdge = (
  colours: Palette,
  state: { readonly error?: boolean; readonly focused?: boolean; readonly disabled?: boolean }
): { borderWidth: number; borderColor: string; backgroundColor: string } => {
  if (state.disabled) return { borderWidth: 2, borderColor: 'transparent', backgroundColor: colours.fill };
  if (state.error) return { borderWidth: 2, borderColor: colours.give, backgroundColor: colours.surface };
  if (state.focused) return { borderWidth: 2, borderColor: colours.tealInk, backgroundColor: colours.surface };
  return { borderWidth: 2, borderColor: colours.chev, backgroundColor: colours.surface };
};
