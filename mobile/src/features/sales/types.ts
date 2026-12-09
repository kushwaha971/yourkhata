/**
 * A shop's bills, as the server sends them (`GET /sales/invoices`, `GET
 * /sales/invoices/{id}`), mapped the way the web's `salesService.ts` maps
 * them. Every figure is the SERVER's — the phone never totals a bill itself
 * once it is saved, because GST, rounding and discounts are the server's rules.
 */
export type BillStatus = 'draft' | 'issued' | 'partially_paid' | 'paid' | 'overdue' | 'void' | string;

export interface BillRow {
  readonly id: string;
  readonly number: string;
  readonly status: BillStatus;
  readonly partyId: string | null;
  readonly partyName: string;
  readonly walkInName: string;
  readonly documentDate: string;
  readonly dueOn: string | null;
  readonly grandTotal: string;
  readonly amountDue: string;
  readonly isOverdue: boolean;
}

export interface BillTotals {
  readonly count: number;
  readonly grandTotal: string;
  readonly amountDue: string;
}

export interface BillPage {
  readonly rows: BillRow[];
  readonly page: number;
  readonly totalPages: number;
  readonly totals: BillTotals | null;
  /** The server's: whether this shop has any bill at all, whatever the filters. */
  readonly hasAny: boolean | null;
  readonly total: number;
}

/** The website's bill periods (`INVOICE_PRESETS`, less Custom); This month by default. */
export type BillPreset = 'today' | 'yesterday' | 'thisWeek' | 'thisMonth' | 'thisFy' | 'lastFy';
export interface BillQuery {
  readonly preset: BillPreset;
  readonly q: string;
  /** "Between dates" (the website's `custom`): ISO days that override the preset while set. */
  readonly range?: { readonly from: string; readonly to: string } | null;
}

export interface BillLine {
  readonly id: string;
  /** The item it sells (`item_id`): a draft reopened for editing picks it up again. */
  readonly itemId: string;
  readonly description: string;
  readonly qty: string;
  readonly unitCode: string;
  readonly unitPrice: string;
  readonly lineTotal: string;
  /** What credit notes already brought back (`returned_qty`): a return is capped at qty − this. */
  readonly returnedQty: string;
}

export interface Bill extends BillRow {
  readonly subtotal: string;
  readonly discount: string;
  readonly tax: string;
  readonly roundOff: string;
  readonly amountPaid: string;
  readonly hasGstin: boolean;
  /** The draft's version: an edit sends it, so a change made elsewhere is refused rather than overwritten. */
  readonly version: number | null;
  readonly lines: BillLine[];
}

/** One item the shop sells, as the bill's search finds it (`GET /items?q=`). */
export interface SellItem {
  readonly id: string;
  readonly name: string;
  readonly unitCode: string;
  readonly allowDecimal: boolean;
  readonly sellingPrice: string;
  readonly taxCode: string;
  readonly onHand: string | null;
}

/** A line on a bill being written: the item and how many. */
export interface DraftLine {
  readonly item: SellItem;
  readonly qty: number;
}

/** The order a bill is made from (dev's `?phone_order=` / `?custom_order=`): the server moves it on when the bill is issued. */
export interface BillOrder {
  readonly kind: 'phone' | 'custom' | 'repair' | 'cafe';
  /** A repair's advance, which its bill takes off (dev's billNote). */
  readonly advance?: string;
  readonly id: string;
  readonly number: string;
  readonly lines?: readonly { readonly item_id: string; readonly name: string; readonly qty: string; readonly rate: string }[];
}

/** An auto-parts bill's vehicle (dev's Vehicle no., make and model, mechanic). */
export interface BillVehicle {
  readonly number: string;
  readonly model: string;
  readonly mechanic: string;
}
