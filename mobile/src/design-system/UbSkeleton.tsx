import { memo, useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { radius, space, useColours } from '../theme';

/**
 * The web's `UbSkeleton variant="list"`: rows the shape of the rows to come,
 * so the list does not jump when they arrive. The pulse runs on the native
 * driver, off the JS thread, and is labelled once for a screen reader.
 */
function UbSkeletonBase({ count = 6, label }: Readonly<{ count?: number; label: string }>) {
  const colours = useColours();
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const bar = { backgroundColor: colours.surfaceSunken };
  return (
    <View accessible accessibilityLabel={label} accessibilityRole="progressbar" testID="skeleton">
      {Array.from({ length: count }, (_, i) => (
        <Animated.View key={i} style={[styles.row, { opacity: pulse, borderColor: colours.borderHairline }]}>
          <View style={[styles.disc, bar]} />
          <View style={styles.lines}>
            <View style={[styles.line, styles.long, bar]} />
            <View style={[styles.line, styles.short, bar]} />
          </View>
          <View style={[styles.line, styles.amount, bar]} />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: 56,
    paddingHorizontal: space[4],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  disc: { width: 28, height: 28, borderRadius: radius.pill },
  lines: { flex: 1, gap: space[2] },
  line: { height: 10, borderRadius: radius.sm },
  long: { width: '55%' },
  short: { width: '35%' },
  amount: { width: 56 },
});

export const UbSkeleton = memo(UbSkeletonBase);
