import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler } from 'react-native';

import { screen } from '../../analytics/analytics';

import type { Entry, EntryKind, Person } from './types';

/**
 * The Money Book's own navigation: five tabs (the canvas's Money Book bar)
 * and a small stack of screens pushed over them — a person's page, the
 * amount screen, Add person. Android's back pops the stack, then returns to
 * the People tab, then leaves the app. Kept in-house rather than adding a
 * navigation library for four screens (ADR-021: minimal dependencies).
 */
export type MoneyBookTab = 'people' | 'reminders' | 'report' | 'oldDues' | 'more';
export type MoneyBookRoute =
  | { readonly name: 'person'; readonly id: string }
  | { readonly name: 'entry'; readonly personId: string; readonly kind: EntryKind; /** Change this entry (the website's replace) instead of adding one. */ readonly replace?: Entry }
  | { readonly name: 'addPerson'; readonly name0?: string; /** Edit this person instead of adding one. */ readonly edit?: Person }
  /** One person's report (the website's `/moneybook/report?person=`). */
  | { readonly name: 'personReport'; readonly id: string; readonly personName: string }
  /** The greeting header's avatar and bell (owner, 8 Dec). */
  | { readonly name: 'profile' }
  | { readonly name: 'notifications' };

interface Nav {
  readonly tab: MoneyBookTab;
  readonly stack: readonly MoneyBookRoute[];
  readonly setTab: (tab: MoneyBookTab) => void;
  readonly push: (route: MoneyBookRoute) => void;
  readonly pop: () => void;
}

const NavContext = createContext<Nav | null>(null);

export function MoneyBookNavProvider({ children, initialTab }: Readonly<{ children: ReactNode; initialTab?: MoneyBookTab }>) {
  const [tab, setTab] = useState<MoneyBookTab>(initialTab ?? 'people');
  const [stack, setStack] = useState<readonly MoneyBookRoute[]>([]);
  const push = useCallback((route: MoneyBookRoute) => setStack((s) => [...s, route]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length) {
        pop();
        return true;
      }
      if (tab !== 'people') {
        setTab('people');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, tab, pop]);

  // Analytics: the screen's NAME only, never the id it was opened with.
  useEffect(() => screen(`moneybook/${stack.at(-1)?.name ?? tab}`), [stack, tab]);
  const value = useMemo(() => ({ tab, stack, setTab, push, pop }), [tab, stack, push, pop]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export const useMoneyBookNav = (): Nav => {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useMoneyBookNav outside MoneyBookNavProvider');
  return nav;
};
