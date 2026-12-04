import { memo } from 'react';

import { UbListRow, UbSwipeRow } from '../../../design-system';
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
  onRemind,
  onGot,
}: Readonly<{
  person: Person;
  today: string;
  t: TranslateFn;
  first: boolean;
  last: boolean;
  onOpen: (id: string) => void;
  onRemind?: (person: Person) => void;
  onGot?: (id: string) => void;
}>) {
  const side = sideOf(person.balance);
  const line = lastEntryLine(person, today, t);
  const settled = side === 'settled';
  const swipeable = side === 'get' && !!onRemind && !!onGot;
  const row = (
    <UbListRow
      a11yActions={
        swipeable
          ? [
              { name: 'remind', label: t('app.home.remind'), run: () => onRemind(person) },
              { name: 'got', label: t('app.home.gotMoney'), run: () => onGot(person.id) },
            ]
          : undefined
      }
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
  // Components v2 (item 12): someone who owes you can be reminded, or paid off, from the list.
  if (!swipeable) return row;
  return (
    <UbSwipeRow
      testID={`swipe-${person.id}`}
      first={first}
      last={last}
      actions={[
        { key: 'remind', label: t('app.home.remind'), icon: 'bell', onPress: () => onRemind(person) },
        { key: 'got', label: t('app.home.gotMoney'), icon: 'cash', strong: true, onPress: () => onGot(person.id) },
      ]}
    >
      {row}
    </UbSwipeRow>
  );
});
