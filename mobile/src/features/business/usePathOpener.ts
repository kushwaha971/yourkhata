import { useCallback } from 'react';

import { useAppDispatch } from '../../store/hooks';
import { placeChanged } from '../businesses/redux/businessesSlice';
import { partyQueryChanged } from '../parties/redux/partiesSlice';

import { useBusinessNav, type BusinessRoute } from './navigation';

/** A website path the server names (a Home row, a notification) → the phone's own screen, when it has one. */
const ROUTES: Readonly<Record<string, BusinessRoute>> = {
  '/sales/invoices/new': { name: 'newBill' },
  '/sales/orders': { name: 'flows', kind: 'sales_order' },
  '/sales/estimates': { name: 'flows', kind: 'estimate' },
  '/stock/low': { name: 'lowStock' },
  '/items/masters': { name: 'masters' },
  '/parties/tags': { name: 'tags' },
  '/sales/vehicles/parts': { name: 'partsFit' },
  '/stock/expiry': { name: 'expiry' },
  '/stock/summary': { name: 'stockSummary' },
  '/payments': { name: 'payments' },
  '/reports': { name: 'reports' },
  '/reports/aging': { name: 'aging', kind: 'receivable' },
  '/settings/data': { name: 'data' },
  '/settings/business-days': { name: 'businessDays' },
  '/settings/profile': { name: 'businessProfile' },
  '/settings/me': { name: 'myProfile' },
  '/settings/team': { name: 'team' },
  '/settings/activity': { name: 'activity' },
  '/notifications': { name: 'notifications' },
};

/**
 * Opens a path the way a merchant expects: the phone's screen for it, the
 * customers list (filtered on the server) for `/parties`, and only a path
 * the phone has no screen for falls back to the website page.
 */
export const usePathOpener = (): ((path: string, part: string) => void) => {
  const nav = useBusinessNav();
  const dispatch = useAppDispatch();
  return useCallback(
    (path: string, part: string) => {
      const [base = '', search = ''] = path.split('?');
      const known = ROUTES[base];
      if (known) return nav.push(known);
      if (base === '/items') return nav.setTab('items');
      if (base === '/sales/invoices' || base === '/sales') return nav.setTab('sales');
      if (base === '/suppliers') return nav.push({ name: 'suppliers' });
      // The ledger's reminders are the udhaar book's (DEC-019, `balance`), never the
      // Shop's: the owner's call (10 Dec) is the Money Book's Reminders.
      if (base === '/ledger/reminders' || base === '/money-book/reminders') return dispatch(placeChanged({ screen: 'moneybook', tab: 'reminders' }));
      if (base === '/parties' || base === '/customers') {
        // Remind / Collect now / a payment due: the customers who owe, the khata a tap away.
        dispatch(partyQueryChanged({ type: 'customer', change: { balance: search.includes('balance=due') ? 'owes_me' : '', late: '' } }));
        return nav.setTab('parties');
      }
      const bill = /^\/sales\/invoices\/([^/]+)$/.exec(base);
      if (bill?.[1]) return nav.push({ name: 'bill', id: bill[1] });
      return nav.push({ name: 'web', path, part });
    },
    [dispatch, nav]
  );
};
