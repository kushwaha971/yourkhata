import { memo, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The web's `UbActionSheet`: a bottom sheet over a scrim, titled, closed by
 * the scrim, the Close button or Android's back button (`onRequestClose`).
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
      <Pressable accessibilityLabel={closeLabel} style={[styles.scrim, { backgroundColor: colours.overlayScrim }]} onPress={onClose} />
      <View
        testID="action-sheet"
        style={[styles.sheet, { backgroundColor: colours.surfaceRaised, paddingBottom: insets.bottom + space[4] }]}
      >
        <View style={styles.head}>
          <UbText variant="rowTitle" accessibilityRole="header">
            {title}
          </UbText>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={12}>
            <UbText variant="button" tone="accent">
              {closeLabel}
            </UbText>
          </Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

/** One choice in a sheet: the row, with a tick when it is the current one. */
export const UbSheetOption = memo(function UbSheetOptionBase({
  label,
  selected,
  onPress,
}: Readonly<{ label: string; selected: boolean; onPress: () => void }>) {
  const colours = useColours();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && { backgroundColor: colours.surfaceActive }]}
    >
      <UbText variant="body" tone={selected ? 'accent' : 'primary'}>
        {label}
      </UbText>
      {selected ? (
        <UbText variant="body" tone="accent">
          ✓
        </UbText>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  scrim: { flex: 1 },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: space[2] },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: space[4],
    paddingVertical: space[3],
  },
  option: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: space[4],
  },
});

export const UbActionSheet = memo(UbActionSheetBase);
