/** The Business app's items — the web's `item.types.ts`, cut to what the phone shows. */
export type StockTab = 'all' | 'in' | 'low' | 'out';
export type StockStatus = 'ok' | 'low' | 'out' | null;

export interface ItemRow {
  readonly id: string;
  readonly name: string;
  readonly sku: string;
  /** The printed or maker's barcode; a label prints it, or the SKU when there is none. */
  readonly barcode?: string | null;
  readonly itemType: 'goods' | 'service';
  readonly unitCode: string;
  readonly sellingPrice: string;
  readonly taxCode: string;
  readonly trackStock: boolean;
  readonly onHand: string | null;
  readonly stockStatus: StockStatus;
}

export interface ItemPage {
  readonly rows: ItemRow[];
  readonly page: number;
  readonly totalPages: number;
  readonly totals: { readonly items: number; readonly stockValue: string | null };
  readonly counts: Readonly<Record<StockTab, number>>;
}

export interface Movement {
  readonly id: string;
  readonly movementDate: string;
  readonly movementType: string;
  readonly qty: string;
  readonly onHandAfter: string;
  readonly reason: string | null;
  readonly sourceNumber: string | null;
}

export interface Unit {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly allowDecimal: boolean;
}

export interface TaxRate {
  readonly code: string;
  readonly name: string;
  readonly rate: string;
}

export interface Item extends ItemRow {
  readonly unit: Unit;
  readonly purchasePrice: string | null;
  readonly avgCost: string | null;
  readonly stockValue: string | null;
  readonly reorderPoint: string | null;
  readonly taxName: string;
  readonly hsnSac: string | null;
  readonly taxInclusiveSelling: boolean;
  readonly status: 'active' | 'archived';
  readonly version: number;
  readonly movements: Movement[];
}

export interface ItemFormValues {
  readonly name: string;
  readonly itemType: 'goods' | 'service';
  readonly unitId: string;
  readonly sellingPrice: string;
  readonly purchasePrice: string;
  readonly taxCode: string;
  readonly taxInclusiveSelling: boolean;
  readonly trackStock: boolean;
  readonly reorderPoint: string;
  readonly openingQty: string;
}

export type AdjustReason = 'damage' | 'theft' | 'count' | 'personal_use' | 'other';
