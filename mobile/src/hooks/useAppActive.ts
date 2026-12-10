import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

/**
 * Calls `onActive` each time the app comes back to the front — the phone's
 * form of the website's `visibilitychange` to visible. Not on the first mount:
 * a screen already reads on open.
 */
export const useAppActive = (onActive: () => void): void => {
  const latest = useRef(onActive);
  latest.current = onActive;
  useEffect(() => {
    let was = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && was !== 'active') latest.current();
      was = next;
    });
    return () => sub.remove();
  }, []);
};
