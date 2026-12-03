import { memo } from 'react';

import { UbListRow } from '../../../design-system';
import type { TranslateFn } from '../../../i18n/useTranslation';
import type { Tone } from '../../../theme';
import type { Person } from '../types';
import { lastEntryLine, rupees, SIDE_WORD, sideOf, type Side } from '../view-model/moneybookDisplay';

/** A side's tone on the canvas: green To get, red To give, grey Settled. */
export const SIDE_TONE: Readonly<Record<Side, Tone>> = { get: 'get', give: 'give', settled: 'muted' };

/**
 * A person in the Money Book list, as the canvas draws it: avatar in the
 * side's tone, name, "Today · Rent share", then "₹4,350 / To give" — or the
 * word Settled alone.
 */
export const PersonRow = memo(function PersonRowBase({
  person,
  today,
  t,
  first,
  last,
  onOpen,
}: Readonly<{ person: Person; today: string; t: TranslateFn; first: boolean; last: boolean; onOpen: (id: string) => void }>) {
  const side = sideOf(person.balance);
  const line = lastEntryLine(person, today, t);
  const settled = side === 'settled';
  return (
    <UbListRow
      testID="moneybook-person-row"
      title={person.name}
      sub={line}
      avatar={person.name}
      tone={SIDE_TONE[side]}
      amount={settled ? t(SIDE_WORD.settled) : rupees(person.balance)}
      amountWord={settled ? undefined : t(SIDE_WORD[side])}
      first={first}
      last={last}
      onPress={() => onOpen(person.id)}
      accessibilityLabel={`${person.name}, ${settled ? t(SIDE_WORD.settled) : `${rupees(person.balance)} ${t(SIDE_WORD[side])}`}, ${line}`}
    />
  );
});
