import { memo, useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';

import { radius, useColours } from '../theme';

/**
 * The canvas's loading rows: grey shapes the size of the real rows (44 pt
 * disc, two lines, an amount) in the same white card, pulsing every 1.2 s —
 * never a full-screen spinner. The pulse runs on the native driver and stops
 * when the phone's "Remove animations" setting is on.
 */
function UbSkeletonBase({ count = 6, label }: Readonly<{ count?: number; label: string }>) {
  const colours = useColours();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 0.5, duration: 600, useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: true }),
        ])
      );
      loop.start();
    });
    return () => loop?.stop();
  }, [pulse]);
  const bar = { backgroundColor: colours.fill };
  return (
    <View accessible accessibilityLabel={label} accessibilityRole="progressbar" testID="skeleton" style={[styles.card, { backgroundColor: colours.surface, borderColor: colours.line }]}>
      {Array.from({ length: count }, (_, i) => (
        <Animated.View key={i} style={[styles.row, { opacity: pulse }, i < count - 1 && { borderBottomWidth: 1, borderBottomColor: colours.line2 }]}>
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
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 14 },
  disc: { width: 44, height: 44, borderRadius: 22 },
  lines: { flex: 1, gap: 8 },
  line: { height: 12, borderRadius: 4 },
  long: { width: '60%' },
  short: { width: '35%' },
  amount: { width: 64 },
});

export const UbSkeleton = memo(UbSkeletonBase);
