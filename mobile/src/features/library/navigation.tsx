import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler } from 'react-native';

import { screen } from '../../analytics/analytics';

/**
 * The Library app's navigation: dev's Home, Students, Seats and Fees as tabs
 * with More, and a small stack over them.
 */
export type LibraryTab = 'home' | 'students' | 'seats' | 'fees' | 'more';
export type LibraryRoute =
  | { readonly name: 'student'; readonly id: string }
  | { readonly name: 'counter' }
  | { readonly name: 'poster' }
  | { readonly name: 'attendance' }
  | { readonly name: 'messages' }
  | { readonly name: 'money' }
  | { readonly name: 'expenses' }
  | { readonly name: 'books' }
  /** Dev's /imports?kind=… from the register list. */
  | { readonly name: 'import' }
  | { readonly name: 'settings' }
  /** The greeting header's avatar and bell (owner, 8 Dec). */
  | { readonly name: 'profile' }
  | { readonly name: 'notifications' };

interface Nav {
  readonly tab: LibraryTab;
  readonly stack: readonly LibraryRoute[];
  readonly setTab: (tab: LibraryTab) => void;
  readonly push: (route: LibraryRoute) => void;
  readonly pop: () => void;
  readonly replace: (route: LibraryRoute) => void;
}
const NavContext = createContext<Nav | null>(null);

export function LibraryNavProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [tab, setTab] = useState<LibraryTab>('home');
  const [stack, setStack] = useState<readonly LibraryRoute[]>([]);
  const push = useCallback((route: LibraryRoute) => setStack((s) => [...s, route]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const replace = useCallback((route: LibraryRoute) => setStack((s) => [...s.slice(0, -1), route]), []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length) {
        pop();
        return true;
      }
      if (tab !== 'home') {
        setTab('home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab, pop]);
  // Analytics: the screen's NAME only, never the id it was opened with.
  useEffect(() => screen(`library/${stack.at(-1)?.name ?? tab}`), [stack, tab]);
  const value = useMemo(() => ({ tab, stack, setTab, push, pop, replace }), [tab, stack, push, pop, replace]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export const useLibraryNav = (): Nav => {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useLibraryNav outside LibraryNavProvider');
  return nav;
};
