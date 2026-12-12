import type { BillOrder, BillVehicle } from '../sales/types';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler } from 'react-native';

import { screen } from '../../analytics/analytics';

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
  /** Got money on a party's Shop khata. */
  | { readonly name: 'partyEntry'; readonly id: string; /** From a list row, where no party is open yet. */ readonly partyName?: string; /** Pay a supplier (money out), the website's supplier payment from Suppliers. */ readonly out?: boolean }
  /** The Shop's Suppliers page (web /suppliers), from More. */
  | { readonly name: 'suppliers' }
  /** One bill (v2 screen 23). */
  | { readonly name: 'bill'; readonly id: string }
  /** A new bill (v2 screen 24), for a party when opened from one. */
  | { readonly name: 'newBill'; readonly editId?: string; readonly docKind?: import('../sales/screens/NewBillScreen').DraftKind; readonly partyId?: string; readonly partyName?: string; readonly order?: BillOrder; readonly siteId?: string; readonly vehicle?: BillVehicle }
  /** Notifications, the bell's inbox (web /notifications). */
  | { readonly name: 'notifications' }
  /** Exchange against a bill (web /sales/exchange?against=), for a shop that sells sizes. */
  | { readonly name: 'exchange'; readonly id: string }
  /** Got money against one bill. */
  | { readonly name: 'billPay'; readonly id: string }
  /** Add party, or Edit party when it has an id. */
  | { readonly name: 'partyForm'; readonly id?: string; readonly isSupplier?: boolean }
  /** Expenses (web /expenses), one expense, and Add expense. */
  | { readonly name: 'expenses' }
  | { readonly name: 'expense'; readonly id: string }
  | { readonly name: 'expenseForm'; readonly amount?: string }
  /** Cashbook (web /cashbook). */
  | { readonly name: 'cashbook' }
  /** Team (web /settings/team). */
  | { readonly name: 'team' }
  /** Business details (web /settings/profile). */
  | { readonly name: 'businessProfile' }
  /** Your profile (web /settings/me). */
  | { readonly name: 'myProfile' }
  /** Your data (web /settings/data). */
  | { readonly name: 'data' }
  /** Business features (web /settings/shop-features). */
  | { readonly name: 'shopFeatures' }
  /** Devices (web /settings/devices). */
  | { readonly name: 'devices' }
  /** Business days (web /settings/business-days). */
  | { readonly name: 'businessDays' }
  /** Activity (web /settings/activity). */
  | { readonly name: 'activity' }
  /** Your plan (web /settings/plan). */
  | { readonly name: 'plan' }
  | { readonly name: 'branding' }
  | { readonly name: 'messages' }
  | { readonly name: 'rates' }
  | { readonly name: 'customOrders' }
  | { readonly name: 'oldGold' }
  | { readonly name: 'phoneOrders' }
  | { readonly name: 'sites' }
  | { readonly name: 'repairs' }
  | { readonly name: 'cafeOrders' }
  | { readonly name: 'schemes' }
  | { readonly name: 'vehicles' }
  | { readonly name: 'expiry' }
  | { readonly name: 'shortBook' }
  | { readonly name: 'findImei' }
  | { readonly name: 'vehicle'; readonly number: string }
  | { readonly name: 'site'; readonly id: string }
  /** A party's statement (web /parties/[id]/statement). */
  | { readonly name: 'statement'; readonly id: string }
  /** Reports (web /reports) and the Day book (web /reports/day-book). */
  | { readonly name: 'reports' }
  | { readonly name: 'dayBook' }
  /** Profit and loss (web /reports/profit). */
  | { readonly name: 'profit' }
  /** GST summary (web /reports/gst-summary). */
  | { readonly name: 'gst' }
  /** Schedule H register (web /reports/schedule-h), for a shop that keeps batches. */
  | { readonly name: 'scheduleH' }
  /** Sales / Purchase register (web /reports/*-register). */
  | { readonly name: 'register'; readonly book: 'sales' | 'purchase' }
  /** Old dues (web /reports/aging): Money to collect / Money to pay. */
  | { readonly name: 'aging'; readonly kind?: 'receivable' | 'payable' }
  /** Payments (web /payments). */
  | { readonly name: 'payments' }
  | { readonly name: 'payment'; readonly id: string }
  /** Stock summary and Low stock (web /stock/summary, /stock/low). */
  | { readonly name: 'stockSummary' }
  | { readonly name: 'lowStock' }
  /** Stock count (web /stock/count). */
  | { readonly name: 'stockCount' }
  /** Move stock (web /stock/transfer). */
  | { readonly name: 'moveStock' }
  /** Price lists (web /items/price-lists). */
  | { readonly name: 'priceLists' }
  | { readonly name: 'masters' }
  | { readonly name: 'tags' }
  | { readonly name: 'partsFit'; readonly fits?: string }
  /** Dev's /items/labels: printed through Android's print service. */
  | { readonly name: 'printLabels' }
  | { readonly name: 'priceList'; readonly id: string }
  /** Purchase bills, orders, debit notes (web /purchases/*). */
  /** A new purchase bill or order (web /purchases/bills/new, /purchases/orders/new). */
  | { readonly name: 'newPurchase'; readonly kind: import('../purchases/screens/NewPurchaseScreen').BuyKind }
  | { readonly name: 'purchases'; readonly kind: import('../purchases/api/purchaseService').PurchaseKind }
  | { readonly name: 'purchase'; readonly kind: import('../purchases/api/purchaseService').PurchaseKind; readonly id: string; /** Dev's `?return=1`: open on Return goods (from Expiry). */ readonly returnGoods?: boolean }
  /** Estimates, credit notes, sales orders, challans (web SalesFlowListPageContent). */
  | { readonly name: 'flows'; readonly kind: import('../flows/api/flowService').FlowKind }
  | { readonly name: 'flow'; readonly kind: import('../flows/api/flowService').FlowKind; readonly id: string }
  /** One item (web /items/[id]). */
  | { readonly name: 'item'; readonly id: string }
  /** New item, or Edit item when it has an id. */
  | { readonly name: 'itemForm'; readonly id?: string }
  /** Adjust stock for one item. */
  | { readonly name: 'stockAdjust'; readonly id: string };

interface Nav {
  readonly tab: BusinessTab;
  readonly stack: readonly BusinessRoute[];
  readonly setTab: (tab: BusinessTab) => void;
  readonly push: (route: BusinessRoute) => void;
  readonly pop: () => void;
  /** Swap the top screen — a saved bill replaces the form that wrote it. */
  readonly replace: (route: BusinessRoute) => void;
}

const NavContext = createContext<Nav | null>(null);

export function BusinessNavProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [tab, setTab] = useState<BusinessTab>('home');
  const [stack, setStack] = useState<readonly BusinessRoute[]>([]);
  const push = useCallback((route: BusinessRoute) => setStack((s) => [...s, route]), []);
  const pop = useCallback(() => setStack((s) => s.slice(0, -1)), []);
  const replace = useCallback((route: BusinessRoute) => setStack((s) => [...s.slice(0, -1), route]), []);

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
  useEffect(() => screen(`business/${stack.at(-1)?.name ?? tab}`), [stack, tab]);
  const value = useMemo(() => ({ tab, stack, setTab, push, pop, replace }), [tab, stack, push, pop, replace]);
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

/** The Business app's stack, or null in another app (Your profile opens Devices from every app). */
export const useBusinessNavOrNull = (): Nav | null => useContext(NavContext);

export const useBusinessNav = (): Nav => {
  const nav = useContext(NavContext);
  if (!nav) throw new Error('useBusinessNav outside BusinessNavProvider');
  return nav;
};
