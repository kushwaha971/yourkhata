import type { IconName } from '../../../design-system';
import type { TranslateFn } from '../../../i18n/useTranslation';
import type { Tone } from '../../../theme';
import { rupees } from '../../../utils/money';
import type { HomeData } from '../types';

/**
 * Home's rows, as the canvas draws them (Home, More, states: screens 1, 2):
 * "Needs you today" answers what needs doing, and each row exists only when
 * the server sent the figure behind it AND that figure is not zero — a row
 * reading "0 items running low" is a worry invented by the screen.
 *
 * Each row names the web page it opens (`path`) until the phone has that list.
 */
export interface HomeRow {
  readonly key: string;
  readonly title: string;
  readonly sub?: string;
  readonly icon: IconName;
  readonly badge?: string;
  readonly badgeTone?: Tone;
  readonly done?: boolean;
  readonly path: string;
}

/** "Toor dal, Sugar 1 kg and 4 more" — two names, then how many others. */
export const someNames = (names: readonly string[], total: number, t: TranslateFn): string => {
  const shown = names.slice(0, 2).join(', ');
  const rest = Math.max(0, total - Math.min(2, names.length));
  return rest ? t('app.home.andMore', { names: shown, count: rest }) : shown;
};

export const needsRows = (home: HomeData, t: TranslateFn): HomeRow[] => {
  const rows: HomeRow[] = [];
  const { lowStock, overdue, salesOrders, challans } = home.tiles;
  if (lowStock && lowStock.count > 0)
    rows.push({
      key: 'low',
      title: t('app.home.low', { count: lowStock.count }),
      sub: home.lowStockNames.length ? someNames(home.lowStockNames, lowStock.count, t) : undefined,
      icon: 'box',
      badge: t('app.home.order'),
      badgeTone: 'warn',
      path: '/stock/low',
    });
  if (overdue && overdue.count > 0)
    rows.push({
      key: 'overdue',
      title: t('app.home.overdue', { count: overdue.count }),
      sub: t('app.home.inAll', { amount: rupees(overdue.amount) }),
      icon: 'bell',
      badge: t('app.home.remind'),
      badgeTone: 'give',
      path: '/parties?balance=due',
    });
  const deliver = (salesOrders?.count ?? 0) + (challans?.count ?? 0);
  if (deliver > 0)
    rows.push({ key: 'deliver', title: t('app.home.deliver', { count: deliver }), icon: 'truck', path: '/sales/orders' });
  return rows;
};

/**
 * The first day's checklist (screen 2): shown until the business has a party,
 * an item and a bill. Shop details count as done — the business exists.
 */
export const setupRows = (home: HomeData, t: TranslateFn): HomeRow[] | null => {
  const { hasParty, hasItem, hasDocument } = home.firstUse;
  if (hasParty && hasItem && hasDocument) return null;
  return [
    { key: 'shop', title: t('app.home.setup.shop'), sub: t('app.home.setup.done'), icon: 'check', badge: t('app.home.setup.done'), badgeTone: 'get', done: true, path: '/settings' },
    { key: 'items', title: t('app.home.setup.items'), sub: hasItem ? t('app.home.setup.done') : t('app.home.setup.itemsSub'), icon: 'box', done: hasItem, path: '/items' },
    { key: 'parties', title: t('app.home.setup.parties'), sub: hasParty ? t('app.home.setup.done') : t('app.home.setup.partiesSub'), icon: 'users', done: hasParty, path: '/parties' },
    { key: 'bill', title: t('app.home.setup.bill'), sub: hasDocument ? t('app.home.setup.done') : t('app.home.setup.billSub'), icon: 'bill', done: hasDocument, path: '/sales/invoices/new' },
  ];
};

export const doneCount = (rows: readonly HomeRow[]): number => rows.filter((r) => r.done).length;
