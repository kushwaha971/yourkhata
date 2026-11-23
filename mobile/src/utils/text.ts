/**
 * Ported verbatim from `frontend/src/utils/text.ts` so an avatar reads the
 * same letters in both apps ("Ramesh Traders" → "RT", "राम" → "रा"'s first
 * grapheme). Covered by the same cases as the web's test.
 */
export const initialsOf = (name: string): string =>
  (name ?? '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join('');
