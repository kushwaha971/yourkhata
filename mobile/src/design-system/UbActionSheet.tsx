import { memo, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRAND, radius, space, useColours } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's bottom sheet (Shared components): rises over a 48% scrim,
 * 24 pt top corners, a 40×5 grabber, a 19 pt title, then its rows. Closed by
 * the scrim or Android's back button (`onRequestClose`).
 */
function UbActionSheetBase({
  open,
  onClose,
  title,
  closeLabel,
  children,
}: Readonly<{ open: boolean; onClose: () => void; title: string; closeLabel: string; children: ReactNode }>) {
  const colours = useColours();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.fill, { backgroundColor: BRAND.scrim }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} style={styles.fill} onPress={onClose} />
        <View testID="action-sheet" style={[styles.sheet, { backgroundColor: colours.surface, paddingBottom: insets.bottom + 30 }]}>
          <View style={[styles.grabber, { backgroundColor: colours.strong }]} />
          <UbText variant="sheetTitle" accessibilityRole="header" style={styles.title}>
            {title}
          </UbText>
          {children}
        </View>
      </View>
    </Modal>
  );
}

/** One choice in a sheet: 52 tall, 12 corners; the current one is tinted teal with a tick. */
export const UbSheetOption = memo(function UbSheetOptionBase({
  label,
  selected,
  onPress,
  testID,
}: Readonly<{ label: string; selected: boolean; onPress: () => void; testID?: string }>) {
  const colours = useColours();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, selected && { backgroundColor: colours.tealBg }, pressed && !selected && { backgroundColor: colours.fill }]}
    >
      <UbText variant={selected ? 'rowTitle' : 'input'} tone={selected ? 'teal' : 'ink'} style={styles.optionText}>
        {label}
      </UbText>
      {selected ? <UbIcon name="check" size={22} color={colours.tealInk} strokeWidth={2.4} /> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingTop: 10, paddingHorizontal: space[4], gap: 4 },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3 },
  title: { marginTop: 14, marginBottom: 6, marginHorizontal: 4 },
  option: { minHeight: 52, borderRadius: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionText: { flex: 1 },
});

export const UbActionSheet = memo(UbActionSheetBase);
