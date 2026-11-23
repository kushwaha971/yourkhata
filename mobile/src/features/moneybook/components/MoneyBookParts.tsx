import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { UbAvatar, UbText, type UbTextTone } from '../../../design-system';
import type { TranslateFn } from '../../../i18n/useTranslation';
import { radius, space, useColours } from '../../../theme';
import type { Person } from '../types';
import { lastEntryLine, rupees, SIDE_WORD, sideOf, type Side } from '../view-model/moneybookDisplay';

/**
 * The Money Book's building blocks — the web's `MoneyBookParts.tsx`, each the
 * design's own part with the design's measurements: a figure card is 10/14
 * padding, 12 px 600 label, 20 px 800 figure; a row is 56 tall with 12/16
 * padding; the list is a 12-radius card with hairlines between rows.
 */

const SIDE_TONE: Readonly<Record<Side, UbTextTone>> = { get: 'get', give: 'give', settled: 'tertiary' };

export const Figure = memo(function FigureBase({
  label,
  value,
  caption,
  side,
}: Readonly<{ label: string; value: string; caption?: string; side?: 'get' | 'give' }>) {
  const colours = useColours();
  return (
    <View style={[styles.figure, { backgroundColor: colours.surfaceCard, borderColor: colours.borderHairline }]}>
      <UbText variant="label" tone="tertiary">
        {label}
      </UbText>
      <UbText variant="figure" tone={side ? SIDE_TONE[side] : 'primary'} tabular numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </UbText>
      {caption ? (
        <UbText variant="caption" tone="tertiary" numberOfLines={1}>
          {caption}
        </UbText>
      ) : null}
    </View>
  );
});

export function Figures({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <View testID="moneybook-totals" style={styles.figures}>
      {children}
    </View>
  );
}

/** The person's amount and its word, right-aligned: "₹4,500 / To get", or "Settled". */
export const PersonAmount = memo(function PersonAmountBase({ balance, t }: Readonly<{ balance: string; t: TranslateFn }>) {
  const side = sideOf(balance);
  if (side === 'settled')
    return (
      <UbText variant="amount" tone="tertiary">
        {t(SIDE_WORD.settled)}
      </UbText>
    );
  return (
    <View style={styles.amount}>
      <UbText variant="amount" tone={SIDE_TONE[side]} tabular>
        {rupees(balance)}
      </UbText>
      <UbText variant="small" tone={SIDE_TONE[side]}>
        {t(SIDE_WORD[side])}
      </UbText>
    </View>
  );
});

/**
 * `prow` — avatar, name, "Today · Rent share", amount. The name owns its
 * line and truncates last: the web learned at 360 px that a trailing slot
 * which grows eats the title ("Rename" rendering as "e").
 */
export const PersonRow = memo(function PersonRowBase({
  person,
  today,
  t,
  first,
  last,
}: Readonly<{ person: Person; today: string; t: TranslateFn; first: boolean; last: boolean }>) {
  const colours = useColours();
  return (
    <View
      testID="moneybook-person-row"
      accessible
      accessibilityLabel={`${person.name}, ${lastEntryLine(person, today, t)}`}
      style={[
        styles.row,
        { backgroundColor: colours.surfaceCard, borderColor: colours.borderHairline },
        // The list is one card (`.lst`) drawn row by row, so FlatList can recycle them.
        first && styles.rowFirst,
        last ? styles.rowLast : styles.rowDivider,
      ]}
    >
      <UbAvatar name={person.name} size="sm" />
      <View style={styles.rowText}>
        <UbText variant="rowTitle" numberOfLines={1}>
          {person.name}
        </UbText>
        <UbText variant="caption" tone="tertiary" numberOfLines={1}>
          {lastEntryLine(person, today, t)}
        </UbText>
      </View>
      <PersonAmount balance={person.balance} t={t} />
    </View>
  );
});

const styles = StyleSheet.create({
  figures: { flexDirection: 'row', gap: 10 },
  figure: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  amount: { alignItems: 'flex-end' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: 56,
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth },
  rowFirst: { borderTopWidth: 1, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  rowLast: { borderBottomWidth: 1, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  rowText: { flex: 1, minWidth: 0 },
});
