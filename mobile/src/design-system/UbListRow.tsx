import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, toneInk, useColours, type Tone } from '../theme';

import { UbAvatar } from './UbAvatar';
import { UbIcon, type IconName } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's list row: at least 64 tall, 10/14 padding, a 44 pt avatar in
 * the row's tone, the title (15 pt, owns its line, truncates last), the line
 * under it (13 pt muted), and the amount (15 pt 800) with its word (12 pt)
 * in the same tone. The list is one white card with 16 corners and a hairline
 * between rows; `first`/`last` round the card's ends so a FlatList can
 * recycle the rows one by one.
 */
export interface UbListRowProps {
  readonly title: string;
  readonly sub?: string;
  readonly avatar?: string;
  /** A 40 pt teal-tinted square with an icon, for setting and menu rows. */
  readonly icon?: IconName;
  readonly tone?: Tone;
  readonly amount?: string;
  readonly amountWord?: string;
  readonly trailing?: ReactNode;
  readonly chevron?: boolean;
  readonly first?: boolean;
  readonly last?: boolean;
  readonly onPress?: () => void;
  readonly testID?: string;
  readonly accessibilityLabel?: string;
}

function UbListRowBase({ title, sub, avatar, icon, tone = 'ink', amount, amountWord, trailing, chevron, first, last, onPress, testID, accessibilityLabel }: Readonly<UbListRowProps>) {
  const colours = useColours();
  const ink = toneInk(colours, tone);
  const body = (
    <>
      {avatar !== undefined ? <UbAvatar name={avatar} tone={tone === 'ink' ? 'teal' : tone} /> : null}
      {icon ? (
        <View style={[styles.icon, { backgroundColor: colours.tealBg }]}>
          <UbIcon name={icon} size={22} color={colours.tealInk} />
        </View>
      ) : null}
      <View style={styles.text}>
        <UbText variant="rowTitle" numberOfLines={1}>
          {title}
        </UbText>
        {sub ? (
          <UbText variant="caption" tone="muted" numberOfLines={1}>
            {sub}
          </UbText>
        ) : null}
      </View>
      {amount ? (
        <View style={styles.amount}>
          <UbText variant="amount" tabular numberOfLines={1} style={{ color: ink }}>
            {amount}
          </UbText>
          {amountWord ? (
            <UbText variant="amountWord" numberOfLines={1} style={{ color: tone === 'ink' ? colours.muted : ink }}>
              {amountWord}
            </UbText>
          ) : null}
        </View>
      ) : null}
      {trailing}
      {chevron ? <UbIcon name="chevron" size={18} color={colours.chev} /> : null}
    </>
  );
  const style = [
    styles.row,
    { backgroundColor: colours.surface, borderColor: colours.line },
    first && styles.first,
    last ? styles.last : [styles.divider, { borderBottomColor: colours.line2 }],
  ];
  return onPress ? (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [style, pressed && { backgroundColor: colours.fill }]}>
      {body}
    </Pressable>
  ) : (
    <View testID={testID} accessible accessibilityLabel={accessibilityLabel} style={style}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 10, paddingHorizontal: 14, borderLeftWidth: 1, borderRightWidth: 1 },
  first: { borderTopWidth: 1, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  divider: { borderBottomWidth: 1 },
  text: { flex: 1, minWidth: 0 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  amount: { alignItems: 'flex-end', gap: 2 },
});

export const UbListRow = memo(UbListRowBase);
