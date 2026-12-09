import type { Tone } from '../../../theme';
import { isNegativeAmount } from '../../../utils/money';
import type { PartyQuery, PartyRow, PartyType } from '../types';

/**
 * Which side a party's balance is on, in the shop's words. + they owe the
 * shop: "to collect". − the shop owes them: a supplier is "to pay", and a
 * customer who paid ahead is "advance" — the same sign, a different fact,
 * so the word follows the party's type exactly as the web's list does.
 */
export type PartySide = 'collect' | 'pay' | 'advance' | 'settled';

export const sideOfParty = (balance: string, type: PartyType): PartySide => {
  if (/^-?0*(\.0*)?$/.test(balance.trim())) return 'settled';
  if (!isNegativeAmount(balance)) return 'collect';
  return type === 'supplier' ? 'pay' : 'advance';
};

export const PARTY_SIDE_TONE: Readonly<Record<PartySide, Tone>> = {
  collect: 'get',
  pay: 'give',
  advance: 'give',
  settled: 'muted',
};
export const PARTY_SIDE_WORD: Readonly<Record<PartySide, string>> = {
  collect: 'app.party.side.collect',
  pay: 'app.party.side.pay',
  advance: 'app.party.side.advance',
  settled: 'app.party.side.settled',
};

/**
 * The row's age word — the web's `shopAgeView`: settled, an advance, or how
 * late the oldest bill is (the server's business-date figure, never counted
 * here). On a Suppliers list the sign is turned round, as the web's is.
 */
export const shopAgeView = (
  row: PartyRow,
  type: PartyType,
): { key: string; count?: number; tone: Tone } => {
  const side = sideOfParty(row.balance, type);
  if (side === 'settled')
    return { key: 'parties.list.balance.settled', tone: 'muted' };
  const owed = type === 'supplier' ? side === 'pay' : side === 'collect';
  if (!owed)
    return {
      key:
        type === 'supplier'
          ? 'parties.list.supplier.advance'
          : 'parties.list.shop.credit',
      tone: 'teal',
    };
  const days = row.shop?.daysOverdue;
  if (days == null)
    return {
      key: row.shop
        ? 'parties.list.shop.noDueDate'
        : 'parties.list.shop.activityUnavailable',
      tone: 'muted',
    };
  if (days === 0) return { key: 'parties.list.shop.notDue', tone: 'muted' };
  return {
    key: 'parties.list.shop.daysLate',
    count: days,
    tone: days > 30 ? 'give' : 'warn',
  };
};

const ACTIVITY_KEYS: Readonly<Record<string, string>> = {
  invoice: 'bill',
  bill_of_supply: 'bill',
  credit_note: 'return',
  sales_order: 'order',
  delivery_challan: 'delivery',
  purchase_bill: 'purchase',
  purchase_order: 'purchaseOrder',
  debit_note: 'supplierReturn',
  payment_in: 'receipt',
  payment_out: 'payment',
  reversal: 'correction',
  correction: 'correction',
};
/** The web's `shopActivityLabel`: what the last Business activity was. */
export const shopActivityKey = (kind: string | null | undefined): string =>
  `parties.list.shop.activity.${ACTIVITY_KEYS[kind ?? ''] ?? 'entry'}`;

/** The web's `ShopPartyFilters` count: everything the sheet narrows, Archived included; sort is not a filter. */
export const partyFilterCount = (q: PartyQuery): number =>
  [q.balance, q.late, q.tag, q.status !== 'active'].filter(Boolean).length;

/** Which one action a row offers — the web's `ShopPartyRowActions` on a phone (View bills is the row itself there). */
/**
 * The row's one action, the website's `ShopPartyRowActions`: Settle… for a
 * person in both lists owing BOTH ways (either list), else Remind a customer
 * who owes and has a mobile, else Pay a supplier you owe.
 */
export const rowAction = (
  row: PartyRow,
  type: PartyType,
  can: { remind: boolean; pay: boolean; settle?: boolean },
): 'settle' | 'remind' | 'pay' | null => {
  if (row.status === 'archived') return null;
  if (
    can.settle !== false &&
    row.isCustomer &&
    row.isSupplier &&
    row.shop &&
    Number(row.shop.customerBalance) > 0 &&
    Number(row.shop.supplierBalance) > 0
  )
    return 'settle';
  if (type === 'customer')
    return can.remind &&
      !!row.shop &&
      !!row.mobile &&
      sideOfParty(row.balance, type) === 'collect'
      ? 'remind'
      : null;
  return can.pay && sideOfParty(row.balance, type) === 'pay' ? 'pay' : null;
};
