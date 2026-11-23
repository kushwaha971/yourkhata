import { useEffect, useState } from 'react';

/**
 * Whole seconds until `deadline` (epoch ms), rounded UP, ticking once a
 * second and stopping at 0 — the web's `useCountdown`. `null` means none.
 */
export const secondsLeft = (deadline: number | null, now: number = Date.now()): number =>
  deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));

export const useCountdown = (deadline: number | null): number => {
  const [left, setLeft] = useState(() => secondsLeft(deadline));
  useEffect(() => {
    setLeft(secondsLeft(deadline));
    if (deadline === null) return undefined;
    const timer = setInterval(() => {
      const next = secondsLeft(deadline);
      setLeft(next);
      if (next === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return left;
};
