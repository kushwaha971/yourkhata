import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { UbText } from './UbText';

/**
 * The canvas's list section: a 13 pt bold head in ink2, 4 pt in from the card,
 * the card of rows, and an optional muted note under it.
 */
function UbSectionBase({ head, note, children, testID }: Readonly<{ head?: string; note?: string; children: ReactNode; testID?: string }>) {
  return (
    <View testID={testID} style={styles.section}>
      {head ? (
        <UbText variant="sectionHead" tone="ink2" style={styles.head}>
          {head}
        </UbText>
      ) : null}
      <View>{children}</View>
      {note ? (
        <UbText variant="caption" tone="muted" style={styles.head}>
          {note}
        </UbText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 6 },
  head: { marginHorizontal: 4, marginTop: 4 },
});

export const UbSection = memo(UbSectionBase);
