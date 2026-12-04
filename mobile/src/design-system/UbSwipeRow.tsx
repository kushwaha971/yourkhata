import { memo, useMemo, useRef, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, View } from 'react-native';

import { BRAND, radius, useColours } from '../theme';

import { UbIcon, type IconName } from './UbIcon';
import { UbText } from './UbText';

/**
 * Swipe a row, Components v2 (item 12): slide the row left and its two
 * actions sit under it, full height, flush to the card's edge, joined to the
 * row in a straight line (the owner found a rounded, shadowed edge odd).
 * Tapping the row still opens it, so nobody has to learn the swipe. A screen
 * reader gets the same two actions from the ROW's actions menu (the caller
 * passes them to UbListRow): set on this wrapper, they made it one merged
 * node and hid the row inside it — the journey counted 2 rows of 25.
 *
 * A gesture is taken only when it is clearly sideways (twice as far across
 * as down), so a scroll of the list is never mistaken for a swipe.
 */
export interface UbSwipeAction {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  readonly strong?: boolean;
  readonly onPress: () => void;
}

const WIDTH = 84;

function UbSwipeRowBase({ actions, first, last, children, testID }: Readonly<{ actions: readonly UbSwipeAction[]; first?: boolean; last?: boolean; children: ReactNode; testID?: string }>) {
  const colours = useColours();
  const open = actions.length * WIDTH;
  const x = useRef(new Animated.Value(0)).current;
  const at = useRef(0);
  const settle = (to: number) => {
    at.current = to;
    Animated.spring(x, { toValue: to, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
  };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderMove: (_, g) => x.setValue(Math.max(-open, Math.min(0, at.current + g.dx))),
        onPanResponderRelease: (_, g) => settle(at.current + g.dx < -open / 2 ? -open : 0),
        onPanResponderTerminate: () => settle(at.current),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open]
  );
  const run = (a: UbSwipeAction) => {
    settle(0);
    a.onPress();
  };
  const corners = [first && styles.first, last && styles.last];
  return (
    <View
      testID={testID}
      style={[styles.wrap, corners]}
    >
      <View style={[styles.actions, { width: open }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {actions.map((a) => (
          <Pressable
            key={a.key}
            testID={testID && `${testID}-${a.key}`}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            onPress={() => run(a)}
            style={[styles.action, { backgroundColor: a.strong ? BRAND.teal : colours.tealBg }]}
          >
            <UbIcon name={a.icon} size={22} color={a.strong ? BRAND.white : colours.tealInk} />
            <UbText variant="small" weight="bold" align="center" numberOfLines={2} style={[styles.word, { color: a.strong ? BRAND.white : colours.tealInk }]}>
              {a.label}
            </UbText>
          </Pressable>
        ))}
      </View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
  first: { borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card },
  last: { borderBottomLeftRadius: radius.card, borderBottomRightRadius: radius.card },
  actions: { position: 'absolute', top: 0, bottom: 0, right: 0, flexDirection: 'row' },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 },
  word: { alignSelf: 'stretch' },
});

export const UbSwipeRow = memo(UbSwipeRowBase);
