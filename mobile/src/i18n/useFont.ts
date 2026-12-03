import { useCallback } from 'react';

import { useAppSelector } from '../store/hooks';
import { fontFamily, LINE_SCALE, type Script, type Weight } from '../theme';

/** The script the app is speaking: Hindi is drawn in Mukta, everything else in Plus Jakarta Sans. */
export const useScript = (): Script => (useAppSelector((state) => state.app.locale) === 'hi' ? 'deva' : 'latin');

/** `font(weight)` for the current language, and how much taller its lines must be. */
export const useFont = () => {
  const script = useScript();
  const font = useCallback((weight: Weight) => fontFamily(weight, script), [script]);
  return { font, lineScale: LINE_SCALE[script] };
};
