import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { UbText } from './UbText';

/**
 * A list section, Components v2 (item 29): a 17 pt heading in normal case,
 * an optional "See all" in teal on the right, the card of rows, and an
 * optional muted note under it.
 */
function UbSectionBase({
  head,
  note,
  action,
  children,
  testID,
}: Readonly<{ head?: string; note?: string; action?: { label: string; onPress: () => void; testID?: string }; children: ReactNode; testID?: string }>) {
  return (
    <View testID={testID} style={styles.section}>
      {head ? (
        <View style={styles.headRow}>
          <UbText variant="sectionHead" accessibilityRole="header" style={styles.head}>
            {head}
          </UbText>
          {action ? (
            <Pressable testID={action.testID} accessibilityRole="button" onPress={action.onPress} hitSlop={12}>
              <UbText variant="action" tone="teal">
                {action.label}
              </UbText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View>{children}</View>
      {note ? (
        <UbText variant="caption" tone="muted" style={styles.note}>
          {note}
        </UbText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  headRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginHorizontal: 4, marginTop: 4 },
  head: { flex: 1 },
  note: { marginHorizontal: 4 },
});

export const UbSection = memo(UbSectionBase);
