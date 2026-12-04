import { api } from '../../../api/client';
import type { CountAmount, HomeData, HomeTiles } from '../types';

/**
 * The Business app's reads. `GET /reports/dashboard` is RPT-01's one read for
 * Home, the same call and the same rule as the web's `dashboardService.ts`:
 * a key the server omitted stays omitted.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const countAmount = (w: unknown): CountAmount | undefined => {
  const r = w as Wire | undefined;
  return r && typeof r.count === 'number' ? { count: r.count, amount: str(r.amount) || '0.00' } : undefined;
};

export const DASHBOARD_PATH = '/reports/dashboard';

const toTiles = (t: Wire): HomeTiles => {
  const sales = t.today_sales as Wire | undefined;
  const collect = t.to_collect as Wire | undefined;
  const low = t.low_stock as Wire | undefined;
  const orders = (t.open_orders ?? {}) as Wire;
  const out: Record<string, unknown> = {};
  if (sales) out.todaySales = { count: Number(sales.count) || 0, amount: str(sales.amount) || '0.00' };
  if (collect) out.toCollect = { amount: str(collect.amount) || '0.00' };
  if (countAmount(t.overdue)) out.overdue = countAmount(t.overdue);
  if (low) out.lowStock = { count: Number(low.count) || 0, outCount: Number(low.out_count) || 0 };
  if (countAmount(orders.sales_orders)) out.salesOrders = countAmount(orders.sales_orders);
  if (countAmount(orders.challans)) out.challans = countAmount(orders.challans);
  return out as HomeTiles;
};

export const getHome = async (options: { refresh?: boolean } = {}, signal?: AbortSignal): Promise<HomeData> => {
  const { data } = await api.get(DASHBOARD_PATH, { params: options.refresh ? { refresh: 'true' } : undefined, signal });
  const body = data.data as Wire;
  const first = (body.first_use ?? {}) as Wire;
  return {
    tiles: toTiles((body.tiles ?? {}) as Wire),
    bills: ((body.recent_activity ?? []) as Wire[])
      .filter((r) => r.type === 'sale')
      .slice(0, 5)
      .map((r) => ({
        id: str(r.id),
        number: str(r.number) || null,
        party: str((r.party as Wire | null)?.name) || null,
        amount: str(r.amount) || null,
        at: str(r.at),
      })),
    lowStockNames: ((body.low_stock_items ?? []) as Wire[]).map((r) => str(r.name)).filter(Boolean),
    firstUse: { hasParty: first.has_party === true, hasItem: first.has_item === true, hasDocument: first.has_document === true },
  };
};
