import type { Tone } from '../../../theme';
import { isNegativeAmount } from '../../../utils/money';
import type { PartyType } from '../types';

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

export const PARTY_SIDE_TONE: Readonly<Record<PartySide, Tone>> = { collect: 'get', pay: 'give', advance: 'give', settled: 'muted' };
export const PARTY_SIDE_WORD: Readonly<Record<PartySide, string>> = {
  collect: 'app.party.side.collect',
  pay: 'app.party.side.pay',
  advance: 'app.party.side.advance',
  settled: 'app.party.side.settled',
};

/** Filters on, for the count on the search's filter icon. */
export const partyFilterCount = (balance: string, sort: string): number => (balance !== 'all' ? 1 : 0) + (sort !== 'recent' ? 1 : 0);
