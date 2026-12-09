import { useMemo } from 'react';

import { useAppSelector } from '../store/hooks';

/**
 * The website's `usePermissions` (Part 19 §19.7.5): permissions decide what a
 * screen RENDERS — a missing one HIDES the action rather than disabling it —
 * and the server enforces them on every request. A session that carried no
 * list (an older server) hides nothing; the server still refuses.
 */
export const usePermissions = (): { can: (code: string) => boolean; hasModule: (module: string) => boolean } => {
  const permissions = useAppSelector((s) => s.auth.session?.permissions ?? null);
  const modules = useAppSelector((s) => s.auth.session?.modules ?? null);
  return useMemo(
    () => ({
      can: (code: string) => permissions === null || permissions.includes(code),
      hasModule: (module: string) => modules === null || modules.includes(module),
    }),
    [permissions, modules]
  );
};
