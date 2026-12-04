/**
 * The Business app's Home data — the web's `DashboardData` (reports.types),
 * trimmed to what the phone's Home draws. Every tile is OPTIONAL on purpose:
 * the server leaves out a tile this person's role may not read (RPT-01 FR-6),
 * and an omitted tile must stay omitted rather than become a ₹0 the merchant
 * would believe.
 */
export interface CountAmount {
  readonly count: number;
  readonly amount: string;
}

export interface HomeTiles {
  readonly todaySales?: CountAmount;
  readonly toCollect?: { readonly amount: string };
  readonly overdue?: CountAmount;
  readonly lowStock?: { readonly count: number; readonly outCount: number };
  readonly salesOrders?: CountAmount;
  readonly challans?: CountAmount;
}

export interface HomeBill {
  readonly id: string;
  readonly number: string | null;
  readonly party: string | null;
  readonly amount: string | null;
  readonly at: string;
}

export interface FirstUse {
  readonly hasParty: boolean;
  readonly hasItem: boolean;
  readonly hasDocument: boolean;
}

export interface HomeData {
  readonly tiles: HomeTiles;
  readonly bills: readonly HomeBill[];
  readonly lowStockNames: readonly string[];
  readonly firstUse: FirstUse;
}
