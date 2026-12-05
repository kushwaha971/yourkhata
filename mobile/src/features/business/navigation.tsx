import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler } from 'react-native';

/**
 * The Business app's navigation, the same shape as Money Book's: the canvas's
 * five tabs (Home, Sales, Items, Parties, More) and a small stack over them.
 * The stack today holds one kind of screen — a part of the business the phone
 * does not have yet, which says so and opens it on the website.
 */
export type BusinessTab = 'home' | 'sales' | 'items' | 'parties' | 'more';
export type BusinessRoute =
  | { readonly name: 'web'; readonly path: string; readonly part: string }
  /** One party's khata (v2 screen 19). */
  | { readonly name: 'party'; readonly id: string }
  /** You gave / Got money on a party's khata. */
  | { readonly name: 'partyEntry'; readonly id: string; readonly kind: 'gave' | 'got' };

interface Nav {
  readonly tab: BusinessTab;
  readonly stack: readonly BusinessRoute[];
  readonly setTab: (tab: BusinessTab) => void;
  readonly push: (route: BusinessRoute) => void;
  readonly pop: () => void;
}

const NavContext = createContext<Nav | null>(null);

export function BusinessNavProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [tab, setTab] = useState<BusinessTab>('home');
  const [stack, setStack] = useState<readonly BusinessRoute[]>([]);
  const push = useCallback((route: BusinessRoute) => setStack((s) => [...s, route]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);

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

  const value = useMemo(() => ({ tab, stack, setTab, push, pop }), [tab, stack, push, pop]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

export const useBusinessNav = (): Nav => {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useBusinessNav outside BusinessNavProvider');
  return nav;
};
