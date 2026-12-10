import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type AccessibilityActionEvent } from 'react-native';

import { radius, toneInk, useColours, type Tone } from '../theme';

import { UbAvatar } from './UbAvatar';
import { UbIcon, type IconName } from './UbIcon';
import { UbText } from './UbText';

/**
 * A list row, Components v2 (item 17): at least 68 tall, 16 in, a 44 pt
 * name-coloured avatar or a round teal icon, the title (15 pt, owns its
 * line, truncates last), the line under it (13 pt muted), and the amount
 * (15 pt 800) with its word under it. The rows make one white card with 20 pt
 * corners and no outline; the divider between rows starts after the picture.
 * `first`/`last` round the card's ends so a FlatList can recycle the rows one
 * by one.
 */
export interface UbListRowProps {
  readonly title: string;
  readonly sub?: string;
  /** A second caption that wraps (up to two lines): prose that must not be cut, such as a scheme note. */
  readonly note?: string;
  /** Before the avatar: a tick box for picking the row, say. */
  readonly leading?: ReactNode;
  readonly avatar?: string;
  /** A 40 pt teal-tinted square with an icon, for setting and menu rows. */
  readonly icon?: IconName;
  readonly tone?: Tone;
  readonly amount?: string;
  readonly amountWord?: string;
  /** The word under the amount in grey whatever the tone — a running balance is a fact, not a side. */
  readonly amountWordMuted?: boolean;
  readonly trailing?: ReactNode;
  /** Under the amount instead of a word — a bill's Paid / Due badge (v2 screen 22). */
  readonly amountBadge?: ReactNode;
  readonly chevron?: boolean;
  /** Struck through and faded: an entry taken back, still shown so the book keeps its history. */
  readonly struck?: boolean;
  readonly first?: boolean;
  readonly last?: boolean;
  readonly onPress?: () => void;
  readonly testID?: string;
  readonly accessibilityLabel?: string;
  /** Extra actions a screen reader offers on the row (the swipe's, item 12). */
  readonly a11yActions?: readonly { name: string; label: string; run: () => void }[];
}

function UbListRowBase({ leading, title, sub, note, avatar, icon, tone = 'ink', amount, amountWord, amountWordMuted, amountBadge, trailing, chevron, struck, first, last, onPress, testID, accessibilityLabel, a11yActions }: Readonly<UbListRowProps>) {
  const actions = a11yActions?.length
    ? {
        accessibilityActions: a11yActions.map((a) => ({ name: a.name, label: a.label })),
        onAccessibilityAction: (e: AccessibilityActionEvent) => a11yActions.find((a) => a.name === e.nativeEvent.actionName)?.run(),
      }
    : {};
  const colours = useColours();
  const ink = toneInk(colours, tone);
  const body = (
    <>
      {leading}
      {avatar !== undefined ? <UbAvatar name={avatar} /> : null}
      {icon ? (
        <View style={[styles.icon, { backgroundColor: colours.tealBg }]}>
          <UbIcon name={icon} size={22} color={colours.tealInk} />
        </View>
      ) : null}
      <View style={styles.text}>
        <UbText variant="rowTitle" numberOfLines={1} style={struck ? styles.struck : undefined}>
          {title}
        </UbText>
        {sub ? (
          // Two lines, not one: a sub line often carries a figure ("Balance ₹9,87,65,432"), and an amount is never cut.
          <UbText variant="caption" tone="muted" numberOfLines={2}>
            {sub}
          </UbText>
        ) : null}
        {note ? (
          <UbText variant="caption" tone="teal" numberOfLines={2}>
            {note}
          </UbText>
        ) : null}
      </View>
      {amount ? (
        <View style={styles.amount}>
          <UbText variant="amount" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[{ color: ink }, struck && styles.struck]}>
            {amount}
          </UbText>
          {amountWord ? (
            <UbText variant="amountWord" numberOfLines={1} style={{ color: tone === 'ink' || amountWordMuted ? colours.muted : ink }}>
              {amountWord}
            </UbText>
          ) : null}
          {amountBadge}
        </View>
      ) : null}
      {trailing}
      {chevron ? <UbIcon name="chevron" size={20} color={colours.chev} /> : null}
      {last ? null : <View style={[styles.divider, avatar !== undefined || icon ? styles.dividerInset : styles.dividerFlush, { backgroundColor: colours.line }]} />}
    </>
  );
  const style = [
    styles.row,
    { backgroundColor: colours.surface },
    first && styles.first,
    last && styles.last,
    struck && styles.faded,
  ];
  return onPress ? (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel} {...actions} onPress={onPress} style={({ pressed }) => [style, pressed && { backgroundColor: colours.fill }]}>
      {body}
    </Pressable>
  ) : (
    <View testID={testID} accessible accessibilityLabel={accessibilityLabel} style={style}>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  struck: { textDecorationLine: 'line-through' },
  faded: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingVertical: 10, paddingHorizontal: 16 },
  first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  divider: { position: 'absolute', bottom: 0, right: 16, height: StyleSheet.hairlineWidth * 2 },
  dividerInset: { left: 72 },
  dividerFlush: { left: 16 },
  text: { flex: 1, minWidth: 0 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  // An amount is never cut (owner, 10 Dec): the title gives way, the figure keeps its full width.
  amount: { alignItems: 'flex-end', gap: 2, flexShrink: 0, maxWidth: '60%' },
});

export const UbListRow = memo(UbListRowBase);
