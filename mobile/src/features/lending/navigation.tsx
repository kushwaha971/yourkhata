import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler } from 'react-native';

import { screen } from '../../analytics/analytics';

/**
 * The Lending app's navigation, the Business app's shape: dev's Today, Loans
 * and Borrowers as tabs with More, and a small stack over them.
 */
export type LendingTab = 'today' | 'loans' | 'borrowers' | 'more';
export type LendingRoute =
  | { readonly name: 'loan'; readonly id: string }
  | { readonly name: 'borrower'; readonly id: string }
  | { readonly name: 'newLoan'; readonly borrowerId?: string }
  | { readonly name: 'routes' }
  /** Dev's /imports?kind=… from the register list. */
  | { readonly name: 'import' }
  | { readonly name: 'messages' }
  | { readonly name: 'settings' }
  /** The greeting header's avatar and bell (owner, 8 Dec). */
  | { readonly name: 'profile' }
  | { readonly name: 'notifications' };

interface Nav {
  readonly tab: LendingTab;
  readonly stack: readonly LendingRoute[];
  readonly setTab: (tab: LendingTab) => void;
  readonly push: (route: LendingRoute) => void;
  readonly pop: () => void;
  readonly replace: (route: LendingRoute) => void;
}
const NavContext = createContext<Nav | null>(null);

export function LendingNavProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [tab, setTab] = useState<LendingTab>('today');
  const [stack, setStack] = useState<readonly LendingRoute[]>([]);
  const push = useCallback((route: LendingRoute) => setStack((s) => [...s, route]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const replace = useCallback((route: LendingRoute) => setStack((s) => [...s.slice(0, -1), route]), []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length) {
        pop();
        return true;
      }
      if (tab !== 'today') {
        setTab('today');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab, pop]);
  // Analytics: the screen's NAME only, never the id it was opened with.
  useEffect(() => screen(`lending/${stack.at(-1)?.name ?? tab}`), [stack, tab]);
  const value = useMemo(() => ({ tab, stack, setTab, push, pop, replace }), [tab, stack, push, pop, replace]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export const useLendingNav = (): Nav => {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useLendingNav outside LendingNavProvider');
  return nav;
};
